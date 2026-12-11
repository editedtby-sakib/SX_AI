"""What the chat AI may know and do (first step of the agent).

Knows: real, current values only (time, CPU, RAM, GPU, disks, today's tasks), read when the message arrives.
Does: one safe, undoable action — adding a task. The model asks for it with a tag on its own line:
    [[ADD_TASK: Edit the intro video | 15:00]]
SX AI checks the tag strictly, adds at most 3 tasks per reply, hides the tag from the reply and writes every
task it adds to the audit log. Nothing else the model writes is ever executed.
"""

import re
import unicodedata
from datetime import date, datetime

from app.computer import system_info
from app.database.db import Database

ACTION_HELP = (
    " You can add tasks to the user's task list. When (and only when) the user asks you to add a task, "
    "reminder or to-do, write it on its own line at the very end of your reply exactly like "
    "[[ADD_TASK: short title | HH:MM]] (leave the time empty if none was given, use 24-hour time) and tell the "
    "user in your reply that you added it. Write the title in the user's language. If the same task is already in "
    "Today's tasks below, do not add it again: say it is already on the list. Never say you added a task without the tag. "
    "Use the LIVE PC INFO below for questions about the computer, time or tasks; never invent numbers."
    " When the user asks you to remember something (\"মনে রাখো\", \"remember\"), write on its own line "
    "[[REMEMBER: category | the fact, in the user's words]] with category one of personal, work, learning, projects, "
    "ideas, resources, and say you will remember it. Use SAVED MEMORIES below to answer; never invent memories."
    " When the user asks to create a project, write [[PROJECT: name]]."
    " When the user asks to be reminded at a time (\"৫টায় মনে করিয়ে দিও …\", \"remind me at …\"), write "
    "[[REMIND: HH:MM | what to remind]] (24-hour time); SX AI will notify and speak it at that time."
    " When the user asks to open or show an SX AI page, write [[GO: page]] with page one of dashboard, chat, agents, "
    "brain, voice, voice-change, memory, computer, automation, projects, research, creative, tools, files, learning, video, "
    "tasks, monitor, settings."
)

TAG = re.compile(r"\[\[\s*ADD_TASK\s*:\s*([^|\]\n]{1,200}?)\s*(?:\|\s*([0-2]?\d:[0-5]\d)?\s*)?\]\]")
MAX_ACTIONS = 3
REMEMBER = re.compile(r"\[\[\s*REMEMBER\s*:\s*([a-z]{3,12})\s*\|\s*([^\]\n]{1,600}?)\s*\]\]", re.I)
PROJECT = re.compile(r"\[\[\s*PROJECT\s*:\s*([^\]|\n]{1,120}?)\s*\]\]", re.I)
REMIND = re.compile(r"\[\[\s*REMIND\s*:\s*([0-2]?\d:[0-5]\d)\s*\|\s*([^\]\n]{1,200}?)\s*\]\]", re.I)
GO = re.compile(r"\[\[\s*GO\s*:\s*([a-z-]{3,20})\s*\]\]", re.I)
PAGES = {"dashboard", "chat", "agents", "brain", "voice", "voice-change", "memory", "computer", "automation",
         "projects", "research", "creative", "tools", "files", "learning", "video", "tasks", "monitor", "settings"}


def live_context(db: Database) -> str:
    """A short block of real, current facts the AI may quote."""
    snap = system_info.system_snapshot()
    gb = 1024**3
    mem = snap["memory"]
    lines = [
        f"Now: {datetime.now().strftime('%A %d %B %Y, %I:%M %p')}",
        f"CPU: {snap['cpu']['name']} at {snap['cpu']['percent']:.0f}% use",
        f"RAM: {mem['used_bytes'] / gb:.1f} GB of {mem['total_bytes'] / gb:.0f} GB used ({mem['percent']:.0f}%)",
    ]
    for g in snap["gpus"][:2]:
        lines.append(f"GPU: {g['name']} at {g['utilization_percent']:.0f}% use"
                     + (f", {g['temperature_c']}°C" if g.get("temperature_c") is not None else ""))
    for d in snap["storage"]["drives"][:6]:
        lines.append(f"Drive {d['mount']}: {d['free_bytes'] / gb:.0f} GB free of {d['total_bytes'] / gb:.0f} GB")
    today = date.today().isoformat()
    with db.connect() as conn:
        rows = conn.execute(
            "SELECT title, due_time, completed FROM tasks WHERE due_date = ? OR (due_date IS NULL AND completed = 0) "
            "ORDER BY completed, due_time IS NULL, due_time LIMIT 12", (today,)).fetchall()
    if rows:
        lines.append("Today's tasks: " + "; ".join(
            f"{r['title']}{' at ' + r['due_time'] if r['due_time'] else ''}{' (done)' if r['completed'] else ''}"
            for r in rows))
    else:
        lines.append("Today's tasks: none")
    return "\n\nLIVE PC INFO (real values, read just now):\n" + "\n".join(lines)


