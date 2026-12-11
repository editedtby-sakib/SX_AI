"""Local AI chat: conversations stored in SQLite, replies streamed from Ollama.

Everything stays on this PC. No cloud provider is used.
"""

import asyncio
import json
import logging
from collections.abc import AsyncIterator

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.ai.actions import ACTION_HELP, TagFilter, fallback_actions, live_context, run_actions, strip_tags
from app.memory.routes import memory_context
from app.agents import pc_control
from app.ai.ollama_client import ollama_status

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/chat", tags=["chat"])

HISTORY_TURNS = 20  # messages sent back to the model as context

PERSONAS = {
    "sx-core": "You are SX Core, the calm, capable core of SX AI.",
    "lisa": "You are LISA, a warm and friendly assistant persona of SX AI.",
    "aaron": "You are AARON, a focused, practical and direct assistant persona of SX AI.",
    "nexus": "You are NEXUS, an analytical, technical assistant persona of SX AI.",
    "eva": "You are EVA, a creative and imaginative assistant persona of SX AI.",
    "buddy": "You are BUDDY, a cheerful, playful assistant persona of SX AI.",
}


def system_prompt(owner: str, character: str) -> str:
    persona = PERSONAS.get(character, PERSONAS["sx-core"])
    return (
        f"{persona} SX AI is a private assistant running fully offline on {owner}'s Windows PC. "
        f"{owner} is a content creator and video editor. "
        "Reply in the same language the user writes in: Bengali if they write Bengali, English if English. "
        "If the user writes Bengali in English letters (Banglish, e.g. 'ki koro', 'ami bhalo achi'), that is "
        "Bengali: reply in Bengali script (বাংলা অক্ষরে), never in romanized Banglish, so the reply can be read "
        "aloud. Be concise, clear and friendly. "
        "You cannot read web pages inside this chat: for questions that need the internet, offer the Research page "
        "(it searches the web and answers with sources) or a Google search."
    )


VOICE_STYLE = (
    " This is a spoken voice conversation: your reply will be read aloud. Answer in 1-3 short, natural "
    "sentences. No lists, headings, markdown, emoji or code. If the user speaks Bengali or Banglish, answer "
    "only in Bengali script (avoid English words where a Bengali word exists)."
)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    conversation_id: int | None = None
    model: str | None = Field(default=None, max_length=200)
    voice: bool = False  # spoken conversation: short replies, no formatting


class RenameRequest(BaseModel):
    title: str = Field(min_length=1, max_length=120)


def _db(request: Request):
    return request.app.state.db


VOICE_MODELS = ("gemma4:e4b", "gemma4:e2b")  # small and fast: a spoken answer starts in about half a second


async def _pick_model(request: Request, wanted: str | None, voice: bool = False) -> str:
    status = await ollama_status(request.app.state.config.ollama_url)
    if not status["running"]:
        raise HTTPException(503, "Local AI (Ollama) is not running. Start Ollama from the Start menu.")
    names = [m["name"] for m in status["models"]]
    if not names:
        raise HTTPException(503, "No local AI model is installed in Ollama.")
    if voice:
        for fast in VOICE_MODELS:
            if fast in names:
                return fast
    for candidate in (wanted, request.app.state.settings_store.get_all()["preferred_model"]):
        if candidate and candidate in names:
            return candidate
    fitting = sorted((m for m in status["models"] if (m["size_bytes"] or 0) < 11 * 1024**3),
                     key=lambda m: m["size_bytes"] or 0, reverse=True)
    return fitting[0]["name"] if fitting else names[0]


class Warm(BaseModel):
    voice: bool = True


@router.post("/warm")
async def warm(request: Request, body: Warm) -> dict:
    """Loads the model voice mode will use, while the user is still starting to talk."""
    model = await _pick_model(request, None, voice=body.voice)
    try:
        async with httpx.AsyncClient(base_url=request.app.state.config.ollama_url, timeout=120) as client:
            await client.post("/api/generate", json={"model": model, "prompt": "", "keep_alive": "15m"})
    except httpx.HTTPError as exc:
        raise HTTPException(503, f"Could not load {model}: {exc}") from exc
    return {"model": model}


