import { useState } from "react";
import { Ban, Check, CheckCircle2, Clock, FileText, Search, XCircle } from "lucide-react";
import { api } from "../../services/api";
import type { AgentAction } from "../../services/api";

/** The PC Control Agent's actions under a reply: done ✓, refused ✗, or waiting for Approve / Deny. */
export function AgentCards({ actions }: { actions: AgentAction[] }) {
  if (!actions.length) return null;
  return <div className="agent-cards">{actions.map((a, i) => <AgentCard key={`${a.id ?? ""}${i}`} action={a} />)}</div>;
}

function AgentCard({ action }: { action: AgentAction }) {
  const [a, setA] = useState(action);
  const [busy, setBusy] = useState(false);
  const decide = async (approve: boolean) => {
    if (!a.id) return;
    setBusy(true);
    try { setA(await api.agentDecide(a.id, approve)); } catch (e) { setA({ ...a, status: "failed", detail: (e as Error).message }); }
    setBusy(false);
  };
  const open = async (id: string) => {
    try { const r = await api.agentOpenFile(id); if (r.status !== "done") setA({ ...a, detail: r.status === "pending" ? "Waiting for Approve below." : r.detail }); if (r.status === "pending") setA(r); }
    catch (e) { setA({ ...a, detail: (e as Error).message }); }
  };
  const Icon = a.status === "done" ? CheckCircle2 : a.status === "pending" ? Clock : a.status === "denied" ? Ban : XCircle;
  return (
    <div className={`agent-card agent-card--${a.status}`}>
      <div className="agent-card-row">
        <Icon size={16} />
        <span><b>{a.label}</b>{a.detail ? <small>{a.detail}</small> : null}</span>
        {a.status === "pending" && (
          <span className="agent-card-btns">
            <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => void decide(true)}><Check size={14} /> Approve</button>
            <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void decide(false)}>Deny</button>
          </span>
        )}
      </div>
      {a.results && a.results.length > 0 && (
        <ul className="agent-files">
          {a.results.map((f) => (
            <li key={f.id}>
              <button onClick={() => void open(f.id)} title={`${f.folder}\\${f.name}`}>
                <FileText size={14} /> <span>{f.name}</span> <small>{f.folder}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {a.results && a.results.length === 0 && <small className="agent-none"><Search size={12} /> Nothing found.</small>}
    </div>
  );
}
