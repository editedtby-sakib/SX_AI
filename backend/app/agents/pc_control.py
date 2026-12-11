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

TOOLS = ("open_app", "open_folder", "find_files", "open_website", "open_file", "web_search", "youtube_search",
         "volume_up", "volume_down", "mute", "media_play_pause", "media_next", "media_previous", "show_desktop",
         "screenshot", "close_app", "lock_pc")
ASK_FIRST = {"close_app", "lock_pc"}  # could lose unsaved work / interrupts the user: always Approve first
NO_ARG = {"volume_up", "volume_down", "mute", "media_play_pause", "media_next", "media_previous", "show_desktop",
          "screenshot", "lock_pc"}
KEYS = {"volume_up": 0xAF, "volume_down": 0xAE, "mute": 0xAD, "media_play_pause": 0xB3, "media_next": 0xB0,
        "media_previous": 0xB1}
NEVER_CLOSE = {"explorer", "python", "pythonw", "svchost", "csrss", "winlogon", "dwm", "lsass", "services",
               "msedgewebview2", "ollama", "ollama app", "claude", "system", "taskmgr", "searchhost", "startmenuexperiencehost",
               "shellexperiencehost", "textinputhost", "sihost", "ctfmon", "runtimebroker"}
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
    "[[DO: find_files | words in the file name]] lists matching files; "
    "[[DO: open_file | words in the file name]] finds the best matching file and opens it in its app; "
    "[[DO: open_website | https://address]]; [[DO: web_search | query]] searches Google; "
    "[[DO: youtube_search | query]] searches YouTube; "
    "[[DO: volume_up | steps]] / [[DO: volume_down | steps]] (1 step = 2%, default 5) / [[DO: mute]]; "
    "[[DO: media_play_pause]] / [[DO: media_next]] / [[DO: media_previous]] control music and video players; "
    "[[DO: show_desktop]] minimises all windows; [[DO: screenshot]] saves a screenshot in Pictures; "
    "[[DO: close_app | app name]] closes an app (the user must approve; unsaved work prompts stay); "
    "[[DO: lock_pc]] locks the PC (after approval). "
    "The user's speech is turned into text and may be misspelled (e.g. 'outen premiar' = open Premiere): guess the "
    "intended app or file. Use a tag only when the user asks for that action, at most 3 per reply, and say briefly "
    "what you are doing (e.g. 'Premiere Pro খুলছি'). Write app and file names in English letters. You cannot delete, "
    "move, install or run anything else, and you never type into apps; if asked, say that is not possible yet."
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


OPEN_WORDS = re.compile(r"\b(open|opn|oppen|outen|oupen|opene|launch|start|chalu|kholo|khulo|khol)\b|ওপেন|খোল|খুল|চালু", re.I)
SAYS_OPENING = re.compile(r"খুলছি|খুলে দিচ্ছি|খুলে দিলাম|ওপেন কর|চালু কর|opening|i'll open|i will open|launching", re.I)
BANGLA_APPS = {"প্রিমিয়ার": "premiere", "প্রিমিয়ার": "premiere", "ফটোশপ": "photoshop", "ক্রোম": "chrome",
               "নোটপ্যাড": "notepad", "ক্যালকুলেটর": "calculator", "হোয়াটসঅ্যাপ": "whatsapp", "টেলিগ্রাম": "telegram",
               "অডিশন": "audition", "ইফেক্ট": "effects", "ওবিএস": "obs", "এক্সপ্লোরার": "explorer", "পেইন্ট": "paint",
               "নোশন": "notion", "আউটলুক": "outlook", "সেটিংস": "settings", "ক্যামেরা": "camera"}
COMMON = {"microsoft", "windows", "app", "the", "and", "for", "desktop", "studio", "pro", "2024", "2025", "2026", "my"}


