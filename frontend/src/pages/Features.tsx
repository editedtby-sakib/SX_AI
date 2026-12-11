import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  ArrowLeft, ArrowRight, BookOpen, Clapperboard, Copy, Download, FileText, FolderOpen, Lightbulb, Pencil, Plus,
  Search, Sparkles, Square, Trash2, Upload,
} from "lucide-react";
import { api, streamResearch, streamStudio } from "../services/api";
import type { AgentAction, CardStatus, FileText as FileDoc, FoundFile, MemoryItem, Project } from "../services/api";
import { useApp } from "../state/AppContext";
import { Markdown } from "../components/chat/Markdown";
import { AgentCards } from "../components/agent/AgentCards";
import { PcAgentPanel } from "../components/agent/AgentControl";
import { Empty } from "../components/ui";
import { PageHead } from "./Pages";

/* ================= Shared: one local-AI tool box ================= */

export interface ToolDef { id: string; label: string; placeholder: string; prefix?: string }

/** Pick a tool, write or paste text, get the answer from the local AI (streamed, offline). */
export function AiToolBox({ tools, extra, fileId, fileName }: {
  tools: ToolDef[]; extra?: ReactNode; fileId?: string; fileName?: string;
}) {
  const { toast } = useApp();
  const [tool, setTool] = useState(tools[0].id);
  const [text, setText] = useState("");
  const [question, setQuestion] = useState("");
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const def = tools.find((t) => t.id === tool) ?? tools[0];
  const usesFile = !!fileId && (tool === "summary" || tool === "ask");

  const run = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy) { ctrl.current?.abort(); return; }
    if (!usesFile && !text.trim()) { toast("Write something first."); return; }
    setOut(""); setBusy(true);
    const c = new AbortController(); ctrl.current = c;
    let full = "";
    try {
      await streamStudio({ tool, text: (def.prefix ?? "") + text, question, file_id: usesFile ? fileId : undefined }, (ev) => {
        if (ev.type === "token") { full += ev.text; setOut(full); }
        else if (ev.type === "error") setOut((o) => `${o}\n\n⚠ ${ev.message}`);
      }, c.signal);
    } catch (err) {
      if ((err as Error).name !== "AbortError") setOut(`⚠ ${(err as Error).message}`);
    }
    setBusy(false);
  };

  return (
    <section className="card aitool">
      <div className="aitool-tabs" role="tablist">
        {tools.map((t) => (
          <button key={t.id} role="tab" aria-selected={t.id === tool} className={t.id === tool ? "on" : ""}
            onClick={() => { setTool(t.id); setOut(""); }}>{t.label}</button>
        ))}
      </div>
      {extra}
      <form onSubmit={run} className="aitool-form">
        {usesFile
          ? <p className="muted">Using the file <b>{fileName}</b>.</p>
          : <textarea className="textarea" rows={6} value={text} placeholder={def.placeholder} maxLength={60000}
              onChange={(e) => setText(e.target.value)} />}
        {tool === "ask" && <input className="input" value={question} placeholder="Your question about the file…"
          onChange={(e) => setQuestion(e.target.value)} maxLength={2000} />}
        <div className="aitool-actions">
          <button className="btn btn--primary" type="submit">{busy ? <><Square size={15} /> Stop</> : <><Sparkles size={16} /> Generate</>}</button>
          {out && !busy && <button type="button" className="btn btn--ghost" onClick={() => { void navigator.clipboard.writeText(out); toast("Copied"); }}><Copy size={15} /> Copy</button>}
          <span className="muted" style={{ fontSize: 12 }}>Runs on your PC with the local AI. Nothing is uploaded.</span>
        </div>
      </form>
      {(out || busy) && <div className="aitool-out">{out ? <Markdown text={out} /> : <div className="msg-typing"><i /><i /><i /></div>}</div>}
    </section>
  );
}

/* ================= Memory ================= */

const CATS = ["personal", "work", "learning", "projects", "ideas", "resources"];

