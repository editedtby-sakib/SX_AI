"""SQLite database: connection helper and numbered migrations.

Each migration runs once, in order, and the applied version is stored in `schema_version`.
To change the schema later, append a new entry to MIGRATIONS — never edit an old one.
"""

import logging
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

log = logging.getLogger(__name__)

MIGRATIONS: list[str] = [
    # 1 — Sprint 01 foundation
    """
    CREATE TABLE settings (
        key         TEXT PRIMARY KEY,
        value       TEXT NOT NULL,
        updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE tasks (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        title         TEXT NOT NULL,
        notes         TEXT NOT NULL DEFAULT '',
        priority      TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
        due_date      TEXT,
        due_time      TEXT,
        completed     INTEGER NOT NULL DEFAULT 0,
        completed_at  TEXT,
        created_at    TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_tasks_due ON tasks(due_date);

    CREATE TABLE memory_items (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        category    TEXT NOT NULL CHECK (category IN
                      ('personal','work','learning','projects','ideas','resources')),
        title       TEXT NOT NULL,
        content     TEXT NOT NULL DEFAULT '',
        source      TEXT NOT NULL DEFAULT 'user',
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE audit_log (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        ts       TEXT NOT NULL DEFAULT (datetime('now')),
        actor    TEXT NOT NULL,
        action   TEXT NOT NULL,
        target   TEXT NOT NULL DEFAULT '',
        level    INTEGER NOT NULL DEFAULT 1,
        result   TEXT NOT NULL DEFAULT 'ok',
        details  TEXT NOT NULL DEFAULT ''
    );
    """,
    # 2 — Phase 3: local AI chat history
    """
    CREATE TABLE conversations (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        title       TEXT NOT NULL,
        model       TEXT NOT NULL DEFAULT '',
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE chat_messages (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id  INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role             TEXT NOT NULL CHECK (role IN ('user','assistant')),
        content          TEXT NOT NULL,
        model            TEXT NOT NULL DEFAULT '',
        created_at       TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_chat_messages_conv ON chat_messages(conversation_id);
    """,
    # 3 — Projects board
    """
    CREATE TABLE projects (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT NOT NULL,
        notes       TEXT NOT NULL DEFAULT '',
        deadline    TEXT,
        archived    INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE project_cards (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title       TEXT NOT NULL,
        status      TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done')),
        due_date    TEXT,
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_cards_project ON project_cards(project_id);
    """,
    # 4 — Automation: schedules and their run history
    """
    CREATE TABLE automations (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT NOT NULL,
        action      TEXT NOT NULL,
        arg         TEXT NOT NULL DEFAULT '',
        at_time     TEXT NOT NULL,
        days        TEXT NOT NULL DEFAULT 'daily' CHECK (days IN ('daily','weekdays','weekends','once')),
        on_date     TEXT,
        enabled     INTEGER NOT NULL DEFAULT 1,
        last_run    TEXT,
        created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE automation_runs (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        automation_id  INTEGER REFERENCES automations(id) ON DELETE SET NULL,
        name           TEXT NOT NULL,
        ts             TEXT NOT NULL DEFAULT (datetime('now')),
        result         TEXT NOT NULL,
        details        TEXT NOT NULL DEFAULT ''
    );
    """,
]


class Database:
    def __init__(self, path: Path):
        self.path = path

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = self._connect()
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def initialize(self) -> int:
        """Create the database file if needed and apply pending migrations. Returns schema version."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.execute("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)")
            row = conn.execute("SELECT MAX(version) AS v FROM schema_version").fetchone()
            current = row["v"] or 0
            for number, sql in enumerate(MIGRATIONS, start=1):
                if number > current:
                    log.info("Applying database migration %s", number)
                    conn.executescript(sql)
                    conn.execute("INSERT INTO schema_version (version) VALUES (?)", (number,))
                    current = number
        return current

    def is_healthy(self) -> bool:
        try:
            with self.connect() as conn:
                conn.execute("SELECT 1").fetchone()
            return True
        except sqlite3.Error:
            return False

    def audit(self, actor: str, action: str, target: str = "", level: int = 1,
              result: str = "ok", details: str = "") -> None:
        with self.connect() as conn:
            conn.execute(
                "INSERT INTO audit_log (actor, action, target, level, result, details) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (actor, action, target, level, result, details),
            )
