import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  AudioLines, BookOpen, Briefcase, CalendarDays, CalendarClock, Clapperboard, Cloud, CloudFog, CloudLightning,
  CloudRain, CloudSun, Database, FileSearch, FolderKanban, Languages, Lightbulb, ListTodo, MoreHorizontal, Paperclip,
  PenLine, Plus, Send, Snowflake, Sparkles, Sun, Target, Trash2, TrendingUp, User, Zap, Flag, Library, ArrowUpRight,
} from "lucide-react";
import { api } from "../../services/api";
import type { MemoryStats, SystemSnapshot, Task, Weather } from "../../services/api";
import { bytes, clockTime, todayIso } from "../../services/format";
import { parseCommand } from "../../services/commands";
import { useApp } from "../../state/AppContext";
import { useClock, usePolling } from "../../hooks/usePolling";
import type { PageId } from "../../data/navigation";
import { Bar, Empty, Ring } from "../ui";

/* ---------------- Date, time & weather ---------------- */

const WEATHER_ICONS = { sun: Sun, "cloud-sun": CloudSun, cloud: Cloud, fog: CloudFog, drizzle: CloudRain, rain: CloudRain,
  snow: Snowflake, storm: CloudLightning } as const;

export function DateWeather() {
  const { settings, navigate, dataVersion } = useApp();
  const now = useClock(1000);
  const [weather, setWeather] = useState<Weather | null>(null);
  const fmt24 = settings?.time_format === "24h";

  useEffect(() => {
    if (!settings) return;
    let alive = true;
    const load = () => api.weather().then((w) => alive && setWeather(w)).catch(() => alive && setWeather(null));
    load();
    const id = window.setInterval(load, 15 * 60_000);
    return () => { alive = false; window.clearInterval(id); };
  }, [settings?.weather_enabled, settings?.weather_city, dataVersion, settings]);

  const WIcon = weather?.icon ? WEATHER_ICONS[weather.icon as keyof typeof WEATHER_ICONS] ?? Cloud : Sun;
  return (
    <section className="card datetime" aria-label="Date, time and weather">
      <CalendarDays size={30} className="dt-cal" />
      <div className="dt-main">
        <span>{now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</span>
        <strong className="display">
          {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: !fmt24 })}
        </strong>
      </div>
      <div className="dt-sep" />
      {weather?.enabled && weather.temperature_c != null ? (
        <div className="dt-weather" title={`${weather.description} • data: ${weather.source}`}>
          <WIcon size={34} className="sun" />
          <div>
            <strong className="display">{Math.round(weather.temperature_c)}°C</strong>
            <span>{weather.city}</span>
          </div>
        </div>
      ) : (
        <button className="dt-weather dt-weather--off" onClick={() => navigate("settings")}
          title={weather?.error ?? "Weather is off. Turn it on in Settings → General."}>
          <CloudSun size={30} />
          <div>
            <strong>{weather?.enabled ? "Weather" : "Weather off"}</strong>
            <span>{weather?.error ? "Unavailable" : "Enable in Settings"}</span>
          </div>
        </button>
      )}
    </section>
  );
}

/* ---------------- Command input ---------------- */

export function CommandInput() {
  const { navigate, toast, bumpData, openChat } = useApp();
  const [text, setText] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const cmd = parseCommand(text);
    if (!text.trim()) return;
    if (cmd?.kind === "navigate") {
      navigate(cmd.page);
      setText("");
    } else if (cmd?.kind === "add-task") {
      try {
        await api.createTask({ title: cmd.title, due_date: todayIso() });
        bumpData();
        toast(`Task added: "${cmd.title}"`, "ok");
        setText("");
      } catch (err) {
        toast(`Could not add task: ${(err as Error).message}`, "error");
      }
    } else {
      openChat(text.trim());
      setText("");
    }
  };

  return (
    <form className="command-input" onSubmit={submit}>
      <Sparkles size={20} className="ci-spark" />
      <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
        placeholder='Ask SX AI anything in বাংলা or English…  (or "add task Edit video")'
        aria-label="Command input" />
      <button type="button" className="icon-btn" disabled data-tip="File attachments arrive with the Files phase">
        <Paperclip size={18} />
      </button>
      <button type="button" className="icon-btn" data-tip="Voice commands arrive in Phase 6 — click to check your microphone"
        onClick={async () => {
          try {
            const a = await api.audio();
            if (a.supported && a.active_inputs === 0) {
              toast("Windows cannot find any microphone, so nothing can hear you yet. Open Voice Studio for how to connect it.", "warn");
            } else {
              toast("A microphone is connected. Talking to SX AI arrives in Phase 6 — test the mic in Voice Studio now.", "info");
            }
          } catch {
            toast("Could not check the microphone.", "error");
          }
          navigate("voice");
        }}>
        <AudioLines size={19} />
      </button>
      <button type="submit" className="icon-btn icon-btn--filled ci-send" aria-label="Send" disabled={!text.trim()}>
        <Send size={18} />
      </button>
    </form>
  );
}