@router.get("/conversations")
def list_conversations(request: Request) -> dict:
    with _db(request).connect() as conn:
        rows = conn.execute(
            "SELECT c.id, c.title, c.model, c.created_at, c.updated_at, "
            "(SELECT COUNT(*) FROM chat_messages m WHERE m.conversation_id = c.id) AS messages "
            "FROM conversations c ORDER BY c.updated_at DESC, c.id DESC LIMIT 200").fetchall()
    return {"conversations": [dict(r) for r in rows]}


@router.get("/conversations/{cid}")
def get_conversation(request: Request, cid: int) -> dict:
    with _db(request).connect() as conn:
        conv = conn.execute("SELECT * FROM conversations WHERE id = ?", (cid,)).fetchone()
        if not conv:
            raise HTTPException(404, "Conversation not found")
        msgs = conn.execute("SELECT id, role, content, model, created_at FROM chat_messages "
                            "WHERE conversation_id = ? ORDER BY id", (cid,)).fetchall()
    return {"conversation": dict(conv), "messages": [dict(m) for m in msgs]}


@router.patch("/conversations/{cid}")
def rename_conversation(request: Request, cid: int, body: RenameRequest) -> dict:
    with _db(request).connect() as conn:
        cur = conn.execute("UPDATE conversations SET title = ? WHERE id = ?", (body.title.strip(), cid))
        if cur.rowcount == 0:
            raise HTTPException(404, "Conversation not found")
    return {"ok": True}


@router.delete("/conversations/{cid}")
def delete_conversation(request: Request, cid: int) -> dict:
    db = _db(request)
    with db.connect() as conn:
        cur = conn.execute("DELETE FROM conversations WHERE id = ?", (cid,))
        if cur.rowcount == 0:
            raise HTTPException(404, "Conversation not found")
    db.audit("user", "chat.delete", f"conversation:{cid}", level=2)
    return {"ok": True}


@router.get("/search")
def search(request: Request, q: str) -> dict:
    q = q.strip()
    if not q:
        return {"results": []}
    like = f"%{q.replace('%', '').replace('_', '')}%"
    with _db(request).connect() as conn:
        rows = conn.execute(
            "SELECT m.conversation_id, c.title, m.role, substr(m.content, 1, 200) AS snippet, m.created_at "
            "FROM chat_messages m JOIN conversations c ON c.id = m.conversation_id "
            "WHERE m.content LIKE ? ORDER BY m.id DESC LIMIT 30", (like,)).fetchall()
    return {"results": [dict(r) for r in rows]}


