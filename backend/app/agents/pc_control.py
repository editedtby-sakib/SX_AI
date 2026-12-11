"""PC Control Agent: the first SX AI agent that really does things on the PC.

What it can do (nothing else, ever):
    open_app      an app from the Windows Start menu (matched by name)       → runs at once
    open_folder   a known folder (Desktop, Downloads, …) or an existing folder → runs at once
    find_files    search your own folders by file name (read only)           → runs at once
    open_website  an https:// address in your browser                        → asks you first
    open_file     a file found by find_files (documents, media, projects)     → asks you first

Safety
- The AI asks with a tag, e.g. [[DO: open_app | Premiere Pro]]. SX AI checks it strictly against this list.
  A program, command or path the AI invents is never run: apps come only from the Start menu, files only from
  a search result, and program files (.exe, .bat, .ps1, …) are never opened.
- Mode "ask" makes every action wait for Approve; mode "off" turns the agent off.
- Emergency Stop blocks every action at once and throws away waiting ones, until you press Resume.
- Every action, allowed or refused, is written to the audit log.
"""

import os
import re
import secrets
import subprocess
import threading
import time
from pathlib import Path

from app.database.db import Database

TOOLS = ("open_app", "open_folder", "find_files", "open_website", "open_file")
ASK_FIRST = {"open_website", "open_file"}
TAG = re.compile(r"\[\[\s*DO\s*:\s*([a-z_]{3,20})\s*(?:\|\s*([^\]\n]{0,300}?))?\s*\]\]")
MAX_PER_REPLY = 3
PENDING_TTL = 300  # seconds an action waits for Approve

HOME = Path.home()
KNOWN_FOLDERS = {
    "desktop": HOME / "Desktop", "downloads": HOME / "Downloads", "documents": HOME / "Documents",
    "videos": HOME / "Videos", "pictures": HOME / "Pictures", "music": HOME / "Music", "home": HOME,
}
# OneDrive moves Desktop/Documents/Pictures on many PCs.
for _name in ("Desktop", "Documents", "Pictures"):
    _od = HOME / "OneDrive" / _name
    if _od.is_dir():
        KNOWN_FOLDERS[_name.lower()] = _od
BANGLA_FOLDERS = {"ডেস্কটপ": "desktop", "ডাউনলোড": "downloads", "ডকুমেন্ট": "documents", "ভিডিও": "videos",
                  "ছবি": "pictures", "পিকচার": "pictures", "গান": "music", "মিউজিক": "music"}
NEVER_OPEN = {".exe", ".bat", ".cmd", ".com", ".ps1", ".vbs", ".vbe", ".js", ".jse", ".wsf", ".wsh", ".msi",
              ".msp", ".scr", ".pif", ".reg", ".lnk", ".url", ".hta", ".cpl", ".jar", ".dll", ".sys", ".inf"}
