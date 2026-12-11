"""Starts SX AI's secure (HTTPS) door for the phone next to the normal one (only with Phone Access on)."""

import logging
import threading

import uvicorn

from app.core.config import Settings
from app.security.phone import lan_addresses
from app.security.tls import ensure_certs

log = logging.getLogger("sx_ai")


def start_https_for_phone(app, settings: Settings) -> uvicorn.Server | None:
    if settings.host not in ("0.0.0.0", "::"):
        return None  # phone access off: nothing listens on the network
    try:
        files = ensure_certs(settings.data_dir, lan_addresses())
    except Exception as exc:  # never stop SX AI because of the phone's HTTPS
        log.warning("HTTPS for the phone not started: %s", exc)
        return None
    if not files:
        return None
    server = uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=settings.https_port,
                                           ssl_certfile=str(files[0]), ssl_keyfile=str(files[1]),
                                           log_level="warning", access_log=False))
    server.install_signal_handlers = lambda: None  # the main server handles Ctrl+C
    threading.Thread(target=server.run, name="sx-ai-https", daemon=True).start()
    log.info("Secure phone address ready on port %s", settings.https_port)
    return server