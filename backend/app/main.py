"""SX AI backend entry point. Serves the API under /api and the built UI at /."""

import logging
import time

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.agents import routes as agent_routes
from app.ai import research, studio
from app.automation import routes as automation_routes
from app.files import routes as files_routes
from app.memory import routes as memory_routes
from app.projects import routes as projects_routes
from app.ai import chat
from app.api import tasks, weather
from app.api.routes import router as core_router
from app.computer import system_info
from app.core.config import APP_NAME, APP_VERSION, Settings, get_settings
from app.core.logging_setup import setup_logging
from app.core.settings_store import SettingsStore
from app.database.db import Database
from app.security import phone
from app.voice import routes as voice

log = logging.getLogger("sx_ai")

_NO_UI = """<!doctype html><html><body style="background:#05060f;color:#e6e8ff;font-family:sans-serif;
padding:40px"><h1>SX AI backend is running</h1><p>The interface has not been built yet.
Run <code>scripts\\setup.ps1</code> (or <code>setup.bat</code>) once, then start SX AI again.</p></body></html>"""


def create_app(config: Settings | None = None) -> FastAPI:
    config = config or get_settings()
    setup_logging(config)

    db = Database(config.database_path)
    version = db.initialize()
    log.info("%s %s starting — database schema v%s", APP_NAME, APP_VERSION, version)

    app = FastAPI(title=APP_NAME, version=APP_VERSION, docs_url="/api/docs", redoc_url=None,
                  openapi_url="/api/openapi.json")
    app.state.config = config
    app.state.db = db
    app.state.settings_store = SettingsStore(db)
    app.state.started_at = time.time()

    # Only accept requests addressed to this PC (blocks DNS-rebinding attacks from websites).
    app.add_middleware(TrustedHostMiddleware,
                       allowed_hosts=["127.0.0.1", "localhost", "testserver", *phone.lan_addresses()])
    app.add_middleware(CORSMiddleware, allow_origins=config.dev_origins,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                       allow_headers=["Content-Type"])

    @app.middleware("http")
    async def no_stale_ui(request, call_next):
        # index.html must always be fresh so an updated SX AI shows immediately (hashed /assets may cache).
        response = await call_next(request)
        if not request.url.path.startswith("/assets/"):
            response.headers["Cache-Control"] = "no-cache"
        return response

    # Outermost check: requests from other devices need phone access + a pairing token.
    app.middleware("http")(phone.phone_guard)

    app.include_router(core_router)
    app.include_router(tasks.router)
    app.include_router(weather.router)
    app.include_router(chat.router)
    app.include_router(phone.router)
    app.include_router(agent_routes.router)
    for r in (studio.router, files_routes.router, memory_routes.router, projects_routes.router, automation_routes.router,
              research.router):
        app.include_router(r)
    app.include_router(voice.router)

    system_info.prime()

    if (config.frontend_dist / "index.html").exists():
        @app.get("/phone", include_in_schema=False)
        def phone_page() -> FileResponse:
            return FileResponse(config.frontend_dist / "index.html")

        app.mount("/", StaticFiles(directory=config.frontend_dist, html=True), name="ui")
    else:
        @app.get("/", response_class=HTMLResponse, include_in_schema=False)
        def no_ui() -> str:
            return _NO_UI

    return app