export function MemoryPage() {
  const { toast } = useApp();
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [form, setForm] = useState({ category: "personal", title: "", content: "" });
  const [edit, setEdit] = useState<MemoryItem | null>(null);
  const load = useCallback(() => { api.memory(q, cat).then((r) => setItems(r.items)).catch(() => undefined); }, [q, cat]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    await api.addMemory(form); setForm({ ...form, title: "", content: "" }); load(); toast("Saved to memory");
  };
  const save = async () => { if (edit) { await api.updateMemory(edit.id, edit); setEdit(null); load(); } };
  const del = async (m: MemoryItem) => { if (confirm(`Delete “${m.title}” from memory?`)) { await api.deleteMemory(m.id); load(); } };
  const exportAll = async () => {
    const data = await api.exportMemory();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = "sx-ai-memory.json"; a.click();
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    try { const r = await api.importMemory((JSON.parse(await f.text()) as { items: unknown[] }).items ?? []); toast(`${r.added} memories added`); load(); }
    catch { toast("That file is not an SX AI memory backup."); }
  };

  return (
    <div>
      <PageHead id="memory"><span className="chip chip--ok" style={{ height: 28 }}>{items.length} saved</span></PageHead>
      <p className="muted page-lead">Say in chat or by voice: <b>“মনে রাখো আমার চ্যানেলের নাম SX Studio”</b> — SX AI saves it here and
        uses it in later answers. Everything stays on this PC; edit or delete anything.</p>
      <form className="card mem-form" onSubmit={add}>
        <select className="select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
          {CATS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input className="input" placeholder="What to remember (short)" value={form.title} maxLength={200}
          onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input className="input" placeholder="Details (optional)" value={form.content} maxLength={20000}
          onChange={(e) => setForm({ ...form, content: e.target.value })} />
        <button className="btn btn--primary"><Plus size={16} /> Save</button>
      </form>
      <div className="mem-bar">
        <label className="input mem-search"><Search size={15} /><input value={q} placeholder="Search memory…" onChange={(e) => setQ(e.target.value)} /></label>
        <div className="chips">
          {["", ...CATS].map((c) => <button key={c || "all"} className={`chip-btn ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>{c || "all"}</button>)}
        </div>
        <button className="btn btn--ghost" onClick={() => void exportAll()}><Download size={15} /> Export</button>
        <label className="btn btn--ghost"><Upload size={15} /> Import<input type="file" accept=".json" hidden onChange={(e) => void importFile(e.target.files?.[0])} /></label>
      </div>
      {items.length === 0 ? <Empty icon={<BookOpen size={28} />} title="Nothing saved yet">Add one above or ask SX AI to remember something.</Empty> : (
        <div className="mem-list">
          {items.map((m) => edit?.id === m.id ? (
            <div key={m.id} className="card mem-item">
              <select className="select" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>
                {CATS.map((c) => <option key={c}>{c}</option>)}</select>
              <input className="input" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
              <textarea className="textarea" rows={3} value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
              <div className="row-btns"><button className="btn btn--primary" onClick={() => void save()}>Save</button>
                <button className="btn btn--ghost" onClick={() => setEdit(null)}>Cancel</button></div>
            </div>
          ) : (
            <div key={m.id} className="card mem-item">
              <div className="mem-head"><span className={`chip chip--idle mem-cat mem-cat--${m.category}`}>{m.category}</span>
                <strong>{m.title}</strong><span className="spacer" />
                <small className="muted">{m.source === "ai" ? "saved by SX AI" : m.source} · {m.updated_at.slice(0, 10)}</small>
                <button className="icon-btn" aria-label="Edit" onClick={() => setEdit(m)}><Pencil size={15} /></button>
                <button className="icon-btn" aria-label="Delete" onClick={() => void del(m)}><Trash2 size={15} /></button></div>
              {m.content && m.content !== m.title && <p>{m.content}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= Computer Control ================= */

const FOLDERS = ["Desktop", "Downloads", "Documents", "Videos", "Pictures", "Music"];
const APPS = ["Premiere Pro", "After Effects", "Photoshop", "Chrome", "OBS Studio", "Notepad", "Calculator", "File Explorer"];

export function ComputerPage() {
  const [acts, setActs] = useState<AgentAction[]>([]);
  const [app, setApp] = useState("");
  const [procs, setProcs] = useState<{ pid: number; name: string; memory_bytes: number }[]>([]);
  useEffect(() => { api.processes(10).then((r) => setProcs(r.processes)).catch(() => undefined); }, [acts]);
  const go = async (tool: "open_app" | "open_folder", arg: string) => {
    try { const r = await api.agentDo(tool, arg); setActs((a) => [r, ...a].slice(0, 4)); }
    catch (e) { setActs((a) => [{ kind: "agent", tool, status: "failed", label: arg, detail: (e as Error).message } as AgentAction, ...a].slice(0, 4)); }
  };
  return (
    <div>
      <PageHead id="computer" />
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h2 className="card-title"><FolderOpen size={20} /> Open a folder</h2></div>
          <div className="feat-quick">{FOLDERS.map((f) => <button key={f} className="btn btn--ghost" onClick={() => void go("open_folder", f)}>{f}</button>)}</div>
          <div className="card-head" style={{ marginTop: 16 }}><h2 className="card-title"><Sparkles size={20} /> Open an app</h2></div>
          <div className="feat-quick">{APPS.map((a) => <button key={a} className="btn btn--ghost" onClick={() => void go("open_app", a)}>{a}</button>)}</div>
          <form className="row-btns" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); if (app.trim()) void go("open_app", app); }}>
            <input className="input" placeholder="Any app name, e.g. WhatsApp" value={app} onChange={(e) => setApp(e.target.value)} />
            <button className="btn btn--primary">Open</button>
          </form>
          {acts.length > 0 && <AgentCards key={acts.length} actions={acts} />}
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title">Using the most memory now</h2></div>
          <ul className="proc-list">{procs.map((p) => <li key={p.pid}><span>{p.name}</span><small>{(p.memory_bytes / 1024 ** 2).toFixed(0)} MB</small></li>)}</ul>
          <p className="muted" style={{ fontSize: 13 }}>Read-only. SX AI never closes programs, deletes files or installs software.</p>
        </section>
      </div>
      <PcAgentPanel />
    </div>
  );
}

/* ================= Projects ================= */

const COLS: { id: CardStatus; label: string }[] = [{ id: "todo", label: "To do" }, { id: "doing", label: "Doing" }, { id: "done", label: "Done" }];

export function ProjectsPage() {
  const { toast } = useApp();
  const [list, setList] = useState<Project[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [card, setCard] = useState("");
  const load = useCallback(() => api.projects().then((r) => { setList(r.projects); return r.projects; }), []);
  useEffect(() => { void load().then((p) => setSel((s) => s ?? p[0]?.id ?? null)); }, [load]);
  const p = list.find((x) => x.id === sel) ?? null;
  const put = (np: Project) => setList((l) => l.map((x) => (x.id === np.id ? np : x)));

  const create = async (e: FormEvent) => {
    e.preventDefault(); if (!name.trim()) return;
    const np = await api.addProject({ name }); setName(""); await load(); setSel(np.id);
  };
  const addCard = async (e: FormEvent) => { e.preventDefault(); if (p && card.trim()) { put(await api.addCard(p.id, { title: card })); setCard(""); } };
  const move = async (id: number, s: CardStatus) => put(await api.updateCard(id, { status: s }));
  const del = async () => { if (p && confirm(`Delete the project “${p.name}” and its cards?`)) { await api.deleteProject(p.id); setSel(null); void load(); toast("Project deleted"); } };
  const done = p ? p.cards.filter((c) => c.status === "done").length : 0;

  return (
    <div>
      <PageHead id="projects" />
      <p className="muted page-lead">Say <b>“নতুন প্রজেক্ট বানাও: ঈদ ভিডিও”</b> in chat, or add one here.</p>
      <div className="proj-layout">
        <aside className="card proj-list">
          <form onSubmit={create} className="row-btns"><input className="input" placeholder="New project" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn--primary" aria-label="Add project"><Plus size={16} /></button></form>
          {list.map((x) => (
            <button key={x.id} className={`proj-item ${x.id === sel ? "on" : ""}`} onClick={() => setSel(x.id)}>
              <b>{x.name}</b><small>{x.cards.filter((c) => c.status === "done").length}/{x.cards.length} done{x.deadline ? ` · due ${x.deadline}` : ""}</small>
            </button>
          ))}
          {list.length === 0 && <p className="muted">No projects yet.</p>}
        </aside>
        {p ? (
          <section className="proj-main">
            <div className="card proj-head">
              <input className="input proj-name" defaultValue={p.name} key={`n${p.id}`} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== p.name) void api.updateProject(p.id, { name: v }).then(put); }} />
              <label className="muted">Deadline <input className="input" type="date" value={p.deadline ?? ""} onChange={(e) => void api.updateProject(p.id, { deadline: e.target.value || null }).then(put)} /></label>
              <span className="chip chip--idle">{p.cards.length ? Math.round((done / p.cards.length) * 100) : 0}% done</span>
              <button className="icon-btn" aria-label="Delete project" onClick={() => void del()}><Trash2 size={16} /></button>
            </div>
            <form className="row-btns" onSubmit={addCard}><input className="input" placeholder="Add a card (e.g. Record voice-over)" value={card} maxLength={300} onChange={(e) => setCard(e.target.value)} />
              <button className="btn btn--primary"><Plus size={16} /> Add</button></form>
            <div className="board">
              {COLS.map((col, ci) => (
                <div key={col.id} className="board-col">
                  <h4>{col.label} <small>{p.cards.filter((c) => c.status === col.id).length}</small></h4>
                  {p.cards.filter((c) => c.status === col.id).map((c) => (
                    <div key={c.id} className="board-card">
                      <span>{c.title}</span>
                      <div className="board-btns">
                        {ci > 0 && <button className="icon-btn" aria-label="Move left" onClick={() => void move(c.id, COLS[ci - 1].id)}><ArrowLeft size={14} /></button>}
                        {ci < 2 && <button className="icon-btn" aria-label="Move right" onClick={() => void move(c.id, COLS[ci + 1].id)}><ArrowRight size={14} /></button>}
                        <button className="icon-btn" aria-label="Delete card" onClick={() => void api.deleteCard(c.id).then(put)}><Trash2 size={14} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div className="card">
              <div className="card-head"><h2 className="card-title">Notes</h2></div>
              <textarea className="textarea" rows={5} key={`t${p.id}`} defaultValue={p.notes} placeholder="Ideas, links, client notes…"
                onBlur={(e) => { if (e.target.value !== p.notes) void api.updateProject(p.id, { notes: e.target.value }).then(put); }} />
            </div>
          </section>
        ) : <Empty icon={<Lightbulb size={28} />} title="Create your first project">Type a name on the left.</Empty>}
      </div>
    </div>
  );
}

/* ================= Files ================= */

export function FilesPage() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<FoundFile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState<FileDoc | null>(null);
  const [err, setErr] = useState("");
  const [opened, setOpened] = useState<AgentAction[]>([]);
  const search = async (e: FormEvent) => {
    e.preventDefault(); if (!q.trim()) return;
    setBusy(true); setDoc(null); setErr("");
    try { setRes((await api.searchFiles(q)).results); } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  const read = async (f: FoundFile) => {
    setErr(""); setOpened([]);
    try { setDoc(await api.readFile(f.id)); } catch (x) { setDoc(null); setErr(`${f.name}: ${(x as Error).message}`); }
  };
  return (
    <div>
      <PageHead id="files" />
      <form className="card row-btns" onSubmit={search}>
        <input className="input" placeholder="File name, e.g. invoice, thumbnail, script" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn--primary" disabled={busy}><Search size={16} /> {busy ? "Searching…" : "Search"}</button>
      </form>
      {err && <p className="form-error">{err}</p>}
      <div className="files-layout">
        {res && (
          <ul className="card files-res">
            {res.length === 0 && <li className="muted">Nothing found.</li>}
            {res.map((f) => (
              <li key={f.id} className={doc?.id === f.id ? "on" : ""}>
                <button onClick={() => void read(f)}><FileText size={15} /><span>{f.name}</span><small>{f.folder}</small></button>
              </li>
            ))}
          </ul>
        )}
        {doc && (
          <section className="files-doc">
            <div className="card">
              <div className="card-head"><h2 className="card-title"><FileText size={18} /> {doc.name}</h2><span className="spacer" />
                <button className="btn btn--ghost" onClick={() => void api.agentOpenFile(doc.id).then((r) => setOpened([r]))}>Open in its app</button></div>
              <small className="muted">{doc.folder} · {(doc.size / 1024).toFixed(0)} KB · {doc.chars.toLocaleString()} characters{doc.truncated ? " (showing the start)" : ""}</small>
              {opened.length > 0 && <AgentCards key={opened[0].id ?? opened[0].status} actions={opened} />}
              <pre className="files-text">{doc.text.slice(0, 20000) || "(No text in this file.)"}</pre>
            </div>
            <AiToolBox key={doc.id} fileId={doc.id} fileName={doc.name} tools={[
              { id: "summary", label: "Summarise", placeholder: "" },
              { id: "ask", label: "Ask about it", placeholder: "" },
            ]} />
          </section>
        )}
      </div>
      {!res && <p className="muted page-lead">Searches Desktop, Downloads, Documents, Videos, Pictures, Music and drives D–H. Reads TXT, SRT, CSV,
        PDF, DOCX, PPTX and XLSX. Read-only: files are never changed, moved or deleted.</p>}
    </div>
  );
}

/* ================= Creative / Video / Learning ================= */

export function CreativePage() {
  return (
    <div>
      <PageHead id="creative" />
      <AiToolBox tools={[
        { id: "ideas", label: "Content ideas", placeholder: "Topic or niche, e.g. ‘Premiere Pro tips for beginners’" },
        { id: "script", label: "Video script", placeholder: "What is the video about? Length? Audience?" },
        { id: "titles", label: "Titles & thumbnails", placeholder: "Describe the video" },
        { id: "caption", label: "Caption & hashtags", placeholder: "Describe the post or video" },
      ]} />
    </div>
  );
}

export function VideoPage() {
  const [acts, setActs] = useState<AgentAction[]>([]);
  return (
    <div>
      <PageHead id="video">
        <button className="btn btn--ghost" onClick={() => void api.agentDo("open_app", "Premiere Pro").then((r) => setActs([r]))}><Clapperboard size={16} /> Open Premiere Pro</button>
      </PageHead>
      {acts.length > 0 && <AgentCards key={acts[0].label} actions={acts} />}
      <AiToolBox tools={[
        { id: "srt_fix", label: "Fix subtitles (SRT)", placeholder: "Paste the SRT here. Spelling and grammar are fixed; timings stay exactly the same." },
        { id: "broll", label: "B-roll ideas", placeholder: "Paste the script or describe the video" },
        { id: "export", label: "Export settings", placeholder: "e.g. YouTube 4K 60fps, Instagram Reel, Facebook 1080p" },
        { id: "checklist", label: "Editing checklist", placeholder: "Describe the project (wedding film, podcast, ad…)" },
      ]} />
    </div>
  );
}

export function LearningPage() {
  const [lang, setLang] = useState("English");
  const tools = useMemo<ToolDef[]>(() => [
    { id: "vocab", label: "Vocabulary", placeholder: "Topic, e.g. ‘video editing’, ‘shopping’, ‘travel’", prefix: `Target language: ${lang}. Topic: ` },
    { id: "grammar", label: "Check my sentence", placeholder: "Write a sentence to check", prefix: `Language: ${lang}. ` },
    { id: "quiz", label: "Quiz me", placeholder: "Topic for the quiz", prefix: `Quiz in ${lang}. Topic: ` },
    { id: "translate", label: "Translate", placeholder: "Bangla → English, or any language → Bangla" },
  ], [lang]);
  return (
    <div>
      <PageHead id="learning" />
      <AiToolBox tools={tools} extra={(
        <div className="chips" style={{ margin: "4px 0 10px" }}>
          {["English", "Hindi", "Arabic"].map((l) => <button key={l} className={`chip-btn ${lang === l ? "on" : ""}`} onClick={() => setLang(l)}>{l}</button>)}
        </div>
      )} />
    </div>
  );
}

/* ================= Tools (instant, no AI needed) ================= */

export function ToolsPage() {
  const [txt, setTxt] = useState("");
  const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
  const [fps, setFps] = useState(30);
  const [tc, setTc] = useState("00:01:00:00");
  const [frames, setFrames] = useState("");
  const tcToFrames = (s: string) => { const p = s.split(/[:;]/).map(Number); if (p.length !== 4 || p.some(isNaN)) return null; return ((p[0] * 60 + p[1]) * 60 + p[2]) * fps + p[3]; };
  const framesToTc = (n: number) => { const f = n % fps, s = Math.floor(n / fps); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, f].map((v) => String(v).padStart(2, "0")).join(":"); };
  const [mbps, setMbps] = useState(16);
  const [mins, setMins] = useState(10);
  const [w, setW] = useState(1920);
  const [ar, setAr] = useState("9:16");
  const [ah, aw] = ar.split(":").map(Number).reverse();
  return (
    <div>
      <PageHead id="tools" />
      <div className="tools-grid">
        <section className="card">
          <div className="card-head"><h2 className="card-title">Timecode ⇄ frames</h2></div>
          <label className="muted">Frame rate <select className="select" value={fps} onChange={(e) => setFps(Number(e.target.value))}>{[24, 25, 30, 50, 60].map((f) => <option key={f}>{f}</option>)}</select></label>
          <input className="input" value={tc} onChange={(e) => setTc(e.target.value)} placeholder="HH:MM:SS:FF" />
          <p>= <b>{tcToFrames(tc)?.toLocaleString() ?? "—"}</b> frames</p>
          <input className="input" value={frames} onChange={(e) => setFrames(e.target.value)} placeholder="Frames, e.g. 4500" />
          <p>= <b>{frames && !isNaN(Number(frames)) ? framesToTc(Math.max(0, Math.floor(Number(frames)))) : "—"}</b></p>
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title">Export file size</h2></div>
          <label className="muted">Video bitrate (Mbps) <input className="input" type="number" min={1} value={mbps} onChange={(e) => setMbps(Number(e.target.value))} /></label>
          <label className="muted">Length (minutes) <input className="input" type="number" min={0} value={mins} onChange={(e) => setMins(Number(e.target.value))} /></label>
          <p>≈ <b>{((mbps + 0.32) * mins * 60 / 8 / 1024).toFixed(2)} GB</b> <small className="muted">(with 320 kbps audio)</small></p>
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title">Aspect ratio size</h2></div>
          <select className="select" value={ar} onChange={(e) => setAr(e.target.value)}>{["16:9", "9:16", "1:1", "4:5", "4:3", "21:9"].map((r) => <option key={r}>{r}</option>)}</select>
          <label className="muted">Width (px) <input className="input" type="number" value={w} onChange={(e) => setW(Number(e.target.value))} /></label>
          <p>Height = <b>{Math.round((w * ah) / aw)}</b> px</p>
        </section>
        <section className="card tools-wide">
          <div className="card-head"><h2 className="card-title">Text tools</h2><span className="spacer" />
            <small className="muted">{words} words · {txt.length} characters · ~{Math.max(1, Math.round(words / 150))} min to speak</small></div>
          <textarea className="textarea" rows={5} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Paste text…" />
          <div className="row-btns">
            <button className="btn btn--ghost" onClick={() => setTxt(txt.toUpperCase())}>UPPERCASE</button>
            <button className="btn btn--ghost" onClick={() => setTxt(txt.toLowerCase())}>lowercase</button>
            <button className="btn btn--ghost" onClick={() => setTxt(txt.replace(/\w\S*/g, (t) => t[0].toUpperCase() + t.slice(1).toLowerCase()))}>Title Case</button>
            <button className="btn btn--ghost" onClick={() => setTxt(txt.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim())}>Clean spaces</button>
            <button className="btn btn--ghost" onClick={() => void navigator.clipboard.writeText(txt)}><Copy size={14} /> Copy</button>
          </div>
        </section>
      </div>
      <AiToolBox tools={[
        { id: "rewrite", label: "Rewrite with AI", placeholder: "Paste text to make it clearer" },
        { id: "translate", label: "Translate with AI", placeholder: "Bangla ⇄ English" },
      ]} />
    </div>
  );
}


/* ================= Automation ================= */

const AUTO_ACTIONS: { id: string; label: string; arg?: string }[] = [
  { id: "remind", label: "Remind me (notification + voice)", arg: "What to remind" },
  { id: "open_app", label: "Open an app", arg: "App name, e.g. Premiere Pro" },
  { id: "open_folder", label: "Open a folder", arg: "Downloads, Videos or a folder path" },
  { id: "open_website", label: "Open a website", arg: "https://…" },
  { id: "youtube_search", label: "Search YouTube", arg: "What to search" },
  { id: "web_search", label: "Search Google", arg: "What to search" },
  { id: "media_play_pause", label: "Play / pause music" },
  { id: "volume_down", label: "Turn volume down" },
  { id: "mute", label: "Mute / unmute" },
  { id: "screenshot", label: "Take a screenshot" },
  { id: "show_desktop", label: "Show the desktop" },
];
const DAYS = [{ id: "daily", label: "Every day" }, { id: "weekdays", label: "Mon–Fri" }, { id: "weekends", label: "Sat–Sun" }, { id: "once", label: "Once" }] as const;

export function AutomationPage() {
  const { toast } = useApp();
  const [data, setData] = useState<{ automations: import("../services/api").Automation[]; runs: import("../services/api").AutomationRun[] } | null>(null);
  const [f, setF] = useState({ name: "", action: "remind", arg: "", at_time: "09:00", days: "daily" as (typeof DAYS)[number]["id"], on_date: "" });
  const load = useCallback(() => { api.automations().then(setData).catch(() => undefined); }, []);
  useEffect(() => { load(); const t = setInterval(load, 20_000); return () => clearInterval(t); }, [load]);
  const def = AUTO_ACTIONS.find((a) => a.id === f.action)!;
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const name = f.name.trim() || (f.action === "remind" ? f.arg.trim() : `${def.label}${f.arg ? `: ${f.arg}` : ""}`);
    if (!name) { toast("Give it a name or text."); return; }
    try {
      await api.addAutomation({ name, action: f.action, arg: f.arg, at_time: f.at_time, days: f.days, on_date: f.days === "once" ? (f.on_date || null) : null });
      setF({ ...f, name: "", arg: "" }); load(); toast("Automation saved");
    } catch (x) { toast((x as Error).message, "error"); }
  };
  const label = (a: string) => AUTO_ACTIONS.find((x) => x.id === a)?.label ?? a;
  return (
    <div>
      <PageHead id="automation"><span className="chip chip--ok" style={{ height: 28 }}>{data?.automations.filter((a) => a.enabled).length ?? 0} on</span></PageHead>
      <p className="muted page-lead">Say <b>“বিকাল ৫টায় মনে করিয়ে দিও ভিডিও রেন্ডার চেক করতে”</b> in chat or by voice, or set one here.
        Tasks with a time remind you too. Runs while SX AI is open; Emergency Stop also stops scheduled PC actions.</p>
      <form className="card auto-form" onSubmit={add}>
        <select className="select" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value, arg: "" })}>
          {AUTO_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
        {def.arg && <input className="input" placeholder={def.arg} value={f.arg} maxLength={300} onChange={(e) => setF({ ...f, arg: e.target.value })} />}
        <input className="input" type="time" value={f.at_time} onChange={(e) => setF({ ...f, at_time: e.target.value })} />
        <select className="select" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value as typeof f.days })}>
          {DAYS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
        {f.days === "once" && <input className="input" type="date" value={f.on_date} onChange={(e) => setF({ ...f, on_date: e.target.value })} />}
        <input className="input" placeholder="Name (optional)" value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <button className="btn btn--primary"><Plus size={16} /> Add</button>
      </form>
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h2 className="card-title">Scheduled</h2></div>
          {!data?.automations.length ? <p className="muted">Nothing scheduled yet.</p> : (
            <ul className="auto-list">
              {data.automations.map((a) => (
                <li key={a.id} className={a.enabled ? "" : "off"}>
                  <time>{a.at_time}</time>
                  <span><b>{a.name}</b><small>{label(a.action)}{a.arg && a.action !== "remind" ? `: ${a.arg}` : ""} · {DAYS.find((d) => d.id === a.days)?.label}{a.on_date ? ` ${a.on_date}` : ""}</small></span>
                  <button className="btn btn--ghost btn--sm" onClick={() => void api.updateAutomation(a.id, { enabled: !a.enabled }).then(load)}>{a.enabled ? "On" : "Off"}</button>
                  <button className="btn btn--ghost btn--sm" onClick={() => void api.runAutomation(a.id).then((r) => { toast(r.label || "Done"); load(); })}>Run now</button>
                  <button className="icon-btn" aria-label="Delete" onClick={() => { if (confirm(`Delete “${a.name}”?`)) void api.deleteAutomation(a.id).then(load); }}><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title">History</h2></div>
          {!data?.runs.length ? <p className="muted">Nothing has run yet.</p> : (
            <ul className="pc-agent-log">
              {data.runs.map((r) => (
                <li key={r.id} className={`r-${r.result}`}>
                  <time>{new Date(`${r.ts.replace(" ", "T")}Z`).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
                  <span>{r.name}</span><small>{r.result}{r.details && r.details !== r.name ? ` — ${r.details}` : ""}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/* ================= Research ================= */

export function ResearchPage() {
  const { toast } = useApp();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [out, setOut] = useState("");
  const [sources, setSources] = useState<{ n: number; url: string; title: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const ask = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) { ctrl.current?.abort(); return; }
    if (q.trim().length < 2) return;
    setBusy(true); setOut(""); setSources([]); setStatus("Starting…");
    const c = new AbortController(); ctrl.current = c;
    let full = "";
    try {
      await streamResearch(q.trim(), (ev) => {
        if (ev.type === "status") setStatus(ev.text);
        else if (ev.type === "sources") setSources(ev.sources);
        else if (ev.type === "token") { full += ev.text; setOut(full); setStatus(""); }
        else if (ev.type === "error") setStatus(`⚠ ${ev.message}`);
      }, c.signal);
    } catch (x) { if ((x as Error).name !== "AbortError") setStatus(`⚠ ${(x as Error).message}`); }
    setBusy(false);
  };
  const save = async () => {
    await api.addMemory({ category: "resources", title: q.trim().slice(0, 200), content: `${out}\n\nSources:\n${sources.map((s) => `[${s.n}] ${s.title} — ${s.url}`).join("\n")}` });
    toast("Saved to Memory (Resources) — readable offline");
  };
  return (
    <div>
      <PageHead id="research" />
      <form className="card row-btns" onSubmit={ask}>
        <input className="input" placeholder="Ask anything, e.g. “2026 সালে YouTube Shorts-এর সেরা দৈর্ঘ্য কত?”" value={q} maxLength={400} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn--primary">{busy ? <><Square size={15} /> Stop</> : <><Search size={16} /> Research</>}</button>
      </form>
      <p className="muted page-lead" style={{ marginTop: 8 }}>Only your question goes to the web (DuckDuckGo and the pages it finds). The answer is written by
        your local AI from those pages, with numbered sources. Pages on your home network are never opened.</p>
      {status && <p className="muted">{status}</p>}
      {(out || sources.length > 0) && (
        <div className="grid-2 research-grid">
          <section className="card aitool-out" style={{ borderTop: 0 }}>{out ? <Markdown text={out} /> : <div className="msg-typing"><i /><i /><i /></div>}
            {out && !busy && <div className="row-btns" style={{ marginTop: 12 }}>
              <button className="btn btn--ghost" onClick={() => void navigator.clipboard.writeText(out).then(() => toast("Copied"))}><Copy size={15} /> Copy</button>
              <button className="btn btn--ghost" onClick={() => void save()}><BookOpen size={15} /> Save to Memory</button></div>}
          </section>
          <section className="card">
            <div className="card-head"><h2 className="card-title">Sources</h2></div>
            <ol className="research-src">
              {sources.map((s) => (
                <li key={s.n}><button onClick={() => void api.agentDo("open_website", s.url).catch(() => toast("Couldn't open it", "error"))}>
                  <b>[{s.n}] {s.title}</b><small>{new URL(s.url).hostname}</small></button></li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </div>
  );
}
