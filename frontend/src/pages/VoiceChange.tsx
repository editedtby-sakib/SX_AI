import { useEffect, useRef, useState } from "react";
import { Download, Mic, Play, Square, Upload, Wand2 } from "lucide-react";
import { useApp } from "../state/AppContext";
import { PageHead } from "./Pages";

/* Voice Change — all in this window with the browser's audio engine. Nothing is uploaded or saved unless you
   press Save. Recording starts only when you press Record. */

interface Fx { pitch: number; robot: boolean; radio: boolean; echo: number; hall: number }
const PRESETS: { id: string; label: string; fx: Fx }[] = [
  { id: "none", label: "Original", fx: { pitch: 0, robot: false, radio: false, echo: 0, hall: 0 } },
  { id: "deep", label: "Deep voice", fx: { pitch: -5, robot: false, radio: false, echo: 0, hall: 0.15 } },
  { id: "male", label: "Lower (male-like)", fx: { pitch: -3, robot: false, radio: false, echo: 0, hall: 0 } },
  { id: "female", label: "Higher (female-like)", fx: { pitch: 4, robot: false, radio: false, echo: 0, hall: 0 } },
  { id: "chipmunk", label: "Chipmunk", fx: { pitch: 8, robot: false, radio: false, echo: 0, hall: 0 } },
  { id: "robot", label: "Robot", fx: { pitch: -2, robot: true, radio: false, echo: 0.15, hall: 0 } },
  { id: "radio", label: "Radio / phone call", fx: { pitch: 0, robot: false, radio: true, echo: 0, hall: 0 } },
  { id: "cave", label: "Echo cave", fx: { pitch: 0, robot: false, radio: false, echo: 0.45, hall: 0.4 } },
  { id: "hall", label: "Big hall", fx: { pitch: 0, robot: false, radio: false, echo: 0, hall: 0.6 } },
];

/** Changes pitch without changing speed: WSOLA time-stretch (each piece is lined up with the previous one so
 *  the waves join smoothly), then resample back to the original length. */
function pitchShift(x: Float32Array, semitones: number): Float32Array {
  if (!semitones) return x;
  const ratio = Math.pow(2, semitones / 12);
  const N = 1024, H = N / 2, tol = 360;
  const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const outLen = Math.ceil(x.length * ratio) + N;
  const y = new Float32Array(outLen), norm = new Float32Array(outLen);
  let prev = 0;
  for (let k = 0; ; k++) {
    const s = k * H, nominal = Math.round((k * H) / ratio);
    if (s + N > outLen || nominal + N > x.length) break;
    let best = nominal;
    if (k > 0 && prev + H + H <= x.length) {
      const target = prev + H; // where the previous piece would naturally continue
      let bestC = -Infinity;
      for (let d = -tol; d <= tol; d += 2) {
        const p = nominal + d;
        if (p < 0 || p + N > x.length) continue;
        let c = 0;
        for (let i = 0; i < H; i += 2) c += x[p + i] * x[target + i];
        if (c > bestC) { bestC = c; best = p; }
      }
    }
    for (let i = 0; i < N; i++) { y[s + i] += x[best + i] * win[i]; norm[s + i] += win[i]; }
    prev = best;
  }
  for (let i = 0; i < outLen; i++) if (norm[i] > 1e-3) y[i] /= norm[i];
  const out = new Float32Array(x.length);
  for (let i = 0; i < out.length; i++) {
    const t = i * ratio, j = Math.floor(t), f = t - j;
    out[i] = (y[j] ?? 0) * (1 - f) + (y[j + 1] ?? 0) * f;
  }
  return out;
}

async function render(src: AudioBuffer, fx: Fx): Promise<AudioBuffer> {
  const rate = src.sampleRate;
  const mono = new Float32Array(src.length);
  for (let c = 0; c < src.numberOfChannels; c++) src.getChannelData(c).forEach((v, i) => { mono[i] += v / src.numberOfChannels; });
  const shifted = pitchShift(mono, fx.pitch);
  const tail = Math.round(rate * (fx.echo || fx.hall ? 2.5 : 0.05));
  const ctx = new OfflineAudioContext(1, shifted.length + tail, rate);
  const buf = ctx.createBuffer(1, shifted.length, rate);
  buf.getChannelData(0).set(shifted);
  const node = ctx.createBufferSource();
  node.buffer = buf;
  let last: AudioNode = node;
  if (fx.radio) {
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 350;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3200;
    const sh = ctx.createWaveShaper(); sh.curve = new Float32Array(1024).map((_, i) => Math.tanh(((i / 1023) * 2 - 1) * 2.5));
    last.connect(hp); hp.connect(lp); lp.connect(sh); last = sh;
  }
  if (fx.robot) { // ring modulation
    const ring = ctx.createGain(); ring.gain.value = 0;
    const osc = ctx.createOscillator(); osc.frequency.value = 55; osc.connect(ring.gain); osc.start();
    last.connect(ring); last = ring;
  }
  const out = ctx.createGain(); out.gain.value = 0.9;
  last.connect(out);
  if (fx.echo > 0) {
    const d = ctx.createDelay(1); d.delayTime.value = 0.28;
    const fb = ctx.createGain(); fb.gain.value = fx.echo;
    last.connect(d); d.connect(fb); fb.connect(d); d.connect(out);
  }
  if (fx.hall > 0) {
    const len = Math.round(rate * 2.2), ir = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const conv = ctx.createConvolver(); conv.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = fx.hall * 0.6;
    last.connect(conv); conv.connect(wet); wet.connect(out);
  }
  out.connect(ctx.destination);
  node.start();
  return ctx.startRendering();
}

