import { useEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { CheckSquare, PanelLeft, Plus, Search, Sparkles } from "lucide-react";
import { PAGES } from "../data/navigation";
import { api } from "../services/api";
import type { Task } from "../services/api";
import { useApp } from "../state/AppContext";

interface Item {
  id: string;
  icon: LucideIcon;
  label: string;
  hint: string;
  run: () => void | Promise<void>;
}

export function CommandPalette() {
  const { paletteOpen, setPaletteOpen, navigate, settings, updateSettings, toast, bumpData } = useApp();
  const [q, setQ] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(!paletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen, setPaletteOpen]);

  useEffect(() => {
    if (!paletteOpen) return;
    setQ("");
    setActive(0);
    api.tasks("all").then((r) => setTasks(r.tasks)).catch(() => setTasks([]));
    window.setTimeout(() => inputRef.current?.focus(), 10);
  }, [paletteOpen]);

  const items = useMemo<Item[]>(() => {
    const query = q.trim().toLowerCase();
    const close = () => setPaletteOpen(false);
    const list: Item[] = [];
    if (query) {
      list.push({
        id: "add-task", icon: Plus, label: `Add task for today: "${q.trim()}"`, hint: "Task",
        run: async () => {
          const d = new Date();
          const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          await api.createTask({ title: q.trim().slice(0, 200), due_date: iso });
          bumpData();
          toast("Task added to today.", "ok");
          close();
        },
      });
    }
    for (const p of PAGES) {
      if (!query || p.label.toLowerCase().includes(query) || p.summary.toLowerCase().includes(query)) {
        list.push({ id: `page-${p.id}`, icon: p.icon, label: p.label, hint: p.ready ? "Page" : `Page · Phase ${p.phase}`,
          run: () => { navigate(p.id); close(); } });
      }
    }
    for (const t of tasks) {
      if (query && t.title.toLowerCase().includes(query)) {
        list.push({ id: `task-${t.id}`, icon: CheckSquare, label: t.title, hint: t.completed ? "Task · done" : "Task",
          run: () => { navigate("tasks"); close(); } });
      }
    }
    const actions: Item[] = [
      { id: "toggle-sidebar", icon: PanelLeft, label: settings?.sidebar_collapsed ? "Expand sidebar" : "Collapse sidebar",
        hint: "Action", run: () => { updateSettings({ sidebar_collapsed: !settings?.sidebar_collapsed }); close(); } },
      { id: "toggle-anim", icon: Sparkles, label: settings?.animations_enabled ? "Turn animations off" : "Turn animations on",
        hint: "Action", run: () => { updateSettings({ animations_enabled: !settings?.animations_enabled }); close(); } },
    ];
    for (const a of actions) if (!query || a.label.toLowerCase().includes(query)) list.push(a);
    return list.slice(0, 14);
  }, [q, tasks, settings, navigate, setPaletteOpen, updateSettings, toast, bumpData]);

  useEffect(() => setActive(0), [q]);

  if (!paletteOpen) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); items[active]?.run(); }
    else if (e.key === "Escape") setPaletteOpen(false);
  };

  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setPaletteOpen(false)}>
      <div className="palette" role="dialog" aria-label="Command palette">
        <div className="palette-input">
          <Search size={18} />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown}
            placeholder="Search pages, tasks and commands…" aria-label="Search" />
          <kbd>Esc</kbd>
        </div>
        <ul className="palette-list" role="listbox">
          {items.length === 0 && <li className="palette-empty">Nothing found.</li>}
          {items.map((it, i) => {
            const Icon = it.icon;
            return (
              <li key={it.id} role="option" aria-selected={i === active}
                className={i === active ? "is-active" : undefined} onMouseEnter={() => setActive(i)} onClick={() => it.run()}>
                <Icon size={17} />
                <span>{it.label}</span>
                <em>{it.hint}</em>
              </li>
            );
          })}
        </ul>
        <div className="palette-foot">↑↓ to move · Enter to open · AI search across chats and memory arrives with Phase 3–4</div>
      </div>
    </div>
  );
}
