import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api, speakBangla, ON_PHONE } from "../services/api";
import type { AiStatus, Health, UserSettings } from "../services/api";
import { usePolling } from "../hooks/usePolling";
import { computeUiScale } from "../services/desktop";
import { PAGE_BY_ID } from "../data/navigation";
import type { PageId } from "../data/navigation";

export type ToastKind = "ok" | "info" | "warn" | "error";
/** What the avatar shows: idle, speaking (TTS playing) or listening (microphone open). */
export type VoiceState = "idle" | "speaking" | "listening";
export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}
export interface AppNotification {
  id: number;
  kind: ToastKind;
  text: string;
  at: Date;
  read: boolean;
}

interface AppState {
  page: PageId;
  navigate: (page: PageId) => void;
  settings: UserSettings | null;
  updateSettings: (changes: Partial<UserSettings>) => Promise<void>;
  health: Health | null;
  backendOnline: boolean;
  ai: AiStatus | null;
  refreshAi: () => Promise<void>;
  toast: (text: string, kind?: ToastKind) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  notifications: AppNotification[];
  notify: (text: string, kind?: ToastKind) => void;
  markAllRead: () => void;
  clearNotifications: () => void;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  dataVersion: number;
  bumpData: () => void;
  voiceState: VoiceState;
  setVoiceState: (s: VoiceState) => void;
  speak: (text: string) => boolean;
  stopSpeaking: () => void;
  /** A message to send to AI Chat (set by the dashboard command bar or quick actions). */
  chatDraft: { text: string; send: boolean } | null;
  openChat: (text: string, send?: boolean) => void;
  clearChatDraft: () => void;
  /** Hands-free voice conversation, opened from anywhere (dashboard mic, avatar, Voice Studio). */
  voiceOpen: boolean;
  setVoiceOpen: (open: boolean) => void;
}

const Ctx = createContext<AppState | null>(null);