/* ---------------- Quick actions ---------------- */

const QUICK: { label: string; icon: typeof Clapperboard; page: PageId; prompt?: string }[] = [
  { label: "Edit Video", icon: Clapperboard, page: "video" },
  { label: "Create Content", icon: PenLine, page: "creative" },
  { label: "Analyze File", icon: FileSearch, page: "files" },
  { label: "Summarize", icon: ListTodo, page: "chat", prompt: "Summarize this in simple points:\n\n" },
  { label: "Translate", icon: Languages, page: "chat", prompt: "Translate this (Bengali ↔ English):\n\n" },
  { label: "Plan My Day", icon: CalendarClock, page: "tasks" },
];

export function QuickActions() {
  const { navigate, openChat } = useApp();
  return (
    <section className="card quick" aria-label="Quick actions">
      <div className="card-head">
        <h2 className="card-title"><Zap size={20} /> Quick Actions</h2>
      </div>
      <div className="quick-grid">
        {QUICK.map((q) => {
          const Icon = q.icon;
          return (
            <button key={q.label} className="quick-btn" onClick={() => (q.prompt ? openChat(q.prompt, false) : navigate(q.page))}>
              <Icon size={24} />
              <span>{q.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ---------------- Today's tasks ---------------- */

export function TodaysTasks() {
  const { settings, toast, dataVersion, bumpData, navigate } = useApp();
  const { data, refresh, setData } = usePolling(() => api.tasks("today"), 60_000);
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [menu, setMenu] = useState<number | null>(null);

  useEffect(() => { refresh(); }, [dataVersion, refresh]);

  const toggle = async (t: Task) => {
    if (data) setData({ ...data, tasks: data.tasks.map((x) => (x.id === t.id ? { ...x, completed: !t.completed } : x)),
      completed: data.completed + (t.completed ? -1 : 1) });
    try {
      await api.updateTask(t.id, { completed: !t.completed });
      if (!t.completed) toast(`Completed: ${t.title}`, "ok");
    } catch (e) {
      toast(`Could not update task: ${(e as Error).message}`, "error");
    }
    refresh();
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.createTask({ title: title.trim(), due_date: todayIso(), due_time: time || null });
      setTitle("");
      setTime("");
      bumpData();
    } catch (err) {
      toast(`Could not add task: ${(err as Error).message}`, "error");
    }
  };

  const act = async (t: Task, action: "delete" | "tomorrow" | "priority") => {
    setMenu(null);
    try {
      if (action === "delete") await api.deleteTask(t.id);
      if (action === "tomorrow") await api.updateTask(t.id, { due_date: todayIso(1) });
      if (action === "priority") await api.updateTask(t.id, { priority: t.priority === "high" ? "normal" : "high" });
      toast(action === "delete" ? "Task deleted." : action === "tomorrow" ? "Moved to tomorrow." : "Priority updated.", "ok");
      bumpData();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const total = data?.total ?? 0;
  const done = data?.completed ?? 0;
  const percent = total ? Math.round((done / total) * 100) : 0;

  return (
    <section className="card today" aria-label="Today's tasks">
      <div className="card-head">
        <h2 className="card-title"><Target size={20} /> Today's Tasks</h2>
        <span className="spacer" />
        <div className="today-progress">
          <Bar value={percent} />
          <strong>{percent}%</strong>
        </div>
      </div>
      <p className="today-sub">{total ? `${done} of ${total} completed` : "No tasks for today yet"}</p>

      <ul className="task-list">
        {data && data.tasks.length === 0 && (
          <li className="task-empty"><Empty icon={<ListTodo size={26} />} title="A fresh day">Add your first task below.</Empty></li>
        )}
        {data?.tasks.map((t) => (
          <li key={t.id} className={`task${t.completed ? " task--done" : ""}`}>
            <button className="check" role="checkbox" aria-checked={t.completed} onClick={() => toggle(t)}
              aria-label={`Mark "${t.title}" ${t.completed ? "not done" : "done"}`} />
            <span className="task-title" title={t.title}>
              {t.priority === "high" && <Flag size={12} className="flag" />} {t.title}
            </span>
            <time>{clockTime(t.due_time, settings?.time_format ?? "12h")}</time>
            <div className="task-menu">
              <button className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Task options"
                onClick={() => setMenu(menu === t.id ? null : t.id)}>
                <MoreHorizontal size={16} />
              </button>
              {menu === t.id && (
                <div className="menu" onMouseLeave={() => setMenu(null)}>
                  <button onClick={() => act(t, "priority")}><Flag size={14} /> {t.priority === "high" ? "Normal priority" : "High priority"}</button>
                  <button onClick={() => act(t, "tomorrow")}><CalendarClock size={14} /> Move to tomorrow</button>
                  <button className="danger" onClick={() => act(t, "delete")}><Trash2 size={14} /> Delete</button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      <form className="task-add" onSubmit={add}>
        <Plus size={16} />
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task for today…" maxLength={200}
          aria-label="New task title" />
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time (optional)" />
        <button className="btn btn--primary btn--sm" disabled={!title.trim()}>Add</button>
      </form>
      <button className="link-btn" onClick={() => navigate("tasks")}>Open Task Manager <ArrowUpRight size={13} /></button>
    </section>
  );
}

/* ---------------- Memory & knowledge ---------------- */

const MEMORY_TILES = [
  { key: "personal", label: "Personal", icon: User },
  { key: "work", label: "Work", icon: Briefcase },
  { key: "learning", label: "Learning", icon: BookOpen },
  { key: "projects", label: "Projects", icon: FolderKanban },
  { key: "ideas", label: "Ideas", icon: Lightbulb },
  { key: "resources", label: "Resources", icon: Library },
];

export function MemoryKnowledge() {
  const { navigate, dataVersion } = useApp();
  const [stats, setStats] = useState<MemoryStats | null>(null);
  useEffect(() => { api.memoryStats().then(setStats).catch(() => setStats(null)); }, [dataVersion]);
  return (
    <section className="card memory" aria-label="Memory and knowledge">
      <div className="card-head">
        <h2 className="card-title"><Database size={20} /> Memory & Knowledge</h2>
        <span className="spacer" />
        <button className="btn btn--ghost btn--sm" onClick={() => navigate("memory")}>Manage</button>
      </div>
      <div className="memory-grid">
        {MEMORY_TILES.map((m) => {
          const Icon = m.icon;
          return (
            <button key={m.key} className="memory-tile" onClick={() => navigate("memory")}>
              <Icon size={17} />
              <span>{m.label}</span>
              <em>{stats ? stats.categories[m.key] ?? 0 : "–"}</em>
            </button>
          );
        })}
      </div>
      <p className="memory-foot">{stats ? `${stats.total} memories saved · ` : ""}Saving memories arrives in Phase {stats?.feature_phase ?? 4}</p>
    </section>
  );
}

/* ---------------- Resource monitor ---------------- */

export function ResourceMonitor({ snapshot }: { snapshot: SystemSnapshot | null }) {
  const { navigate } = useApp();
  const gpu = snapshot?.gpus[0];
  const st = snapshot?.storage;
  return (
    <section className="card resources card--interactive" onClick={() => navigate("monitor")} aria-label="Resource monitor">
      <div className="card-head">
        <h2 className="card-title"><TrendingUp size={20} /> Resource Monitor</h2>
        <span className="spacer" />
        <span className="chip chip--ok" title="Measured live on this PC"><span className="dot dot--ok dot--pulse" /> Live</span>
      </div>
      <div className="rings">
        <Ring value={snapshot?.cpu.percent ?? null} label="CPU" c1="#3b82f6" c2="#60a5fa" />
        <Ring value={snapshot?.memory.percent ?? null} label="RAM" c1="#a855f7" c2="#e879f9" />
        <Ring value={gpu ? gpu.utilization_percent : null} label="GPU" c1="#22c55e" c2="#22d3ee"
          display={snapshot && !gpu ? "N/A" : undefined} />
      </div>
      <div className="res-row">
        <span>VRAM</span>
        <strong>{gpu ? `${bytes(gpu.vram_used_bytes)} / ${bytes(gpu.vram_total_bytes, 0)}` : "—"}</strong>
      </div>
      <div className="res-row">
        <span>Storage</span>
        <strong>{st ? `${bytes(st.used_bytes, 0)} / ${bytes(st.total_bytes, 2)}` : "—"}</strong>
      </div>
      <Bar value={st?.percent ?? 0} variant="cyan" />
    </section>
  );
}
