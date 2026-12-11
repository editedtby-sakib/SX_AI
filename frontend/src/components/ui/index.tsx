import { useEffect } from "react";
import type { CSSProperties, ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useApp } from "../../state/AppContext";

export function Modal({ open, onClose, title, children, actions, wide }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" style={wide ? { width: "min(760px, 100%)" } : undefined}>
        <div style={{ display: "flex", alignItems: "start", gap: 12 }}>
          <h2 style={{ flex: 1 }}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  const icon = { ok: CheckCircle2, info: Info, warn: AlertTriangle, error: XCircle };
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => {
        const Icon = icon[t.kind];
        return (
          <div key={t.id} className={`toast toast--${t.kind}`}>
            <Icon size={18} />
            <p>{t.text}</p>
            <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => dismissToast(t.id)}
              aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button className="toggle" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />
  );
}

export function Ring({ value, label, c1, c2, size = 78, display }: {
  value: number | null;
  label: string;
  c1?: string;
  c2?: string;
  size?: number;
  display?: string;
}) {
  const style = { "--val": value ?? 0, "--size": `${size}px`, ...(c1 ? { "--c1": c1 } : {}), ...(c2 ? { "--c2": c2 } : {}) } as CSSProperties;
  return (
    <div className="ring-wrap" style={{ "--size": `${size}px` } as CSSProperties}>
      <div className="ring" style={style} role="meter" aria-valuenow={value ?? undefined} aria-valuemin={0}
        aria-valuemax={100} aria-label={label} />
      <div className="ring-value" style={{ width: size }}>{display ?? (value == null ? "—" : `${Math.round(value)}%`)}</div>
      <div className="ring-label">{label}</div>
    </div>
  );
}

export function PhaseChip({ phase }: { phase: number }) {
  return <span className="chip chip--idle">Phase {phase}</span>;
}

export function Bar({ value, variant }: { value: number; variant?: "cyan" | "planned" }) {
  return (
    <div className={`bar${variant ? ` bar--${variant}` : ""}`}>
      <i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <strong>{title}</strong>
      {children}
    </div>
  );
}
