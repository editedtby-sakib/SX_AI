import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { AlertTriangle, AudioLines, Mic, MicOff, Play, Settings2, Square, Volume2, Wand2 } from "lucide-react";
import { api } from "../../services/api";
import type { AudioDevices } from "../../services/api";
import { useApp } from "../../state/AppContext";
import { Empty } from "../ui";

/*
 * Sprint 01 voice features use only what is already on this PC:
 *  - Text-to-speech: Windows voices through the browser's speech engine, filtered to LOCAL voices only
 *    (online voices are hidden so no text leaves the PC).
 *  - Microphone test: live input level from the default microphone. Nothing is recorded or saved.
 * The real SX AI voice engine (Whisper, Piper, wake word "Hey SX") arrives in Phase 6.
 */

type Tab = "tts" | "clone" | "change" | "effects";

function useLocalVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices().filter((v) => v.localService));
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);
  return voices;
}

function langGroup(lang: string): "en" | "bn" | "other" {
  const l = lang.toLowerCase();
  if (l.startsWith("en")) return "en";
  if (l.startsWith("bn")) return "bn";
  return "other";
}

function MicTest() {
  const { setVoiceState } = useApp();
  const [devices, setDevices] = useState<AudioDevices | null>(null);
  useEffect(() => { api.audio().then(setDevices).catch(() => setDevices(null)); }, []);
  const [state, setState] = useState<"idle" | "listening" | "denied" | "error">("idle");
  const [level, setLevel] = useState(0);
  const [device, setDevice] = useState<string>("");
  const stopRef = useRef<() => void>(() => {});

  const stop = useCallback(() => {
    stopRef.current();
    stopRef.current = () => {};
    setState("idle");
    setLevel(0);
    setVoiceState("idle");
  }, [setVoiceState]);

  useEffect(() => stop, [stop]);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const track = stream.getAudioTracks()[0];
      setDevice(track?.label || "Default microphone");
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      let raf = 0;
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        setLevel(Math.min(100, (peak / 128) * 140));
        raf = requestAnimationFrame(tick);
      };
      tick();
      const timer = window.setTimeout(() => stop(), 15000);
      stopRef.current = () => {
        cancelAnimationFrame(raf);
        window.clearTimeout(timer);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close();
      };
      setState("listening");
      setVoiceState("listening");
    } catch (e) {
      setState((e as DOMException).name === "NotAllowedError" ? "denied" : "error");
    }
  };

  return (
    <div className="mic-test">
      <div className="mic-row">
        {state === "listening" ? <Mic size={18} className="ok" /> : <MicOff size={18} className="muted" />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>Microphone</strong>
          <small>
            {state === "listening" ? `Listening (not recorded) · ${device}`
              : state === "denied" ? "Permission denied — allow the microphone in the browser address bar."
              : state === "error" ? "No microphone found or it is in use."
              : device ? `Last tested: ${device}` : "Test your default Windows microphone"}
          </small>
        </div>
        <button className={`btn btn--sm ${state === "listening" ? "btn--danger" : "btn--ghost"}`}
          onClick={state === "listening" ? stop : start}>
          {state === "listening" ? <><Square size={13} /> Stop</> : <><Mic size={14} /> Test</>}
        </button>
      </div>
      <div className="level" aria-label="Input level"><i style={{ width: `${level}%` }} /></div>
      {devices?.supported && devices.active_inputs === 0 && (
        <div className="mic-warn" role="alert">
          <AlertTriangle size={16} />
          <div>
            <strong>Windows cannot find any microphone.</strong>
            <span>Your headphones work, but no microphone is connected. If your headset has <b>one</b> plug, the PC's headphone jack only carries sound — use a headset splitter (Y-cable) or the front combo jack. If it has <b>two</b> plugs, put the pink one in the pink (mic) jack. A USB or Bluetooth headset also works.</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Planned({ title, text, phase }: { title: string; text: string; phase: number }) {
  return (
    <Empty icon={<Wand2 size={28} />} title={title}>
      <span style={{ maxWidth: 280, lineHeight: 1.5 }}>{text}</span>
      <span className="chip chip--idle">Arrives in Phase {phase}</span>
    </Empty>
  );
}

export function VoiceStudio({ large }: { large?: boolean }) {
  const { settings, updateSettings, toast, navigate, setVoiceState, setVoiceOpen } = useApp();
  const voices = useLocalVoices();
  const [tab, setTab] = useState<Tab>("tts");
  const [filter, setFilter] = useState<"all" | "en" | "bn" | "other">("all");
  const [speaking, setSpeaking] = useState<string | null>(null);
  const [text, setText] = useState("Hello! I am SX AI, your personal AI assistant.");
  const [rate, setRate] = useState(settings?.tts_rate ?? 1);
  const [pitch, setPitch] = useState(settings?.tts_pitch ?? 1);
  const [chosen, setChosen] = useState<string>(settings?.tts_voice ?? "");
  const supported = "speechSynthesis" in window;

  useEffect(() => {
    if (!settings) return;
    setRate(settings.tts_rate);
    setPitch(settings.tts_pitch);
    setChosen(settings.tts_voice);
  }, [settings?.tts_rate, settings?.tts_pitch, settings?.tts_voice, settings]);

  useEffect(() => () => { if (supported) window.speechSynthesis.cancel(); }, [supported]);

  const shown = useMemo(() => voices.filter((v) => filter === "all" || langGroup(v.lang) === filter), [voices, filter]);
  const activeVoice = voices.find((v) => v.voiceURI === chosen) ?? voices.find((v) => v.default) ?? voices[0];

  const speak = (voice: SpeechSynthesisVoice | undefined, sample?: string) => {
    if (!supported || !voice) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(sample ?? text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = rate;
    u.pitch = pitch;
    u.onstart = () => setVoiceState("speaking");
    u.onend = () => { setSpeaking(null); setVoiceState("idle"); };
    u.onerror = () => { setSpeaking(null); setVoiceState("idle"); };
    setSpeaking(voice.voiceURI);
    window.speechSynthesis.speak(u);
  };

  const stopSpeaking = () => {
    if (supported) window.speechSynthesis.cancel();
    setSpeaking(null);
    setVoiceState("idle");
  };

  const save = async () => {
    try {
      await updateSettings({ tts_voice: activeVoice?.voiceURI ?? "", tts_rate: rate, tts_pitch: pitch });
      toast(`Voice saved: ${activeVoice?.name ?? "default"} · speed ${rate.toFixed(1)}× · pitch ${pitch.toFixed(1)}`, "ok");
    } catch {
      /* toast shown */
    }
  };

  return (
    <section className={`card voice-studio card--glow${large ? " voice-studio--large" : ""}`} aria-label="Voice Studio">
      <div className="card-head">
        <h2 className="card-title"><AudioLines size={22} /> Voice Studio</h2>
        <span className="spacer" />
        {!large && (
          <button className="icon-btn" aria-label="Open Voice Studio" data-tip="Open Voice Studio page" onClick={() => navigate("voice")}>
            <Settings2 size={18} />
          </button>
        )}
      </div>

      <div className="tabs" role="tablist">
        {([["tts", "TTS"], ["clone", "Clone"], ["change", "Voice Change"], ["effects", "Effects"]] as [Tab, string][]).map(([id, label]) => (
          <button key={id} role="tab" className="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === "tts" && (
        <div className="vs-body">
          <div className="vs-sub">
            <span>Text-to-Speech · local Windows voices</span>
            <span className="chip chip--blue">Offline</span>
          </div>
          <div className="vs-filters">
            {([["all", "All"], ["en", "English"], ["bn", "বাংলা"], ["other", "Other"]] as const).map(([id, label]) => (
              <button key={id} className={`filter-chip${filter === id ? " is-on" : ""}`} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>

          <ul className="voice-list">
            {!supported && <li className="voice-empty">This browser has no speech engine.</li>}
            {supported && shown.length === 0 && (
              <li className="voice-empty">
                {voices.length === 0 ? "No local voices found on this PC." :
                  filter === "bn" ? "Windows has no Bengali voice, so SX AI reads Bangla with its own offline Bangla voice." :
                  "No voices in this group."}
              </li>
            )}
            {shown.map((v) => (
              <li key={v.voiceURI} className={`voice${activeVoice?.voiceURI === v.voiceURI ? " voice--on" : ""}`}
                onClick={() => setChosen(v.voiceURI)}>
                <span className="voice-avatar"><AudioLines size={16} /></span>
                <div className="voice-text">
                  <strong title={v.name}>{v.name.replace(/^Microsoft\s+/, "").replace(/\s+-\s+.*$/, "")}</strong>
                  <span>
                    <em className="tag">{v.lang}</em>
                    {v.default && <em className="tag tag--alt">Default</em>}
                  </span>
                </div>
                <span className={`wave-viz${speaking === v.voiceURI ? " is-playing" : ""}`} aria-hidden="true">
                  {Array.from({ length: 14 }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}
                </span>
                <button className="play" aria-label={`Preview ${v.name}`}
                  onClick={(e) => { e.stopPropagation(); speaking === v.voiceURI ? stopSpeaking() : speak(v, "Hello, this is how I sound."); }}>
                  {speaking === v.voiceURI ? <Square size={13} /> : <Play size={15} />}
                </button>
              </li>
            ))}
          </ul>

          {large && (
            <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000}
              aria-label="Text to speak" />
          )}

          <div className="sliders">
            <label>
              <span>Pitch</span>
              <input type="range" className="range" min={0} max={2} step={0.1} value={pitch}
                style={{ "--fill": `${(pitch / 2) * 100}%` } as CSSProperties} onChange={(e) => setPitch(Number(e.target.value))} />
              <em>{pitch.toFixed(1)}</em>
            </label>
            <label>
              <span>Speed</span>
              <input type="range" className="range" min={0.5} max={2} step={0.1} value={rate}
                style={{ "--fill": `${((rate - 0.5) / 1.5) * 100}%` } as CSSProperties} onChange={(e) => setRate(Number(e.target.value))} />
              <em>{rate.toFixed(1)}×</em>
            </label>
          </div>

          <div className="vs-actions">
            <button className="btn btn--primary btn--lg" onClick={save} disabled={!supported}>
              <Wand2 size={18} /> Apply Voice
            </button>
            <button className="icon-btn icon-btn--round vs-speak" aria-label={speaking ? "Stop speaking" : "Speak sample text"}
              data-tip={speaking ? "Stop speaking" : "Speak the sample text"} onClick={() => (speaking ? stopSpeaking() : speak(activeVoice))}
              disabled={!activeVoice}>
              {speaking ? <Square size={16} /> : <Volume2 size={19} />}
            </button>
          </div>
          <MicTest />
          <button className="btn btn--primary btn--lg vs-talk" onClick={() => setVoiceOpen(true)}>
            <Mic size={18} /> Talk to SX AI
          </button>
          <p className="vs-note">Speak Bangla or English and SX AI answers out loud. Bangla replies use SX AI's own offline Bangla voice.</p>
        </div>
      )}
      {tab === "clone" && (
        <Planned phase={6} title="Voice cloning"
          text="Only with a free, properly licensed local model — and only for your own voice or voices you have permission to use." />
      )}
      {tab === "change" && (
        <Planned phase={6} title="Voice change (real-time & file)" text="Change pitch and character of your voice locally, live or on audio files." />
      )}
      {tab === "effects" && (
        <Planned phase={6} title="Voice effects" text="Reverb, robot, radio and other effects processed on your PC." />
      )}
    </section>
  );
}
