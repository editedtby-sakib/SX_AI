import { useEffect, useState } from "react";
import {
  Bell, Brain, Cloud, Cpu, Database, FileText, Globe, Info, KeyRound, Languages, Lock, Mic, Monitor, Network,
  Palette, RefreshCw, Save, Settings as SettingsIcon, Shield, Smartphone, Workflow, AudioLines,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api, ON_PHONE, voiceStatus } from "../services/api";
import type { AuditEntry, UserSettings, VoiceStatus } from "../services/api";
import { useApp } from "../state/AppContext";
import { Toggle } from "../components/ui";
import { PageHead } from "./Pages";
import { PhoneAccess } from "../components/settings/PhoneAccess";
import { ProfilePictureModal } from "../components/settings/ProfilePicture";
import { APP_ICONS, appIconSrc } from "../data/characters";
import { setAppIcon } from "../services/desktop";

type Cat = { id: string; label: string; icon: LucideIcon; phase?: number; note?: string };

const CATS: Cat[] = [
  { id: "general", label: "General", icon: SettingsIcon },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "language", label: "Language", icon: Languages },
  { id: "providers", label: "AI Providers", icon: Brain },
  { id: "local", label: "Local Models", icon: Cpu },
  { id: "cloud", label: "Cloud Models", icon: Cloud, phase: 12, note: "Optional cloud providers (Claude, OpenAI) — off by default and never required." },
  { id: "voice", label: "Voice", icon: AudioLines },
  { id: "mic", label: "Microphone", icon: Mic },
  { id: "wake", label: "Wake Word", icon: KeyRound, phase: 6, note: "“Hey SX” wake word, sensitivity and on/off control." },
  { id: "permissions", label: "Computer Permissions", icon: Shield, phase: 5, note: "Permission levels 1–4, confirmations, Emergency Stop All." },
  { id: "memory", label: "Memory", icon: Database, phase: 4, note: "What SX AI may remember, export and import." },
  { id: "privacy", label: "Privacy", icon: Lock },
  { id: "automation", label: "Automation", icon: Workflow, phase: 9, note: "Scheduler and workflow permissions." },
  { id: "phone", label: "Phone Access", icon: Smartphone },
  { id: "network", label: "Network", icon: Network },
  { id: "backup", label: "Backup", icon: RefreshCw, phase: 4, note: "One-click backup and validated restore of your data folder." },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "logs", label: "Logs", icon: FileText },
  { id: "about", label: "About", icon: Info },
];

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="set-row">
      <div><strong>{title}</strong>{hint && <small>{hint}</small>}</div>
      <div className="set-control">{children}</div>
    </div>
  );
}

