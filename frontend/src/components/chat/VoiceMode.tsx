import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, X } from "lucide-react";
import { actionNote, api, ApiError, ON_PHONE, speakBangla, streamChat, transcribe, voiceStatus } from "../../services/api";
import { TalkSetup } from "../phone/TalkSetup";
import type { AgentAction } from "../../services/api";
import { AgentCards } from "../agent/AgentCards";
import type { CharacterId, VoiceStatus } from "../../services/api";
import { useOptionalApp } from "../../state/AppContext";
import type { PageId } from "../../data/navigation";
import { CHARACTER_BY_ID } from "../../data/characters";
import { TalkingFace } from "../ui/TalkingFace";

/*
 * Hands-free voice conversation, like ChatGPT voice mode:
 *   listen → (you stop talking) → understand → think → speak the reply → listen again.
 * Everything runs on this PC. Audio stays in memory and is sent only to SX AI's own local server.
 */

type Phase = "starting" | "listening" | "hearing" | "understanding" | "thinking" | "speaking" | "paused" | "error";
type Lang = "auto" | "bn" | "en";

const LABEL: Record<Phase, string> = {
  starting: "Starting microphone…",
  listening: "Listening… just talk (or tap the face, talk, tap again)",
  hearing: "Hearing you… (tap the face when you finish)",
  understanding: "Understanding…",
  thinking: "Thinking…",
  speaking: "Speaking — tap the circle to interrupt",
  paused: "Paused — tap the mic to continue",
  error: "",
};

const RATE = 16000;
const SILENCE_MS = 1000; // this much quiet after speech = you finished (short pauses between sentences are fine)
const MIN_SPEECH_MS = 350;
const MAX_SPEECH_MS = 30000;
const PREROLL_MS = 300;