function pageFromHash(): PageId {
  const id = window.location.hash.replace(/^#\/?/, "") as PageId;
  return PAGE_BY_ID[id] ? id : "dashboard";
}

let nextId = 1;

export function AppProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<PageId>(pageFromHash);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState<{ text: string; send: boolean } | null>(null);

  // Interface size: automatic on big monitors, or the size chosen in Settings → Appearance.
  const uiScaleSetting = settings?.ui_scale ?? 0;
  useEffect(() => {
    const root = document.documentElement;
    const setZoom = (z: number) => {
      root.style.zoom = String(z);
      // Window height in zoomed CSS px, so layouts fill the window exactly at any interface size.
      root.style.setProperty("--vh100", `${window.innerHeight / z}px`);
    };
    const apply = () => {
      let z = computeUiScale(uiScaleSetting);
      setZoom(z);
      // Auto size on the dashboard: shrink just enough that the whole dashboard fits without scrolling.
      if (uiScaleSetting === 0 && page === "dashboard") {
        const main = document.querySelector<HTMLElement>(".main-scroll");
        const over = main ? main.scrollHeight - main.clientHeight : 0;
        if (main && over > 1) {
          const cssH = window.innerHeight / z;
          z = Math.max(0.8, Math.floor(((z * cssH) / (cssH + over + 4)) * 100) / 100);
          setZoom(z);
        }
      }
    };
    apply();
    const timers = [150, 700, 2000].map((ms) => window.setTimeout(apply, ms)); // after data has loaded
    window.addEventListener("resize", apply);
    return () => { timers.forEach(clearTimeout); window.removeEventListener("resize", apply); };
  }, [uiScaleSetting, page]);

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = useCallback((p: PageId) => {
    if (pageFromHash() !== p) window.location.hash = `/${p}`;
    setPage(p);
    document.querySelector(".main-scroll")?.scrollTo({ top: 0 });
  }, []);

  const openChat = useCallback((text: string, send = true) => {
    setChatDraft({ text, send });
    navigate("chat");
  }, [navigate]);
  const clearChatDraft = useCallback(() => setChatDraft(null), []);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (text: string, kind: ToastKind = "info") => {
      const id = nextId++;
      setToasts((t) => [...t.slice(-3), { id, kind, text }]);
      window.setTimeout(() => dismissToast(id), kind === "error" ? 7000 : 4200);
    },
    [dismissToast],
  );

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const notify = useCallback((text: string, kind: ToastKind = "info") => {
    if (settingsRef.current && !settingsRef.current.notifications_enabled) return;
    setNotifications((n) => [{ id: nextId++, kind, text, at: new Date(), read: false }, ...n].slice(0, 50));
  }, []);

  // Speaks text aloud. Bangla → SX AI's own offline Bangla voice (Windows has none);
  // English → the Windows voice saved in Voice Studio.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speakSeq = useRef(0);
  const stopSpeaking = useCallback(() => {
    speakSeq.current++;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    setVoiceState((v) => (v === "speaking" ? "idle" : v));
  }, []);

  const speak = useCallback((raw: string) => {
    const text = raw.replace(/```[\s\S]*?```/g, " ").replace(/[*_`#>|]/g, "").trim();
    if (!text) return false;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    const seq = ++speakSeq.current;
    if (/[\u0980-\u09FF]/.test(text)) {
      setVoiceState("speaking");
      speakBangla(text)
        .then((blob) => {
          if (seq !== speakSeq.current) return;
          const url = URL.createObjectURL(blob);
          const a = new Audio(url);
          audioRef.current = a;
          const done = () => { URL.revokeObjectURL(url); if (seq === speakSeq.current) setVoiceState("idle"); };
          a.onended = done;
          a.onerror = done;
          void a.play().catch(done);
        })
        .catch(() => { if (seq === speakSeq.current) setVoiceState("idle"); });
      return true;
    }
    if (!("speechSynthesis" in window)) return false;
    const s = settingsRef.current;
    const voices = window.speechSynthesis.getVoices().filter((v) => v.localService);
    const voice = voices.find((v) => v.voiceURI === s?.tts_voice) ?? voices.find((v) => v.default) ?? voices[0];
    if (!voice) return false;
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = s?.tts_rate ?? 1;
    u.pitch = s?.tts_pitch ?? 1;
    u.onstart = () => setVoiceState("speaking");
    u.onend = () => setVoiceState("idle");
    u.onerror = () => setVoiceState("idle");
    window.speechSynthesis.speak(u);
    return true;
  }, []);
  // Backend health every 5s — this is the real "PC Connected" signal.
  const healthPoll = usePolling(api.health, 5000);
  const backendOnline = !!healthPoll.data && !healthPoll.error;

  // Local AI status every 15s.
  const aiPoll = usePolling(api.aiStatus, 15000);

  // Announce real state changes in the notification center.
  const prevOnline = useRef<boolean | null>(null);
  useEffect(() => {
    if (healthPoll.loading) return;
    if (prevOnline.current !== null && prevOnline.current !== backendOnline) {
      notify(backendOnline ? "SX AI backend reconnected." : "Lost connection to the SX AI backend.",
        backendOnline ? "ok" : "error");
    }
    prevOnline.current = backendOnline;
  }, [backendOnline, healthPoll.loading, notify]);

  const prevOllama = useRef<boolean | null>(null);
  useEffect(() => {
    const running = aiPoll.data?.local.running;
    if (running === undefined) return;
    if (prevOllama.current === null) {
      notify(running ? `Local AI ready — Ollama ${aiPoll.data?.local.version}, ${aiPoll.data?.local.models.length} model(s) installed.`
        : "Local AI (Ollama) is not running. Start Ollama to use local AI.", running ? "ok" : "warn");
    } else if (prevOllama.current !== running) {
      notify(running ? "Ollama started — local AI is available." : "Ollama stopped — local AI unavailable.",
        running ? "ok" : "warn");
    }
    prevOllama.current = running;
  }, [aiPoll.data, notify]);

  useEffect(() => {
    api.settings().then(setSettings).catch(() => toast("Could not load settings from the backend.", "error"));
  }, [toast]);

  // Reminders, scheduled actions and tasks whose time has come (Automation page). Spoken on the PC.
  useEffect(() => {
    let last = -1;
    const poll = async () => {
      try {
        const r = await api.automationEvents(Math.max(last, 0));
        if (last >= 0) {
          for (const e of r.events) {
            toast(`⏰ ${e.title}${e.message && e.message !== e.title ? ` — ${e.message}` : ""}`, "info");
            notify(`⏰ ${e.title}: ${e.message}`, "info");
            if (e.kind !== "automation" && !ON_PHONE) speak(e.message);
          }
        }
        last = r.last;
      } catch { /* PC not reachable */ }
    };
    void poll();
    const t = setInterval(poll, 15_000);
    return () => clearInterval(t);
  }, [toast, notify, speak]);

  const updateSettings = useCallback(
    async (changes: Partial<UserSettings>) => {
      const previous = settingsRef.current;
      if (previous) setSettings({ ...previous, ...changes }); // optimistic
      try {
        setSettings(await api.updateSettings(changes));
      } catch (e) {
        setSettings(previous);
        toast(`Setting was not saved: ${(e as Error).message}`, "error");
        throw e;
      }
    },
    [toast],
  );

  useEffect(() => {
    document.documentElement.classList.toggle("no-motion", settings ? !settings.animations_enabled : false);
    document.documentElement.lang = settings?.language === "bn" ? "bn" : "en";
  }, [settings]);

  const value = useMemo<AppState>(
    () => ({
      page,
      navigate,
      settings,
      updateSettings,
      health: healthPoll.data,
      backendOnline,
      ai: aiPoll.data,
      refreshAi: aiPoll.refresh,
      toast,
      toasts,
      dismissToast,
      notifications,
      notify,
      markAllRead: () => setNotifications((n) => n.map((x) => ({ ...x, read: true }))),
      clearNotifications: () => setNotifications([]),
      paletteOpen,
      setPaletteOpen,
      dataVersion,
      bumpData: () => setDataVersion((v) => v + 1),
      voiceState,
      chatDraft,
      openChat,
      clearChatDraft,
      setVoiceState,
      speak,
      stopSpeaking,
      voiceOpen,
      setVoiceOpen,
    }),
    [page, navigate, settings, updateSettings, healthPoll.data, backendOnline, aiPoll.data, aiPoll.refresh,
      toast, toasts, dismissToast, notifications, notify, paletteOpen, dataVersion, voiceState, speak, stopSpeaking, chatDraft, openChat, clearChatDraft, voiceOpen],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The app state, or null outside the PC app (the phone page has no AppProvider). */
export function useOptionalApp(): AppState | null {
  return useContext(Ctx);
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside AppProvider");
  return v;
}
