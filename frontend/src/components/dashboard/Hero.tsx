import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AudioLines, BrainCircuit, CheckCircle2, Clapperboard, Clock3, Code2, Cpu, Database, Film, FolderKanban,
  GraduationCap, Infinity as InfinityIcon, Languages, Monitor, Palette, PenLine, Search, ShieldCheck, Users, Workflow,
} from "lucide-react";
import type { Agent } from "../../services/api";
import { useApp } from "../../state/AppContext";
import { CHARACTER_BY_ID } from "../../data/characters";
import { TalkingFace } from "../ui/TalkingFace";
import { greeting } from "../../services/format";
import { useClock } from "../../hooks/usePolling";
import { Bar, Modal } from "../ui";
import { useAgentState } from "../agent/AgentControl";

export const AGENT_ICONS: Record<string, LucideIcon> = {
  search: Search, pen: PenLine, clapperboard: Clapperboard, film: Film, workflow: Workflow, monitor: Monitor,
  palette: Palette, audio: AudioLines, languages: Languages, graduation: GraduationCap, folder: FolderKanban, code: Code2,
};

export function Welcome() {
  const { settings } = useApp();
  const now = useClock(60_000);
  const name = settings?.display_name?.trim().split(/\s+/).pop();
  return (
    <div className="welcome">
      <h1 className="display">
        {greeting(now, settings?.language ?? "en")}
        {name ? <>, <span className="grad-text">{name}!</span></> : "!"} <span className="wave">👋</span>
      </h1>
      <p>Your Personal AI Command Center</p>
    </div>
  );
}

interface BrainRow {
  label: string;
  ready: boolean;
  value: string;
  tip: string;
}