function toWav(chunks: Float32Array[], inRate: number): Blob {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const all = new Float32Array(total);
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  const ratio = inRate / RATE;
  const n = Math.floor(total / ratio);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (p: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    // average the source samples that fall into this output sample (simple low-pass + resample)
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b && j < total; j++) s += all[j];
    const x = Math.max(-1, Math.min(1, s / (b - a)));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

const hasBangla = (t: string) => /[ঀ-৿]/.test(t);

export function VoiceMode({ conversationId, model, onClose, characterId, player, pauseMicWhileSpeaking }: {
  conversationId: number | null;
  model: string | null;
  onClose: (conversationId: number | null) => void;
  /** On the phone (no PC app state): which character's face to show. */
  characterId?: CharacterId;
  /** On iPhone: the sound player a tap has already unlocked. */
  player?: HTMLAudioElement | null;
  /** On iPhone an open microphone makes replies play quietly through the earpiece, so close it while speaking. */
  pauseMicWhileSpeaking?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>("starting");
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState("");
  const [did, setDid] = useState("");
  const [acts, setActs] = useState<AgentAction[]>([]);
  const [lang, setLang] = useState<Lang>("auto");
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const app = useOptionalApp();
  const character = CHARACTER_BY_ID[characterId ?? app?.settings?.selected_character ?? "sx-core"];

  const phaseRef = useRef<Phase>("starting");
  const convRef = useRef<number | null>(conversationId);
  const langRef = useRef<Lang>("auto");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const closedRef = useRef(false);
  /** Tap-to-talk: recording was started by a tap and ends with the next tap (for quiet microphones). */
  const manualRef = useRef(false);
  const finishRef = useRef(false);
  const micRef = useRef<{ stop: () => void } | null>(null);
  const startMicRef = useRef<() => Promise<boolean>>(async () => false);

  const go = useCallback((p: Phase) => { phaseRef.current = p; setPhase(p); }, []);
  useEffect(() => { langRef.current = lang; }, [lang]);

  const stopVoice = useCallback(() => {
    window.speechSynthesis?.cancel();
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
  }, []);

  /** Speaks one piece of the reply; resolves when finished or interrupted. A Bangla piece's sound may already
   *  have been made (`ready`) while the previous sentence was playing. */
  const say = useCallback(async (text: string, ready?: Promise<Blob | null>) => {
    if (!text.trim() || closedRef.current) return;
    if (hasBangla(text)) {
      const blob = await (ready ?? speakBangla(text));
      if (!blob || closedRef.current || phaseRef.current !== "speaking") return;
      const url = URL.createObjectURL(blob);
      const a = player ?? new Audio();
      a.src = url;
      audioRef.current = a;
      await new Promise<void>((done) => {
        a.onended = a.onerror = a.onpause = () => done();
        void a.play().catch(() => done());
      });
      a.onended = a.onerror = a.onpause = null;
      URL.revokeObjectURL(url);
    } else if ("speechSynthesis" in window) {
      await new Promise<void>((done) => {
        const u = new SpeechSynthesisUtterance(text.replace(/[*_`#>]/g, ""));
        const v = window.speechSynthesis.getVoices().find((x) => x.localService && x.lang.startsWith("en"));
        if (v) u.voice = v;
        u.lang = v?.lang ?? "en-US";
        u.onend = u.onerror = () => done();
        window.speechSynthesis.speak(u);
      });
    }
  }, [player]);

  /** One turn: recognised speech → reply → speak → back to listening. */
  const handleUtterance = useCallback(async (wav: Blob) => {
    go("understanding");
    try {
      const l = langRef.current;
      const t = await transcribe(wav, l === "auto" ? undefined : l);
      if (closedRef.current) return;
      const said = t.text.trim();
      if (said.length < 2) { go("listening"); return; } // just noise
      setHeard(said);
      setReply("");
      setDid("");
      setActs([]);
      go("thinking");
      let full = "";
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      // Speak sentence by sentence while the AI is still writing: the first words are heard ~1 s sooner.
      const parts: { text: string; ready: Promise<Blob | null> }[] = [];
      let spoken = 0; // characters of `full` already queued
      let writing = true;
      let wake: (() => void) | null = null;
      const queue = (final: boolean) => {
        for (;;) {
          const rest = full.slice(spoken);
          const m = /^[\s\S]*?[।.!?\n](?=\s|$)/.exec(rest);
          const cut = m && (m[0].trim().length >= 12 || final) ? m[0].length : final ? rest.length : 0;
          if (!cut) break;
          const piece = rest.slice(0, cut).trim();
          spoken += cut;
          if (piece) parts.push({ text: piece, ready: hasBangla(piece) ? speakBangla(piece).catch(() => null) : Promise.resolve(null) });
          if (final && spoken >= full.length) break;
        }
        wake?.();
      };
      const speaker = (async () => {
        for (let i = 0; ; i++) {
          while (i >= parts.length) {
            if (!writing) return;
            await new Promise<void>((r) => { wake = r; });
            wake = null;
          }
          if (i === 0) {
            if (closedRef.current || phaseRef.current !== "thinking") return;
            go("speaking");
            if (pauseMicWhileSpeaking) { micRef.current?.stop(); micRef.current = null; }
          }
          if (closedRef.current || phaseRef.current !== "speaking") { ctrl.abort(); return; }
          await say(parts[i].text, parts[i].ready);
        }
      })();
      await streamChat({ message: said, conversation_id: convRef.current, model, voice: true }, (ev) => {
        if (ev.type === "start") convRef.current = ev.conversation_id;
        else if (ev.type === "token") { full += ev.text; setReply(full); queue(false); }
        else if (ev.type === "action" && ev.kind === "agent") setActs((a) => [...a, ev]);
        else if (ev.type === "action") {
          const note = actionNote(ev);
          if (note) setDid((d) => `${d ? `${d} · ` : ""}${note}`);
          if (ev.kind === "navigate") { const page = ev.page as PageId; setTimeout(() => app?.navigate(page), 2500); }
          app?.bumpData();
        }
        else if (ev.type === "error") throw new ApiError(500, ev.message);
      }, ctrl.signal).finally(() => { writing = false; queue(true); });
      abortRef.current = null;
      await speaker;
      if (closedRef.current) return;
      if (parts.length === 0) { // nothing to say (only an action)
        if (phaseRef.current !== "thinking") return;
        go("speaking");
      }
      if ((phaseRef.current as Phase) !== "speaking") return;
      if (pauseMicWhileSpeaking && !(await startMicRef.current())) return;
      go("listening");
    } catch (e) {
      if (closedRef.current || (e as Error).name === "AbortError") return;
      setError(e instanceof ApiError ? e.message : "Something went wrong. Tap the mic to try again.");
      go("paused");
    }
  }, [go, model, say, pauseMicWhileSpeaking, app]);

  // The microphone effect must run once per open voice mode. If it depended on handleUtterance, every app
  // update (PC status refresh, a new task…) would restart it and cancel the answer SX AI is thinking of.
  const handleRef = useRef(handleUtterance);
  handleRef.current = handleUtterance;

  // Microphone + "is the user talking?" detector. Can be stopped and started again (iPhone, while speaking).
  useEffect(() => {
    closedRef.current = false;
    void voiceStatus().then(setStatus).catch(() => undefined);
    // Wake the AI model now, while the user is still talking, so the first answer is not 10 s late.
    void api.warmVoice().catch(() => undefined); // the fast voice model

    const startMic = async (): Promise<boolean> => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        });
        if (closedRef.current) { stream.getTracks().forEach((t) => t.stop()); return false; }
        const ctx = new AudioContext();
        void ctx.resume();
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        micRef.current = {
          stop: () => {
            proc.disconnect();
            stream.getTracks().forEach((t) => t.stop());
            void ctx.close();
          },
        };
        const frameMs = (4096 / ctx.sampleRate) * 1000;
        let floor = 0.01;
        let pre: Float32Array[] = [];
        let rec: Float32Array[] = [];
        let speechMs = 0, quietMs = 0, lastLevel = 0;
        proc.onaudioprocess = (ev) => {
          const x = new Float32Array(ev.inputBuffer.getChannelData(0));
          let sum = 0;
          for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
          const rms = Math.sqrt(sum / x.length);
          const now = performance.now();
          if (now - lastLevel > 60) { setLevel(Math.min(1, rms * 12)); lastLevel = now; }
          const p = phaseRef.current;
          if (p !== "listening" && p !== "hearing") { pre = []; return; } // not listening while SX AI talks
          const threshold = Math.max(0.006, floor * 2.5); // works with quiet microphones too
          if (p === "listening") {
            if (rms < threshold) floor = floor * 0.95 + rms * 0.05; // learn the room's background noise
            pre.push(x);
            while (pre.length * frameMs > PREROLL_MS) pre.shift();
            if (rms > threshold || manualRef.current) { rec = [...pre]; speechMs = frameMs; quietMs = 0; go("hearing"); }
            return;
          }
          rec.push(x);
          if (rms > threshold) { speechMs += frameMs; quietMs = 0; } else quietMs += frameMs;
          const tapped = finishRef.current;
          if (tapped || (!manualRef.current && quietMs >= SILENCE_MS) || speechMs + quietMs >= MAX_SPEECH_MS) {
            const chunks = rec;
            rec = []; pre = [];
            finishRef.current = manualRef.current = false;
            if (!tapped && speechMs < MIN_SPEECH_MS) { go("listening"); return; } // a cough or click
            void handleRef.current(toWav(chunks, ctx.sampleRate));
          }
        };
        src.connect(proc);
        proc.connect(ctx.destination);
        return true;
      } catch (e) {
        const name = (e as Error).name;
        setError(name === "NotFoundError" || name === "OverconstrainedError"
          ? "No microphone found. Plug the microphone into the pink jack on the back of the PC, then open voice mode again."
          : name === "NotAllowedError"
            ? "Microphone permission was blocked. Allow the microphone for SX AI, then open voice mode again."
            : !window.isSecureContext || !navigator.mediaDevices
              ? "This connection is not secure, so the microphone is blocked. Use the secure (https) link from the PC."
              : `Microphone could not start (${name}).`);
        go("error");
        return false;
      }
    };
    startMicRef.current = startMic;
    void startMic().then((ok) => { if (ok) go("listening"); });

    return () => {
      closedRef.current = true;
      abortRef.current?.abort();
      micRef.current?.stop();
      micRef.current = null;
      window.speechSynthesis?.cancel();
      audioRef.current?.pause();
    };
  }, [go]);
  const close = useCallback(() => onClose(convRef.current), [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const tapOrb = () => {
    if (phase === "listening") { manualRef.current = true; return; } // start talking now
    if (phase === "hearing") { finishRef.current = true; return; } // done talking: send it
    if (phase === "speaking" || phase === "thinking") {
      abortRef.current?.abort();
      stopVoice();
      go("listening");
    }
  };
  const toggleMute = () => {
    if (phase === "error") return;
    if (phase === "paused") { setError(""); go("listening"); }
    else { abortRef.current?.abort(); stopVoice(); go("paused"); }
  };

  const scale = phase === "hearing" || phase === "listening" ? 1 + level * 0.35 : 1;
  const bnWeak = status && status.stt_ready && !status.bangla_stt_tuned;

  // On the phone over plain http the browser blocks the microphone: show the one-time setup instead of a dead end.
  if (ON_PHONE && !window.isSecureContext) {
    return <div className="voice-mode" role="dialog" aria-label="Voice setup"><TalkSetup onClose={() => onClose(convRef.current)} /></div>;
  }
  return (
    <div className="voice-mode" role="dialog" aria-label="Voice conversation">
      <div className="voice-top">
        <div className="voice-lang" role="group" aria-label="Language you speak">
          {(["auto", "bn", "en"] as Lang[]).map((l) => (
            <button key={l} className={lang === l ? "on" : ""} onClick={() => setLang(l)}>
              {l === "auto" ? "Auto" : l === "bn" ? "বাংলা" : "English"}
            </button>
          ))}
        </div>
        <span className="voice-private">🔒 Offline · nothing is recorded or uploaded</span>
      </div>

      <button className={`voice-orb voice-orb--${phase}`} style={{ transform: `scale(${scale})` }} onClick={tapOrb}
        aria-label={phase === "speaking" ? "Interrupt" : phase === "hearing" ? "Send what I said" : "Tap to talk"}>
        <span className={`voice-face avatar-stage${phase === "speaking" ? " avatar-stage--speaking" : ""}`}>
          <TalkingFace character={character} aspect={1} />
        </span>
      </button>

      <div className="voice-level" aria-label="Microphone level"><i style={{ width: `${Math.round(level * 100)}%` }} /></div>
      <p className="voice-phase" aria-live="polite">{phase === "error" || (phase === "paused" && error) ? error : LABEL[phase]}</p>

      <div className="voice-transcript">
        {heard && <p className="voice-you"><b>You:</b> {heard}</p>}
        {did && <p className="voice-did">{did}</p>}
        {acts.length > 0 && <AgentCards actions={acts} />}
        {reply && <p className="voice-ai"><b>{character.id === "sx-core" ? "SX AI" : character.name}:</b> {reply}</p>}
        {bnWeak && lang !== "en" && (
          <p className="voice-note">Tip: English is understood well. Bangla understanding needs the Bangla speech model (see Settings → Voice).</p>
        )}
      </div>

      <div className="voice-controls">
        <button className={`voice-btn ${phase === "paused" ? "is-off" : ""}`} onClick={toggleMute} disabled={phase === "error"}
          aria-label={phase === "paused" ? "Resume listening" : "Pause listening"}>
          {phase === "paused" ? <MicOff size={24} /> : <Mic size={24} />}
        </button>
        <button className="voice-btn voice-btn--end" onClick={close} aria-label="End voice mode"><X size={26} /></button>
      </div>
    </div>
  );
}
