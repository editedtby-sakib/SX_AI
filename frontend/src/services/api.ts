// Typed client for the local SX AI backend. All calls go to the same origin (127.0.0.1).

export interface Health {
  status: "ok" | "degraded";
  app: string;
  version: string;
  uptime_seconds: number;
  database: "ok" | "error";
  server_time: string;
}

export interface Gpu {
  name: string;
  utilization_percent: number;
  vram_total_bytes: number;
  vram_used_bytes: number;
  vram_percent: number | null;
  temperature_c: number | null;
}

export interface Drive {
  mount: string;
  fstype: string;
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  percent: number;
}

export interface SystemSnapshot {
  timestamp: number;
  os: string;
  uptime_seconds: number;
  cpu: { name: string; percent: number; cores: number; threads: number; frequency_mhz: number | null };
  memory: { total_bytes: number; used_bytes: number; available_bytes: number; percent: number };
  gpus: Gpu[];
  storage: { drives: Drive[]; total_bytes: number; used_bytes: number; percent: number | null };
  network: {
    active_adapters: string[];
    connected: boolean;
    upload_bytes_per_sec: number | null;
    download_bytes_per_sec: number | null;
  };
  battery: { percent: number; plugged_in: boolean } | null;
}

export interface OllamaModel {
  name: string;
  size_bytes: number | null;
  family: string | null;
  parameter_size: string | null;
  quantization: string | null;
  modified_at: string | null;
}

export interface AiStatus {
  local: {
    provider: string;
    url: string;
    running: boolean;
    version: string | null;
    models: OllamaModel[];
    loaded_models: { name: string; vram_bytes: number | null }[];
    error: string | null;
  };
  active_model: string | null;
  cloud: { enabled: boolean; configured: boolean; note: string };
  chat_available: boolean;
}

export interface Conversation {
  id: number;
  title: string;
  model: string;
  created_at: string;
  updated_at: string;
  messages?: number;
}

export interface ChatMessage {
  id: number | string;
  role: "user" | "assistant";
  content: string;
  model?: string;
  created_at?: string;
  /** What the PC Control Agent did for this reply (shown under it; not stored). */
  actions?: AgentAction[];
}

export interface Automation { id: number; name: string; action: string; arg: string; at_time: string; days: "daily" | "weekdays" | "weekends" | "once"; on_date: string | null; enabled: number | boolean; last_run: string | null; created_at: string }
export interface AutomationRun { id: number; automation_id: number | null; name: string; ts: string; result: string; details: string }
export interface MemoryItem { id: number; category: string; title: string; content: string; source: string; created_at: string; updated_at: string }
export type CardStatus = "todo" | "doing" | "done";
export interface ProjectCard { id: number; project_id: number; title: string; status: CardStatus; due_date: string | null }
export interface Project { id: number; name: string; notes: string; deadline: string | null; archived: number; created_at: string; cards: ProjectCard[] }
export interface FoundFile { id: string; name: string; folder: string }
export interface FileText { id: string; name: string; folder: string; size: number; text: string; truncated: boolean; chars: number }

/** One thing the PC Control Agent did, refused, or is waiting for you to approve. */
export interface AgentAction {
  kind: "agent";
  tool: string;
  arg?: string;
  status: "done" | "pending" | "failed" | "blocked" | "denied";
  label: string;
  detail?: string;
  id?: string;
  results?: { id: string; name: string; folder: string }[];
}

export interface AgentStatus {
  mode: "normal" | "ask" | "off";
  stopped: boolean;
  pending: { id: string; tool: string; label: string }[];
  recent: { ts: string; actor: string; action: string; target: string | null; result: string; details: string | null }[];
  tools: string[];
}

