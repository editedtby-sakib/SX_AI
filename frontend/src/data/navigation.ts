import type { LucideIcon } from "lucide-react";
import {
  Bot,
  Brain,
  Clapperboard,
  Database,
  FolderKanban,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  Mic,
  MessagesSquare,
  Monitor,
  Activity,
  Palette,
  Search,
  Settings,
  Wand2,
  Workflow,
  Wrench,
} from "lucide-react";

export type PageId =
  | "dashboard"
  | "chat"
  | "agents"
  | "brain"
  | "voice"
  | "voice-change"
  | "memory"
  | "computer"
  | "automation"
  | "projects"
  | "research"
  | "creative"
  | "tools"
  | "files"
  | "learning"
  | "video"
  | "tasks"
  | "monitor"
  | "settings";

export interface PageInfo {
  id: PageId;
  label: string;
  icon: LucideIcon;
  /** true = the page works today. false = an honest "coming in Phase N" page. */
  ready: boolean;
  phase?: number;
  summary: string;
  planned?: string[];
}

export const PAGES: PageInfo[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, ready: true,
    summary: "Your personal AI command center." },
  { id: "chat", label: "AI Chat", icon: MessagesSquare, ready: false, phase: 3,
    summary: "Talk to SX AI in Bengali or English using your local AI model.",
    planned: ["Conversation history & search", "Streaming answers from your local Ollama model",
      "Model and character selection", "File and image attachments", "Voice input and spoken replies",
      "Confirmation prompts before any action"] },
  { id: "agents", label: "AI Agents", icon: Bot, ready: true,
    summary: "The specialist agents SX AI will use, and when each one arrives." },
  { id: "brain", label: "AI Brain", icon: Brain, ready: true,
    summary: "Local AI runtime, installed models and the default model." },
  { id: "voice", label: "Voice Studio", icon: Mic, ready: true,
    summary: "Text-to-speech preview with your Windows voices and a microphone test." },
  { id: "voice-change", label: "Voice Change", icon: Wand2, ready: false, phase: 6,
    summary: "Real-time and file-based voice changing with local, properly licensed models.",
    planned: ["Pitch and formant shifting", "Voice effects", "Process audio files locally",
      "Voice cloning only for voices you have the right to use"] },
  { id: "memory", label: "Memory", icon: Database, ready: false, phase: 4,
    summary: "A private memory that you control: save, search, correct and delete.",
    planned: ["Personal, Work, Learning, Projects, Ideas, Resources", "Full-text search",
      "Edit and delete any memory", "Export and import backups", "Source and time for every memory"] },
  { id: "computer", label: "Computer Control", icon: Monitor, ready: false, phase: 5,
    summary: "Let SX AI open apps and manage files — only with your permission.",
    planned: ["Open, focus and close apps", "Search, create, move and rename files",
      "Permission levels 1–4 with confirmations", "Audit log of every action", "Emergency Stop All"] },
  { id: "automation", label: "Automation", icon: Workflow, ready: false, phase: 9,
    summary: "Schedules, reminders and workflows that run on your PC.",
    planned: ["One-time and recurring tasks", "Reminders", "Folder watching triggers",
      "Visual workflow builder", "Execution and error history"] },
  { id: "projects", label: "Projects", icon: FolderKanban, ready: false, phase: 8,
    summary: "Plan and track your projects with tasks, notes and milestones.",
    planned: ["Kanban board", "Deadlines and milestones", "Project notes and files", "AI project summaries"] },
  { id: "research", label: "Research", icon: Search, ready: false, phase: 10,
    summary: "Web research with sources and citations.",
    planned: ["Search public websites", "Summaries with citations", "Research reports", "Saved research for offline reading"] },
  { id: "creative", label: "Creative Studio", icon: Palette, ready: false, phase: 8,
    summary: "Ideas, scripts and creative direction for your content.",
    planned: ["Content ideas", "Script drafts", "Thumbnail and title ideas", "Creative character profiles"] },
  { id: "tools", label: "Tools", icon: Wrench, ready: false, phase: 9,
    summary: "Handy local utilities in one place.",
    planned: ["Converters and calculators", "Text tools", "Quick file utilities"] },
  { id: "files", label: "Files", icon: FolderOpen, ready: false, phase: 5,
    summary: "Find, read and organize files and documents locally.",
    planned: ["File search", "Read PDF, DOCX, XLSX, PPTX, TXT, CSV", "Summaries and Q&A (Phase 10)", "Never overwrites originals without asking"] },
  { id: "learning", label: "Learning Assistant", icon: GraduationCap, ready: false, phase: 11,
    summary: "English, Hindi and Arabic learning with Bengali explanations.",
    planned: ["Vocabulary revision", "Grammar and pronunciation help", "Quizzes and progress tracking", "Learning reminders"] },
  { id: "video", label: "Video Editing Assistant", icon: Clapperboard, ready: false, phase: 11,
    summary: "Help with editing workflows, subtitles and Premiere Pro.",
    planned: ["SRT editing and caption proofreading", "B-roll suggestions", "Editing checklists and export settings",
      "Premiere Pro help — only what Adobe's API supports"] },
  { id: "tasks", label: "Task Manager", icon: ListChecks, ready: true,
    summary: "All your tasks, stored privately on this PC." },
  { id: "monitor", label: "System Monitor", icon: Activity, ready: true,
    summary: "Live CPU, RAM, GPU, storage, network and service status." },
  { id: "settings", label: "Settings", icon: Settings, ready: true,
    summary: "Control how SX AI looks, behaves and what it is allowed to do." },
];

export const PAGE_BY_ID = Object.fromEntries(PAGES.map((p) => [p.id, p])) as Record<PageId, PageInfo>;
