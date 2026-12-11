import { useEffect, useState } from "react";
import { api } from "../services/api";
import type { Agent } from "../services/api";
import { usePolling } from "../hooks/usePolling";
import { AgentOrbit, BrainCore, SystemStatus, Welcome } from "../components/dashboard/Hero";
import { CharacterCarousel } from "../components/dashboard/CharacterCarousel";
import { CommandInput, DateWeather, MemoryKnowledge, QuickActions, ResourceMonitor, TodaysTasks } from "../components/dashboard/Widgets";
import { VoiceStudio } from "../components/voice/VoiceStudio";

export function Dashboard() {
  const system = usePolling(api.system, 3000);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    api.agents().then((r) => { setAgents(r.agents); setActive(r.active); }).catch(() => setAgents([]));
  }, []);

  return (
    <div className="dashboard">
      <div className="dash-stage">
        <div className="dash-left">
          <Welcome />
          <BrainCore />
          <SystemStatus agentsActive={active} />
        </div>
        <div className="dash-center">
          <AgentOrbit agents={agents} />
          <div className="dash-chars">
            <CharacterCarousel />
            <CommandInput />
          </div>
        </div>
      </div>
      <div className="dash-right">
        <DateWeather />
        <VoiceStudio />
      </div>
      <div className="dash-bottom">
        <QuickActions />
        <TodaysTasks />
        <MemoryKnowledge />
        <ResourceMonitor snapshot={system.data} />
      </div>
    </div>
  );
}
