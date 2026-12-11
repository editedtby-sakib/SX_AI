import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Bell, Cloud, Cpu, Maximize2, Minimize2, Monitor, RotateCw, Search } from "lucide-react";
import { useApp } from "../state/AppContext";
import { isFullscreen, toggleFullscreen } from "../services/desktop";
import { EmergencyStop } from "../components/agent/AgentControl";

export function TopBar() {
  const { ai, backendOnline, setPaletteOpen, refreshAi, bumpData, toast } = useApp();
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    void isFullscreen().then(setFullscreen);
    // F11 = full screen, in the desktop app and in the browser.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F11") { e.preventDefault(); void toggleFullscreen().then(setFullscreen); }
    };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("fullscreenchange", onFs); window.removeEventListener("keydown", onKey); };
  }, []);

  const local = ai?.local;
  const localState = !ai ? "checking" : local?.running ? (local.models.length ? "ok" : "warn") : "danger";
  const localLabel = !ai ? "Checking…" : local?.running ? (local.models.length ? "Local AI" : "No models") : "Local AI off";
  const localTip = !ai ? "Checking Ollama…"
    : local?.running ? `Ollama ${local.version} • ${local.models.length} model(s) • default: ${ai.active_model ?? "none"}`
    : local?.error ?? "Ollama not reachable";

  return (
    <header className="topbar">
      <div className="topbar-nav">
        <button className="icon-btn" onClick={() => history.back()} aria-label="Back" data-tip="Back" data-tip-pos="bottom">
          <ArrowLeft size={18} />
        </button>
        <button className="icon-btn" onClick={() => history.forward()} aria-label="Forward" data-tip="Forward" data-tip-pos="bottom">
          <ArrowRight size={18} />
        </button>
        <button className="icon-btn" aria-label="Refresh status" data-tip="Refresh status" data-tip-pos="bottom"
          onClick={() => { refreshAi(); bumpData(); toast("Status refreshed.", "ok"); }}>
          <RotateCw size={17} />
        </button>
      </div>

      <button className="search-trigger" onClick={() => setPaletteOpen(true)}>
        <Search size={17} />
        <span>Search pages, tasks and commands…</span>
        <kbd>Ctrl + K</kbd>
      </button>

      <div className="status-pills">
        <span className={`pill pill--${localState === "checking" ? "idle" : localState}`} data-tip={localTip} data-tip-pos="bottom">
          <span className={`dot ${localState === "ok" ? "dot--ok dot--pulse" : localState === "warn" ? "dot--warn" : localState === "danger" ? "dot--danger" : ""}`} />
          <Cpu size={15} /> {localLabel}
        </span>
        <span className="pill pill--idle" data-tip="Cloud AI is optional and off. SX AI works without any API key." data-tip-pos="bottom">
          <Cloud size={15} /> Cloud AI · Off
        </span>
        <span className={`pill ${backendOnline ? "pill--cyan" : "pill--danger"}`} data-tip-pos="bottom"
          data-tip={backendOnline ? "The SX AI backend on this PC is running." : "Cannot reach the SX AI backend."}>
          <Monitor size={15} /> {backendOnline ? "PC Connected" : "PC Offline"}
        </span>
      </div>

      <div className="topbar-actions">
        <EmergencyStop />
        <NotificationBell />
        <button className="icon-btn" aria-label={fullscreen ? "Exit full screen" : "Full screen"}
          data-tip={fullscreen ? "Exit full screen (F11)" : "Full screen (F11)"} data-tip-pos="bottom"
          onClick={() => { void toggleFullscreen().then(setFullscreen); }}>
          {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
      </div>
    </header>
  );
}

function NotificationBell() {
  const { notifications, markAllRead, clearNotifications } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div className="notif" ref={ref}>
      <button className="icon-btn" aria-label={`Notifications (${unread} unread)`} onClick={() => { setOpen(!open); if (!open) markAllRead(); }}>
        <Bell size={19} />
        {unread > 0 && <span className="notif-badge">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="notif-panel card">
          <div className="card-head">
            <h3 className="card-title" style={{ fontSize: 15 }}>Notifications</h3>
            <span className="spacer" />
            {notifications.length > 0 && <button className="btn btn--ghost btn--sm" onClick={clearNotifications}>Clear</button>}
          </div>
          {notifications.length === 0 ? (
            <p className="muted" style={{ margin: "8px 0 4px", fontSize: 13 }}>No notifications yet.</p>
          ) : (
            <ul className="notif-list">
              {notifications.map((n) => (
                <li key={n.id}>
                  <span className={`dot dot--${n.kind === "ok" ? "ok" : n.kind === "error" ? "danger" : n.kind === "warn" ? "warn" : "ok"}`} />
                  <div>
                    <p>{n.text}</p>
                    <time>{n.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
