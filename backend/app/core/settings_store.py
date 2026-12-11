"""User preferences stored in the SQLite `settings` table, validated with Pydantic."""

import json
from typing import Literal

from pydantic import BaseModel, Field

from app.database.db import Database

CharacterId = Literal["sx-core", "lisa", "aaron", "nexus", "eva", "buddy"]
AppIconId = Literal["sx-ai", "lisa", "aaron", "nexus", "eva", "buddy"]
#: Profile picture: "" = initials, a character id, or "photo" (an image the user chose, kept in data/).
AvatarId = Literal["", "sx-core", "lisa", "aaron", "nexus", "eva", "buddy", "photo"]


class UserSettings(BaseModel):
    display_name: str = Field(default="", max_length=60)
    owner_title: str = Field(default="System Owner", max_length=60)
    language: Literal["en", "bn"] = "en"
    selected_character: CharacterId = "sx-core"
    sidebar_collapsed: bool = False
    animations_enabled: bool = True
    time_format: Literal["12h", "24h"] = "12h"
    preferred_model: str = Field(default="", max_length=200)
    weather_enabled: bool = False
    weather_city: str = Field(default="", max_length=80)
    tts_voice: str = Field(default="", max_length=200)
    tts_rate: float = Field(default=1.0, ge=0.5, le=2.0)
    tts_pitch: float = Field(default=1.0, ge=0.0, le=2.0)
    notifications_enabled: bool = True
    ui_scale: float = Field(default=0.0, ge=0.0, le=2.0)  # 0 = automatic (fits the monitor)
    app_icon: AppIconId = "sx-ai"
    avatar: AvatarId = ""


class UserSettingsUpdate(BaseModel):
    """Partial update: only the fields sent are changed."""

    display_name: str | None = Field(default=None, max_length=60)
    owner_title: str | None = Field(default=None, max_length=60)
    language: Literal["en", "bn"] | None = None
    selected_character: CharacterId | None = None
    sidebar_collapsed: bool | None = None
    animations_enabled: bool | None = None
    time_format: Literal["12h", "24h"] | None = None
    preferred_model: str | None = Field(default=None, max_length=200)
    weather_enabled: bool | None = None
    weather_city: str | None = Field(default=None, max_length=80)
    tts_voice: str | None = Field(default=None, max_length=200)
    tts_rate: float | None = Field(default=None, ge=0.5, le=2.0)
    tts_pitch: float | None = Field(default=None, ge=0.0, le=2.0)
    notifications_enabled: bool | None = None
    ui_scale: float | None = Field(default=None, ge=0.0, le=2.0)
    app_icon: AppIconId | None = None
    avatar: AvatarId | None = None


class SettingsStore:
    def __init__(self, db: Database):
        self.db = db

    def get_all(self) -> dict:
        with self.db.connect() as conn:
            rows = conn.execute("SELECT key, value FROM settings").fetchall()
        stored = {}
        for row in rows:
            try:
                stored[row["key"]] = json.loads(row["value"])
            except json.JSONDecodeError:
                continue
        defaults = UserSettings().model_dump()
        merged = {**defaults, **{k: v for k, v in stored.items() if k in defaults}}
        # Re-validate so a manually edited database can never break the app.
        try:
            return UserSettings(**merged).model_dump()
        except ValueError:
            return defaults

    def update(self, changes: UserSettingsUpdate) -> dict:
        values = changes.model_dump(exclude_none=True)
        with self.db.connect() as conn:
            for key, value in values.items():
                conn.execute(
                    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now')) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                    (key, json.dumps(value)),
                )
        if values:
            self.db.audit("user", "settings.update", ",".join(sorted(values)))
        return self.get_all()
