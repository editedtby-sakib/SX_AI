import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { AudioLines, Bot, Cpu, MessageSquarePlus, Power, Search, Send, Square, Trash2, Volume2 } from "lucide-react";
import { VoiceMode } from "../components/chat/VoiceMode";
import { actionNote, api, ApiError, streamChat } from "../services/api";
import { AgentCards } from "../components/agent/AgentCards";
import type { PageId } from "../data/navigation";
import type { ChatMessage, Conversation } from "../services/api";
import { bytes } from "../services/format";
import { useApp } from "../state/AppContext";
import { CHARACTER_BY_ID } from "../data/characters";
import { Modal } from "../components/ui";
import { PageHead } from "./Pages";
import { Markdown } from "../components/chat/Markdown";

const SUGGESTIONS = [
  "আজকের ভিডিও এডিটিংয়ের জন্য একটা কাজের তালিকা বানাও",
  "Give me 5 YouTube title ideas for a travel vlog",
  "Premiere Pro-তে color grading কীভাবে শুরু করব? সহজ বাংলায় বলো",
  "Write a 30-second Instagram reel script about productivity",
];

let tempId = 0;

/** SQLite stores UTC ("2026-12-11 06:41:00"); show it in local time. */
function localTime(utc: string): string {
  const d = new Date(utc.replace(" ", "T") + "Z");
  return isNaN(d.getTime()) ? utc : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function ChatPage() {
  const { ai, settings, refreshAi, toast, speak, stopSpeaking, voiceState, chatDraft, clearChatDraft, navigate } = useApp();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<string>("");
  const [filter, setFilter] = useState("");
  const [model, setModel] = useState<string>("");
  const [confirmDelete, setConfirmDelete] = useState<Conversation | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  // Read every reply aloud (Bangla with the offline Bangla voice). On by default.
  const [autoRead, setAutoRead] = useState(() => localStorage.getItem("sxai_autoread") !== "0");
  useEffect(() => { localStorage.setItem("sxai_autoread", autoRead ? "1" : "0"); }, [autoRead]);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const models = ai?.local.models ?? [];
  const loaded = new Set((ai?.local.loaded_models ?? []).map((m) => m.name));
  const running = !!ai?.local.running;
  const character = CHARACTER_BY_ID[settings?.selected_character ?? "sx-core"];

  useEffect(() => {
    if (!model && ai?.active_model) setModel(ai.active_model);
  }, [ai?.active_model, model]);

  const loadList = useCallback(async () => {
    try { setConversations((await api.conversations()).conversations); } catch { /* backend offline is shown globally */ }
  }, []);
  useEffect(() => { void loadList(); }, [loadList]);

  // Scroll only the message list (scrollIntoView would also shift the whole window).
  useEffect(() => {
    const list = endRef.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages]);

  const openConversation = async (id: number) => {
    if (busy) return;
    try {
      const data = await api.conversation(id);
      setActiveId(id);
      setMessages(data.messages);
      setStats("");
    } catch (e) { toast((e as Error).message, "error"); }
  };

  const newChat = () => {
    if (busy) return;
    setActiveId(null);
    setMessages([]);
    setStats("");
    inputRef.current?.focus();
  };

  const send = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    if (!running) { toast("Local AI is off. Start Ollama from the Start menu, then try again.", "warn"); return; }
    setInput("");
    setBusy(true);
    setStats("");
    const replyId = `r${++tempId}`;
    setMessages((m) => [...m, { id: `u${tempId}`, role: "user", content: text },
      { id: replyId, role: "assistant", content: "" }]);
    const controller = new AbortController();
    abortRef.current = controller;
    let conv = activeId;
    let full = "";
    let failed = false;
    try {
      await streamChat({ message: text, conversation_id: activeId, model: model || null }, (ev) => {
        if (ev.type === "start") {
          conv = ev.conversation_id;
          setActiveId(ev.conversation_id);
        } else if (ev.type === "token") {
          full += ev.text;
          setMessages((m) => m.map((x) => (x.id === replyId ? { ...x, content: x.content + ev.text } : x)));
        } else if (ev.type === "action") {
          if (ev.kind === "agent") setMessages((m) => m.map((x) => (x.id === replyId ? { ...x, actions: [...(x.actions ?? []), ev] } : x)));
          else if (ev.kind === "navigate") setTimeout(() => navigate(ev.page as PageId), 1200);
          else {
            const note = actionNote(ev);
            if (note) setMessages((m) => m.map((x) => (x.id === replyId ? { ...x, content: `${x.content}\n\n${note}` } : x)));
          }
        } else if (ev.type === "error") {
          failed = true;
          setMessages((m) => m.map((x) => (x.id === replyId ? { ...x, content: x.content || `⚠ ${ev.message}` } : x)));
        } else if (ev.type === "done" && ev.stats.tokens) {
          setStats(`${ev.stats.tokens} tokens · ${ev.stats.tokens_per_second ?? "?"} tok/s · ${ev.stats.total_seconds}s`);
        }
      }, controller.signal);
      if (autoRead && full.trim() && !failed) speak(full);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setStats("Stopped.");
      } else {
        const msg = e instanceof ApiError ? e.message : "Could not reach SX AI.";
        setMessages((m) => m.map((x) => (x.id === replyId ? { ...x, content: `⚠ ${msg}` } : x)));
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
      void loadList();
      void refreshAi();
      if (conv !== null && conv !== activeId) setActiveId(conv);
      inputRef.current?.focus();
    }
  }, [activeId, autoRead, busy, loadList, model, refreshAi, running, speak, toast]);

  // A message handed over from the dashboard command bar or a quick action.
  useEffect(() => {
    if (!chatDraft) return;
    const d = chatDraft;
    clearChatDraft();
    newChat();
    if (d.send) void send(d.text);
    else { setInput(d.text); inputRef.current?.focus(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatDraft]);

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input);
    }
  };

  const stop = () => abortRef.current?.abort();

  const toggleModel = async () => {
    if (!model) return;
    try {
      if (loaded.has(model)) { await api.unloadModel(model); toast(`${model} unloaded — GPU memory freed.`, "ok"); }
      else { toast(`Loading ${model} into GPU memory…`, "info"); await api.loadModel(model); toast(`${model} is ready.`, "ok"); }
      await refreshAi();
    } catch (e) { toast((e as Error).message, "error"); }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    try {
      await api.deleteConversation(confirmDelete.id);
      if (confirmDelete.id === activeId) newChat();
      toast("Conversation deleted.", "ok");
      void loadList();
    } catch (e) { toast((e as Error).message, "error"); }
    setConfirmDelete(null);
  };

  const shown = conversations.filter((c) => c.title.toLowerCase().includes(filter.toLowerCase()));
  const selected = models.find((m) => m.name === model);

  return (
    <div className="page chat-page">
      <PageHead id="chat">
        <div className="chat-model">
          <Cpu size={16} />
          <select className="input" value={model} onChange={(e) => setModel(e.target.value)} disabled={busy || !models.length}
            aria-label="AI model">
            {!models.length && <option value="">No local model</option>}
            {models.map((m) => (
              <option key={m.name} value={m.name}>
                {m.name} · {m.parameter_size ?? ""} · {bytes(m.size_bytes ?? 0)}
              </option>
            ))}
          </select>
          <button className={`btn btn--sm ${loaded.has(model) ? "btn--ghost" : "btn--primary"}`} onClick={toggleModel}
            disabled={!running || !model || busy}
            data-tip={loaded.has(model) ? "Unload: free GPU memory" : "Load now so the first reply is fast"}>
            <Power size={14} /> {loaded.has(model) ? "Unload" : "Load"}
          </button>
          <span className={`chip ${running ? (loaded.has(model) ? "chip--ok" : "chip--idle") : "chip--warn"}`}>
            {running ? (loaded.has(model) ? "In GPU" : "Ready") : "Ollama off"}
          </span>
        </div>
      </PageHead>

      <div className="chat-layout">
        <aside className="card chat-list">
          <button className="btn btn--primary chat-new" onClick={newChat} disabled={busy}>
            <MessageSquarePlus size={16} /> New chat
          </button>
          <label className="chat-search">
            <Search size={14} />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search chats" />
          </label>
          <div className="chat-items">
            {shown.length === 0 && <p className="muted chat-empty-list">{filter ? "No match." : "No chats yet."}</p>}
            {shown.map((c) => (
              <div key={c.id} className={`chat-item${c.id === activeId ? " chat-item--active" : ""}`}>
                <button className="chat-item-main" onClick={() => openConversation(c.id)} title={c.title}>
                  <strong>{c.title}</strong>
                  <span>{c.messages ?? 0} messages · {localTime(c.updated_at)}</span>
                </button>
                <button className="icon-btn chat-item-del" aria-label="Delete chat" onClick={() => setConfirmDelete(c)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
          <p className="chat-privacy">🔒 Chats are saved only on this PC. Nothing is sent to the internet.</p>
        </aside>

        <section className="card chat-main">
          <div className="chat-scroll">
            {messages.length === 0 ? (
              <div className="chat-welcome">
                <img src={character.image} alt="" />
                <h2>Hi{settings?.display_name ? `, ${settings.display_name.split(" ").pop()}` : ""}! I'm {character.name}.</h2>
                <p>Ask in বাংলা or English. I run fully offline on your PC with <b>{model || "a local model"}</b>.</p>
                {!running && <p className="chat-warn">Local AI (Ollama) is not running. Start <b>Ollama</b> from the Start menu.</p>}
                <div className="chat-suggest">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} onClick={() => send(s)} disabled={!running || busy}>{s}</button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, i) => {
                const last = i === messages.length - 1;
                return (
                  <div key={m.id} className={`msg msg--${m.role}`}>
                    {m.role === "assistant" && <img className="msg-avatar" src={character.image} alt="" />}
                    <div className="msg-bubble">
                      {m.content ? <div className="msg-text">{m.role === "assistant" ? <Markdown text={m.content} /> : m.content}</div>
                        : <div className="msg-typing"><i /><i /><i /></div>}
                      {m.actions && <AgentCards actions={m.actions} />}
                      {m.role === "assistant" && m.content && !(busy && last) && (
                        <div className="msg-tools">
                          <button className="icon-btn" aria-label="Read aloud"
                            onClick={() => (voiceState === "speaking" ? stopSpeaking() : speak(m.content))}>
                            <Volume2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          <div className="chat-compose">
            <textarea ref={inputRef} className="input" rows={2} value={input} maxLength={8000}
              onChange={(e) => setInput(e.target.value)} onKeyDown={onKey}
              placeholder={running ? "Message SX AI…  (Enter to send, Shift+Enter for a new line)" : "Start Ollama to chat"}
              aria-label="Message" />
            <button className="btn btn--ghost chat-voice" onClick={() => { stopSpeaking(); setVoiceOpen(true); }}
              disabled={busy || !running} data-tip="Voice mode: talk and SX AI talks back" aria-label="Start voice mode">
              <AudioLines size={18} />
            </button>
            {busy ? (
              <button className="btn btn--ghost chat-send" onClick={stop}><Square size={16} /> Stop</button>
            ) : (
              <button className="btn btn--primary chat-send" onClick={() => send(input)} disabled={!input.trim() || !running}>
                <Send size={16} /> Send
              </button>
            )}
          </div>
          <div className="chat-foot">
            <Bot size={13} /> {selected ? `${selected.name} · local · offline` : "No model"}{stats && ` · ${stats}`}
            <button className={`chat-autoread ${autoRead ? "on" : ""}`} onClick={() => { if (autoRead) stopSpeaking(); setAutoRead(!autoRead); }}
              aria-pressed={autoRead} data-tip="Read every reply out loud">
              <Volume2 size={13} /> {autoRead ? "Reads replies aloud" : "Auto-read off"}
            </button>
          </div>
        </section>
      </div>

      {voiceOpen && (
        <VoiceMode conversationId={activeId} model={model || null} onClose={(cid) => {
          setVoiceOpen(false);
          void loadList();
          if (cid !== null) void api.conversation(cid).then((d) => { setActiveId(cid); setMessages(d.messages); }).catch(() => undefined);
        }} />
      )}

      <Modal open={!!confirmDelete} title="Delete this chat?" onClose={() => setConfirmDelete(null)}
        actions={<>
          <button className="btn btn--ghost" onClick={() => setConfirmDelete(null)}>Cancel</button>
          <button className="btn btn--danger" onClick={doDelete}>Delete</button>
        </>}>
        <p>"{confirmDelete?.title}" and all its messages will be removed from this PC. This cannot be undone.</p>
      </Modal>
    </div>
  );
}
