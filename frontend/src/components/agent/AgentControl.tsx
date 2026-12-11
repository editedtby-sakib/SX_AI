import { useCallback, useEffect, useState } from "react";
import { OctagonX, Play, ShieldCheck } from "lucide-react";
import { api } from "../../services/api";
import type { AgentStatus } from "../../services/api";
import { AgentCards } from "./AgentCards";

const MODES: { id: AgentStatus["mode"]; label: string; note: string }[] = [
  { id: "normal", label: "Normal", note: "Opens apps and folders and searches files at once; websites and files ask you first." },
  { id: "ask", label: "Ask me every time", note: "Every action waits for your Approve." },
  { id: "off", label: "Off", note: "SX AI only talks; it does nothing on the PC." },
];

/** Agents page: the PC Control Agent's switch, Emergency Stop, waiting requests and its recent actions. */
export function PcAgentPanel() {
  const [st, setSt] = useState<AgentStatus | null>(null);
  const load = useCallback(() => { api.agentStatus().then(setSt).catch(() => setSt(null)); }, []);
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);
  if (!st) return null;
  return (
    <section className="card pc-agent">
      <header>
        <ShieldCheck size={20} />
        <div>
          <strong>PC Control Agent — {st.stopped ? "STOPPED" : st.mode === "off" ? "off" : "working"}</strong>
          <small>Ask in chat or by voice (PC or phone): “Premiere Pro খোলো”, “Downloads ফোল্ডার খোলো”,
            “thumbnail ফাইল খুঁজে দাও”, “open YouTube”. It can't delete, install or run other programs.</small>
        </div>
        {st.stopped
          ? <button className="btn btn--primary" onClick={() => void api.agentResume().then(setSt)}><Play size={16} /> Resume</button>
          : <button className="btn btn--danger" onClick={() => void api.agentStop().then(setSt)}><OctagonX size={16} /> Emergency Stop</button>}
      </header>
      <div className="pc-agent-modes" role="radiogroup" aria-label="PC Control Agent mode">
        {MODES.map((m) => (
          <button key={m.id} role="radio" aria-checked={st.mode === m.id} className={st.mode === m.id ? "on" : ""}
            onClick={() => void api.agentMode(m.id).then(setSt)}>
            <b>{m.label}</b><small>{m.note}</small>
          </button>
        ))}
      </div>
      {st.pending.length > 0 && (
        <>
          <h4>Waiting for you</h4>
          <AgentCards key={st.pending.map((p) => p.id).join()} actions={st.pending.map((p) => ({ kind: "agent", tool: p.tool, id: p.id, status: "pending", label: p.label }))} />
        </>
      )}
      <h4>Recent actions</h4>
      {st.recent.length === 0 ? <p className="muted">Nothing yet.</p> : (
        <ul className="pc-agent-log">
          {st.recent.map((r, i) => (
            <li key={i} className={`r-${r.result}`}>
              <time>{new Date(`${r.ts.replace(" ", "T")}Z`).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
              <span>{r.action.replace("agent.", "").replace(/_/g, " ")}{r.target ? `: ${r.target}` : ""}</span>
              <small>{r.result}{r.details ? ` — ${r.details}` : ""}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The PC Control Agent's live state for status widgets (null while loading or unreachable). */
export function useAgentState(): AgentStatus | null {
  const [st, setSt] = useState<AgentStatus | null>(null);
  useEffect(() => {
    const load = () => api.agentStatus().then(setSt).catch(() => setSt(null));
    void load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, []);
  return st;
}

/** Top bar: one red button that stops every PC action at once (Resume on the Agents page or here). */
export function EmergencyStop() {
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    const load = () => api.agentStatus().then((s) => setStopped(s.stopped)).catch(() => undefined);
    void load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  return stopped
    ? <button className="estop estop--on" data-tip="PC actions are stopped. Click to resume." data-tip-pos="bottom"
        onClick={() => void api.agentResume().then((s) => setStopped(s.stopped))}><Play size={15} /> Resume</button>
    : <button className="estop" data-tip="Emergency Stop: block every PC action now" data-tip-pos="bottom"
        onClick={() => void api.agentStop().then((s) => setStopped(s.stopped))}><OctagonX size={15} /> Stop</button>;
}
