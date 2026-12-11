import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Activity, AudioLines, LayoutGrid, CheckCircle2, Circle, ListChecks, MessageSquarePlus, MessagesSquare, Mic, Send, Square, Volume2, VolumeX } from "lucide-react";
import { VoiceMode } from "../components/chat/VoiceMode";
import { AgentCards } from "../components/agent/AgentCards";
import App from "../App";
import { actionNote, api, ApiError, PHONE_TOKEN_KEY, speakBangla, streamChat } from "../services/api";
import type { ChatMessage, SystemSnapshot, Task } from "../services/api";
import { bytes, todayIso } from "../services/format";
import { CHARACTER_BY_ID } from "../data/characters";
import type { CharacterId } from "../services/api";
import { Markdown } from "../components/chat/Markdown";

type Tab = "chat" | "tasks" | "pc" | "all";
type Link = "checking" | "ok" | "unpaired" | "off" | "offline";

// Take the pairing token from the QR link (#t=...), keep it on this phone, and remove it from the address bar.
function readTokenFromLink() {
  const m = /[#&]t=([A-Za-z0-9_-]{20,})/.exec(location.hash);
  if (m) {
    localStorage.setItem(PHONE_TOKEN_KEY, m[1]);
    history.replaceState(null, "", location.pathname);
  }
}
readTokenFromLink();

let seq = 0;

// One audio player for the whole app. iPhone only lets a page play sound from a player that a tap has
// "unlocked" first, so every tap on Send / read-aloud calls unlockAudio() before the reply arrives.
const player = typeof Audio !== "undefined" ? new Audio() : null;
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
let unlocked = false;
function unlockAudio() {
  if (!player || unlocked) return;
  player.src = SILENCE;
  void player.play().then(() => { unlocked = true; }).catch(() => undefined);
  if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(" "));
}

let speakId = 0;
function stopSpeech() {
  speakId++;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  player?.pause();
}

