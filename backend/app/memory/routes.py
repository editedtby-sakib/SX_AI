"""Private memory: things you (or SX AI, when you ask it to) want remembered. Stored only on this PC."""

from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from app.database.db import Database

router = APIRouter(prefix="/api/memory", tags=["memory"])

CATEGORIES = ("personal", "work", "learning", "projects", "ideas", "resources")
Category = Literal["personal", "work", "learning", "projects", "ideas", "resources"]


class MemoryIn(BaseModel):
    category: Category = "personal"
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(default="", max_length=20000)


class MemoryPatch(BaseModel):
    category: Category | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    content: str | None = Field(default=None, max_length=20000)


def _db(request: Request) -> Database:
    return request.app.state.db


def remember(db: Database, category: str, text: str, source: str) -> dict:
    """Saves one memory (used by the chat when the user asks SX AI to remember something)."""
    category = category if category in CATEGORIES else "personal"
    title = text.strip().split("\n")[0][:120]
    with db.connect() as conn:
        same = conn.execute("SELECT id FROM memory_items WHERE title = ?", (title,)).fetchone()
        mid = same["id"] if same else conn.execute(
            "INSERT INTO memory_items (category, title, content, source) VALUES (?, ?, ?, ?)",
            (category, title, text.strip(), source)).lastrowid
    if not same:
        db.audit(source, "memory.create", f"memory:{mid}")
    return {"id": mid, "category": category, "title": title}


def memory_context(db: Database, limit: int = 25) -> str:
    """The newest memories, given to the chat AI so it can use them."""
    with db.connect() as conn:
        rows = conn.execute("SELECT category, content FROM memory_items ORDER BY updated_at DESC, id DESC LIMIT ?",
                            (limit,)).fetchall()
    if not rows:
        return "\n\nSAVED MEMORIES: none yet."
    return "\n\nSAVED MEMORIES (things the user asked you to remember):\n" + "\n".join(
        f"- [{r['category']}] {r['content'][:300]}" for r in rows)


@router.get("")
def list_memory(request: Request, q: str = Query("", max_length=200), category: str = Query("")) -> dict:
    sql, args = "SELECT * FROM memory_items WHERE 1=1", []
    if q.strip():
        sql += " AND (title LIKE ? OR content LIKE ?)"
        args += [f"%{q.strip()}%"] * 2
    if category in CATEGORIES:
        sql += " AND category = ?"
        args.append(category)
    with _db(request).connect() as conn:
        rows = conn.execute(sql + " ORDER BY updated_at DESC, id DESC LIMIT 500", args).fetchall()
    return {"items": [dict(r) for r in rows], "categories": list(CATEGORIES)}


@router.post("", status_code=201)
def create_memory(request: Request, body: MemoryIn) -> dict:
    db = _db(request)
    with db.connect() as conn:
        mid = conn.execute("INSERT INTO memory_items (category, title, content, source) VALUES (?, ?, ?, 'user')",
                           (body.category, body.title.strip(), body.content.strip())).lastrowid
        row = conn.execute("SELECT * FROM memory_items WHERE id = ?", (mid,)).fetchone()
    db.audit("user", "memory.create", f"memory:{mid}")
    return dict(row)


@router.patch("/{mid}")
def update_memory(request: Request, mid: int, body: MemoryPatch) -> dict:
    fields = {k: v for k, v in body.model_dump().items() if v is not None}
    with _db(request).connect() as conn:
        if not conn.execute("SELECT 1 FROM memory_items WHERE id = ?", (mid,)).fetchone():
            raise HTTPException(404, "Memory not found")
        for k, v in fields.items():
            conn.execute(f"UPDATE memory_items SET {k} = ?, updated_at = datetime('now') WHERE id = ?", (v, mid))  # noqa: S608 — k is a fixed field name
        return dict(conn.execute("SELECT * FROM memory_items WHERE id = ?", (mid,)).fetchone())


@router.delete("/{mid}", status_code=204)
def delete_memory(request: Request, mid: int) -> Response:
    db = _db(request)
    with db.connect() as conn:
        if conn.execute("DELETE FROM memory_items WHERE id = ?", (mid,)).rowcount == 0:
            raise HTTPException(404, "Memory not found")
    db.audit("user", "memory.delete", f"memory:{mid}")
    return Response(status_code=204)


@router.get("/export")
def export_memory(request: Request) -> Response:
    import json

    with _db(request).connect() as conn:
        rows = [dict(r) for r in conn.execute("SELECT category, title, content, source, created_at FROM memory_items")]
    return Response(json.dumps({"sx_ai_memory": 1, "items": rows}, ensure_ascii=False, indent=2),
                    media_type="application/json",
                    headers={"Content-Disposition": 'attachment; filename="sx-ai-memory.json"'})


class ImportBody(BaseModel):
    items: list[MemoryIn] = Field(max_length=5000)


@router.post("/import")
def import_memory(request: Request, body: ImportBody) -> dict:
    added = 0
    db = _db(request)
    with db.connect() as conn:
        for it in body.items:
            if not conn.execute("SELECT 1 FROM memory_items WHERE title = ? AND content = ?",
                                (it.title, it.content)).fetchone():
                conn.execute("INSERT INTO memory_items (category, title, content, source) VALUES (?, ?, ?, 'import')",
                             (it.category, it.title, it.content))
                added += 1
    db.audit("user", "memory.import", details=f"{added} added")
    return {"added": added}
