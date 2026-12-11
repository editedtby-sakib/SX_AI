"""Automation: reminders and scheduled PC actions that run by themselves at a time you choose.

A small background thread checks every 20 seconds. Scheduled PC actions go through the PC Control Agent, so
Emergency Stop and the agent's mode still apply, and only safe actions can be scheduled (never close, lock,
delete or install). Reminders appear as notifications in SX AI (PC and phone) and are read aloud on the PC.
Tasks with a time also remind you when that time comes.
"""

import logging
import re
import threading
import time
from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field, field_validator

from app.agents import pc_control
from app.database.db import Database

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/automation", tags=["automation"])

ACTIONS = ("remind", "open_app", "open_folder", "open_website", "web_search", "youtube_search", "media_play_pause",
           "volume_up", "volume_down", "mute", "screenshot", "show_desktop")
NO_ARG = {"media_play_pause", "volume_up", "volume_down", "mute", "screenshot", "show_desktop"}
TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

_events: list[dict] = []  # reminders waiting to be shown (kept 1 hour)
_events_lock = threading.Lock()
_event_id = 0
_reminded_tasks: set[tuple[int, str]] = set()


class AutomationIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    action: Literal[ACTIONS] = "remind"  # type: ignore[valid-type]
    arg: str = Field(default="", max_length=300)
    at_time: str
    days: Literal["daily", "weekdays", "weekends", "once"] = "daily"
    on_date: str | None = None
    enabled: bool = True

    @field_validator("at_time")
    @classmethod
    def _t(cls, v: str) -> str:
        if not TIME.match(v):
            raise ValueError("Use HH:MM (24-hour)")
        return v

    @field_validator("on_date")
    @classmethod
    def _d(cls, v: str | None) -> str | None:
        if v in (None, ""):
            return None
        date.fromisoformat(v)
        return v


class AutomationPatch(BaseModel):
    enabled: bool | None = None
    name: str | None = Field(default=None, min_length=1, max_length=120)
    at_time: str | None = None
    arg: str | None = Field(default=None, max_length=300)

    @field_validator("at_time")
    @classmethod
    def _t(cls, v: str | None) -> str | None:
        if v is not None and not TIME.match(v):
            raise ValueError("Use HH:MM (24-hour)")
        return v


def push_event(title: str, message: str, kind: str = "reminder") -> dict:
    global _event_id
    with _events_lock:
        _event_id += 1
        ev = {"id": _event_id, "ts": time.time(), "kind": kind, "title": title, "message": message}
        _events.append(ev)
        cutoff = time.time() - 3600
        _events[:] = [e for e in _events if e["ts"] > cutoff]
    return ev


def _due(row, now: datetime) -> bool:
    if not row["enabled"] or row["at_time"] != now.strftime("%H:%M"):
        return False
    if row["last_run"] and row["last_run"][:16] == now.strftime("%Y-%m-%d %H:%M"):
        return False  # already ran this minute
    wd = now.weekday()
    return {"daily": True, "weekdays": wd < 5, "weekends": wd >= 5,
            "once": row["on_date"] in (None, now.date().isoformat())}[row["days"]]


def run_one(db: Database, row: dict, actor: str = "automation", now: datetime | None = None) -> dict:
    """Runs one automation now and records the result."""
    if row["action"] == "remind":
        push_event(row["name"], row["arg"] or row["name"])
        out = {"status": "done", "label": f"Reminder: {row['name']}"}
    else:
        out = pc_control.request(db, row["action"], row["arg"], actor=actor)
        if out.get("status") == "pending":  # an automation never leaves a request waiting
            pc_control.decide(db, out["id"], False)
            out = {**out, "status": "failed", "detail": "This action needs your approval, so it can't be automated."}
        push_event(row["name"], out.get("label", "") + (f" — {out['detail']}" if out.get("detail") else ""), kind="automation")
    result = "ok" if out.get("status") == "done" else out.get("status", "failed")
    with db.connect() as conn:
        conn.execute("UPDATE automations SET last_run = ? WHERE id = ?", ((now or datetime.now()).strftime("%Y-%m-%d %H:%M:%S"), row["id"]))
        if row["days"] == "once" and actor == "automation":
            conn.execute("UPDATE automations SET enabled = 0 WHERE id = ?", (row["id"],))
        conn.execute("INSERT INTO automation_runs (automation_id, name, result, details) VALUES (?, ?, ?, ?)",
                     (row["id"], row["name"], result, out.get("detail", "") or out.get("label", "")))
    return out