export function SettingsPage() {
  const { settings, updateSettings, toast, navigate, ai, bumpData } = useApp();
  const [cat, setCat] = useState("general");
  const [draft, setDraft] = useState<Partial<UserSettings>>({});
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [picOpen, setPicOpen] = useState(false);

  useEffect(() => { if (settings) setDraft({ display_name: settings.display_name, owner_title: settings.owner_title, weather_city: settings.weather_city }); }, [settings]);
  const [voice, setVoice] = useState<VoiceStatus | null>(null);
  useEffect(() => { if (cat === "voice") voiceStatus().then(setVoice).catch(() => setVoice(null)); }, [cat]);
  useEffect(() => { if (cat === "logs") api.audit(100).then((r) => setAudit(r.entries)).catch(() => setAudit([])); }, [cat]);

  if (!settings) return <div><PageHead id="settings" /><div className="skeleton" style={{ height: 200 }} /></div>;

  const set = async (changes: Partial<UserSettings>, msg = "Saved.") => {
    try { await updateSettings(changes); toast(msg, "ok"); } catch { /* toast shown */ }
  };
  const current = CATS.find((c) => c.id === cat)!;

  return (
    <div>
      <PageHead id="settings" />
      <ProfilePictureModal open={picOpen} onClose={() => setPicOpen(false)} />
      <div className="settings">
        <nav className="card settings-nav" aria-label="Settings categories">
          {CATS.map((c) => {
            const Icon = c.icon;
            return (
              <button key={c.id} className={`nav-item${cat === c.id ? " nav-item--active" : ""}`} onClick={() => setCat(c.id)}>
                <Icon size={18} /><span className="nav-label">{c.label}</span>
                {c.phase && <span className="nav-phase">P{c.phase}</span>}
              </button>
            );
          })}
        </nav>

        <section className="card settings-body">
          <div className="card-head"><h2 className="card-title"><current.icon size={20} /> {current.label}</h2></div>

          {current.phase && (
            <div className="phase-box">
              <span className="chip chip--idle">Arrives in Phase {current.phase}</span>
              <p>{current.note}</p>
            </div>
          )}

          {cat === "general" && (
            <>
              <Row title="Your name" hint="Shown in the greeting and profile. Stored only on this PC.">
                <form className="inline-form" onSubmit={(e) => { e.preventDefault(); set({ display_name: draft.display_name?.trim() ?? "", owner_title: draft.owner_title?.trim() || "System Owner" }); }}>
                  <input className="input" value={draft.display_name ?? ""} maxLength={60} placeholder="e.g. Najmus Sakib"
                    onChange={(e) => setDraft({ ...draft, display_name: e.target.value })} aria-label="Your name" />
                  <input className="input" value={draft.owner_title ?? ""} maxLength={60} placeholder="System Owner"
                    onChange={(e) => setDraft({ ...draft, owner_title: e.target.value })} aria-label="Title" />
                  <button className="btn btn--primary"><Save size={15} /> Save</button>
                </form>
              </Row>
              <Row title="Time format">
                <select className="select" value={settings.time_format} onChange={(e) => set({ time_format: e.target.value as "12h" | "24h" })}>
                  <option value="12h">12-hour (02:30 PM)</option><option value="24h">24-hour (14:30)</option>
                </select>
              </Row>
              <Row title="Weather on dashboard" hint="Off by default. When on, only your city name is sent to the free Open-Meteo service (no account, no key).">
                <Toggle label="Weather" checked={settings.weather_enabled}
                  onChange={(v) => set({ weather_enabled: v }, v ? "Weather turned on." : "Weather turned off.").then(bumpData)} />
              </Row>
              <Row title="City for weather">
                <form className="inline-form" onSubmit={(e) => { e.preventDefault(); set({ weather_city: draft.weather_city?.trim() ?? "" }, "City saved.").then(bumpData); }}>
                  <input className="input" value={draft.weather_city ?? ""} maxLength={80} placeholder="e.g. Dhaka"
                    onChange={(e) => setDraft({ ...draft, weather_city: e.target.value })} aria-label="City" />
                  <button className="btn btn--ghost">Save</button>
                </form>
              </Row>
            </>
          )}

          {cat === "appearance" && (
            <>
              <Row title="App icon" hint="The icon on the window, taskbar, desktop shortcut and the logo at the top left.">
                <div className="icon-grid" role="radiogroup" aria-label="App icon">
                  {APP_ICONS.map((ic) => (
                    <button key={ic.id} className={`icon-opt${settings.app_icon === ic.id ? " is-on" : ""}`}
                      role="radio" aria-checked={settings.app_icon === ic.id} aria-label={ic.name} data-tip={ic.name}
                      onClick={async () => { await set({ app_icon: ic.id }); void setAppIcon(ic.id); }}>
                      <img src={appIconSrc(ic.id)} alt="" />
                    </button>
                  ))}
                </div>
              </Row>
              <Row title="Profile picture" hint="Your picture next to your name. You can also click the picture in the sidebar.">
                <button className="btn btn--ghost btn--sm" onClick={() => setPicOpen(true)}>Change picture</button>
              </Row>
              <Row title="Animations" hint="Glow, rotating rings and transitions. Turn off for a calmer, lighter interface.">
                <Toggle label="Animations" checked={settings.animations_enabled} onChange={(v) => set({ animations_enabled: v })} />
              </Row>
              <Row title="Compact sidebar" hint="Show icons only.">
                <Toggle label="Compact sidebar" checked={settings.sidebar_collapsed} onChange={(v) => set({ sidebar_collapsed: v })} />
              </Row>
              <Row title="Interface size" hint="Auto makes everything bigger on large monitors so it fills the screen.">
                <select className="select" value={String(settings.ui_scale)} onChange={(e) => set({ ui_scale: Number(e.target.value) })}>
                  <option value="0">Auto (fit my monitor)</option>
                  {[1, 1.25, 1.5, 1.75].map((v) => <option key={v} value={String(v)}>{Math.round(v * 100)}%</option>)}
                </select>
              </Row>
              <Row title="Full screen" hint="Hide the title bar and taskbar. Press F11 again to leave.">
                <span className="chip">F11</span>
              </Row>
              <Row title="Theme" hint="SX AI Midnight Neon (default). More themes later."><span className="chip">Midnight Neon</span></Row>
            </>
          )}

          {cat === "language" && (
            <Row title="Greeting language" hint="The full Bengali interface comes later. AI Chat already understands Bengali and English.">
              <select className="select" value={settings.language} onChange={(e) => set({ language: e.target.value as "en" | "bn" })}>
                <option value="en">English</option><option value="bn">বাংলা (Bengali)</option>
              </select>
            </Row>
          )}

          {cat === "providers" && (
            <>
              <Row title="Local AI (Ollama)" hint={ai?.local.running ? `Running · ${ai.local.models.length} model(s)` : "Not running"}>
                <span className={`chip ${ai?.local.running ? "chip--ok" : "chip--warn"}`}>{ai?.local.running ? "Connected" : "Offline"}</span>
              </Row>
              <Row title="Cloud AI" hint="Optional and off. SX AI works without any API key or subscription."><span className="chip chip--idle">Off</span></Row>
              <Row title="Model router" hint="Always local today. A paid provider is never used without your explicit choice."><span className="chip chip--ok">Local only</span></Row>
            </>
          )}

          {cat === "local" && (
            <Row title="Installed models and default model" hint={`Default: ${ai?.active_model ?? "none"}`}>
              <button className="btn btn--ghost" onClick={() => navigate("brain")}>Open AI Brain</button>
            </Row>
          )}

          {cat === "voice" && (
            <>
              <Row title="Voice, speed and pitch" hint={`Voice: ${settings.tts_voice ? settings.tts_voice.replace(/^Microsoft\s+/, "") : "Windows default"} · speed ${settings.tts_rate.toFixed(1)}× · pitch ${settings.tts_pitch.toFixed(1)}`}>
                <button className="btn btn--ghost" onClick={() => navigate("voice")}>Open Voice Studio</button>
              </Row>
              <Row title="Voice mode (talk to SX AI)" hint="AI Chat → the sound-wave button. Talk, SX AI answers out loud, then listens again. Runs fully offline; audio is never saved.">
                <button className="btn btn--primary" onClick={() => navigate("chat")}>Open AI Chat</button>
              </Row>
              <Row title="Understanding speech" hint={voice?.stt_ready ? (voice.bangla_stt_tuned ? "Bangla-tuned Whisper model: Bangla and English." : "Whisper small: English is understood well; Bangla needs the Bangla speech model.") : "Speech-to-text model not installed (models\\whisper)."}>
                <span className={`chip ${voice?.stt_ready ? "chip--ok" : "chip--warn"}`}>{voice?.stt_ready ? `Ready · ${voice.stt_model}` : "Not installed"}</span>
              </Row>
              <Row title="Bangla voice" hint="Meta MMS Bangla voice, on this PC. Free for personal use (CC BY-NC 4.0). English replies use the Windows voice above.">
                <span className={`chip ${voice?.tts_bn_ready ? "chip--ok" : "chip--warn"}`}>{voice?.tts_bn_ready ? "Ready" : "Not installed"}</span>
              </Row>
            </>
          )}

          {cat === "mic" && (
            <Row title="Microphone test" hint="Uses your default Windows microphone. Nothing is recorded. If no microphone is found, plug it into the pink jack on the back of the PC.">
              <button className="btn btn--ghost" onClick={() => navigate("voice")}>Test in Voice Studio</button>
            </Row>
          )}

          {cat === "privacy" && (
            <div className="privacy">
              <p><strong>Stored on this PC only:</strong> settings, tasks, chats and the action log, in <code>data\database\sx_ai.db</code>. Nothing is uploaded.</p>
              <p><strong>Network:</strong> SX AI listens only on 127.0.0.1 — other devices cannot connect — unless you turn on Phone Access; then only your paired phone on your home Wi-Fi can use chat, tasks and status. Requests from other websites are blocked.</p>
              <p><strong>Internet use today:</strong> none, unless you turn on weather (sends only your city name to Open-Meteo).</p>
              <p><strong>Microphone:</strong> used only while you press “Test”; audio is never recorded or saved.</p>
              <p><strong>Text-to-speech:</strong> only local Windows voices are listed, so spoken text stays on your PC.</p>
              <p><strong>Cloud AI:</strong> off. No API keys are stored.</p>
            </div>
          )}

          {cat === "phone" && (ON_PHONE
            ? <p className="muted">Phone Access can only be changed in SX AI on the PC, so a lost phone can never unlock itself.</p>
            : <PhoneAccess />)}

          {cat === "network" && (
            <>
              <Row title="Listening address" hint="127.0.0.1 = only this PC. With Phone Access on, your home Wi-Fi too (paired phone only)."><code>127.0.0.1:3000</code></Row>
              <Row title="Phone on home Wi-Fi" hint="Pair your phone with a QR code."><button className="btn btn--ghost" onClick={() => setCat("phone")}>Phone Access</button></Row>
              <Row title="Access from outside home" hint="Secure remote access through a private VPN, with authentication."><span className="chip chip--idle">Later</span></Row>
            </>
          )}

          {cat === "notifications" && (
            <Row title="App notifications" hint="Status changes such as Ollama starting or stopping.">
              <Toggle label="Notifications" checked={settings.notifications_enabled} onChange={(v) => set({ notifications_enabled: v })} />
            </Row>
          )}

          {cat === "logs" && (
            <>
              <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Every change SX AI makes is recorded here (audit log). Technical logs are in <code>data\logs\sx_ai.log</code>.</p>
              <table className="table">
                <thead><tr><th>Time (UTC)</th><th>Who</th><th>Action</th><th>Target</th><th>Result</th></tr></thead>
                <tbody>
                  {audit.map((a) => (
                    <tr key={a.id}><td>{a.ts}</td><td>{a.actor}</td><td style={{ color: "var(--text-1)" }}>{a.action}</td><td>{a.target}</td><td>{a.result}</td></tr>
                  ))}
                  {audit.length === 0 && <tr><td colSpan={5} className="muted">No actions recorded yet.</td></tr>}
                </tbody>
              </table>
            </>
          )}

          {cat === "about" && (
            <div className="privacy">
              <p><strong>SX AI</strong> — Personal AI Assistant · version 0.4.0</p>
              <p>Free-first and local-first. Owned by you; independent of any AI subscription.</p>
              <p>Built with FastAPI, React, Vite, SQLite, psutil, nvidia-ml-py, lucide icons and open fonts (Inter, Exo 2, Noto Sans Bengali). Local AI by Ollama.</p>
              <p className="muted"><Globe size={13} /> Separate from SX Studio (the Premiere Pro extension).</p>
              <p className="muted"><Monitor size={13} /> Running at {window.location.origin}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
