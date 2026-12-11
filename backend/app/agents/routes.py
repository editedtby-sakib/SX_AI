"""API for the agents: status, Approve / Deny, Emergency Stop, mode."""

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app.agents import pc_control

router = APIRouter(prefix="/api/agent", tags=["agent"])


def _recent(db, limit: int = 15) -> list[dict]:
    with db.connect() as conn:
        rows = conn.execute(
            "SELECT ts, actor, action, target, result, details FROM audit_log WHERE action LIKE 'agent.%' "
            "ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return [dict(r) for r in rows]


@router.get("/status")
def status(request: Request) -> dict:
    db = request.app.state.db
    return {"mode": pc_control.mode(db), "stopped": pc_control.stopped(db), "pending": pc_control.pending(),
            "recent": _recent(db), "tools": list(pc_control.TOOLS)}


class Decision(BaseModel):
    approve: bool


@router.post("/pending/{pid}")
def decide(request: Request, pid: str, body: Decision) -> dict:
    return pc_control.decide(request.app.state.db, pid, body.approve)


class OpenFile(BaseModel):
    id: str


@router.post("/open-file")
def open_file(request: Request, body: OpenFile) -> dict:
    """A click on a search result. Asks first in "ask" mode; only files from a search can be opened."""
    return pc_control.request(request.app.state.db, "open_file", body.id, actor="user")


class Do(BaseModel):
    tool: str
    arg: str


@router.post("/do")
def do(request: Request, body: Do) -> dict:
    """A button you pressed (Computer Control page): open an app or a folder. Same checks as for the AI."""
    if body.tool not in ("open_app", "open_folder", "open_website"):
        raise HTTPException(422, "Only apps, folders and websites can be opened from here.")
    return pc_control.request(request.app.state.db, body.tool, body.arg[:200], actor="user")


@router.post("/stop")
def stop(request: Request) -> dict:
    pc_control.emergency_stop(request.app.state.db)
    return status(request)


@router.post("/resume")
def resume(request: Request) -> dict:
    pc_control.resume(request.app.state.db)
    return status(request)


class Mode(BaseModel):
    mode: str


@router.put("/mode")
def set_mode(request: Request, body: Mode) -> dict:
    try:
        pc_control.set_mode(request.app.state.db, body.mode)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return status(request)
