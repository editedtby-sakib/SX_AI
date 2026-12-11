"""Phone access: use SX AI from your phone over your home Wi-Fi.

Security model
- Off by default. When off, SX AI listens on 127.0.0.1 only, so nothing outside this PC can reach it.
- When on, SX AI also listens on your home network, but every request from another device must carry
  a pairing token (256-bit random). Only a SHA-256 hash of the token is stored.
- Pairing a new phone replaces the old token, so the old link stops working at once.
- A phone can only use an allow-list: health, PC status, AI status, chat and tasks.
- "Full control from phone" (a separate switch on the PC, off by default) lets the paired phone use the
  whole SX AI like the PC does. Phone access itself (turning it on/off, pairing, the switch) stays PC-only.
- Every refused request from another device is written to the audit log.
- The iPhone Home Screen app has its own storage, so it can also pair with a 6-digit code shown on the PC.
  The code works for up to 3 places on the phone (Safari, the Home Screen app, the secure page) within
  10 minutes, allows 5 wrong tries, and lives only in memory.
"""

import hashlib
import hmac
import ipaddress
import secrets
import socket
import threading
import time
from datetime import datetime

import psutil
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

from app.database.db import Database
from app.security.tls import ca_der, ca_fingerprint, ensure_certs

router = APIRouter(prefix="/api/phone", tags=["phone"])

TOKEN_HEADER = "X-SX-Token"
LOCAL_CLIENTS = {"127.0.0.1", "::1", "localhost", "testclient"}

# API paths another device may use with a valid token: (method, path prefix).
PHONE_API = (
    ("GET", "/api/phone/hello"),
    ("GET", "/api/health"),
    ("GET", "/api/system"),
    ("GET", "/api/ai/status"),
    ("GET", "/api/settings"),
    ("POST", "/api/chat"),
    ("GET", "/api/chat/"),
    ("GET", "/api/tasks"),
    ("POST", "/api/tasks"),
    ("PATCH", "/api/tasks/"),
    ("GET", "/api/voice/status"),
    ("POST", "/api/voice/speak"),  # Bangla read-aloud: phones have no Bangla voice of their own
    ("POST", "/api/voice/transcribe"),  # talk to SX AI from the phone (audio in memory only, never saved)
    ("GET", "/api/agent/status"),
    ("GET", "/api/automation/events"),
    ("POST", "/api/chat/warm"),  # reminders show on the phone too
    ("POST", "/api/agent/pending/"),  # Approve / Deny what SX AI asked to do on the PC
    ("POST", "/api/agent/open-file"),
    ("POST", "/api/agent/stop"),  # Emergency Stop works from the phone too
)

# With full control on, a paired phone may use every API except these (phone access stays PC-only).
PC_ONLY_PREFIXES = ("/api/phone/",)
PHONE_SELF = ("/api/phone/hello",)

# Pages and files a phone may open before it is paired (they hold no data).
PUBLIC_PATHS = ("/phone", "/favicon.svg", "/sxai.ico", "/manifest.webmanifest", "/apple-touch-icon.png",
                "/icon-192.png", "/icon-512.png", "/api/phone/claim", "/api/phone/ca.crt")

CODE_TTL = 600  # seconds
CODE_TRIES = 5
CODE_USES = 3  # Safari, the Home Screen app and the secure (https) page each keep their own storage
_code_lock = threading.Lock()
_pending: dict = {}  # {"code": str, "token": str, "expires": float, "tries": int} — memory only


def _get(db: Database, key: str) -> str | None:
    with db.connect() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else None


