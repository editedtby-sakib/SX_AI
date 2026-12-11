# Architecture

SX AI is a **modular monolith**: one local Python process serves both the API and the built interface.

```
Browser (later: desktop wrapper / iPhone PWA)
        │  http://127.0.0.1:3000   (bound to 127.0.0.1 only)
        ▼
FastAPI backend (backend/app)
  ├─ api/        routes: health, system, ai, agents, settings, tasks, memory, audit, weather
  ├─ core/       config (pydantic-settings, .env), logging (rotating file, secret redaction), settings store
  ├─ database/   SQLite + numbered migrations (data/database/sx_ai.db)
  ├─ computer/   read-only system info (psutil, NVIDIA NVML)
  ├─ ai/         Ollama client (status + models; chat in Phase 3)
  ├─ agents/     agent registry (all "planned" until built)
  └─ memory/ voice/ automation/ files/ security/   (empty packages reserved for later phases)
        │
        ├── serves frontend/dist (React build) at /
        └── talks to Ollama at 127.0.0.1:11434 (optional)
```

## Desktop app (backend/desktop.py)

- pywebview (BSD) opens the UI in a native window using Microsoft Edge WebView2 (preinstalled on Windows 11).
- Starts the backend in-process (uvicorn in a thread) unless it is already running, and stops it when the window closes.
- Single instance (named mutex): a second launch focuses the existing window.
- Dark title bar + SX AI icon (`frontend/public/sxai.ico`, built by `scripts/make-icon.ps1`).
- WebView2 profile is kept in `data/webview` so microphone permission and storage persist.
- Started through `pythonw.exe` (no console window) by the Desktop shortcut or `run.bat`.

## Frontend (frontend/src)

- React 19 + TypeScript + Vite. No UI framework. Own design system in `styles/`:
  - `tokens.css`: colors, typography, spacing, radius, shadows, motion
  - `ui.css`: card, buttons, chips, inputs, toggle, slider, tabs, modal, toast, ring meter, tooltip
  - `layout.css`, `dashboard.css`, `pages.css`
- `state/AppContext.tsx`: settings, health/AI polling, toasts, notifications, routing (hash based)
- `services/api.ts`: typed API client. `services/commands.ts`: safe command parser for the command bar
- `data/navigation.ts`: every page, whether it is ready, and its phase. `data/characters.ts`: character profiles
- Fonts are bundled locally (Inter, Exo 2, Noto Sans Bengali), so the UI looks the same offline

## Database (schema v1)

| Table | Purpose |
|---|---|
| `settings` | key → JSON value (validated by Pydantic on read and write) |
| `tasks` | title, notes, priority, due date/time, completed |
| `memory_items` | reserved for Phase 4 (categories: personal, work, learning, projects, ideas, resources) |
| `audit_log` | every change: who, what, target, permission level, result |
| `schema_version` | applied migrations |

To change the schema, append a migration to `MIGRATIONS` in `backend/app/database/db.py`. Never edit an old one.

## API (all local)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | backend + database status |
| GET | `/api/system`, `/api/system/processes` | live, read-only system data |
| GET | `/api/ai/status` | Ollama status, models, default model. Cloud is always off |
| GET | `/api/agents` | agent registry |
| GET/PUT | `/api/settings` | partial updates, validated |
| GET/POST/PATCH/DELETE | `/api/tasks` | `?scope=today\|all` |
| GET | `/api/memory/stats` | counts per category |
| GET | `/api/audit` | action log |
| GET | `/api/weather` | only when enabled in Settings |
| — | `/api/docs` | interactive API documentation |

## Key decisions

1. **One port, one process** for normal use. A Vite dev server is used only while developing.
2. **Real data or an honest label.** The UI never shows a fake percentage or a fake "active" status.
3. **Characters are personalities, not models.** All of them use the same local model.
4. **Characters' art** in `frontend/src/assets/characters/` was cropped from the user's reference image as
   placeholder art. Replace the PNG files with higher-resolution versions at any time (same file names).
