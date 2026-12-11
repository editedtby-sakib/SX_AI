import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Calendar, CheckCircle2, Clock3, Cpu, Flag, HardDrive, ListTodo, Network, Plus, Server, Trash2 } from "lucide-react";
import { api, voiceStatus } from "../services/api";
import type { VoiceStatus } from "../services/api";
import type { Agent, Priority, Task } from "../services/api";
import { bytes, clockTime, duration, pct, rate, todayIso } from "../services/format";
import { usePolling } from "../hooks/usePolling";
import { useApp } from "../state/AppContext";
import { PAGE_BY_ID, PAGES } from "../data/navigation";
import type { PageId } from "../data/navigation";
import { AGENT_ICONS, AgentDetails } from "../components/dashboard/Hero";
import { Bar, Empty, Modal, Ring } from "../components/ui";
import { VoiceStudio } from "../components/voice/VoiceStudio";
import { PcAgentPanel, useAgentState } from "../components/agent/AgentControl";

export function PageHead({ id, children }: { id: PageId; children?: React.ReactNode }) {
  const p = PAGE_BY_ID[id];
  const Icon = p.icon;
  return (
    <div className="page-head">
      <div className="page-icon"><Icon size={28} /></div>
      <div style={{ flex: 1 }}>
        <h1>{p.label}</h1>
        <p>{p.summary}</p>
      </div>
      {children}
    </div>
  );
}

/* ---------------- Coming soon (honest phase page) ---------------- */