def tick(db: Database, now: datetime | None = None) -> int:
    """One check: runs whatever is due now. Returns how many ran."""
    now = now or datetime.now()
    ran = 0
    with db.connect() as conn:
        rows = [dict(r) for r in conn.execute("SELECT * FROM automations WHERE enabled = 1")]
        tasks = conn.execute("SELECT id, title, due_time FROM tasks WHERE completed = 0 AND due_date = ? AND due_time = ?",
                             (now.date().isoformat(), now.strftime("%H:%M"))).fetchall()
    for row in rows:
        if _due(row, now):
            try:
                run_one(db, row, now=now)
            except Exception as exc:  # one broken automation must not stop the others
                log.warning("Automation %s failed: %s", row["id"], exc)
            ran += 1
    for t in tasks:
        key = (t["id"], now.strftime("%Y-%m-%d %H:%M"))
        if key not in _reminded_tasks:
            _reminded_tasks.add(key)
            push_event(f"Task: {t['title']}", f"{t['title']} — {t['due_time']}", kind="task")
            ran += 1
    return ran


def start_scheduler(db: Database) -> None:
    def loop() -> None:
        while True:
            try:
                tick(db)
            except Exception as exc:
                log.warning("Automation check failed: %s", exc)
            time.sleep(20 - (time.time() % 20) + 0.5)

    threading.Thread(target=loop, name="sx-ai-automation", daemon=True).start()
    log.info("Automation scheduler started")


def add_reminder(db: Database, at: str, text: str, source: str = "ai") -> dict:
    """A one-time reminder (today, or tomorrow if that time has passed). Used by the chat."""
    now = datetime.now()
    when = datetime.combine(now.date(), datetime.strptime(at, "%H:%M").time())
    if when <= now:
        when += timedelta(days=1)
    with db.connect() as conn:
        aid = conn.execute("INSERT INTO automations (name, action, arg, at_time, days, on_date) VALUES (?, 'remind', ?, ?, 'once', ?)",
                           (text[:120], text, at, when.date().isoformat())).lastrowid
    db.audit(source, "automation.create", f"automation:{aid}", details=f"reminder {when:%Y-%m-%d %H:%M}")
    return {"id": aid, "title": text[:120], "time": at, "date": when.date().isoformat()}


# ---------------- API ----------------

@router.get("")
def list_automations(request: Request) -> dict:
    with request.app.state.db.connect() as conn:
        rows = [dict(r) for r in conn.execute("SELECT * FROM automations ORDER BY enabled DESC, at_time")]
        runs = [dict(r) for r in conn.execute("SELECT * FROM automation_runs ORDER BY id DESC LIMIT 30")]
    return {"automations": rows, "runs": runs, "actions": list(ACTIONS)}


@router.post("", status_code=201)
def create(request: Request, body: AutomationIn) -> dict:
    if body.action not in NO_ARG and not body.arg.strip() and body.action != "remind":
        raise HTTPException(422, "Say what to open or search.")
    db = request.app.state.db
    with db.connect() as conn:
        aid = conn.execute("INSERT INTO automations (name, action, arg, at_time, days, on_date, enabled) VALUES (?, ?, ?, ?, ?, ?, ?)",
                           (body.name.strip(), body.action, body.arg.strip(), body.at_time, body.days, body.on_date,
                            int(body.enabled))).lastrowid
        row = dict(conn.execute("SELECT * FROM automations WHERE id = ?", (aid,)).fetchone())
    db.audit("user", "automation.create", f"automation:{aid}", details=f"{body.action} at {body.at_time} {body.days}")
    return row


@router.patch("/{aid}")
def update(request: Request, aid: int, body: AutomationPatch) -> dict:
    fields = body.model_dump(exclude_unset=True)
    with request.app.state.db.connect() as conn:
        if not conn.execute("SELECT 1 FROM automations WHERE id = ?", (aid,)).fetchone():
            raise HTTPException(404, "Automation not found")
        for k, v in fields.items():
            conn.execute(f"UPDATE automations SET {k} = ? WHERE id = ?", (int(v) if isinstance(v, bool) else v, aid))  # noqa: S608
        return dict(conn.execute("SELECT * FROM automations WHERE id = ?", (aid,)).fetchone())


@router.delete("/{aid}", status_code=204)
def delete(request: Request, aid: int) -> Response:
    db = request.app.state.db
    with db.connect() as conn:
        if conn.execute("DELETE FROM automations WHERE id = ?", (aid,)).rowcount == 0:
            raise HTTPException(404, "Automation not found")
    db.audit("user", "automation.delete", f"automation:{aid}")
    return Response(status_code=204)


@router.post("/{aid}/run")
def run_now(request: Request, aid: int) -> dict:
    db = request.app.state.db
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM automations WHERE id = ?", (aid,)).fetchone()
    if not row:
        raise HTTPException(404, "Automation not found")
    return run_one(db, dict(row), actor="user")


@router.get("/events")
def events(after: int = Query(0, ge=0)) -> dict:
    with _events_lock:
        return {"events": [e for e in _events if e["id"] > after], "last": _event_id}