def _set(db: Database, key: str, value: str | None) -> None:
    with db.connect() as conn:
        if value is None:
            conn.execute("DELETE FROM settings WHERE key = ?", (key,))
        else:
            conn.execute(
                "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now')) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                (key, value))


def is_enabled(db: Database) -> bool:
    return _get(db, "_phone_enabled") == "1"


def full_control(db: Database) -> bool:
    return _get(db, "_phone_full_control") == "1"


def _phone_may(db: Database, method: str, path: str) -> bool:
    if any(method == m and (path == p or path.startswith(p)) for m, p in PHONE_API):
        return True
    if method == "POST" and path.startswith("/api/ai/models/") and path.endswith("/load"):
        return True  # waking the model makes the first voice answer fast; unloading stays PC-only
    if not full_control(db) or not path.startswith("/api/"):
        return False
    return path in PHONE_SELF or not path.startswith(PC_ONLY_PREFIXES)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def token_valid(db: Database, token: str | None) -> bool:
    stored = _get(db, "_phone_token_hash")
    return bool(token and stored and hmac.compare_digest(_hash(token), stored))


def lan_addresses() -> list[str]:
    """Private IPv4 addresses of this PC's active network adapters."""
    found: list[str] = []
    stats = psutil.net_if_stats()
    for name, addrs in psutil.net_if_addrs().items():
        if not (stats.get(name) and stats[name].isup):
            continue
        for a in addrs:
            if a.family == socket.AF_INET:
                ip = ipaddress.ip_address(a.address)
                if ip.is_private and not ip.is_loopback and not ip.is_link_local:
                    found.append(a.address)
    return found


def primary_lan_ip() -> str | None:
    """The address other devices on the home network use to reach this PC (no packet is sent)."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            ip = s.getsockname()[0]
        return ip if ipaddress.ip_address(ip).is_private else None
    except OSError:
        addrs = lan_addresses()
        return addrs[0] if addrs else None


def is_local(request: Request) -> bool:
    return (request.client.host if request.client else "") in LOCAL_CLIENTS


async def phone_guard(request: Request, call_next):
    """Runs on every request. Requests from this PC pass; others need phone access and a token."""
    if is_local(request):
        return await call_next(request)
    db: Database = request.app.state.db
    path, method = request.url.path, request.method
    client = request.client.host if request.client else "?"

    def refuse(status: int, why: str):
        db.audit(f"device:{client}", "phone.refused", f"{method} {path}", level=3, result="denied", details=why)
        return JSONResponse({"detail": why}, status_code=status)

    if not is_enabled(db):
        return refuse(403, "Phone access is turned off on the PC.")
    if path in PUBLIC_PATHS or path.startswith("/assets/"):
        return await call_next(request)
    if not _phone_may(db, method, path):
        return refuse(403, "This action is only allowed on the PC.")
    if not token_valid(db, request.headers.get(TOKEN_HEADER)):
        return refuse(401, "This phone is not paired. Scan the QR code in SX AI Settings → Phone Access.")
    return await call_next(request)


# ---------------- endpoints ----------------

class EnableRequest(BaseModel):
    enabled: bool


def _require_pc(request: Request) -> None:
    if not is_local(request):
        raise HTTPException(403, "Only allowed on the PC.")


def _status(request: Request) -> dict:
    db = request.app.state.db
    config = request.app.state.config
    listening_lan = config.host in ("0.0.0.0", "::")
    return {
        "enabled": is_enabled(db),
        "full_control": full_control(db),
        "listening_on_network": listening_lan,
        "restart_needed": is_enabled(db) != listening_lan,
        "paired": _get(db, "_phone_token_hash") is not None,
        "paired_at": _get(db, "_phone_paired_at"),
        "lan_ip": primary_lan_ip(),
        "port": config.port,
        "https_port": config.https_port,
        # the secure address (needed for the iPhone microphone) runs while phone access is on
        "https_ready": listening_lan and ca_der(config.data_dir) is not None,
        "ca_fingerprint": ca_fingerprint(config.data_dir),
    }


@router.get("/status")
def status(request: Request) -> dict:
    _require_pc(request)
    return _status(request)


@router.post("/enable")
def enable(request: Request, body: EnableRequest) -> dict:
    _require_pc(request)
    db = request.app.state.db
    _set(db, "_phone_enabled", "1" if body.enabled else "0")
    db.audit("user", "phone.enable" if body.enabled else "phone.disable", level=3)
    return _status(request)


@router.post("/full-control")
def set_full_control(request: Request, body: EnableRequest) -> dict:
    """PC only: let the paired phone use all of SX AI (every page), not just chat, tasks and status."""
    _require_pc(request)
    db = request.app.state.db
    _set(db, "_phone_full_control", "1" if body.enabled else "0")
    db.audit("user", "phone.full_control.on" if body.enabled else "phone.full_control.off", level=3)
    return _status(request)


@router.post("/pair")
def pair(request: Request) -> dict:
    """Create a new pairing link (the previous phone link stops working)."""
    _require_pc(request)
    db = request.app.state.db
    ip = primary_lan_ip()
    if not ip:
        raise HTTPException(409, "This PC is not connected to a home network.")
    token = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    with _code_lock:
        _pending.clear()
        _pending.update(code=code, token=token, expires=time.time() + CODE_TTL, tries=0)
    _set(db, "_phone_token_hash", _hash(token))
    _set(db, "_phone_paired_at", datetime.now().isoformat(timespec="minutes"))
    db.audit("user", "phone.pair", level=3)
    config = request.app.state.config
    status = _status(request)
    # The QR opens the plain address, which works on every phone at once. Talking needs the secure
    # address; the phone page itself walks through that (certificate, then the secure link).
    url = f"http://{ip}:{config.port}/phone#t={token}"
    return {"url": url, "qr_svg": _qr_svg(url), "code": code, "code_expires_in": CODE_TTL, **status}


def _qr_svg(text: str) -> str:
    import segno  # imported here so the rest of SX AI works without it

    # omitsize → a viewBox, so the code scales to its box without being cropped.
    # border=4 is the quiet zone phone cameras need; plain black on white scans best.
    return segno.make(text, error="m").svg_inline(dark="#000000", light="#ffffff", border=4, omitsize=True)


@router.get("/cert")
def cert_setup(request: Request) -> dict:
    """PC only: QR code for installing the SX AI Home CA on the iPhone (one time), plus its fingerprint."""
    _require_pc(request)
    ip = primary_lan_ip()
    if not ip:
        raise HTTPException(409, "This PC is not connected to a home network.")
    config = request.app.state.config
    if ca_der(config.data_dir) is None:
        ensure_certs(config.data_dir, lan_addresses())
    url = f"http://{ip}:{config.port}/api/phone/ca.crt"
    return {"url": url, "qr_svg": _qr_svg(url), "fingerprint": ca_fingerprint(config.data_dir)}


@router.post("/revoke")
def revoke(request: Request) -> dict:
    _require_pc(request)
    db = request.app.state.db
    _set(db, "_phone_token_hash", None)
    _set(db, "_phone_paired_at", None)
    with _code_lock:
        _pending.clear()
    db.audit("user", "phone.revoke", level=3)
    return _status(request)


@router.get("/ca.crt")
def ca_certificate(request: Request) -> Response:
    """The public part of the SX AI Home CA, for the iPhone to install once (no secrets in it)."""
    data_dir = request.app.state.config.data_dir
    if ca_der(data_dir) is None:
        ensure_certs(data_dir, lan_addresses())
    der = ca_der(data_dir)
    if der is None:
        raise HTTPException(503, "Secure phone address is not available on this PC.")
    request.app.state.db.audit(f"device:{request.client.host if request.client else '?'}", "phone.ca.download")
    return Response(der, media_type="application/x-x509-ca-cert",
                    headers={"Content-Disposition": 'attachment; filename="SX-AI-Home-CA.crt"'})


@router.get("/hello")
def hello(request: Request) -> dict:
    """The phone calls this to check that its pairing still works."""
    prefs = request.app.state.settings_store.get_all()
    config = request.app.state.config
    return {"ok": True, "name": prefs["display_name"], "character": prefs["selected_character"],
            "full_control": full_control(request.app.state.db),
            "https_port": config.https_port if _status(request)["https_ready"] else None}


class ClaimRequest(BaseModel):
    code: str


@router.post("/claim")
def claim(request: Request, body: ClaimRequest) -> dict:
    """The iPhone Home Screen app trades the 6-digit code shown on the PC for the pairing token."""
    db = request.app.state.db
    who = f"device:{request.client.host if request.client else '?'}"
    with _code_lock:
        p = dict(_pending)
        if not p or time.time() > p["expires"]:
            _pending.clear()
            db.audit(who, "phone.claim", level=3, result="denied", details="no valid code")
            raise HTTPException(410, "This code has expired. On the PC press “Pair again” for a new code.")
        if not hmac.compare_digest(body.code.strip(), p["code"]):
            _pending["tries"] = p["tries"] + 1
            if _pending["tries"] >= CODE_TRIES:
                _pending.clear()
            db.audit(who, "phone.claim", level=3, result="denied", details="wrong code")
            raise HTTPException(401, "Wrong code. Check the 6 digits on the PC.")
        _pending["uses"] = p.get("uses", 0) + 1
        if _pending["uses"] >= CODE_USES:
            _pending.clear()
    db.audit(who, "phone.claim", level=3)
    return {"token": p["token"]}