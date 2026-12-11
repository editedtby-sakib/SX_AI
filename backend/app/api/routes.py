"""Health, status, system, AI, settings, memory and audit endpoints."""

import asyncio
import time
from datetime import datetime

from fastapi import APIRouter, Query, Request

from app.agents.registry import list_agents
from app.ai.ollama_client import ollama_status
from app.computer import system_info
from app.core.config import APP_NAME, APP_VERSION
from app.core.settings_store import UserSettingsUpdate

router = APIRouter(prefix="/api")

MEMORY_CATEGORIES = ["personal", "work", "learning", "projects", "ideas", "resources"]


@router.get("/health")
def health(request: Request) -> dict:
    db_ok = request.app.state.db.is_healthy()
    return {
        "status": "ok" if db_ok else "degraded",
        "app": APP_NAME,
        "version": APP_VERSION,
        "uptime_seconds": int(time.time() - request.app.state.started_at),
        "database": "ok" if db_ok else "error",
        "server_time": datetime.now().astimezone().isoformat(),
    }


@router.get("/system")
async def system(request: Request) -> dict:
    return await asyncio.to_thread(system_info.system_snapshot)


@router.get("/system/processes")
async def processes(limit: int = Query(12, ge=1, le=50)) -> dict:
    return {"processes": await asyncio.to_thread(system_info.top_processes, limit)}


@router.get("/system/audio")
async def audio() -> dict:
    return await asyncio.to_thread(system_info.audio_devices)


@router.get("/ai/status")
async def ai_status(request: Request) -> dict:
    local = await ollama_status(request.app.state.config.ollama_url)
    prefs = request.app.state.settings_store.get_all()
    names = [m["name"] for m in local["models"]]
    preferred = prefs["preferred_model"]
    if preferred not in names:
        # Default: the largest installed model that fits in 12 GB VRAM, else the first one.
        fitting = [m for m in local["models"] if (m["size_bytes"] or 0) < 11 * 1024**3]
        fitting.sort(key=lambda m: m["size_bytes"] or 0, reverse=True)
        preferred = (fitting[0]["name"] if fitting else (names[0] if names else ""))
    return {
        "local": local,
        "active_model": preferred or None,
        "cloud": {
            "enabled": False,
            "configured": False,
            "note": "Cloud AI is optional and off by default. It can be added in a later phase.",
        },
        "chat_available": False,
        "chat_phase": 3,
    }


@router.get("/agents")
def agents() -> dict:
    items = list_agents()
    return {"agents": items, "active": sum(1 for a in items if a["status"] == "active")}


@router.get("/settings")
def get_settings(request: Request) -> dict:
    return request.app.state.settings_store.get_all()


@router.put("/settings")
def put_settings(request: Request, body: UserSettingsUpdate) -> dict:
    return request.app.state.settings_store.update(body)


@router.get("/memory/stats")
def memory_stats(request: Request) -> dict:
    with request.app.state.db.connect() as conn:
        rows = conn.execute(
            "SELECT category, COUNT(*) AS n FROM memory_items GROUP BY category"
        ).fetchall()
    counts = {c: 0 for c in MEMORY_CATEGORIES}
    for r in rows:
        counts[r["category"]] = r["n"]
    return {"total": sum(counts.values()), "categories": counts, "feature_phase": 4}


@router.get("/audit")
def audit(request: Request, limit: int = Query(50, ge=1, le=500)) -> dict:
    with request.app.state.db.connect() as conn:
        rows = conn.execute("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return {"entries": [dict(r) for r in rows]}
