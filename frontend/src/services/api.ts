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
  chat_phase: number;
}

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
}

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

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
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
  audit: (limit = 50) => request<{ entries: AuditEntry[] }>(`/api/audit?limit=${limit}`),
};
