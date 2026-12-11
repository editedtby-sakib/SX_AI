"""What the chat AI may know and do (first step of the agent).

Knows: real, current values only (time, CPU, RAM, GPU, disks, today's tasks), read when the message arrives.
Does: one safe, undoable action — adding a task. The model asks for it with a tag on its own line:
    [[ADD_TASK: Edit the intro video | 15:00]]
SX AI checks the tag strictly, adds at most 3 tasks per reply, hides the tag from the reply and writes every
task it adds to the audit log. Nothing else the model writes is ever executed.
"""

import re
from datetime import date, datetime

from app.computer import system_info
from app.database.db import Database

ACTION_HELP = (
    " You can add tasks to the user's task list. When (and only when) the user asks you to add a task, "
    "reminder or to-do, write it on its own line at the very end of your reply exactly like "
    "[[ADD_TASK: short title | HH:MM]] (leave the time empty if none was given, use 24-hour time) and tell the "
    "user in your reply that you added it. Write the title in the user's language. If the same task is already in "
    "Today's tasks below, do not add it again: say it is already on the list. Never say you added a task without the tag. "
    "Use the LIVE PC INFO below for questions about the computer, time or tasks; never invent numbers. "
    "You cannot open apps or files yet."
)

TAG = re.compile(r"\[\[\s*ADD_TASK\s*:\s*([^|\]\n]{1,200}?)\s*(?:\|\s*([0-2]?\d:[0-5]\d)?\s*)?\]\]")
MAX_ACTIONS = 3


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
    return done


def strip_tags(reply: str) -> str:
    return TAG.sub("", reply).strip()
