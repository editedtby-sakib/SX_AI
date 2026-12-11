"""Health, status, system, AI, settings, memory and audit endpoints."""

import asyncio
import time
from datetime import datetime

import httpx
from fastapi import APIRouter, HTTPException, Query, Request, Response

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
        "chat_available": bool(local["running"] and preferred),
    }


async def _ollama_keep_alive(request: Request, name: str, keep_alive: str | int) -> dict:
    local = await ollama_status(request.app.state.config.ollama_url)
    if not local["running"]:
        raise HTTPException(503, "Local AI (Ollama) is not running.")
    if name not in [m["name"] for m in local["models"]]:
        raise HTTPException(404, "Model is not installed.")
    async with httpx.AsyncClient(base_url=request.app.state.config.ollama_url,
                                 timeout=httpx.Timeout(10, read=180)) as client:
        r = await client.post("/api/generate", json={"model": name, "keep_alive": keep_alive})
        if r.status_code != 200:
            raise HTTPException(502, f"Ollama could not change the model: {r.text[:200]}")
    return {"ok": True}


@router.post("/ai/models/{name}/load")
async def load_model(request: Request, name: str) -> dict:
    """Load a model into GPU memory now so the first reply is fast."""
    result = await _ollama_keep_alive(request, name, "15m")
    request.app.state.db.audit("user", "ai.model.load", name)
    return result


@router.post("/ai/models/{name}/unload")
async def unload_model(request: Request, name: str) -> dict:
    """Free the GPU memory used by a model."""
    result = await _ollama_keep_alive(request, name, 0)
    request.app.state.db.audit("user", "ai.model.unload", name)
    return result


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


# ---------- Profile picture: a photo the user picks, kept only on this PC (data/profile/) ----------

PHOTO_MAX = 5 * 1024 * 1024
PHOTO_TYPES = {b"\x89PNG": "image/png", b"\xff\xd8\xff": "image/jpeg", b"RIFF": "image/webp"}


def _photo_path(request: Request):
    return request.app.state.config.data_dir / "profile" / "photo.bin"


def _photo_type(data: bytes) -> str | None:
    for magic, mime in PHOTO_TYPES.items():
        if data.startswith(magic) and (mime != "image/webp" or data[8:12] == b"WEBP"):
            return mime
    return None


@router.get("/profile/photo")
def get_profile_photo(request: Request) -> Response:
    path = _photo_path(request)
    if not path.exists():
        raise HTTPException(404, "No profile photo")
    data = path.read_bytes()
    return Response(data, media_type=_photo_type(data) or "application/octet-stream",
                    headers={"Cache-Control": "no-cache"})


@router.put("/profile/photo")
async def put_profile_photo(request: Request) -> dict:
    data = await request.body()
    if len(data) > PHOTO_MAX:
        raise HTTPException(413, "The picture is too big (5 MB max).")
    if not _photo_type(data):
        raise HTTPException(400, "Use a PNG, JPG or WebP picture.")
    path = _photo_path(request)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    request.app.state.db.audit("user", "profile.photo.set", f"{len(data)} bytes")
    return request.app.state.settings_store.update(UserSettingsUpdate(avatar="photo"))


@router.delete("/profile/photo")
def delete_profile_photo(request: Request) -> dict:
    _photo_path(request).unlink(missing_ok=True)
    request.app.state.db.audit("user", "profile.photo.remove", "")
    return request.app.state.settings_store.update(UserSettingsUpdate(avatar=""))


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
