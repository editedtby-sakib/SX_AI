import { useEffect, useState } from "react";
import { Menu, Smartphone, X } from "lucide-react";
import { AppProvider, useApp } from "./state/AppContext";
import { Sidebar } from "./layouts/Sidebar";
import { TopBar } from "./layouts/TopBar";
import { CommandPalette } from "./layouts/CommandPalette";
import { Toasts } from "./components/ui";
import { Dashboard } from "./pages/Dashboard";
import { VoiceChangePage } from "./pages/VoiceChange";
import { AgentsPage, BrainPage, ComingSoon, SystemMonitor, TaskManager, VoicePage } from "./pages/Pages";
import { ComputerPage, CreativePage, FilesPage, LearningPage, MemoryPage, ProjectsPage, ToolsPage, VideoPage, AutomationPage, ResearchPage } from "./pages/Features";
import { SettingsPage } from "./pages/Settings";
import { ChatPage } from "./pages/Chat";
import { VoiceMode } from "./components/chat/VoiceMode";

function CurrentPage() {
  const { page } = useApp();
  switch (page) {
    case "dashboard": return <Dashboard />;
    case "chat": return <ChatPage />;
    case "tasks": return <TaskManager />;
    case "monitor": return <SystemMonitor />;
    case "brain": return <BrainPage />;
    case "agents": return <AgentsPage />;
    case "voice": return <VoicePage />;
    case "settings": return <SettingsPage />;
    case "memory": return <MemoryPage />;
    case "automation": return <AutomationPage />;
    case "research": return <ResearchPage />;
    case "voice-change": return <VoiceChangePage />;
    case "computer": return <ComputerPage />;
    case "projects": return <ProjectsPage />;
    case "files": return <FilesPage />;
    case "creative": return <CreativePage />;
    case "video": return <VideoPage />;
    case "learning": return <LearningPage />;
    case "tools": return <ToolsPage />;
    default: return <ComingSoon id={page} />;
  }
}

/** On the phone the whole SX AI runs with the sidebar as a slide-in menu. */
export interface PhoneShell { onExit: () => void }

function Shell({ phone }: { phone?: PhoneShell }) {
  const { settings, page, voiceOpen, setVoiceOpen, bumpData } = useApp();
  const [menu, setMenu] = useState(false);
  useEffect(() => { setMenu(false); }, [page]);
  const cls = phone ? `app app--phone${menu ? " app--menu" : ""}` : `app${settings?.sidebar_collapsed ? " app--compact" : ""}`;
  return (
    <div className={cls}>
      {phone && (
        <div className="phone-bar">
          <button onClick={() => setMenu(!menu)} aria-label={menu ? "Close menu" : "Open menu"}>
            {menu ? <X size={22} /> : <Menu size={22} />}
          </button>
          <strong>SX AI</strong>
          <button onClick={phone.onExit} aria-label="Back to the phone app"><Smartphone size={20} /></button>
        </div>
      )}
      {phone && menu && <div className="phone-scrim" onClick={() => setMenu(false)} />}
      <Sidebar forceExpanded={!!phone} />
      <div className="main">
        <TopBar />
        <main className="main-scroll" key={page}>
          <CurrentPage />
        </main>
      </div>
      <CommandPalette />
      <Toasts />
      {voiceOpen && <VoiceMode conversationId={null} model={null} onClose={() => { setVoiceOpen(false); bumpData(); }} />}
    </div>
  );
}

export default function App({ phone }: { phone?: PhoneShell } = {}) {
  return (
    <AppProvider>
      <Shell phone={phone} />
    </AppProvider>
  );
}
