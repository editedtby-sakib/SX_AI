import { useState } from "react";
import { Camera, ChevronsLeft, ChevronsRight } from "lucide-react";
import { PAGES } from "../data/navigation";
import { useApp } from "../state/AppContext";
import { appIconSrc } from "../data/characters";
import { Avatar, ProfilePictureModal } from "../components/settings/ProfilePicture";

export function Sidebar({ forceExpanded = false }: { forceExpanded?: boolean } = {}) {
  const { page, navigate, settings, updateSettings, backendOnline } = useApp();
  const compact = forceExpanded ? false : settings?.sidebar_collapsed ?? false;
  const name = settings?.display_name?.trim() || "";
  const [picOpen, setPicOpen] = useState(false);

  return (
    <aside className={`sidebar${compact ? " sidebar--compact" : ""}`} aria-label="Main navigation">
      <div className="brand">
        <div className="brand-logo">
          <img src={appIconSrc(settings?.app_icon)} alt="" />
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

      <div className="profile">
        <button className="avatar-pick" onClick={() => setPicOpen(true)} aria-label="Change profile picture"
          data-tip="Change profile picture">
          <Avatar settings={settings} />
          <span className="avatar-cam" aria-hidden="true"><Camera size={12} /></span>
        </button>
        {!compact && (
          <button className="profile-text" onClick={() => navigate("settings")} aria-label="Profile and settings">
            <strong>{name || "Set your name"}</strong>
            <span>{settings?.owner_title || "System Owner"}</span>
          </button>
        )}
        <span className={`dot ${backendOnline ? "dot--ok" : "dot--danger"}`}
          title={backendOnline ? "Backend online" : "Backend offline"} />
      </div>
      <ProfilePictureModal open={picOpen} onClose={() => setPicOpen(false)} />
    </aside>
  );
}
