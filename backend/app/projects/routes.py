"""Projects with a simple board (To do · Doing · Done). Stored only on this PC."""

import re
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator

router = APIRouter(prefix="/api/projects", tags=["projects"])
Status = Literal["todo", "doing", "done"]
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _date(v: str | None) -> str | None:
    if v in (None, ""):
        return None
    if not DATE.match(v):
        raise ValueError("Use YYYY-MM-DD")
    return v


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    notes: str = Field(default="", max_length=20000)
    deadline: str | None = None
    _d = field_validator("deadline")(classmethod(lambda cls, v: _date(v)))


class ProjectPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    notes: str | None = Field(default=None, max_length=20000)
    deadline: str | None = None
    archived: bool | None = None
    _d = field_validator("deadline")(classmethod(lambda cls, v: _date(v)))


class CardIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    status: Status = "todo"
    due_date: str | None = None
    _d = field_validator("due_date")(classmethod(lambda cls, v: _date(v)))


class CardPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    status: Status | None = None
    due_date: str | None = None
    _d = field_validator("due_date")(classmethod(lambda cls, v: _date(v)))


def _project(conn, pid: int) -> dict:
    row = conn.execute("SELECT * FROM projects WHERE id = ?", (pid,)).fetchone()
    if not row:
        raise HTTPException(404, "Project not found")
    cards = conn.execute("SELECT * FROM project_cards WHERE project_id = ? ORDER BY id", (pid,)).fetchall()
    return {**dict(row), "cards": [dict(c) for c in cards]}


def add_project(db, name: str, source: str = "user") -> dict:
    with db.connect() as conn:
        same = conn.execute("SELECT id FROM projects WHERE name = ? AND archived = 0", (name,)).fetchone()
        pid = same["id"] if same else conn.execute("INSERT INTO projects (name) VALUES (?)", (name,)).lastrowid
    if not same:
        db.audit(source, "project.create", f"project:{pid}")
    return {"id": pid, "name": name}


@router.get("")
def list_projects(request: Request) -> dict:
    with request.app.state.db.connect() as conn:
        ids = [r["id"] for r in conn.execute("SELECT id FROM projects ORDER BY archived, deadline IS NULL, deadline, id DESC")]
        return {"projects": [_project(conn, i) for i in ids]}


@router.post("", status_code=201)
def create_project(request: Request, body: ProjectIn) -> dict:
    db = request.app.state.db
    with db.connect() as conn:
        pid = conn.execute("INSERT INTO projects (name, notes, deadline) VALUES (?, ?, ?)",
                           (body.name.strip(), body.notes, body.deadline)).lastrowid
        out = _project(conn, pid)
    db.audit("user", "project.create", f"project:{pid}")
    return out


@router.patch("/{pid}")
def update_project(request: Request, pid: int, body: ProjectPatch) -> dict:
    fields = body.model_dump(exclude_unset=True)
    with request.app.state.db.connect() as conn:
        _project(conn, pid)
        for k, v in fields.items():
            conn.execute(f"UPDATE projects SET {k} = ?, updated_at = datetime('now') WHERE id = ?",  # noqa: S608 — fixed field names
                         (int(v) if isinstance(v, bool) else v, pid))
        return _project(conn, pid)


@router.delete("/{pid}", status_code=204)
def delete_project(request: Request, pid: int) -> Response:
    db = request.app.state.db
    with db.connect() as conn:
        if conn.execute("DELETE FROM projects WHERE id = ?", (pid,)).rowcount == 0:
            raise HTTPException(404, "Project not found")
    db.audit("user", "project.delete", f"project:{pid}")
    return Response(status_code=204)


@router.post("/{pid}/cards", status_code=201)
def add_card(request: Request, pid: int, body: CardIn) -> dict:
    with request.app.state.db.connect() as conn:
        _project(conn, pid)
        conn.execute("INSERT INTO project_cards (project_id, title, status, due_date) VALUES (?, ?, ?, ?)",
                     (pid, body.title.strip(), body.status, body.due_date))
        return _project(conn, pid)


@router.patch("/cards/{cid}")
def update_card(request: Request, cid: int, body: CardPatch) -> dict:
    fields = body.model_dump(exclude_unset=True)
    with request.app.state.db.connect() as conn:
        row = conn.execute("SELECT project_id FROM project_cards WHERE id = ?", (cid,)).fetchone()
        if not row:
            raise HTTPException(404, "Card not found")
        for k, v in fields.items():
            conn.execute(f"UPDATE project_cards SET {k} = ?, updated_at = datetime('now') WHERE id = ?", (v, cid))  # noqa: S608
        return _project(conn, row["project_id"])


@router.delete("/cards/{cid}")
def delete_card(request: Request, cid: int) -> dict:
    with request.app.state.db.connect() as conn:
        row = conn.execute("SELECT project_id FROM project_cards WHERE id = ?", (cid,)).fetchone()
        if not row:
            raise HTTPException(404, "Card not found")
        conn.execute("DELETE FROM project_cards WHERE id = ?", (cid,))
        return _project(conn, row["project_id"])
