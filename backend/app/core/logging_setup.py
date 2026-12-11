"""Logging to console and a rotating file in data/logs. Secrets must never be passed to loggers."""

import logging
import re
from logging.handlers import RotatingFileHandler

from app.core.config import Settings

_SECRET_PATTERN = re.compile(r"(sk-[A-Za-z0-9_\-]{8,}|api[_-]?key\s*[=:]\s*\S+)", re.IGNORECASE)


class RedactSecretsFilter(logging.Filter):
    """Last line of defence: masks anything that looks like an API key."""

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        if _SECRET_PATTERN.search(message):
            record.msg = _SECRET_PATTERN.sub("[REDACTED]", message)
            record.args = ()
        return True


def setup_logging(settings: Settings) -> None:
    settings.log_dir.mkdir(parents=True, exist_ok=True)
    formatter = logging.Formatter("%(asctime)s %(levelname)-7s %(name)s: %(message)s")

    file_handler = RotatingFileHandler(
        settings.log_dir / "sx_ai.log", maxBytes=2_000_000, backupCount=5, encoding="utf-8"
    )
    console_handler = logging.StreamHandler()
    redact = RedactSecretsFilter()
    for handler in (file_handler, console_handler):
        handler.setFormatter(formatter)
        handler.addFilter(redact)

    root = logging.getLogger()
    root.setLevel(settings.log_level.upper())
    # Avoid duplicate handlers when the app is created more than once (tests).
    for handler in list(root.handlers):
        if getattr(handler, "_sx_ai", False):
            root.removeHandler(handler)
    for handler in (file_handler, console_handler):
        handler._sx_ai = True  # type: ignore[attr-defined]
        root.addHandler(handler)
    # Status polling makes one HTTP request every few seconds; don't fill the log with them.
    logging.getLogger("httpx").setLevel(logging.WARNING)