export type ChatEvent =
  | { type: "start"; conversation_id: number; model: string }
  | { type: "token"; text: string }
  /** Something SX AI did for you (for now: added a task). */
  | { type: "action"; kind: "task.add"; title: string; time: string | null; task_id: number }
  | ({ type: "action" } & AgentAction)
  | { type: "action"; kind: "memory.add"; title: string; category: string }
  | { type: "action"; kind: "project.add"; title: string; project_id: number }
  | { type: "action"; kind: "navigate"; page: string }
  | { type: "action"; kind: "reminder.add"; title: string; time: string; date: string }
  | { type: "done"; message_id: number | null; stats: { tokens?: number; tokens_per_second?: number | null; total_seconds?: number } }
  | { type: "error"; message: string };

export interface Agent {
  id: string;
  name: string;
  tags: string;
  icon: string;
  phase: number;
  description: string;
  status: "planned" | "active" | "error";
}

export type Priority = "low" | "normal" | "high";

export interface Task {
  id: number;
  title: string;
  notes: string;
  priority: Priority;
  due_date: string | null;
  due_time: string | null;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskList {
  scope: "today" | "all";
  date: string;
  total: number;
  completed: number;
  tasks: Task[];
}

export type CharacterId = "sx-core" | "lisa" | "aaron" | "nexus" | "eva" | "buddy";

export interface UserSettings {
  display_name: string;
  owner_title: string;
  language: "en" | "bn";
  selected_character: CharacterId;
  sidebar_collapsed: boolean;
  animations_enabled: boolean;
  time_format: "12h" | "24h";
  preferred_model: string;
  weather_enabled: boolean;
  weather_city: string;
  tts_voice: string;
  tts_rate: number;
  tts_pitch: number;
  notifications_enabled: boolean;
  /** 0 = automatic: scales the interface to fit big monitors. */
  ui_scale: number;
  app_icon: AppIconId;
  /** Profile picture: "" = initials, a character id, or "photo" (a picture stored on this PC). */
  avatar: "" | CharacterId | "photo";
}

export type AppIconId = "sx-ai" | "lisa" | "aaron" | "nexus" | "eva" | "buddy";

export interface MemoryStats {
  total: number;
  categories: Record<string, number>;
  feature_phase: number;
}

export interface Weather {
  enabled: boolean;
  error?: string;
  city?: string;
  temperature_c?: number;
  description?: string;
  icon?: string;
  source?: string;
}

export interface AuditEntry {
  id: number;
  ts: string;
  actor: string;
  action: string;
  target: string;
  level: number;
  result: string;
  details: string;
}

export interface AudioDevice {
  name: string;
  adapter: string;
  state: "active" | "disabled" | "not_present" | "unplugged" | "unknown";
}

export interface AudioDevices {
  supported: boolean;
  inputs: AudioDevice[];
  outputs: AudioDevice[];
  active_inputs?: number;
}

export interface PhoneStatus {
  enabled: boolean;
  /** The paired phone may use all of SX AI (every page), not only chat, tasks and status. */
  full_control: boolean;
  listening_on_network: boolean;
  restart_needed: boolean;
  paired: boolean;
  paired_at: string | null;
  lan_ip: string | null;
  port: number;
  https_port: number;
  /** The secure address the iPhone needs for its microphone is running. */
  https_ready: boolean;
  ca_fingerprint: string | null;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** On a paired phone, every request carries the pairing token. On the PC there is none. */
export const PHONE_TOKEN_KEY = "sxai_phone_token";
/** This page is open on the phone (http(s)://<PC>/phone), not in the SX AI window on the PC. */
export const ON_PHONE = location.pathname.startsWith("/phone");
/** The PC address with the phone's token, for images a phone may load (the token never goes into a URL). */
export async function phoneBlobUrl(path: string): Promise<string> {
  const r = await fetch(path, { headers: authHeaders(false) });
  if (!r.ok) throw new Error(String(r.status));
  return URL.createObjectURL(await r.blob());
}
function authHeaders(json: boolean): Record<string, string> {
  const h: Record<string, string> = json ? { "Content-Type": "application/json" } : {};
  const token = localStorage.getItem(PHONE_TOKEN_KEY);
  if (token && location.pathname.startsWith("/phone")) h["X-SX-Token"] = token;
  return h;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: authHeaders(!!init?.body) });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : "Invalid input";
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, detail);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const api = {
  health: () => request<Health>("/api/health"),
  system: () => request<SystemSnapshot>("/api/system"),
  processes: (limit = 12) =>
    request<{ processes: { pid: number; name: string; memory_bytes: number }[] }>(
      `/api/system/processes?limit=${limit}`,
    ),
  audio: () => request<AudioDevices>("/api/system/audio"),
  aiStatus: () => request<AiStatus>("/api/ai/status"),
  agents: () => request<{ agents: Agent[]; active: number }>("/api/agents"),
  settings: () => request<UserSettings>("/api/settings"),
  setProfilePhoto: (picture: Blob) =>
    request<UserSettings>("/api/profile/photo", { method: "PUT", body: picture }),
  removeProfilePhoto: () => request<UserSettings>("/api/profile/photo", { method: "DELETE" }),
  updateSettings: (changes: Partial<UserSettings>) =>
    request<UserSettings>("/api/settings", { method: "PUT", body: JSON.stringify(changes) }),
  tasks: (scope: "today" | "all") => request<TaskList>(`/api/tasks?scope=${scope}`),
  createTask: (t: { title: string; due_date?: string | null; due_time?: string | null; priority?: Priority }) =>
    request<Task>("/api/tasks", { method: "POST", body: JSON.stringify(t) }),
  updateTask: (id: number, changes: Partial<Omit<Task, "id">>) =>
    request<Task>(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(changes) }),
  deleteTask: (id: number) => request<void>(`/api/tasks/${id}`, { method: "DELETE" }),
  memoryStats: () => request<MemoryStats>("/api/memory/stats"),
  weather: () => request<Weather>("/api/weather"),
  conversations: () => request<{ conversations: Conversation[] }>("/api/chat/conversations"),
  conversation: (id: number) =>
    request<{ conversation: Conversation; messages: ChatMessage[] }>(`/api/chat/conversations/${id}`),
  renameConversation: (id: number, title: string) =>
    request<{ ok: boolean }>(`/api/chat/conversations/${id}`, { method: "PATCH", body: JSON.stringify({ title }) }),
  deleteConversation: (id: number) => request<{ ok: boolean }>(`/api/chat/conversations/${id}`, { method: "DELETE" }),
  loadModel: (name: string) => request<{ ok: boolean }>(`/api/ai/models/${encodeURIComponent(name)}/load`, { method: "POST" }),
  unloadModel: (name: string) => request<{ ok: boolean }>(`/api/ai/models/${encodeURIComponent(name)}/unload`, { method: "POST" }),
  phoneStatus: () => request<PhoneStatus>("/api/phone/status"),
  phoneEnable: (enabled: boolean) => request<PhoneStatus>("/api/phone/enable", { method: "POST", body: JSON.stringify({ enabled }) }),
  phonePair: () => request<PhoneStatus & { url: string; qr_svg: string; code: string }>("/api/phone/pair", { method: "POST" }),
  /** iPhone Home Screen app: trade the 6-digit code shown on the PC for the pairing token. */
  phoneClaim: (code: string) => request<{ token: string }>("/api/phone/claim", { method: "POST", body: JSON.stringify({ code }) }),
  phoneRevoke: () => request<PhoneStatus>("/api/phone/revoke", { method: "POST" }),
  phoneCert: () => request<{ url: string; qr_svg: string; fingerprint: string | null }>("/api/phone/cert"),
  phoneHello: () => request<{ ok: boolean; name: string; character: CharacterId; full_control: boolean; https_port: number | null }>("/api/phone/hello"),
  memory: (q = "", category = "") => request<{ items: MemoryItem[]; categories: string[] }>(`/api/memory?q=${encodeURIComponent(q)}&category=${category}`),
  addMemory: (m: { category: string; title: string; content: string }) => request<MemoryItem>("/api/memory", { method: "POST", body: JSON.stringify(m) }),
  updateMemory: (id: number, m: Partial<{ category: string; title: string; content: string }>) => request<MemoryItem>(`/api/memory/${id}`, { method: "PATCH", body: JSON.stringify(m) }),
  deleteMemory: (id: number) => request<void>(`/api/memory/${id}`, { method: "DELETE" }),
  importMemory: (items: unknown[]) => request<{ added: number }>("/api/memory/import", { method: "POST", body: JSON.stringify({ items }) }),
  exportMemory: () => request<{ items: unknown[] }>("/api/memory/export"),
  projects: () => request<{ projects: Project[] }>("/api/projects"),
  addProject: (p: { name: string; notes?: string; deadline?: string | null }) => request<Project>("/api/projects", { method: "POST", body: JSON.stringify(p) }),
  updateProject: (id: number, p: Partial<{ name: string; notes: string; deadline: string | null; archived: boolean }>) => request<Project>(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify(p) }),
  deleteProject: (id: number) => request<void>(`/api/projects/${id}`, { method: "DELETE" }),
  addCard: (pid: number, c: { title: string; status?: CardStatus; due_date?: string | null }) => request<Project>(`/api/projects/${pid}/cards`, { method: "POST", body: JSON.stringify(c) }),
  updateCard: (id: number, c: Partial<{ title: string; status: CardStatus; due_date: string | null }>) => request<Project>(`/api/projects/cards/${id}`, { method: "PATCH", body: JSON.stringify(c) }),
  deleteCard: (id: number) => request<Project>(`/api/projects/cards/${id}`, { method: "DELETE" }),
  searchFiles: (q: string) => request<{ results: FoundFile[] }>(`/api/files/search?q=${encodeURIComponent(q)}`),
  readFile: (id: string) => request<FileText>(`/api/files/read/${encodeURIComponent(id)}`),
  automations: () => request<{ automations: Automation[]; runs: AutomationRun[]; actions: string[] }>("/api/automation"),
  addAutomation: (a: Omit<Automation, "id" | "last_run" | "created_at" | "enabled"> & { enabled?: boolean }) =>
    request<Automation>("/api/automation", { method: "POST", body: JSON.stringify(a) }),
  updateAutomation: (id: number, a: Partial<{ enabled: boolean; name: string; at_time: string; arg: string }>) =>
    request<Automation>(`/api/automation/${id}`, { method: "PATCH", body: JSON.stringify(a) }),
  deleteAutomation: (id: number) => request<void>(`/api/automation/${id}`, { method: "DELETE" }),
  runAutomation: (id: number) => request<AgentAction>(`/api/automation/${id}/run`, { method: "POST" }),
  automationEvents: (after: number) => request<{ events: { id: number; kind: string; title: string; message: string }[]; last: number }>(`/api/automation/events?after=${after}`),
  warmVoice: () => request<{ model: string }>("/api/chat/warm", { method: "POST", body: JSON.stringify({ voice: true }) }),
  agentStatus: () => request<AgentStatus>("/api/agent/status"),
  agentDecide: (id: string, approve: boolean) => request<AgentAction>(`/api/agent/pending/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ approve }) }),
  agentOpenFile: (id: string) => request<AgentAction>("/api/agent/open-file", { method: "POST", body: JSON.stringify({ id }) }),
  agentDo: (tool: "open_app" | "open_folder" | "open_website", arg: string) => request<AgentAction>("/api/agent/do", { method: "POST", body: JSON.stringify({ tool, arg }) }),
  agentStop: () => request<AgentStatus>("/api/agent/stop", { method: "POST" }),
  agentResume: () => request<AgentStatus>("/api/agent/resume", { method: "POST" }),
  agentMode: (mode: AgentStatus["mode"]) => request<AgentStatus>("/api/agent/mode", { method: "PUT", body: JSON.stringify({ mode }) }),
  phoneFullControl: (enabled: boolean) => request<PhoneStatus>("/api/phone/full-control", { method: "POST", body: JSON.stringify({ enabled }) }),
  audit: (limit = 50) => request<{ entries: AuditEntry[] }>(`/api/audit?limit=${limit}`),
};

/** Streams a local AI reply. Calls onEvent for every event; resolves when the reply is finished. */
/** The line shown under a reply for what the chat did (null for agent cards and page changes). */
export function actionNote(ev: ChatEvent): string | null {
  if (ev.type !== "action") return null;
  if (ev.kind === "task.add") return `✓ Task added: ${ev.title}${ev.time ? ` (${ev.time})` : ""}`;
  if (ev.kind === "memory.add") return `✓ Remembered: ${ev.title}`;
  if (ev.kind === "project.add") return `✓ Project: ${ev.title}`;
  if (ev.kind === "reminder.add") return `⏰ Reminder set: ${ev.time} — ${ev.title}`;
  return null;
}

export function streamChat(
  body: { message: string; conversation_id?: number | null; model?: string | null; voice?: boolean },
  onEvent: (e: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return streamNdjson("/api/chat", body, onEvent, signal);
}

export type StudioEvent = { type: "start"; model: string } | { type: "token"; text: string }
  | { type: "error"; message: string } | { type: "done" };

/** Runs one of the local AI tools (ideas, script, SRT fix, quiz, summary…) and streams the answer. */
export function streamStudio(
  body: { tool: string; text?: string; question?: string; file_id?: string; model?: string | null },
  onEvent: (e: StudioEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return streamNdjson("/api/studio/run", body, onEvent, signal);
}

export type ResearchEvent = { type: "status"; text: string } | { type: "token"; text: string }
  | { type: "sources"; sources: { n: number; url: string; title: string; snippet: string }[] }
  | { type: "error"; message: string } | { type: "done" };

/** Web research: search, read the top pages, answer with numbered sources (local AI). */
export function streamResearch(question: string, onEvent: (e: ResearchEvent) => void, signal?: AbortSignal): Promise<void> {
  return streamNdjson("/api/research", { question }, onEvent, signal);
}

async function streamNdjson<E>(path: string, body: unknown, onEvent: (e: E) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(path, {
    method: "POST",
    headers: authHeaders(true),
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    let detail = res.statusText;
    try { detail = (await res.json()).detail ?? detail; } catch { /* not JSON */ }
    throw new ApiError(res.status, typeof detail === "string" ? detail : "Chat failed");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as E);
    }
  }
}
// ---------- Local voice (speech-to-text + Bangla speech), all on this PC ----------

export interface VoiceStatus {
  stt_ready: boolean;
  stt_model: string | null;
  stt_loaded: boolean;
  stt_device: string | null;
  bangla_stt_tuned: boolean;
  tts_bn_ready: boolean;
  tts_bn_loaded: boolean;
}

export interface Transcript {
  text: string;
  language: string;
  language_probability: number;
  seconds: number;
}

export async function voiceStatus(): Promise<VoiceStatus> {
  const res = await fetch("/api/voice/status", { headers: authHeaders(false) });
  if (!res.ok) throw new ApiError(res.status, "Voice status unavailable");
  return res.json();
}

async function voiceFail(res: Response, fallback: string): Promise<never> {
  let detail = fallback;
  try { detail = (await res.json()).detail ?? fallback; } catch { /* not JSON */ }
  throw new ApiError(res.status, typeof detail === "string" ? detail : fallback);
}

/** Sends a 16 kHz mono WAV recording; returns what was said. The audio is not saved. */
export async function transcribe(wav: Blob, language?: "bn" | "en"): Promise<Transcript> {
  const q = language ? `?language=${language}` : "";
  const res = await fetch(`/api/voice/transcribe${q}`, {
    method: "POST", headers: { ...authHeaders(false), "Content-Type": "audio/wav" }, body: wav,
  });
  if (!res.ok) return voiceFail(res, "Could not understand the audio");
  return res.json();
}

/** Bangla text → spoken WAV (local Bangla voice). */
export async function speakBangla(text: string, speed = 1): Promise<Blob> {
  const res = await fetch("/api/voice/speak", {
    method: "POST", headers: authHeaders(true), body: JSON.stringify({ text, speed }),
  });
  if (!res.ok) return voiceFail(res, "Bangla voice failed");
  return res.blob();
}