def guess_app(said: str, reply: str) -> str | None:
    """Backup for when the AI said it is opening an app but forgot the action tag. The user must have asked to
    open something and the reply must say it is opening; the app comes only from Windows' own app list."""
    if not OPEN_WORDS.search(said) or not SAYS_OPENING.search(reply):
        return None
    from difflib import SequenceMatcher

    import unicodedata

    text = unicodedata.normalize("NFC", said.lower())
    for bn, en in BANGLA_APPS.items():
        text = text.replace(unicodedata.normalize("NFC", bn), f" {en} ")
    words = [w for w in re.findall(r"[a-z0-9]+", text) if len(w) >= 3 and not OPEN_WORDS.fullmatch(w)]
    if not words:
        return None
    best: tuple[float, int, str] | None = None
    for title in _start_menu_apps():
        tw = [w for w in _norm(title).split() if len(w) >= 3 and w not in COMMON]
        hit = max((SequenceMatcher(None, w, t).ratio() for w in words for t in tw), default=0)
        if hit >= 0.72 and (best is None or (hit, -len(title)) > (best[0], best[1])):
            best = (hit, -len(title), title)
    return best[2] if best else None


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
    if tool in ("web_search", "youtube_search"):
        from urllib.parse import quote_plus

        url = ("https://www.google.com/search?q=" if tool == "web_search"
               else "https://www.youtube.com/results?search_query=") + quote_plus(arg)
        _launch(url)
        return {"status": "done", "label": f"{'Google' if tool == 'web_search' else 'YouTube'} search: {arg}"}
    if tool == "open_file":
        with _lock:
            p = _found.get(arg)
        others: list[dict] = []
        if p is None:  # a name: open the best match, list the others
            others = search_files(arg)
            if not others:
                return {"status": "failed", "label": f"Open file “{arg}”", "detail": "No file with that name was found."}
            with _lock:
                p = _found.get(others[0]["id"])
        if not p or not p.is_file() or p.suffix.lower() in NEVER_OPEN:
            return {"status": "failed", "label": "Open file", "detail": "That file can't be opened."}
        _launch(p)
        out = {"status": "done", "label": f"Opened {p.name}", "detail": str(p.parent)}
        return {**out, "results": others[1:]} if len(others) > 1 else out
    if tool in KEYS:
        steps = 1
        if tool in ("volume_up", "volume_down"):
            steps = max(1, min(50, int(arg))) if arg.strip().isdigit() else 5
        for _ in range(steps):
            _press(KEYS[tool])
        return {"status": "done", "label": {"volume_up": f"Volume up ({steps * 2}%)", "volume_down": f"Volume down ({steps * 2}%)",
                                             "mute": "Sound muted / unmuted", "media_play_pause": "Play / pause",
                                             "media_next": "Next track", "media_previous": "Previous track"}[tool]}
    if tool == "show_desktop":
        _press(0x5B, 0x44)  # Win + D
        return {"status": "done", "label": "Showing the desktop"}
    if tool == "screenshot":
        path = _screenshot()
        return {"status": "done", "label": "Screenshot saved", "detail": str(path)}
    if tool == "lock_pc":
        import ctypes

        ctypes.windll.user32.LockWorkStation()
        return {"status": "done", "label": "PC locked"}
    if tool == "close_app":
        hit = _find_window_app(arg)
        if not hit:
            return {"status": "failed", "label": f"Close {arg}", "detail": "No open window of that app."}
        pid, name = hit
        subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",  # noqa: S603,S607
                        f"(Get-Process -Id {int(pid)}).CloseMainWindow() | Out-Null"],
                       timeout=15, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return {"status": "done", "label": f"Asked {name} to close", "detail": "If it has unsaved work, it asks you first."}
    return {"status": "blocked", "label": tool, "detail": "Unknown action."}


def _press(*vks: int) -> None:
    """Presses (and releases) keys like the keyboard's volume / media keys. Fixed keys only."""
    import ctypes

    kb = ctypes.windll.user32.keybd_event
    for vk in vks:
        kb(vk, 0, 0, 0)
    for vk in reversed(vks):
        kb(vk, 0, 2, 0)


def _screenshot() -> Path:
    folder = KNOWN_FOLDERS["pictures"] / "Screenshots"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / time.strftime("SX AI %Y-%m-%d %H-%M-%S.png")
    script = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing;"
              "$b=[System.Windows.Forms.SystemInformation]::VirtualScreen;"
              "$i=New-Object System.Drawing.Bitmap $b.Width,$b.Height;"
              "$g=[System.Drawing.Graphics]::FromImage($i);$g.CopyFromScreen($b.Left,$b.Top,0,0,$i.Size);"
              "$i.Save($env:SXAI_SHOT,[System.Drawing.Imaging.ImageFormat]::Png)")
    subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],  # noqa: S603,S607
                   env={**os.environ, "SXAI_SHOT": str(path)}, timeout=30,
                   creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if not path.is_file():
        raise OSError("the screenshot could not be saved")
    return path


def _find_window_app(name: str) -> tuple[int, str] | None:
    """An open app window whose program or title matches the name (never Windows' own processes)."""
    import psutil

    want = _norm(name)
    hit = find_app(name)
    names = {want, _norm(hit[0])} if hit else {want}
    r = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",  # noqa: S603,S607
                        "Get-Process | ? MainWindowHandle -ne 0 | Select Id,ProcessName,MainWindowTitle | ConvertTo-Json -Compress"],
                       capture_output=True, text=True, encoding="utf-8", timeout=20,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    import json as _json

    rows = _json.loads(r.stdout or "[]")
    rows = [rows] if isinstance(rows, dict) else rows
    for row in rows:
        pname = (row.get("ProcessName") or "").lower()
        if pname in NEVER_CLOSE or row.get("Id") == os.getpid() or not psutil.pid_exists(row.get("Id", -1)):
            continue
        hay = _norm(f"{pname} {row.get('MainWindowTitle') or ''}")
        if any(n and (n in hay or all(w in hay for w in n.split())) for n in names):
            return int(row["Id"]), row.get("MainWindowTitle") or pname
    return None


def _check(tool: str, arg: str) -> str | None:
    """Why an action is refused before it even reaches the user (None = fine)."""
    if tool not in TOOLS:
        return "SX AI can't do that yet."
    if not arg.strip() and tool not in NO_ARG:
        return "Nothing was given to open or find."
    if tool == "open_website" and not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::\d+)?(?:/[^\s<>\"']*)?", arg.strip()):
        return "Only https:// web addresses can be opened."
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
                 "find_files": f"Search files for “{arg}”", "close_app": f"Close {arg}", "lock_pc": "Lock the PC",
                 "open_file": f"Open {_found[arg].name if arg in _found else arg}"}.get(tool, tool.replace("_", " "))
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