class TagFilter:
    """Passes streamed text through, but holds back anything that might be an action tag."""

    def __init__(self) -> None:
        self.buf = ""

    def feed(self, piece: str) -> str:
        self.buf += piece
        out = ""
        while True:
            i = self.buf.find("[[")
            if i == -1:
                keep = 1 if self.buf.endswith("[") else 0  # "[" may become "[["
                cut = len(self.buf) - keep
                out, self.buf = out + self.buf[:cut], self.buf[cut:]
                return out
            out += self.buf[:i]
            self.buf = self.buf[i:]
            j = self.buf.find("]]")
            if j == -1:
                if len(self.buf) > 260:  # not a tag after all
                    out, self.buf = out + self.buf, ""
                return out
            self.buf = self.buf[j + 2:]  # a whole tag: hidden from the visible reply

    def flush(self) -> str:
        out, self.buf = self.buf, ""
        return out


def run_actions(db: Database, reply: str) -> list[dict]:
    """Adds the tasks the reply asked for. Returns what was done (shown on the screen)."""
    done = []
    for m in TAG.finditer(reply):
        if len(done) >= MAX_ACTIONS:
            break
        title = m.group(1).strip()
        when = m.group(2)
        if when:
            hh, mm = when.split(":")
            when = f"{int(hh):02d}:{mm}" if int(hh) <= 23 else None
        if not title:
            continue
        today = date.today().isoformat()
        with db.connect() as conn:
            same = conn.execute(  # the same open task today: keep the one that is there, no duplicate
                "SELECT id FROM tasks WHERE title = ? AND due_date = ? AND due_time IS ? AND completed = 0",
                (title, today, when)).fetchone()
            task_id = same["id"] if same else conn.execute(
                "INSERT INTO tasks (title, due_date, due_time) VALUES (?, ?, ?)", (title, today, when)).lastrowid
        if not same:
            db.audit("ai", "task.create", f"task:{task_id}", details="asked in chat")
        done.append({"kind": "task.add", "title": title, "time": when, "task_id": task_id})
    from app.memory.routes import remember
    from app.projects.routes import add_project

    for m in list(REMEMBER.finditer(reply))[:MAX_ACTIONS]:
        saved = remember(db, m.group(1).lower(), m.group(2), source="ai")
        done.append({"kind": "memory.add", "title": saved["title"], "category": saved["category"]})
    for m in list(PROJECT.finditer(reply))[:2]:
        p = add_project(db, m.group(1).strip(), source="ai")
        done.append({"kind": "project.add", "title": p["name"], "project_id": p["id"]})
    from app.automation.routes import add_reminder

    for m in list(REMIND.finditer(reply))[:2]:
        hh, mm = m.group(1).split(":")
        if int(hh) <= 23:
            r = add_reminder(db, f"{int(hh):02d}:{mm}", m.group(2).strip())
            done.append({"kind": "reminder.add", "title": r["title"], "time": r["time"], "date": r["date"]})
    for m in list(GO.finditer(reply))[:1]:
        if m.group(1).lower() in PAGES:
            done.append({"kind": "navigate", "page": m.group(1).lower()})
    return done


def strip_tags(reply: str) -> str:
    for rx in (TAG, REMEMBER, PROJECT, REMIND, GO):
        reply = rx.sub("", reply)
    return reply.strip()


