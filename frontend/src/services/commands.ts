import { PAGES } from "../data/navigation";
import type { PageId } from "../data/navigation";

export type ParsedCommand =
  | { kind: "navigate"; page: PageId; label: string }
  | { kind: "add-task"; title: string }
  | null;

const ALIASES: Record<string, PageId> = {
  home: "dashboard", chat: "chat", agents: "agents", brain: "brain", models: "brain", voice: "voice",
  memory: "memory", computer: "computer", automation: "automation", projects: "projects",
  research: "research", creative: "creative", tools: "tools", files: "files", learning: "learning",
  video: "video", tasks: "tasks", todo: "tasks", monitor: "monitor", system: "monitor", settings: "settings",
};

/**
 * Understands a few simple, safe commands typed in the command bar. Anything else is NOT
 * executed — free-form requests need the AI chat, which arrives in Phase 3.
 */
export function parseCommand(input: string): ParsedCommand {
  const text = input.trim();
  if (!text) return null;
  const lower = text.toLowerCase();

  const task = text.match(/^(?:add task|new task|task|todo)\s*[:\-]?\s+(.+)$/i);
  if (task) return { kind: "add-task", title: task[1].trim().slice(0, 200) };

  const target = lower.replace(/^(?:open|go to|show)\s+/, "").replace(/\s+page$/, "");
  const page =
    PAGES.find((p) => p.label.toLowerCase() === target) ??
    (ALIASES[target] ? PAGES.find((p) => p.id === ALIASES[target]) : undefined);
  return page ? { kind: "navigate", page: page.id, label: page.label } : null;
}