SYSTEM_DIRS = [Path(os.environ.get("WINDIR", r"C:\Windows")), Path(os.environ.get("ProgramFiles", r"C:\Program Files")),
               Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")), Path(r"C:\ProgramData")]
START_MENUS = [Path(os.environ.get("ProgramData", r"C:\ProgramData")) / "Microsoft/Windows/Start Menu/Programs",
               Path(os.environ.get("APPDATA", str(HOME / "AppData/Roaming"))) / "Microsoft/Windows/Start Menu/Programs"]

ACTION_HELP = (
    " You are also SX AI's PC Control Agent. You can do these things on the user's PC when they ask, by writing a "
    "tag on its own line at the very end of your reply: "
    "[[DO: open_app | app name]] opens an installed app (e.g. Premiere Pro, Chrome, Notepad, Calculator); "
    "[[DO: open_folder | Desktop/Downloads/Documents/Videos/Pictures/Music or a full folder path]]; "
    "[[DO: find_files | words in the file name]] searches the user's folders; "
    "[[DO: open_website | https://address]] opens a website after the user approves. "
    "Use a tag only when the user asks for that action, at most 3 per reply, and say briefly what you are doing "
    "(e.g. 'Premiere Pro খুলছি'). Write app names in English letters. You cannot delete, move, install or run "
    "anything else, and you never type into apps; if asked, say that is not possible yet."
)

_lock = threading.Lock()
_pending: dict[str, dict] = {}       # id → {"tool", "arg", "label", "expires"}
_found: dict[str, Path] = {}         # id → file from the last searches (open_file only accepts these)


# ---------------- settings ----------------

def _get(db: Database, key: str, default: str) -> str:
    with db.connect() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def _set(db: Database, key: str, value: str) -> None:
    with db.connect() as conn:
        conn.execute("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now')) "
                     "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                     (key, value))


def mode(db: Database) -> str:
    """normal: safe actions run, others ask · ask: everything asks · off: no actions."""
    m = _get(db, "_agent_mode", "normal")
    return m if m in ("normal", "ask", "off") else "normal"


def set_mode(db: Database, value: str) -> None:
    if value not in ("normal", "ask", "off"):
        raise ValueError("mode must be normal, ask or off")
    _set(db, "_agent_mode", value)
    db.audit("user", "agent.mode", value, level=3)


def stopped(db: Database) -> bool:
    return _get(db, "_agent_stopped", "0") == "1"


def emergency_stop(db: Database) -> None:
    _set(db, "_agent_stopped", "1")
    with _lock:
        _pending.clear()
    db.audit("user", "agent.emergency_stop", level=4)


def resume(db: Database) -> None:
    _set(db, "_agent_stopped", "0")
    db.audit("user", "agent.resume", level=3)


def pending() -> list[dict]:
    now = time.time()
    with _lock:
        for k in [k for k, v in _pending.items() if v["expires"] < now]:
            del _pending[k]
        return [{"id": k, "tool": v["tool"], "label": v["label"]} for k, v in _pending.items()]


# ---------------- the tools ----------------

_apps_cache: tuple[float, dict[str, str]] = (0.0, {})


def _start_menu_apps() -> dict[str, str]:
    """Every app the Windows Start menu lists (classic and Microsoft Store apps): name → launch target.

    Targets come only from Windows itself (Get-StartApps / Start-menu shortcuts), never from the AI.
    """
    global _apps_cache
    if time.time() - _apps_cache[0] < 300 and _apps_cache[1]:
        return _apps_cache[1]
    apps: dict[str, str] = {}
    try:
        import json as _json

        r = subprocess.run(  # noqa: S603,S607 — fixed read-only command
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
             "Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress"],
            capture_output=True, text=True, encoding="utf-8", timeout=20,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        for a in _json.loads(r.stdout or "[]"):
            name, app_id = a.get("Name"), a.get("AppID")
            if name and app_id and "uninstall" not in name.lower() and not app_id.lower().startswith("http"):
                apps.setdefault(name, f"shell:AppsFolder\\{app_id}")
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    for root in START_MENUS:  # fallback when the list above is not available
        if root.is_dir():
            for p in root.rglob("*.lnk"):
                if "uninstall" not in p.stem.lower():
                    apps.setdefault(p.stem, str(p))
    _apps_cache = (time.time(), apps)
    return apps


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def find_app(name: str) -> tuple[str, str] | None:
    want = _norm(name)
    if not want:
        return None
    apps = _start_menu_apps()
    best: tuple[int, str, str] | None = None
    for title, path in apps.items():
        t = _norm(title)
        if t == want:
            score = 0
        elif t.startswith(want) or want in t:
            score = 1 + len(t) - len(want)          # shortest title containing the words wins
        elif all(w in t.split() for w in want.split()):
            score = 50 + len(t)
        else:
            continue
        if best is None or score < best[0]:
            best = (score, title, path)
    return (best[1], best[2]) if best else None


def _folder(arg: str) -> Path | None:
    a = arg.strip().strip('"')
    key = BANGLA_FOLDERS.get(a, a.lower())
    if key in KNOWN_FOLDERS:
        return KNOWN_FOLDERS[key]
    p = Path(a)
    if p.is_absolute() and p.is_dir():
        rp = p.resolve()
        if not any(rp == s or s in rp.parents for s in SYSTEM_DIRS):
            return rp
    return None


def search_files(query: str, limit: int = 12, budget_s: float = 4.0) -> list[dict]:
    words = [w for w in _norm(query).split() if len(w) > 1] or [query.lower().strip()]
    roots = [KNOWN_FOLDERS[k] for k in ("desktop", "downloads", "documents", "videos", "pictures", "music")]
    roots += [Path(f"{d}:\\") for d in "DEFGH" if Path(f"{d}:\\").exists()]
    seen, out = set(), []
    t0 = time.time()
    for root in roots:
        if not root.is_dir():
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if not d.startswith((".", "$")) and d.lower() not in
                           ("node_modules", "appdata", "windows", "program files", "program files (x86)",
                            "system volume information", ".venv", "venv", "__pycache__")]
            for f in filenames:
                n = f.lower()
                if all(w in n for w in words) and Path(f).suffix.lower() not in NEVER_OPEN:
                    p = Path(dirpath) / f
                    if p in seen:
                        continue
                    seen.add(p)
                    fid = secrets.token_urlsafe(6)
                    with _lock:
                        _found[fid] = p
                    out.append({"id": fid, "name": f, "folder": dirpath})
                    if len(out) >= limit:
                        return out
            if time.time() - t0 > budget_s:
                return out
    return out


def _launch(target: Path | str) -> None:
    if isinstance(target, Path) and target.is_dir():
        subprocess.Popen(["explorer.exe", str(target)])  # noqa: S603,S607 — fixed program, checked folder
    elif isinstance(target, str) and target.startswith("shell:AppsFolder\\"):
        subprocess.Popen(["explorer.exe", target])  # noqa: S603,S607 — an app ID Windows itself listed
    else:
        os.startfile(str(target))  # noqa: S606 — only Start-menu shortcuts, checked files, https URLs


def _run(db: Database, tool: str, arg: str) -> dict:
    """Carries out one checked action. Returns the card shown to the user."""
    if tool == "open_app":
        hit = find_app(arg)
        if not hit:
            return {"status": "failed", "label": f"Open {arg}", "detail": f"“{arg}” is not in the Start menu."}
        title, target = hit
        _launch(target)
        return {"status": "done", "label": f"Opened {title}"}
    if tool == "open_folder":
        folder = _folder(arg)
        if not folder or not folder.is_dir():
            return {"status": "failed", "label": f"Open folder {arg}", "detail": "Folder not found (or not allowed)."}
        _launch(folder)
        return {"status": "done", "label": f"Opened folder {folder.name or folder}"}
    if tool == "find_files":
        results = search_files(arg)
        return {"status": "done", "label": f"Found {len(results)} file(s) for “{arg}”", "results": results}
    if tool == "open_website":
        _launch(arg)
        return {"status": "done", "label": f"Opened {arg}"}
    if tool == "open_file":
        with _lock:
            p = _found.get(arg)
        if not p or not p.is_file() or p.suffix.lower() in NEVER_OPEN:
            return {"status": "failed", "label": "Open file", "detail": "That file can't be opened."}
        _launch(p)
        return {"status": "done", "label": f"Opened {p.name}"}
    return {"status": "blocked", "label": tool, "detail": "Unknown action."}


def _check(tool: str, arg: str) -> str | None:
    """Why an action is refused before it even reaches the user (None = fine)."""
    if tool not in TOOLS:
        return "SX AI can't do that yet."
    if not arg.strip():
        return "Nothing was given to open or find."
    if tool == "open_website" and not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::\d+)?(?:/[^\s<>\"']*)?", arg.strip()):
        return "Only https:// web addresses can be opened."
    if tool == "open_file" and arg not in _found:
        return "Files can only be opened from a search result."
    return None


def request(db: Database, tool: str, arg: str, actor: str = "ai") -> dict:
    """An action asked for by the AI (or a click). Runs it, queues it for Approve, or refuses it."""
    arg = arg.strip()
    card = {"kind": "agent", "tool": tool, "arg": arg}
    if stopped(db):
        db.audit(actor, f"agent.{tool}", arg[:200], level=3, result="denied", details="emergency stop is on")
        return {**card, "status": "blocked", "label": f"{tool.replace('_', ' ')}: {arg}",
                "detail": "Emergency Stop is on. Press Resume on the Agents page."}
    m = mode(db)
    if m == "off":
        return {**card, "status": "blocked", "label": f"{tool.replace('_', ' ')}: {arg}",
                "detail": "The PC Control Agent is turned off (Agents page)."}
    why = _check(tool, arg)
    if why:
        db.audit(actor, f"agent.{tool}", arg[:200], level=3, result="denied", details=why)
        return {**card, "status": "blocked", "label": f"{tool.replace('_', ' ')}: {arg}", "detail": why}
    if tool in ASK_FIRST or m == "ask":
        pid = secrets.token_urlsafe(8)
        label = {"open_website": f"Open website {arg}", "open_app": f"Open {arg}", "open_folder": f"Open folder {arg}",
                 "find_files": f"Search files for “{arg}”"}.get(tool, f"Open {_found[arg].name}" if tool == "open_file" else tool)
        with _lock:
            _pending[pid] = {"tool": tool, "arg": arg, "label": label, "expires": time.time() + PENDING_TTL}
        db.audit(actor, f"agent.{tool}", arg[:200], level=2, result="pending")
        return {**card, "status": "pending", "id": pid, "label": label}
    return _execute(db, tool, arg, actor)


def _execute(db: Database, tool: str, arg: str, actor: str) -> dict:
    try:
        out = _run(db, tool, arg)
    except OSError as exc:
        out = {"status": "failed", "label": tool, "detail": f"Windows refused: {exc.strerror or exc}"}
    db.audit(actor, f"agent.{tool}", arg[:200], level=2, result="ok" if out["status"] == "done" else "failed",
             details=out.get("detail", ""))
    return {"kind": "agent", "tool": tool, "arg": arg, **out}


def decide(db: Database, pid: str, approve: bool) -> dict:
    with _lock:
        item = _pending.pop(pid, None)
    if not item or item["expires"] < time.time():
        return {"kind": "agent", "status": "failed", "label": "Action", "detail": "This request expired. Ask again."}
    if not approve:
        db.audit("user", f"agent.{item['tool']}", item["arg"][:200], level=2, result="denied", details="user said no")
        return {"kind": "agent", "tool": item["tool"], "status": "denied", "label": item["label"]}
    if stopped(db):
        return {"kind": "agent", "status": "blocked", "label": item["label"], "detail": "Emergency Stop is on."}
    return _execute(db, item["tool"], item["arg"], "user")


def run_tags(db: Database, reply: str) -> list[dict]:
    out = []
    for m in TAG.finditer(reply):
        if len(out) >= MAX_PER_REPLY:
            break
        out.append(request(db, m.group(1), m.group(2) or ""))
    return out


def strip_tags(reply: str) -> str:
    return TAG.sub("", reply).strip()
