import { AppProvider, useApp } from "./state/AppContext";
import { Sidebar } from "./layouts/Sidebar";
import { TopBar } from "./layouts/TopBar";
import { CommandPalette } from "./layouts/CommandPalette";
import { Toasts } from "./components/ui";
import { Dashboard } from "./pages/Dashboard";
import { AgentsPage, BrainPage, ComingSoon, SystemMonitor, TaskManager, VoicePage } from "./pages/Pages";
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
    default: return <ComingSoon id={page} />;
  }
}

function Shell() {
  const { settings, page, voiceOpen, setVoiceOpen, bumpData } = useApp();
  return (
    <div className={`app${settings?.sidebar_collapsed ? " app--compact" : ""}`}>
      <Sidebar />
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

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