function toWav(b: AudioBuffer): Blob {
  const d = b.getChannelData(0), n = d.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const s = (o: number, t: string) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * 2, true);
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  const g = peak > 0.98 ? 0.98 / peak : 1;
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i] * g)) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}

export function VoiceChangePage() {
  const { toast } = useApp();
  const [src, setSrc] = useState<AudioBuffer | null>(null);
  const [name, setName] = useState("");
  const [fx, setFx] = useState<Fx>(PRESETS[1].fx);
  const [preset, setPreset] = useState("deep");
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [result, setResult] = useState<{ url: string; blob: Blob } | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const load = async (data: ArrayBuffer, label: string) => {
    try {
      const ctx = new AudioContext();
      const b = await ctx.decodeAudioData(data);
      void ctx.close();
      if (b.duration > 600) { toast("Please use audio up to 10 minutes."); return; }
      setSrc(b); setName(label); setResult(null);
    } catch { toast("SX AI can't read that audio file.", "error"); }
  };
  const record = async () => {
    if (rec) { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream), parts: Blob[] = [];
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setRec(null); void new Blob(parts).arrayBuffer().then((d) => load(d, "Your recording")); };
      r.start(); setRec(r);
    } catch { toast("The microphone is not available.", "error"); }
  };
  const apply = async () => {
    if (!src) return;
    setBusy(true);
    try {
      const out = await render(src, fx);
      const blob = toWav(out);
      setResult({ url: URL.createObjectURL(blob), blob });
      setTimeout(() => void audio.current?.play(), 50);
    } catch (e) { toast(`Could not change the voice: ${(e as Error).message}`, "error"); }
    setBusy(false);
  };
  const saveFile = () => {
    if (!result) return;
    const a = document.createElement("a");
    a.href = result.url; a.download = `${(name || "voice").replace(/\.[^.]+$/, "")} - ${preset}.wav`; a.click();
  };

  return (
    <div>
      <PageHead id="voice-change" />
      <p className="muted page-lead">Works on this PC only: nothing is uploaded, and recording happens only while the Record button is red.
        Use it for your own voice or voices you have the right to use.</p>
      <section className="card vc-src">
        <label className="btn btn--ghost"><Upload size={16} /> Choose audio file
          <input type="file" accept="audio/*,video/mp4" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.arrayBuffer().then((d) => load(d, f.name)); }} /></label>
        <button className={`btn ${rec ? "btn--danger" : "btn--ghost"}`} onClick={() => void record()}>{rec ? <><Square size={15} /> Stop recording</> : <><Mic size={16} /> Record</>}</button>
        <span className="muted">{src ? `${name} · ${src.duration.toFixed(1)} s` : "No audio yet"}</span>
      </section>
      <section className="card">
        <div className="card-head"><h2 className="card-title"><Wand2 size={20} /> Effect</h2></div>
        <div className="chips" style={{ marginBottom: 14 }}>
          {PRESETS.map((p) => <button key={p.id} className={`chip-btn ${preset === p.id ? "on" : ""}`} onClick={() => { setPreset(p.id); setFx(p.fx); }}>{p.label}</button>)}
        </div>
        <div className="vc-sliders">
          <label>Pitch <b>{fx.pitch > 0 ? `+${fx.pitch}` : fx.pitch}</b><input type="range" min={-12} max={12} value={fx.pitch} onChange={(e) => setFx({ ...fx, pitch: Number(e.target.value) })} /></label>
          <label>Echo <b>{Math.round(fx.echo * 100)}%</b><input type="range" min={0} max={0.7} step={0.05} value={fx.echo} onChange={(e) => setFx({ ...fx, echo: Number(e.target.value) })} /></label>
          <label>Hall <b>{Math.round(fx.hall * 100)}%</b><input type="range" min={0} max={1} step={0.05} value={fx.hall} onChange={(e) => setFx({ ...fx, hall: Number(e.target.value) })} /></label>
          <label className="vc-check"><input type="checkbox" checked={fx.robot} onChange={(e) => setFx({ ...fx, robot: e.target.checked })} /> Robot</label>
          <label className="vc-check"><input type="checkbox" checked={fx.radio} onChange={(e) => setFx({ ...fx, radio: e.target.checked })} /> Radio</label>
        </div>
        <div className="row-btns" style={{ marginTop: 14 }}>
          <button className="btn btn--primary" disabled={!src || busy} onClick={() => void apply()}><Play size={16} /> {busy ? "Working…" : "Apply & play"}</button>
          {result && <button className="btn btn--ghost" onClick={saveFile}><Download size={16} /> Save WAV</button>}
        </div>
        {result && <audio ref={audio} src={result.url} controls className="vc-audio" />}
      </section>
    </div>
  );
}
