import { ChevronsLeft, ChevronsRight, Infinity as InfinityIcon } from "lucide-react";
import { PAGES } from "../data/navigation";
import { useApp } from "../state/AppContext";
import { initials } from "../services/format";

export function Sidebar() {
  const { page, navigate, settings, updateSettings, backendOnline } = useApp();
  const compact = settings?.sidebar_collapsed ?? false;
  const name = settings?.display_name?.trim() || "";

  return (
    <aside className={`sidebar${compact ? " sidebar--compact" : ""}`} aria-label="Main navigation">
      <div className="brand">
        <div className="brand-logo">
          <InfinityIcon size={26} strokeWidth={2.4} />
        </div>
        {!compact && (
          <div className="brand-text">
            <strong className="display">SX AI</strong>
            <span>Personal AI Assistant</span>
          </div>
        )}
      </div>

      <nav className="nav">
        {PAGES.map((p) => {
          const Icon = p.icon;
          const active = page === p.id;
          return (
            <button key={p.id} className={`nav-item${active ? " nav-item--active" : ""}`}
              onClick={() => navigate(p.id)} aria-current={active ? "page" : undefined}
              data-tip={compact ? p.label : undefined}>
              <Icon size={20} />
              {!compact && <span className="nav-label">{p.label}</span>}
              {!compact && !p.ready && <span className="nav-phase" title={`Arrives in Phase ${p.phase}`}>P{p.phase}</span>}
            </button>
          );
        })}
      </nav>

      <button className="collapse-btn" onClick={() => updateSettings({ sidebar_collapsed: !compact })}
        aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}>
        {compact ? <ChevronsRight size={18} /> : <><ChevronsLeft size={18} /> <span>Collapse</span></>}
      </button>

      <button className="profile" onClick={() => navigate("settings")} aria-label="Profile and settings">
        <div className="avatar">{initials(name)}</div>
        {!compact && (
          <div className="profile-text">
            <strong>{name || "Set your name"}</strong>
            <span>{settings?.owner_title || "System Owner"}</span>
          </div>
        )}
        <span className={`dot ${backendOnline ? "dot--ok" : "dot--danger"}`}
          title={backendOnline ? "Backend online" : "Backend offline"} />
      </button>
    </aside>
  );
}
