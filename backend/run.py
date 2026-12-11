"""Start SX AI: python run.py  (the launcher run.bat does this for you)."""

import atexit
import os

import uvicorn

from app.core.config import get_settings, listen_host
from app.https_phone import start_https_for_phone
from app.main import create_app

if __name__ == "__main__":
    settings = get_settings()
    if settings.host not in ("127.0.0.1", "localhost"):
        raise SystemExit("For safety SX_AI_HOST must be 127.0.0.1. Use Settings → Phone Access for Wi-Fi access.")
    settings.host = listen_host(settings)

    # The PID file lets stop.bat stop exactly this process and nothing else.
    pid_file = settings.data_dir / "sx_ai.pid"
    pid_file.parent.mkdir(parents=True, exist_ok=True)
    pid_file.write_text(str(os.getpid()), encoding="ascii")
    atexit.register(lambda: pid_file.unlink(missing_ok=True))

    app = create_app(settings)
    start_https_for_phone(app, settings)  # the iPhone needs HTTPS for its microphone
    uvicorn.run(app, host=settings.host, port=settings.port,
                log_level="warning", access_log=False)