export function ComingSoon({ id }: { id: PageId }) {
  const { navigate } = useApp();
  const p = PAGE_BY_ID[id];
  const ready = PAGES.filter((x) => x.ready && x.id !== "dashboard");
  return (
    <div>
      <PageHead id={id}><span className="chip chip--idle" style={{ height: 28, fontSize: 13 }}>Coming in Phase {p.phase}</span></PageHead>
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h2 className="card-title"><Clock3 size={20} /> What this page will do</h2></div>
          <ul className="plan-list">
            {p.planned?.map((x) => <li key={x}><ArrowRight size={14} /> {x}</li>)}
          </ul>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.6, marginBottom: 0 }}>
            SX AI is built phase by phase and tested before features are shown as working. Nothing on this page
            pretends to work yet.
          </p>
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title"><CheckCircle2 size={20} className="ok" /> Works today</h2></div>
          <div className="ready-links">
            {ready.map((r) => {
              const Icon = r.icon;
              return (
                <button key={r.id} className="card card--interactive ready-link" onClick={() => navigate(r.id)}>
                  <Icon size={20} />
                  <div><strong>{r.label}</strong><small>{r.summary}</small></div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ---------------- Task manager ---------------- */

type Filter = "all" | "today" | "upcoming" | "done";

export function TaskManager() {
  const { settings, toast, dataVersion, bumpData } = useApp();
  const { data, refresh } = usePolling(() => api.tasks("all"), 0);
  const [filter, setFilter] = useState<Filter>("all");
  const [form, setForm] = useState({ title: "", due_date: todayIso(), due_time: "", priority: "normal" as Priority });
  const [confirm, setConfirm] = useState<Task | null>(null);

  useEffect(() => { refresh(); }, [dataVersion, refresh]);

  const today = todayIso();
  const tasks = useMemo(() => (data?.tasks ?? []).filter((t) => {
    if (filter === "done") return t.completed;
    if (filter === "today") return !t.completed && (t.due_date === today || !t.due_date);
    if (filter === "upcoming") return !t.completed && !!t.due_date && t.due_date > today;
    return true;
  }), [data, filter, today]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.createTask({ ...form, title: form.title.trim(), due_date: form.due_date || null, due_time: form.due_time || null });
      setForm({ ...form, title: "", due_time: "" });
      toast("Task added.", "ok");
      bumpData();
    } catch (err) {
      toast(`Could not add task: ${(err as Error).message}`, "error");
    }
  };

  const update = async (t: Task, changes: Partial<Task>) => {
    try { await api.updateTask(t.id, changes); bumpData(); }
    catch (e) { toast((e as Error).message, "error"); }
  };

  const remove = async () => {
    if (!confirm) return;
    try { await api.deleteTask(confirm.id); toast("Task deleted.", "ok"); bumpData(); }
    catch (e) { toast((e as Error).message, "error"); }
    setConfirm(null);
  };

  return (
    <div>
      <PageHead id="tasks" />
      <form className="card task-form" onSubmit={add}>
        <input className="input" placeholder="What needs to be done?" value={form.title} maxLength={200}
          onChange={(e) => setForm({ ...form, title: e.target.value })} aria-label="Task title" />
        <input className="input" type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })}
          aria-label="Due date" style={{ colorScheme: "dark" }} />
        <input className="input" type="time" value={form.due_time} onChange={(e) => setForm({ ...form, due_time: e.target.value })}
          aria-label="Time" style={{ colorScheme: "dark" }} />
        <select className="select" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
          aria-label="Priority">
          <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
        </select>
        <button className="btn btn--primary" disabled={!form.title.trim()}><Plus size={16} /> Add task</button>
      </form>

      <div className="tabs" style={{ maxWidth: 480, margin: "16px 0" }} role="tablist">
        {(["all", "today", "upcoming", "done"] as Filter[]).map((f) => (
          <button key={f} className="tab" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>
            {f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      <section className="card">
        {tasks.length === 0 ? (
          <Empty icon={<ListTodo size={30} />} title="No tasks here">Add a task above.</Empty>
        ) : (
          <table className="table">
            <thead><tr><th style={{ width: 36 }} /><th>Task</th><th>Date</th><th>Time</th><th>Priority</th><th /></tr></thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id} className={t.completed ? "row-done" : undefined}>
                  <td><button className="check" role="checkbox" aria-checked={t.completed} aria-label="Done"
                    onClick={() => update(t, { completed: !t.completed })} /></td>
                  <td style={{ color: "var(--text-1)" }}>{t.title}</td>
                  <td>{t.due_date ? (t.due_date === today ? "Today" : t.due_date) : "—"}</td>
                  <td>{clockTime(t.due_time, settings?.time_format ?? "12h") || "—"}</td>
                  <td>
                    <button className={`chip ${t.priority === "high" ? "chip--danger" : t.priority === "low" ? "chip--idle" : ""}`}
                      onClick={() => update(t, { priority: t.priority === "high" ? "low" : t.priority === "low" ? "normal" : "high" })}
                      title="Click to change priority">
                      {t.priority === "high" && <Flag size={11} />} {t.priority}
                    </button>
                  </td>
                  <td className="num">
                    <button className="icon-btn" aria-label={`Delete ${t.title}`} onClick={() => setConfirm(t)}><Trash2 size={16} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Delete this task?"
        actions={<>
          <button className="btn btn--ghost" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="btn btn--danger" onClick={remove}><Trash2 size={15} /> Delete</button>
        </>}>
        <p style={{ color: "var(--text-2)" }}>“{confirm?.title}” will be removed permanently.</p>
      </Modal>
    </div>
  );
}

/* ---------------- System monitor ---------------- */

export function SystemMonitor() {
  const { ai, health, backendOnline } = useApp();
  const { data: s } = usePolling(api.system, 2000);
  const { data: procs } = usePolling(() => api.processes(12), 5000);
  const gpu = s?.gpus[0];

  const agent = useAgentState();
  const [voice, setVoice] = useState<VoiceStatus | null>(null);
  useEffect(() => { voiceStatus().then(setVoice).catch(() => setVoice(null)); }, []);
  const services: { name: string; ok: boolean; text: string; planned?: boolean }[] = [
    { name: "SX AI backend", ok: backendOnline, text: backendOnline ? `Running · up ${duration(health?.uptime_seconds ?? 0)}` : "Offline" },
    { name: "Database (SQLite)", ok: health?.database === "ok", text: health?.database === "ok" ? "Healthy" : "Unknown" },
    { name: "Local AI (Ollama)", ok: !!ai?.local.running, text: ai?.local.running ? `v${ai.local.version} · ${ai.local.models.length} models · ${ai.local.loaded_models.length} loaded` : "Not running" },
    { name: "Voice engine", ok: !!voice?.stt_ready, text: !voice ? "…" : voice.stt_ready
      ? `Speech ${voice.stt_model ?? ""}${voice.stt_device ? ` on ${voice.stt_device.toUpperCase()}` : ""} · Bangla voice ${voice.tts_bn_ready ? "ready" : "off"}` : "Speech model not installed" },
    { name: "PC Control Agent", ok: !!agent && !agent.stopped && agent.mode !== "off",
      text: !agent ? "…" : agent.stopped ? "Stopped (Emergency Stop)" : agent.mode === "off" ? "Off" : `Ready · mode ${agent.mode}` },
  ];

  return (
    <div>
      <PageHead id="monitor"><span className="chip chip--ok"><span className="dot dot--ok dot--pulse" /> Live · every 2 s</span></PageHead>
      <div className="grid-4">
        <section className="card monitor-tile">
          <Ring value={s?.cpu.percent ?? null} label="CPU" size={96} c1="#3b82f6" c2="#60a5fa" />
          <div><strong>{s?.cpu.name ?? "—"}</strong><small>{s ? `${s.cpu.cores} cores · ${s.cpu.threads} threads${s.cpu.frequency_mhz ? ` · ${s.cpu.frequency_mhz} MHz` : ""}` : ""}</small></div>
        </section>
        <section className="card monitor-tile">
          <Ring value={s?.memory.percent ?? null} label="RAM" size={96} c1="#a855f7" c2="#e879f9" />
          <div><strong>{s ? `${bytes(s.memory.used_bytes)} / ${bytes(s.memory.total_bytes)}` : "—"}</strong><small>{s ? `${bytes(s.memory.available_bytes)} available` : ""}</small></div>
        </section>
        <section className="card monitor-tile">
          <Ring value={gpu?.utilization_percent ?? null} label="GPU" size={96} c1="#22c55e" c2="#22d3ee" display={s && !gpu ? "N/A" : undefined} />
          <div><strong>{gpu?.name ?? (s ? "No NVIDIA GPU detected" : "—")}</strong><small>{gpu?.temperature_c != null ? `${gpu.temperature_c} °C` : ""}</small></div>
        </section>
        <section className="card monitor-tile">
          <Ring value={gpu?.vram_percent ?? null} label="VRAM" size={96} c1="#f472b6" c2="#a855f7" display={s && !gpu ? "N/A" : undefined} />
          <div><strong>{gpu ? `${bytes(gpu.vram_used_bytes)} / ${bytes(gpu.vram_total_bytes, 0)}` : "—"}</strong><small>Video memory used</small></div>
        </section>
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <section className="card">
          <div className="card-head"><h2 className="card-title"><HardDrive size={20} /> Storage</h2><span className="spacer" />
            <span className="muted" style={{ fontSize: 13 }}>{s ? `${bytes(s.storage.used_bytes, 0)} used of ${bytes(s.storage.total_bytes, 2)}` : ""}</span></div>
          <div className="stack" style={{ gap: 10 }}>
            {s?.storage.drives.map((d) => (
              <div key={d.mount} className="drive">
                <span className="drive-name">{d.mount.replace("\\", "")}</span>
                <Bar value={d.percent} variant={d.percent > 90 ? undefined : "cyan"} />
                <span className="drive-free">{bytes(d.free_bytes, 0)} free / {bytes(d.total_bytes, 0)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title"><Server size={20} /> Services</h2></div>
          <ul className="status-list">
            {services.map((sv) => (
              <li key={sv.name}>
                <span className={`dot ${sv.ok ? "dot--ok" : sv.planned ? "" : "dot--danger"}`} />
                <span>{sv.name}</span>
                <em className={sv.ok ? "ok" : sv.planned ? "planned" : "bad"}>{sv.text}</em>
              </li>
            ))}
          </ul>
          <div className="card-head" style={{ marginTop: 18 }}><h2 className="card-title"><Network size={20} /> Network</h2></div>
          <div className="res-row"><span>Status</span><strong>{s ? (s.network.connected ? `Connected · ${s.network.active_adapters.length} adapter(s)` : "No active adapter") : "—"}</strong></div>
          <div className="res-row"><span>Download</span><strong>{rate(s?.network.download_bytes_per_sec)}</strong></div>
          <div className="res-row"><span>Upload</span><strong>{rate(s?.network.upload_bytes_per_sec)}</strong></div>
          <div className="res-row"><span>PC uptime</span><strong>{s ? duration(s.uptime_seconds) : "—"}</strong></div>
          {s?.battery && <div className="res-row"><span>Battery</span><strong>{pct(s.battery.percent)}{s.battery.plugged_in ? " · plugged in" : ""}</strong></div>}
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-head"><h2 className="card-title"><Cpu size={20} /> Top processes by memory</h2>
          <span className="spacer" /><span className="muted" style={{ fontSize: 12 }}>Read-only · SX AI never stops or closes programs</span></div>
        <table className="table">
          <thead><tr><th>Process</th><th className="num">PID</th><th className="num">Memory</th></tr></thead>
          <tbody>
            {procs?.processes.map((p) => (
              <tr key={p.pid}><td style={{ color: "var(--text-1)" }}>{p.name}</td><td className="num">{p.pid}</td><td className="num">{bytes(p.memory_bytes)}</td></tr>
            ))}
          </tbody>
        </table>
        {s && <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>{s.os}</p>}
      </section>
    </div>
  );
}

/* ---------------- AI Brain ---------------- */

export function BrainPage() {
  const { ai, refreshAi, settings, updateSettings, toast } = useApp();
  const VRAM = 12 * 1024 ** 3;
  const models = ai?.local.models ?? [];
  const setDefault = async (name: string) => {
    try { await updateSettings({ preferred_model: name }); await refreshAi(); toast(`Default model: ${name}`, "ok"); } catch { /* shown */ }
  };
  return (
    <div>
      <PageHead id="brain"><button className="btn btn--ghost" onClick={() => refreshAi()}>Refresh</button></PageHead>
      <div className="grid-3">
        <section className="card">
          <div className="card-head"><h2 className="card-title"><Cpu size={20} /> Local AI runtime</h2></div>
          <div className="res-row"><span>Runtime</span><strong>Ollama</strong></div>
          <div className="res-row"><span>Status</span><strong className={ai?.local.running ? "ok" : "bad"}>{ai ? (ai.local.running ? "Running" : "Not running") : "Checking…"}</strong></div>
          <div className="res-row"><span>Version</span><strong>{ai?.local.version ?? "—"}</strong></div>
          <div className="res-row"><span>Address</span><strong>{ai?.local.url ?? "—"}</strong></div>
          <div className="res-row"><span>Loaded now</span><strong>{ai?.local.loaded_models.map((m) => m.name).join(", ") || "None"}</strong></div>
          {ai?.local.error && <p className="bad" style={{ fontSize: 13 }}>{ai.local.error}</p>}
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title"><CheckCircle2 size={20} /> Default model</h2></div>
          <p style={{ fontSize: 22, margin: "4px 0 8px", fontWeight: 700 }} className="display">{ai?.active_model ?? "None installed"}</p>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>
            Used for AI Chat. Chosen automatically as the largest model that
            fits in your 12 GB of VRAM, unless you pick one below.
          </p>
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title">☁️ Cloud AI</h2><span className="spacer" /><span className="chip chip--idle">Off</span></div>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>{ai?.cloud.note}</p>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>SX AI never switches to a paid provider by itself and never needs an API key to start.</p>
        </section>
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-head"><h2 className="card-title">Installed models</h2><span className="spacer" />
          <span className="muted" style={{ fontSize: 12 }}>Downloading new models will be added later — always with your approval first.</span></div>
        {models.length === 0 ? (
          <Empty icon={<Cpu size={28} />} title="No local models found">Start Ollama, or install a model with Ollama.</Empty>
        ) : (
          <table className="table">
            <thead><tr><th>Model</th><th>Family</th><th>Parameters</th><th>Quantization</th><th className="num">Size</th><th>Fits 12 GB VRAM?</th><th /></tr></thead>
            <tbody>
              {models.map((m) => {
                const fits = (m.size_bytes ?? 0) < VRAM * 0.92;
                const isDefault = ai?.active_model === m.name;
                return (
                  <tr key={m.name}>
                    <td style={{ color: "var(--text-1)", fontWeight: 600 }}>{m.name}</td>
                    <td>{m.family ?? "—"}</td><td>{m.parameter_size ?? "—"}</td><td>{m.quantization ?? "—"}</td>
                    <td className="num">{bytes(m.size_bytes)}</td>
                    <td>{fits ? <span className="chip chip--ok">Yes — fast</span> : <span className="chip chip--warn">No — uses RAM, slower</span>}</td>
                    <td className="num">{isDefault ? <span className="chip">Default</span> :
                      <button className="btn btn--ghost btn--sm" onClick={() => setDefault(m.name)}>Make default</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {settings?.preferred_model && (
          <button className="link-btn" onClick={() => setDefault("")}>Reset to automatic choice</button>
        )}
      </section>
    </div>
  );
}

/* ---------------- Agents ---------------- */

export function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [open, setOpen] = useState<Agent | null>(null);
  useEffect(() => { api.agents().then((r) => setAgents(r.agents)).catch(() => setAgents([])); }, []);
  const sorted = [...agents].sort((a, b) => a.phase - b.phase);
  return (
    <div>
      <PageHead id="agents"><span className="chip chip--idle" style={{ height: 28 }}>
        {agents.filter((a) => a.status === "active").length} active · {agents.filter((a) => a.status !== "active").length} planned</span></PageHead>
      <p className="muted" style={{ marginTop: -8, maxWidth: 760, lineHeight: 1.6 }}>
        The PC Control Agent works now. A Master Agent (Phase 8) will later split bigger requests into steps for the
        other specialists. Each one has its own tools and permission limits, and only an agent that really works is
        shown as active.
      </p>
      <PcAgentPanel />
      <div className="grid-3">
        {sorted.map((a) => {
          const Icon = AGENT_ICONS[a.icon] ?? Cpu;
          return (
            <button key={a.id} className="card card--interactive agent-big" onClick={() => setOpen(a)}>
              <span className="agent-icon" style={{ width: 44, height: 44 }}><Icon size={22} /></span>
              <div>
                <strong>{a.name}</strong>
                <small>{a.tags}</small>
                <p>{a.description}</p>
              </div>
              {a.status === "active"
                ? <span className="chip chip--ok">Active</span>
                : <span className="chip chip--idle">Phase {a.phase}</span>}
            </button>
          );
        })}
      </div>
      <AgentDetails agent={open} onClose={() => setOpen(null)} />
    </div>
  );
}

/* ---------------- Voice page ---------------- */

export function VoicePage() {
  return (
    <div>
      <PageHead id="voice" />
      <div className="grid-2" style={{ alignItems: "start" }}>
        <VoiceStudio large />
        <section className="card">
          <div className="card-head"><h2 className="card-title"><Calendar size={20} /> Voice roadmap (Phase 6)</h2></div>
          <ul className="plan-list">
            <li><ArrowRight size={14} /> Wake word “Hey SX” running locally — microphone audio never uploaded</li>
            <li><ArrowRight size={14} /> Speech-to-text with faster-whisper: Bengali, English and mixed speech</li>
            <li><ArrowRight size={14} /> Editable transcript when recognition is uncertain</li>
            <li><ArrowRight size={14} /> Natural local voices (Piper) — Bengali voice quality will be tested honestly</li>
            <li><ArrowRight size={14} /> Continuous conversation, interrupt, mute and push-to-talk</li>
            <li><ArrowRight size={14} /> Raw recordings are not saved by default</li>
          </ul>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>
            Today: the TTS tab uses voices already installed in Windows (local voices only — online voices are hidden
            so no text leaves your PC). The microphone test shows the live input level and records nothing.
          </p>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>
            Tip: Windows can add more voices in Settings → Time &amp; language → Speech.
          </p>
        </section>
      </div>
    </div>
  );
}