# ---------------- Backups for when the model says it did something but forgot its tag ----------------

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
def _nfc(s: str) -> str:
    """One spelling for Bangla letters that can be typed two ways (য় as one letter or য + ়)."""
    return unicodedata.normalize("NFC", s)


SAYS_REMIND = re.compile(_nfc(r"মনে করিয়ে দ|মনে করাব|রিমাইন্ড|remind you|i'll remind|i will remind"), re.I)
ASKS_REMIND = re.compile(_nfc(r"মনে করি|রিমাইন্ড|remind"), re.I)
SAYS_REMEMBER = re.compile(_nfc(r"মনে রাখব|মনে রাখলাম|মনে রেখেছি|সংরক্ষণ কর|i'll remember|i will remember|remembered"), re.I)
ASKS_REMEMBER = re.compile(_nfc(r"মনে রাখ|মনে রেখ|remember"), re.I)
TIME_WORDS = re.compile(r"(সকাল|ভোর|দুপুর|বিকাল|বিকেল|সন্ধ্যা|সন্ধ্যা|রাত|morning|afternoon|evening|night)?\s*"
                        r"(\d{1,2})(?:[:.](\d{2}))?\s*(?:\u099f\u09be(?:\u09df|\u09af\u09bc|\u09b0)?|o'?clock)?\s*(am|pm|a\.m\.|p\.m\.)?", re.I)


def parse_time(said: str) -> str | None:
    """'বিকাল ৫টায়' → 17:00, 'at 9:30 pm' → 21:30. None when no clear time is given."""
    text = _nfc(said).translate(BN_DIGITS)
    for m in TIME_WORDS.finditer(text):
        part, h, mi, ap = m.group(1), m.group(2), m.group(3), m.group(4)
        if not (part or mi or ap or re.search(r"\d\s*(\u099f\u09be(\u09df|\u09af\u09bc|\u09b0)|o'?clock)", m.group(0))):
            continue  # "৩টা ভিডিও" is a count, not a time: needs টায়, a part of the day, :mm or am/pm
        hh, mm = int(h), int(mi or 0)
        if hh > 23 or mm > 59:
            continue
        part = (part or "").lower()
        pm = (ap or "").lower().startswith("p") or part in ("বিকাল", "বিকেল", "সন্ধ্যা", "সন্ধ্যা", "afternoon", "evening") \
            or (part in ("রাত", "night") and hh >= 6) or (part == "দুপুর" and hh < 5)
        if pm and hh < 12:
            hh += 12
        if (ap or "").lower().startswith("a") and hh == 12:
            hh = 0
        if not part and not ap and 1 <= hh <= 11:  # "৫টায়": whichever 5 o'clock comes next
            now = datetime.now()
            if (hh, mm) <= (now.hour, now.minute) < (hh + 12, mm):
                hh += 12
        return f"{hh:02d}:{mm:02d}"
    return None


def fallback_actions(db: Database, said: str, reply: str, done: list[dict]) -> list[dict]:
    """Carries out a reminder or 'remember this' that the reply promised but did not tag. Only when the user
    clearly asked for it; the time and the text come from the user's own words."""
    kinds = {d.get("kind") for d in done}
    said, reply = _nfc(said), _nfc(reply)
    out = []
    if "reminder.add" not in kinds and ASKS_REMIND.search(said) and SAYS_REMIND.search(reply):
        at = parse_time(said)
        if at:
            from app.automation.routes import add_reminder

            r = add_reminder(db, at, said.strip()[:200])
            out.append({"kind": "reminder.add", "title": r["title"], "time": r["time"], "date": r["date"]})
    elif "memory.add" not in kinds and ASKS_REMEMBER.search(said) and SAYS_REMEMBER.search(reply):
        from app.memory.routes import remember

        fact = re.sub(_nfc(r"(মনে রাখো|মনে রাখবে|মনে রেখো|remember( that)?)[,:।]?"), "", said, flags=re.I).strip(" ,।.")
        if len(fact) >= 3:
            saved = remember(db, "personal", fact, source="ai")
            out.append({"kind": "memory.add", "title": saved["title"], "category": saved["category"]})
    return out