@router.post("")
async def chat(request: Request, body: ChatRequest) -> StreamingResponse:
    """Streams newline-delimited JSON events:
    {"type":"start","conversation_id":..,"model":..} · {"type":"token","text":..} ·
    {"type":"done","message_id":..,"stats":{..}} · {"type":"error","message":..}"""
    db = _db(request)
    config = request.app.state.config
    prefs = request.app.state.settings_store.get_all()
    model = await _pick_model(request, body.model, voice=body.voice)
    text = body.message.strip()

    with db.connect() as conn:
        if body.conversation_id is None:
            title = text.replace("\n", " ")[:60]
            cid = conn.execute("INSERT INTO conversations (title, model) VALUES (?, ?)",
                               (title, model)).lastrowid
        else:
            cid = body.conversation_id
            if not conn.execute("SELECT 1 FROM conversations WHERE id = ?", (cid,)).fetchone():
                raise HTTPException(404, "Conversation not found")
        conn.execute("INSERT INTO chat_messages (conversation_id, role, content) VALUES (?, 'user', ?)",
                     (cid, text))
        history = conn.execute(
            "SELECT role, content FROM chat_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?",
            (cid, HISTORY_TURNS)).fetchall()

    messages = [{"role": "system",
                 "content": system_prompt(prefs["display_name"] or "the user", prefs["selected_character"])
                   + (VOICE_STYLE if body.voice else "") + ACTION_HELP
                   + (pc_control.ACTION_HELP if pc_control.mode(db) != "off" else "")}]
    messages += [{"role": r["role"], "content": r["content"]} for r in reversed(history)]
    # Live facts go with the newest message only. The start of the prompt then stays the same from turn to turn,
    # so Ollama reuses what it already read and the first word of the answer comes much sooner.
    messages[-1] = {"role": "user", "content": messages[-1]["content"] + "\n\n---\n(Context for you, not written by "
                    "the user:" + live_context(db) + memory_context(db) + ")"}

    async def stream() -> AsyncIterator[bytes]:
        def event(obj: dict) -> bytes:
            return (json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8")

        yield event({"type": "start", "conversation_id": cid, "model": model})
        parts: list[str] = []
        stats: dict = {}
        hide_tags = TagFilter()  # action tags are carried out, never shown or read aloud
        try:
            async with httpx.AsyncClient(base_url=config.ollama_url, timeout=httpx.Timeout(10, read=300)) as client:
                async with client.stream("POST", "/api/chat", json={
                    "model": model, "messages": messages, "stream": True, "think": False,
                    "keep_alive": "15m",
                }) as resp:
                    if resp.status_code != 200:
                        detail = (await resp.aread()).decode("utf-8", "replace")[:300]
                        raise RuntimeError(f"Ollama answered {resp.status_code}: {detail}")
                    async for line in resp.aiter_lines():
                        if await request.is_disconnected():
                            log.info("Chat stopped by the user")
                            break
                        if not line.strip():
                            continue
                        chunk = json.loads(line)
                        if chunk.get("error"):
                            raise RuntimeError(chunk["error"])
                        piece = (chunk.get("message") or {}).get("content", "")
                        if piece:
                            parts.append(piece)
                            visible = hide_tags.feed(piece)
                            if visible:
                                yield event({"type": "token", "text": visible})
                        if chunk.get("done"):
                            ns = chunk.get("eval_duration") or 0
                            count = chunk.get("eval_count") or 0
                            stats = {"tokens": count,
                                     "tokens_per_second": round(count / (ns / 1e9), 1) if ns else None,
                                     "total_seconds": round((chunk.get("total_duration") or 0) / 1e9, 1)}
        except (httpx.HTTPError, RuntimeError, json.JSONDecodeError) as exc:
            log.warning("Chat failed: %s", exc)
            yield event({"type": "error", "message": f"Local AI error: {exc}"})
        rest = hide_tags.flush()
        if rest:
            yield event({"type": "token", "text": rest})
        raw = "".join(parts)
        done_actions = run_actions(db, raw)
        done_actions += fallback_actions(db, text, raw, done_actions)  # promised but not tagged
        for action in done_actions:
            yield event({"type": "action", **action})
        problems = []
        did = await asyncio.to_thread(pc_control.run_tags, db, raw)  # file search may take seconds
        if not did and pc_control.mode(db) != "off":
            app_name = await asyncio.to_thread(pc_control.guess_app, text, raw)  # the AI forgot its tag
            if app_name:
                did = [pc_control.request(db, "open_app", app_name)]
        for action in did:
            yield event({"type": "action", **action})
            if action.get("status") in ("blocked", "failed"):
                problems.append(action)
        reply = pc_control.strip_tags(strip_tags(raw))
        if problems:  # never leave "I'm opening it" standing when it did not happen: say why, aloud too
            bn = any("\u0980" <= ch <= "\u09ff" for ch in raw + text)
            why = problems[0].get("detail") or ""
            if "Emergency Stop" in why:
                note = ("পারিনি, কারণ Emergency Stop চালু আছে। উপরের সবুজ Resume বোতাম চাপলে আবার কাজ করবে।" if bn
                        else "I couldn't: Emergency Stop is on. Press the green Resume button at the top.")
            else:
                note = f"পারিনি: {why}" if bn else f"I couldn't do that: {why}"
            reply = f"{reply}\n\n{note}".strip()
            yield event({"type": "token", "text": f"\n\n{note}"})
        message_id = None
        if reply:
            with db.connect() as conn:
                message_id = conn.execute(
                    "INSERT INTO chat_messages (conversation_id, role, content, model) "
                    "VALUES (?, 'assistant', ?, ?)", (cid, reply, model)).lastrowid
                conn.execute("UPDATE conversations SET updated_at = datetime('now'), model = ? WHERE id = ?",
                             (model, cid))
        yield event({"type": "done", "message_id": message_id, "stats": stats})

    return StreamingResponse(stream(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
