"""Today's Tasks / Task Manager â€” stored locally in SQLite."""

from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator

router = APIRouter(prefix="/api/tasks", tags=["tasks"])

Priority = Literal["low", "normal", "high"]


def _check_date(v: str | None) -> str | None:
    if v in (None, ""):
        return None
    date.fromisoformat(v)  # raises ValueError â†’ 422
    return v


def _check_time(v: str | None) -> str | None:
    if v in (None, ""):
        return None
    hh, mm = v.split(":")
    if not (0 <= int(hh) <= 23 and 0 <= int(mm) <= 59 and len(hh) == 2 and len(mm) == 2):
        raise ValueError("time must be HH:MM")
    return v


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str = Field(default="", max_length=4000)
    priority: Priority = "normal"
    due_date: str | None = None
    due_time: str | None = None

    @field_validator("due_date")
    @classmethod
    def _valid_date(cls, v: str | None) -> str | None:
        return _check_date(v)

    @field_validator("due_time")
    @classmethod
    def _valid_time(cls, v: str | None) -> str | None:
        return _check_time(v)


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    notes: str | None = Field(default=None, max_length=4000)
    priority: Priority | None = None
    due_date: str | None = None
    due_time: str | None = None
    completed: bool | None = None

    @field_validator("due_date")
    @classmethod
    def _valid_date(cls, v: str | None) -> str | None:
        return _check_date(v)

    @field_validator("due_time")
    @classmethod
    def _valid_time(cls, v: str | None) -> str | None:
        return _check_time(v)


def _row(r) -> dict:
    d = dict(r)
    d["completed"] = bool(d["completed"])
    return d


_ORDER = (
    " ORDER BY completed ASC, due_date IS NULL, due_date, due_time IS NULL, due_time,"
    " CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, id"
)


@router.get("")
def list_tasks(request: Request, scope: Literal["today", "all"] = Query("all")) -> dict:
    db = request.app.state.db
    today = date.today().isoformat()
    with db.connect() as conn:
        if scope == "today":
            rows = conn.execute(
                "SELECT * FROM tasks WHERE due_date = ? OR (due_date IS NULL AND "
                "(completed = 0 OR date(completed_at, 'localtime') = ?))" + _ORDER,
                (today, today),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM tasks" + _ORDER).fetchall()
    tasks = [_row(r) for r in rows]
    done = sum(1 for t in tasks if t["completed"])
    return {"scope": scope, "date": today, "total": len(tasks), "completed": done, "tasks": tasks}


@router.post("", status_code=201)
def create_task(request: Request, body: TaskCreate) -> dict:
    db = request.app.state.db
    with db.connect() as conn:
        cur = conn.execute(
            "INSERT INTO tasks (title, notes, priority, due_date, due_time) VALUES (?, ?, ?, ?, ?)",
            (body.title.strip(), body.notes, body.priority, body.due_date, body.due_time),
        )
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (cur.lastrowid,)).fetchone()
    db.audit("user", "task.create", f"task:{row['id']}")
    return _row(row)


@router.patch("/{task_id}")
def update_task(request: Request, task_id: int, body: TaskUpdate) -> dict:
    db = request.app.state.db
    changes = body.model_dump(exclude_unset=True)
    if "title" in changes and changes["title"] is not None:
        changes["title"] = changes["title"].strip()
    with db.connect() as conn:
        if conn.execute("SELECT 1 FROM tasks WHERE id = ?", (task_id,)).fetchone() is None:
            raise HTTPException(404, "Task not found")
        sets, params = [], []
        for key, value in changes.items():
            if key == "completed":
                sets.append("completed = ?")
                params.append(1 if value else 0)
                sets.append("completed_at = " + ("datetime('now')" if value else "NULL"))
            elif key in ("title", "priority") and value is None:
                continue
            else:
                sets.append(f"{key} = ?")
                params.append(value)
        if sets:
            sets.append("updated_at = datetime('now')")
            conn.execute(f"UPDATE tasks SET {', '.join(sets)} WHERE id = ?", (*params, task_id))
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    db.audit("user", "task.update", f"task:{task_id}", details=",".join(sorted(changes)))
    return _row(row)


@router.delete("/{task_id}", status_code=204)
def delete_task(request: Request, task_id: int) -> None:
    db = request.app.state.db
    with db.connect() as conn:
        cur = conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        if cur.rowcount == 0:
            raise HTTPException(404, "Task not found")
    db.audit("user", "task.delete", f"task:{task_id}", level=2)