export function BrainCore() {
  const { ai, health, navigate } = useApp();
  const ollamaReady = !!ai?.local.running && (ai?.local.models.length ?? 0) > 0;
  const agent = useAgentState();
  const toolsOn = !!agent && !agent.stopped && agent.mode !== "off";
  const rows: BrainRow[] = [
    { label: "Reasoning", ready: ollamaReady, value: ollamaReady ? "Ready" : ai ? "Offline" : "…",
      tip: ollamaReady ? `Local model ${ai?.active_model} powers AI Chat, fully offline.` : "Start Ollama to enable local reasoning." },
    { label: "Planning", ready: false, value: "Phase 8", tip: "Multi-step planning by the Master Agent." },
    { label: "Memory", ready: health?.database === "ok", value: health?.database === "ok" ? "DB ready" : "…",
      tip: "Your private memory on this PC. Say “মনে রাখো …” in chat to save something." },
    { label: "Tools", ready: toolsOn, value: !agent ? "…" : agent.stopped ? "Stopped" : agent.mode === "off" ? "Off" : "Ready",
      tip: "PC Control Agent: open apps and folders, find files, open websites (with your approval)." },
    { label: "Agents", ready: false, value: "Phase 8", tip: "Specialist agents coordinated by the Master Agent." },
  ];
  return (
    <section className="card brain-core card--interactive" onClick={() => navigate("brain")} aria-label="AI Brain Core">
      <div className="card-head">
        <h2 className="card-title"><BrainCircuit size={22} /> AI Brain Core</h2>
        <span className="spacer" />
        <span className={`chip ${ollamaReady ? "chip--ok" : ai ? "chip--warn" : "chip--idle"}`}>
          <span className={`dot ${ollamaReady ? "dot--ok dot--pulse" : ai ? "dot--warn" : ""}`} />
          {ollamaReady ? "Online" : ai ? "Local AI off" : "Checking"}
        </span>
      </div>
      <ul className="brain-rows">
        {rows.map((r) => (
          <li key={r.label} data-tip={r.tip}>
            {r.ready ? <CheckCircle2 size={16} className="ok" /> : <Clock3 size={16} className="planned" />}
            <span className="brain-label">{r.label}</span>
            <Bar value={100} variant={r.ready ? undefined : "planned"} />
            <span className={`brain-value${r.ready ? " ok" : ""}`}>{r.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SystemStatus({ agentsActive }: { agentsActive: number }) {
  const { backendOnline, health, navigate } = useApp();
  const dbOk = health?.database === "ok";
  const agent = useAgentState();
  const pcOn = !!agent && !agent.stopped && agent.mode !== "off";
  const items = [
    { icon: Cpu, label: "SX AI Core", ok: backendOnline, text: backendOnline ? "Running" : "Offline" },
    { icon: Users, label: "AI Agents", ok: agentsActive > 0, text: agentsActive > 0 ? `${agentsActive} Active` : "Phase 8", planned: agentsActive === 0 },
    { icon: Database, label: "Memory DB", ok: dbOk, text: dbOk ? "Ready" : "Error" },
    { icon: Monitor, label: "PC Control", ok: pcOn, text: !agent ? "…" : agent.stopped ? "Stopped" : agent.mode === "off" ? "Off" : "Ready",
      planned: false },
  ];
  const online = items.filter((i) => i.ok).length;
  return (
    <section className="card system-status card--interactive" onClick={() => navigate("monitor")} aria-label="System Status">
      <div className="card-head">
        <h2 className="card-title"><ShieldCheck size={22} className="ok" /> System Status</h2>
      </div>
      <p className={`status-summary ${backendOnline ? "ok" : "bad"}`}>
        {backendOnline ? `Core online · ${online} of ${items.length} ready` : "Backend offline"}
      </p>
      <ul className="status-list">
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <li key={it.label}>
              <Icon size={17} />
              <span>{it.label}</span>
              <em className={it.ok ? "ok" : it.planned ? "planned" : "bad"}>
                <span className={`dot ${it.ok ? "dot--ok" : it.planned ? "" : "dot--danger"}`} /> {it.text}
              </em>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AgentCard({ agent, onOpen }: { agent: Agent; onOpen: (a: Agent) => void }) {
  const Icon = AGENT_ICONS[agent.icon] ?? Cpu;
  return (
    <button className="agent-card" onClick={() => onOpen(agent)}>
      <span className="agent-icon"><Icon size={20} /></span>
      <span className="agent-text">
        <strong>{agent.name}</strong>
        <small>{agent.tags}</small>
      </span>
      <span className="agent-phase" title={`Planned · arrives in Phase ${agent.phase}`} />
    </button>
  );
}

export function AgentDetails({ agent, onClose }: { agent: Agent | null; onClose: () => void }) {
  const { navigate } = useApp();
  const Icon = agent ? AGENT_ICONS[agent.icon] ?? Cpu : Cpu;
  return (
    <Modal open={!!agent} onClose={onClose}
      title={<span style={{ display: "flex", alignItems: "center", gap: 10 }}><Icon size={22} /> {agent?.name}</span>}
      actions={<>
        <button className="btn btn--ghost" onClick={() => { onClose(); navigate("agents"); }}>All agents</button>
        <button className="btn btn--primary" onClick={onClose}>Got it</button>
      </>}>
      {agent && (
        <div className="stack" style={{ gap: 12 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <span className="chip chip--idle">Status: planned</span>
            <span className="chip">Arrives in Phase {agent.phase}</span>
          </div>
          <p style={{ margin: 0, color: "var(--text-2)", lineHeight: 1.6 }}>{agent.description}</p>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{agent.tags}</p>
          <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
            This agent is not built yet, so SX AI does not show it as active. When it arrives it will have its own
            tools, permission limits, progress reporting and logs.
          </p>
        </div>
      )}
    </Modal>
  );
}

export function AgentOrbit({ agents }: { agents: Agent[] }) {
  const { settings, voiceState, speak, stopSpeaking, toast } = useApp();
  const [open, setOpen] = useState<Agent | null>(null);
  const character = CHARACTER_BY_ID[settings?.selected_character ?? "sx-core"];
  const left = agents.slice(0, 6);
  const right = agents.slice(6, 12);
  const displayName = character.id === "sx-core" ? "SX AI" : character.name;

  const sayHello = () => {
    if (voiceState === "speaking") return stopSpeaking();
    const who = settings?.display_name?.trim().split(/\s+/).pop();
    const ok = speak(
      `হ্যালো${who ? ` ${who}` : ""}! আমি ${displayName}, আপনার নিজের এআই সহকারী। ` +
      "আমার সাথে কথা বলতে মাইক বাটনে চাপুন।",
    );
    if (!ok) toast("No local voice is available on this PC.", "warn");
  };

  return (
    <div className="orbit">
      <div className="agent-col">{left.map((a) => <AgentCard key={a.id} agent={a} onOpen={setOpen} />)}</div>
      <div className={`avatar-stage avatar-stage--${voiceState}`}>
        <div className="avatar-rings" aria-hidden="true">
          <span className="ring-a" />
          <span className="ring-b" />
          <span className="ring-c" />
          <span className="ring-pulse" />
        </div>
        <button className="avatar-btn" onClick={sayHello}
          aria-label={voiceState === "speaking" ? "Stop speaking" : `Hear ${displayName} speak`}
          data-tip={voiceState === "speaking" ? "Click to stop" : "Click to hear my voice"}>
          <TalkingFace key={character.id} character={character} />
        </button>
        <div className="avatar-plate">
          <div className="display"><InfinityIcon size={30} strokeWidth={2.6} /> {displayName}</div>
          {voiceState === "idle" ? (
            <small>{character.id === "sx-core" ? "AI Brain • Agent Controller • Voice Companion" : `${character.role} • SX AI personality`}</small>
          ) : (
            <small className="avatar-live">
              <span className="eq" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ animationDelay: `${i * 90}ms` }} />)}</span>
              {voiceState === "speaking" ? "Speaking…" : "Listening (not recording)…"}
            </small>
          )}
        </div>
      </div>
      <div className="agent-col">{right.map((a) => <AgentCard key={a.id} agent={a} onOpen={setOpen} />)}</div>
      <AgentDetails agent={open} onClose={() => setOpen(null)} />
    </div>
  );
}
