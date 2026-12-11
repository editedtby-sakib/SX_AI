"""Application configuration. Every value has a safe local default; no API key is required."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

APP_NAME = "SX AI"
APP_VERSION = "0.3.0"

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SX_AI_",
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    host: str = "127.0.0.1"
    port: int = 3000
    data_dir: Path = PROJECT_ROOT / "data"
    frontend_dist: Path = PROJECT_ROOT / "frontend" / "dist"
    ollama_url: str = "http://127.0.0.1:11434"
    log_level: str = "INFO"
    # Development only: the Vite dev server origin allowed to call the API.
    dev_origins: list[str] = ["http://127.0.0.1:5173", "http://localhost:5173"]

    @property
    def database_path(self) -> Path:
        return self.data_dir / "database" / "sx_ai.db"

    @property
    def log_dir(self) -> Path:
        return self.data_dir / "logs"


@lru_cache
def get_settings() -> Settings:
    return Settings()