/** Bangla → the PC's offline Bangla voice (iPhone has none); English → the iPhone's own voice. */
function speakText(raw: string) {
  const text = raw.replace(/```[\s\S]*?```/g, " ").replace(/[*#`_>|]/g, "").trim();
  if (!text) return;
  stopSpeech();
  const id = speakId;
  if (/[\u0980-\u09FF]/.test(text) && player) {
    speakBangla(text).then((blob) => {
      if (id !== speakId) return;
      const old = player.src;
      player.src = URL.createObjectURL(blob);
      if (old.startsWith("blob:")) URL.revokeObjectURL(old);
      void player.play().catch(() => undefined);
    }).catch(() => undefined);
    return;
  }
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  speechSynthesis.speak(u);
}

export function PhoneApp() {
  const [link, setLink] = useState<Link>("checking");
  const [name, setName] = useState("");
  const [character, setCharacter] = useState<CharacterId>("sx-core");
  const [tab, setTab] = useState<Tab>("chat");
  // Stays in the full SX AI after a reload (sessionStorage: this tab only, nothing secret in it).
  const [full, setFullState] = useState(() => sessionStorage.getItem("sxai_phone_full") === "1");
  const setFull = (v: boolean) => { sessionStorage.setItem("sxai_phone_full", v ? "1" : "0"); setFullState(v); };
  const [fullAllowed, setFullAllowed] = useState(false);

  useAutoUpdate();
  const check = useCallback(async () => {
    if (!localStorage.getItem(PHONE_TOKEN_KEY)) { setLink("unpaired"); return; }
    try {
      const h = await api.phoneHello();
      setName(h.name.split(" ").pop() ?? "");
      setCharacter(h.character);
      setFullAllowed(!!h.full_control);
      setLink("ok");
    } catch (e) {
      if (e instanceof ApiError) setLink(e.status === 401 ? "unpaired" : e.status === 403 ? "off" : "offline");
      else setLink("offline");
    }
  }, []);
  useEffect(() => { void check(); }, [check]);

  const ch = CHARACTER_BY_ID[character];

  if (link !== "ok") {
    const text: Record<Exclude<Link, "ok">, [string, string]> = {
      checking: ["Connecting to your PC…", ""],
      unpaired: ["Connect to your PC",
        "On the PC open SX AI → Settings → Phone Access → “Pair a phone”. Type the 6-digit code shown there."],
      off: ["Phone access is off", "Turn it on in SX AI on the PC: Settings → Phone Access."],
      offline: ["Can't reach your PC", "Make sure the PC is on, SX AI is open, and this phone is on the same Wi-Fi."],
    };
    return (
      <div className="ph ph-center">
        <img src={ch.image} alt="" className="ph-hero" />
        <h1>{text[link][0]}</h1>
        {text[link][1] && <p>{text[link][1]}</p>}
        {link === "unpaired" && <PairWithCode onPaired={() => { setLink("checking"); void check(); }} />}
        {link !== "checking" && link !== "unpaired" && <button className="ph-btn" onClick={() => { setLink("checking"); void check(); }}>Try again</button>}
      </div>
    );
  }

  // The whole SX AI (every sidebar page), when "Full control from phone" is on at the PC.
  if (full && fullAllowed) return <App phone={{ onExit: () => { setFull(false); setTab("chat"); } }} />;

  const openAll = () => {
    setTab("all");
    void api.phoneHello().then((h) => { setFullAllowed(!!h.full_control); if (h.full_control) setFull(true); }).catch(() => {});
  };

  return (
    <div className="ph">
      <header className="ph-top">
        <img src={ch.image} alt="" />
        <div>
          <strong>SX AI</strong>
          <span><i className="ph-dot" /> Connected to your PC</span>
        </div>
      </header>
      <main className="ph-body">
        {tab === "chat" && <PhoneChat name={name} avatar={ch.image} character={character} />}
        {tab === "tasks" && <PhoneTasks />}
        {tab === "pc" && <PhonePc />}
        {tab === "all" && (
          <div className="ph-hello">
            <LayoutGrid size={40} />
            <h2>All of SX AI</h2>
            {fullAllowed
              ? <button className="ph-talk" onClick={() => setFull(true)}><LayoutGrid size={20} /> Open full SX AI</button>
              : <p>To use every page (Dashboard, AI Chat, Agents, Settings…) from this phone, turn on
                  <b> Full control from phone</b> on the PC: SX AI → Settings → Phone Access. Then tap All again.</p>}
          </div>
        )}
      </main>
      <nav className="ph-tabs">
        <button className={tab === "chat" ? "on" : ""} onClick={() => setTab("chat")}><MessagesSquare size={22} />Chat</button>
        <button className={tab === "tasks" ? "on" : ""} onClick={() => setTab("tasks")}><ListChecks size={22} />Tasks</button>
        <button className={tab === "pc" ? "on" : ""} onClick={() => setTab("pc")}><Activity size={22} />PC</button>
        <button className={tab === "all" ? "on" : ""} onClick={openAll}><LayoutGrid size={22} />All</button>
      </nav>
    </div>
  );
}

/** One-time setup so the iPhone allows the microphone: install SX AI's certificate, then open the secure page.
 *  The page checks by itself whether the iPhone trusts the certificate yet (it tries to load a tiny public
 *  image from the secure address), so the secure link is only offered once it will open without a warning. */
const ANDROID = /Android/i.test(navigator.userAgent);

function TalkSetup({ onClose }: { onClose: () => void }) {
  const [port, setPort] = useState<number | null>(null);
  const [trusted, setTrusted] = useState<boolean | null>(null);
  useEffect(() => { void api.phoneHello().then((h) => setPort(h.https_port)).catch(() => setPort(null)); }, []);
  useEffect(() => {
    if (!port) return;
    const test = () => {
      const img = new Image();
      img.onload = () => setTrusted(true);
      img.onerror = () => setTrusted(false);
      img.src = `https://${location.hostname}:${port}/favicon.svg?check=${Date.now()}`;
    };
    test();
    const t = setInterval(test, 3000);
    document.addEventListener("visibilitychange", test); // coming back from the Settings app
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", test); };
  }, [port]);
  const secure = port ? `https://${location.hostname}:${port}/phone#t=${encodeURIComponent(localStorage.getItem(PHONE_TOKEN_KEY) ?? "")}` : null;

  if (location.protocol === "https:") {
    return (
      <div className="ph-voicehelp" role="alert">
        <b>The microphone is not available</b>
        <p>{ANDROID
          ? "Allow the microphone: tap the lock / settings icon left of the address → Permissions → Microphone → Allow, then try again."
          : "Allow the microphone for this page: iPhone Settings → Apps → Safari → Microphone → Allow, then try again."}</p>
        <button className="ph-btn" onClick={onClose}>OK</button>
      </div>
    );
  }
  return (
    <div className="ph-voicehelp" role="alert">
      <b>One-time setup for talking (2 minutes)</b>
      <p>The phone only lets a page use the microphone on a secure link. Do this once:</p>
      <div className={`ph-check ${trusted ? "ok" : ""}`}>
        {trusted === null ? "Checking the phone…" : trusted ? "✓ The phone trusts SX AI. Tap the button below." : "✗ Not trusted yet — follow steps 1–3."}
      </div>
      {!trusted && ANDROID && (
        <ol>
          <li><a className="ph-btn ph-btn--link" href="/api/phone/ca.crt" download="SX-AI-Home-CA.crt">Get SX AI certificate</a>
            <br />It is saved in <b>Downloads</b>. (If Chrome asks, tap <b>Download</b>.)</li>
          <li>Open the phone <b>Settings</b> app and search for <b>“CA certificate”</b> (or: Security &amp; privacy → More
            security settings → Encryption &amp; credentials → Install a certificate → <b>CA certificate</b>).
            <br /><span className="ph-muted">Samsung: Settings → Security and privacy → Other security settings → Install from device storage → CA certificate.</span></li>
          <li>Tap <b>Install anyway</b>, unlock, pick <b>SX-AI-Home-CA.crt</b> from Downloads. Then come back to Chrome.</li>
        </ol>
      )}
      {!trusted && !ANDROID && (
        <ol>
          <li><a className="ph-btn ph-btn--link" href="/api/phone/ca.crt">Get SX AI certificate</a>
            <br />Tap <b>Allow</b>. When it says “Profile Downloaded”, tap <b>Close</b>.</li>
          <li>Leave Safari. Open the iPhone <b>Settings</b> app (grey gear). At the very top, under your name, tap
            <b> Profile Downloaded</b> → <b>Install</b> (top right) → passcode → <b>Install</b> → <b>Done</b>.
            <br /><span className="ph-muted">Not there? Settings → General → VPN &amp; Device Management → SX AI Home CA → Install.</span></li>
          <li>Settings → <b>General</b> → <b>About</b> → scroll to the bottom → <b>Certificate Trust Settings</b> →
            switch on <b>SX AI Home CA</b> → <b>Continue</b>. Then come back here.</li>
        </ol>
      )}
      {secure
        ? <a className={`ph-btn ph-btn--link ph-btn--big ${trusted ? "" : "is-off"}`} href={trusted ? secure : undefined}
            aria-disabled={!trusted}>{trusted ? "Open secure SX AI" : "Open secure SX AI (after step 3)"}</a>
        : <p>The secure link is not running on the PC: restart SX AI on the PC.</p>}
      <p className="ph-muted">{ANDROID
        ? <>On the secure page, tap Chrome's ⋮ menu → <b>Add to Home screen</b> (or Install app) and remove the old SX AI icon,
          so the Home screen app can talk too.</>
        : <>On the secure page, tap Share → <b>Add to Home Screen</b> and remove the old SX AI icon,
          so the Home Screen app can talk too.</>} The certificate was made on your PC and only works for your home
        network, never for real websites. Until then you can tap the 🎤 on the keyboard to dictate.</p>
      <button className="ph-btn ph-btn--ghost" onClick={onClose}>Later</button>
    </div>
  );
}

/** When SX AI on the PC was updated, reload the phone page so it shows the new version. */
function useAutoUpdate() {
  useEffect(() => {
    const mine = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute("src");
    const check = async () => {
      if (document.visibilityState !== "visible" || !mine) return;
      try {
        const html = await (await fetch("/phone", { cache: "no-store" })).text();
        const live = html.match(/\/assets\/index-[^"']+\.js/)?.[0];
        if (live && !mine.endsWith(live)) location.reload();
      } catch { /* PC not reachable: keep the page */ }
    };
    document.addEventListener("visibilitychange", check);
    const t = setInterval(check, 60_000);
    return () => { document.removeEventListener("visibilitychange", check); clearInterval(t); };
  }, []);
}

function PhoneChat({ name, avatar, character }: { name: string; avatar: string; character: CharacterId }) {
  const [voice, setVoice] = useState(false);
  const [voiceHelp, setVoiceHelp] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cid, setCid] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(() => localStorage.getItem("sxai_phone_speak") !== "0");
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { const l = endRef.current?.parentElement; if (l) l.scrollTop = l.scrollHeight; }, [messages]);

  const toggleSpeak = () => {
    const next = !autoSpeak;
    setAutoSpeak(next);
    localStorage.setItem("sxai_phone_speak", next ? "1" : "0");
    if (next) unlockAudio(); // a tap unlocks sound on iPhone
    else stopSpeech();
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    if (autoSpeak) unlockAudio(); // this tap lets the reply be heard on iPhone
    stopSpeech();
    setInput("");
    setBusy(true);
    const rid = `r${++seq}`;
    setMessages((m) => [...m, { id: `u${seq}`, role: "user", content: text }, { id: rid, role: "assistant", content: "" }]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let full = "";
    try {
      await streamChat({ message: text, conversation_id: cid }, (ev) => {
        if (ev.type === "start") setCid(ev.conversation_id);
        else if (ev.type === "token") {
          full += ev.text;
          setMessages((m) => m.map((x) => (x.id === rid ? { ...x, content: x.content + ev.text } : x)));
        } else if (ev.type === "action") {
          if (ev.kind === "agent") setMessages((m) => m.map((x) => (x.id === rid ? { ...x, actions: [...(x.actions ?? []), ev] } : x)));
          else {
            const note = actionNote(ev);
            if (note) setMessages((m) => m.map((x) => (x.id === rid ? { ...x, content: `${x.content}\n\n${note}` } : x)));
          }
        } else if (ev.type === "error") {
          setMessages((m) => m.map((x) => (x.id === rid ? { ...x, content: x.content || `⚠ ${ev.message}` } : x)));
        }
      }, ctrl.signal);
      if (autoSpeak && full) speakText(full);
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setMessages((m) => m.map((x) => (x.id === rid ? { ...x, content: `⚠ ${(e as Error).message}` } : x)));
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => { e.preventDefault(); void send(input); };

  /** Talk to SX AI. The iPhone only allows the microphone on the secure (https) address. */
  const openVoice = () => {
    unlockAudio(); // this tap lets SX AI's voice be heard
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setVoiceHelp(true); return; }
    stopSpeech();
    setVoice(true);
  };
  const closeVoice = async (id: number | null) => {
    setVoice(false);
    if (id == null) return;
    setCid(id);
    try {
      const r = await api.conversation(id);
      setMessages(r.messages.map((m) => ({ ...m, id: `s${m.id}` })) as ChatMessage[]);
    } catch { /* the chat stays as it was */ }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(input); }
  };

  return (
    <div className="ph-chat">
      <div className="ph-chat-bar">
        <button onClick={() => { setMessages([]); setCid(null); }} disabled={busy}><MessageSquarePlus size={18} /> New</button>
        <button onClick={toggleSpeak} className={autoSpeak ? "on" : ""}>
          {autoSpeak ? <Volume2 size={18} /> : <VolumeX size={18} />} {autoSpeak ? "Reads replies aloud" : "Silent"}
        </button>
      </div>
      <div className="ph-msgs">
        {messages.length === 0 && (
          <div className="ph-hello">
            <img src={avatar} alt="" />
            <h2>Hi{name ? `, ${name}` : ""}!</h2>
            <p>Tap <b>Talk</b> and just speak in বাংলা or English. SX AI answers out loud.</p>
            <button className="ph-talk" onClick={openVoice}><Mic size={22} /> Talk to SX AI</button>
            <p className="ph-muted">Try: “আজকে বিকাল ৪টায় ভিডিও এডিট টাস্ক যোগ করো” or “আমার পিসির অবস্থা কেমন?”</p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`ph-msg ph-msg--${m.role}`}>
            {m.content
              ? (m.role === "assistant" ? <Markdown text={m.content} /> : m.content)
              : <span className="msg-typing"><i /><i /><i /></span>}
            {m.actions && <AgentCards actions={m.actions} />}
            {m.role === "assistant" && m.content && !busy && (
              <button className="ph-say" onClick={() => { unlockAudio(); speakText(m.content); }} aria-label="Read aloud"><Volume2 size={15} /></button>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {voiceHelp && <TalkSetup onClose={() => setVoiceHelp(false)} />}
      {voice && (
        <VoiceMode conversationId={cid} model={null} onClose={(id) => void closeVoice(id)}
          characterId={character} player={player} pauseMicWhileSpeaking />
      )}
      <form className="ph-compose" onSubmit={submit}>
        <button type="button" className="ph-mic" onClick={openVoice} aria-label="Talk to SX AI" disabled={busy}>
          <AudioLines size={20} />
        </button>
        <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} rows={1}
          placeholder="Message SX AI…" maxLength={8000} enterKeyHint="send" />
        {busy
          ? <button type="button" onClick={() => abortRef.current?.abort()} aria-label="Stop"><Square size={20} /></button>
          : <button type="submit" disabled={!input.trim()} aria-label="Send"><Send size={20} /></button>}
      </form>
    </div>
  );
}

function PhoneTasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const load = useCallback(async () => { try { setTasks((await api.tasks("today")).tasks); } catch { /* shown by link check */ } }, []);
  useEffect(() => { void load(); }, [load]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await api.createTask({ title: title.trim(), due_date: todayIso() });
    setTitle("");
    void load();
  };
  const toggle = async (t: Task) => { await api.updateTask(t.id, { completed: !t.completed }); void load(); };

  return (
    <div className="ph-pad">
      <h2 className="ph-h">Today's tasks</h2>
      <form className="ph-add" onSubmit={add}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task…" maxLength={200} />
        <button disabled={!title.trim()}>Add</button>
      </form>
      {tasks.length === 0 && <p className="ph-muted">No tasks for today.</p>}
      {tasks.map((t) => (
        <button key={t.id} className={`ph-task${t.completed ? " done" : ""}`} onClick={() => toggle(t)}>
          {t.completed ? <CheckCircle2 size={22} /> : <Circle size={22} />} <span>{t.title}</span>
        </button>
      ))}
    </div>
  );
}

function PhonePc() {
  const [s, setS] = useState<SystemSnapshot | null>(null);
  const [model, setModel] = useState<string>("");
  useEffect(() => {
    let live = true;
    const tick = async () => {
      try {
        const [sys, ai] = await Promise.all([api.system(), api.aiStatus()]);
        if (live) { setS(sys); setModel(ai.local.running ? ai.active_model ?? "" : ""); }
      } catch { /* ignore */ }
    };
    void tick();
    const id = setInterval(tick, 3000);
    return () => { live = false; clearInterval(id); };
  }, []);
  if (!s) return <p className="ph-muted ph-pad">Loading…</p>;
  const g = s.gpus[0];
  const rows: [string, string, number | null][] = [
    ["CPU", `${Math.round(s.cpu.percent)}%`, s.cpu.percent],
    ["RAM", `${bytes(s.memory.used_bytes)} / ${bytes(s.memory.total_bytes)}`, s.memory.percent],
    ...(g ? [["GPU", `${Math.round(g.utilization_percent)}%${g.temperature_c != null ? ` · ${g.temperature_c}°C` : ""}`, g.utilization_percent] as [string, string, number],
      ["VRAM", `${bytes(g.vram_used_bytes)} / ${bytes(g.vram_total_bytes)}`, g.vram_percent]] as [string, string, number | null][] : []),
    ["Storage", `${bytes(s.storage.used_bytes)} / ${bytes(s.storage.total_bytes)}`, s.storage.percent],
  ];
  return (
    <div className="ph-pad">
      <h2 className="ph-h">Your PC · live</h2>
      {rows.map(([label, text, pct]) => (
        <div key={label} className="ph-stat">
          <div><span>{label}</span><b>{text}</b></div>
          <i><em style={{ width: `${Math.min(100, pct ?? 0)}%` }} /></i>
        </div>
      ))}
      <p className="ph-muted">Local AI: {model ? `${model} · running` : "off"}</p>
      <p className="ph-muted">Controlling apps and files from the phone arrives with the Computer Agent.</p>
    </div>
  );
}

/** The Home Screen app has its own storage, so it pairs by typing the 6-digit code shown on the PC. */
function PairWithCode({ onPaired }: { onPaired: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await api.phoneClaim(code);
      localStorage.setItem(PHONE_TOKEN_KEY, r.token);
      onPaired();
    } catch (ex) {
      setErr(ex instanceof ApiError ? ex.message : "Can't reach your PC. Is this phone on the same Wi-Fi?");
      setCode("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="ph-pair" onSubmit={submit}>
      <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        inputMode="numeric" autoComplete="one-time-code" placeholder="000000" aria-label="6-digit code" maxLength={6} />
      <button className="ph-btn" disabled={code.length !== 6 || busy}>{busy ? "Connecting…" : "Connect"}</button>
      {err && <p className="ph-err">{err}</p>}
    </form>
  );
}