# SX AI — Phase 0 Report: Environment Inspection & Sprint 01 Plan

Date: 2026-12-11 · Status: **waiting for user approval** · Nothing was installed, downloaded or changed during this inspection.

---

## 1. What was inspected (all checks actually executed)

| Item | Result | OK for SX AI? |
|---|---|---|
| Windows | Windows 11 Pro 64-bit, build 10.0.26300 | ✅ (note: this looks like an Insider/preview build — see Risks) |
| CPU | Intel Core i5-13500, 14 cores / 20 threads | ✅ |
| RAM | 31.7 GB total (~20 GB free at check time) | ✅ |
| GPU | NVIDIA GeForce RTX 3060, 12 GB VRAM, driver 621.40, `nvidia-smi` works | ✅ GPU monitoring + GPU AI possible |
| Python | 3.12.10 (only one install) | ✅ (needs ≥ 3.11) |
| Node.js / npm | Node v26.13.1, npm 11.20.0 | ✅ |
| Git | 2.56.1 — **no global user name/email configured** | ⚠️ needs a name for commits |
| Ollama | 0.40.21 installed and **running** on 127.0.0.1:11434 | ✅ Local AI ready |
| Local models | `gemma4:12b` (8 GB), `gemma4:26b` (18 GB) | ✅ 12b fits in VRAM · ⚠️ 26b does not (see §4) |
| Python packages | None of the needed ones are installed globally (FastAPI, psutil, etc.) | Fine — we will use a project-only virtual environment |
| VS Code (`code`) | Not on PATH | Optional, not needed |
| FFmpeg | Not found | Not needed for Sprint 01 |
| Rust / Cargo | Not found | Only needed later if we choose Tauri desktop wrapper |
| winget | Available | Optional |
| Ports 3000 / 5173 / 8000 / 8765 | Free | ✅ |
| Audio devices | High Definition Audio Device, NVIDIA HDMI audio, NVIDIA Virtual Audio | Microphone check will be done properly in Phase 6 |

### Disks

| Drive | Free / Size | Notes |
|---|---|---|
| C: | 75 / 199 GB | Ollama stores models here by default (already ~26 GB used by models) |
| D: (SSD 2) | 195 / 244 GB | `D:\SX-AI` does **not** exist |
| **E: (SSD 3)** | **242 / 244 GB** | Contains only the empty folder `E:\SX AI` (this session's folder) |
| F: (SSD 4) | 59 / 244 GB | |
| G–J (HDDs) | 120–340 GB free each | Good for backups |

---

## 2. Project location — recommendation

**Use `E:\SX AI` (the current, empty folder).**

- It is empty, so nothing can be overwritten.
- E: is an SSD with 242 GB free — the most free SSD space on the PC.
- `D:\SX-AI` is also possible, but there is no reason to prefer it.
- The space in "SX AI" is fine for Python, Node and Git; all scripts will quote paths.
- SX Studio (the Premiere Pro extension) is not on E: and will never be touched.

Backups: suggest an HDD folder such as `I:\SX-AI-Backups` (decided later, Phase 1 backup feature).

---

## 3. Final architecture proposal (Sprint 01 scope + future-ready)

```
Browser / future desktop wrapper / future iPhone PWA
              │  http://127.0.0.1:3000   (local only, never exposed)
              ▼
┌──────────────────────── SX AI Backend (Python 3.12, FastAPI) ─────────────────────────┐
│  /api/health  /api/system  /api/ai  /api/tasks  /api/memory  /api/settings  ...      │
│  core/ (config, logging)   database/ (SQLite + migrations)   security/ (permissions)  │
│  ai/ (provider router → Ollama now, optional cloud later)   computer/ voice/ agents/  │
│  Also serves the built React UI as static files  → ONE process, ONE port             │
└───────────────┬───────────────────────────────┬──────────────────────────────────────┘
                ▼                               ▼
        data/database/sx_ai.db          Ollama 127.0.0.1:11434 (already installed)
```

Key decisions:

1. **One local process for normal use.** FastAPI serves both the API and the finished UI at `http://127.0.0.1:3000`. Simpler launcher, nothing to keep in sync. (During development Vite runs on 5173 with hot reload and forwards `/api` to the backend.)
2. **Bound to 127.0.0.1 only.** Nothing is reachable from the network until the secure remote-access phase.
3. **Project-local dependencies.** Python packages go into `E:\SX AI\backend\.venv`, npm packages into `frontend\node_modules`. No system-wide installs, no Administrator rights.
4. **Modular monolith.** Folders follow the structure in the master prompt (`frontend/`, `backend/app/...`, `local_agent/`, `data/`, `docs/`, `scripts/`). No microservices.
5. **SQLite** with simple numbered migrations; FTS5 full-text search for memory later (built into Python's SQLite).
6. **Real data or honest labels.** Any card without a real backend shows "Not connected — Phase N". No fake percentages.

### Proposed free technology choices (licenses to re-verify when each is added)

| Area | Choice | License (as known; re-verify at install) | Phase |
|---|---|---|---|
| Backend | FastAPI, Uvicorn, Pydantic | MIT / BSD-3 / MIT | 1 |
| System metrics | psutil, nvidia-ml-py | BSD-3 / BSD | 1 |
| Frontend | React, Vite, TypeScript | MIT / MIT / Apache-2.0 | 1 |
| Icons / fonts | lucide-react; self-hosted fonts (e.g. Inter, Space Grotesk via @fontsource) | ISC; SIL OFL | 1 |
| Local AI runtime | Ollama (already installed) | MIT | 3 |
| Local model | gemma4:12b (already downloaded) | Gemma Terms of Use — free, but **not** an OSI open-source license; has a prohibited-use policy | 3 |
| Speech-to-text | faster-whisper (Whisper weights) | MIT / MIT | 6 |
| Wake word | openWakeWord | Code Apache-2.0; **bundled pre-trained models are non-commercial (CC BY-NC-SA)** — a custom "Hey SX" model must be trained; to verify | 6 |
| Text-to-speech | Piper (now maintained as `piper1-gpl`) and/or Windows built-in voices | GPL-3.0 (fine for personal use) / included with Windows | 6 |
| Browser automation | Playwright | Apache-2.0 | 7 |
| Windows automation | pywinauto (+ PyAutoGUI where needed) | BSD-3 | 5 |
| Desktop wrapper (later) | Tauri (needs Rust) | MIT/Apache-2.0 | after stable |

---

## 4. Local AI notes for your hardware

- **gemma4:12b (8 GB)** fits fully in the RTX 3060's 12 GB VRAM → this should be the default chat model. Speed will be benchmarked in Phase 3, not promised now.
- **gemma4:26b (18 GB)** is larger than 12 GB VRAM. Ollama will split it between GPU and system RAM, which works but is much slower. Keep it as a manual "deep thinking" option only.
- Running a big LLM **and** Whisper on the GPU at the same time may exceed 12 GB; Phase 6 will measure this and may run Whisper on CPU or unload the LLM while listening.
- Ollama currently stores models on **C:** (75 GB free). Later we can move model storage to E: with the `OLLAMA_MODELS` setting — only with your approval.

---

## 5. Internet vs offline

| Needs internet | Works fully offline (after setup) |
|---|---|
| First-time installs (pip / npm packages) | Dashboard, navigation, settings, launcher |
| Downloading AI / voice models | Local AI chat with Ollama |
| Live web research | System monitor (CPU/RAM/GPU/disk) |
| Optional cloud AI (Claude, OpenAI) — off by default | Tasks, projects, memory (SQLite) |
| Optional future remote iPhone access (VPN) | Speech-to-text, TTS, wake word (local engines) |
| Checking for updates | Windows app/file control, automations |

## 6. Large downloads expected later (each only after your approval)

| Download | Approx. size | Phase |
|---|---|---|
| Extra LLMs (none needed now — gemma4:12b already present) | 5–10 GB each | 3 |
| Whisper model for Bengali/English (e.g. large-v3-turbo; benchmark vs medium) | ~0.8–3 GB | 6 |
| Piper voices | ~20–120 MB each | 6 |
| Playwright Chromium | ~150–300 MB | 7 |
| Rust toolchain (only if Tauri wrapper chosen) | ~1–2 GB | later |

Sprint 01 itself downloads only normal code libraries (roughly 200–400 MB of npm + pip packages), all into the project folder.

---

## 7. Risks and honest limitations

1. **Windows preview build (26300).** Preview builds can change or break things after updates. Not a blocker; just keep backups.
2. **Bengali speech recognition** quality with local Whisper is decent but not perfect, especially for mixed Bangla-English. Must be benchmarked; an editable transcript is planned.
3. **Bengali text-to-speech:** a good free, offline, natural Bengali voice is **not guaranteed** to exist. Phase 6 will test what is available (Piper voices, Windows voices) and report honestly.
4. **Wake word "Hey SX":** needs a custom-trained model; the free pre-trained models can't be used commercially. For personal use it's workable, but expect some tuning.
5. **Premiere Pro control:** Adobe's APIs (UXP / ExtendScript) allow only some timeline actions. SX AI will not claim more than the API supports, and SX Studio stays untouched.
6. **GPU memory sharing** between LLM, Whisper and the video-editing apps you also use.
7. **C: drive space** (75 GB free) if more models are downloaded with the default Ollama setting.
8. **Reference design image:** the master prompt mentions an uploaded reference image, but **no image was received in this session.** Please save it to `E:\SX AI\docs\design\reference.png` (or attach it) before the dashboard is built.
9. **Node 26 is very new;** a few packages may show warnings. Vite/React should work; will be confirmed in Sprint 01.

---

## 8. Sprint 01 plan — Foundation + Premium Dashboard

Goal: a beautiful, working local app at `http://127.0.0.1:3000`, launched with one double-click, showing **real** system data and honest "not connected yet" states.

### Steps

1. **Project setup** — `git init` (repo-only name/email, no global change), `.gitignore` (excludes `.venv`, `node_modules`, `data/`, `.env`, models), folder structure, `.env.example`, README / ARCHITECTURE / ROADMAP / INSTALLATION / SECURITY / CHANGELOG / TEST_REPORT.
2. **Backend** — FastAPI app in `backend/.venv`; config system; rotating log files in `data/logs` (no secrets logged); endpoints:
   - `GET /api/health` — backend + database status
   - `GET /api/system` — **real** CPU, RAM, GPU, VRAM, disk, network (psutil + NVIDIA library)
   - `GET /api/ai/status` — **real** Ollama check: running? which models installed? (no chat yet — Phase 3)
   - `GET/POST/PATCH/DELETE /api/tasks` — real Today's Tasks stored in SQLite
   - `GET/PUT /api/settings` — sidebar mode, selected character, name, animation on/off
3. **SQLite** — `data/database/sx_ai.db`, migration system, tables: `settings`, `tasks`, `memory_items` (empty, ready for Phase 4), `audit_log`.
4. **Design system** — color / typography / spacing / radius / shadow / glow tokens; Button, Card (glass), Input, Badge/StatusDot, Modal, Toast, Tooltip components. Midnight-black + navy base, neon purple / electric blue / cyan accents, glassmorphism, "reduce motion" option.
5. **App shell** — collapsible neon sidebar (all 19 menu items), top bar with global search box + Ctrl+K command palette (navigation & task search in Sprint 01), status pills (Local AI / Cloud AI / PC Connected), notification center (real app notifications only), profile/settings menu.
6. **Dashboard (high-fidelity, following the reference image)** —
   - Time-based welcome + live date/time
   - Central animated SX AI avatar with neon glow (CSS/SVG, can be turned off)
   - AI Brain Core card (Reasoning / Planning / Memory / Tools / Agents — each shows real status, e.g. "Ollama ready" or "Phase 4")
   - Specialist Agent panels around the avatar — shown as "Planned · Phase 8" (no fake "active")
   - Character carousel: SX Core, LISA, AARON, NEXUS, EVA, BUDDY — selection really saved to the database (personality behavior arrives with AI chat in Phase 3)
   - Voice Studio panel — design complete, controls show "Voice engine arrives in Phase 6"
   - System Status + Resource Monitor — **real** CPU / RAM / GPU / VRAM / Storage, refreshed every few seconds
   - Quick Actions — those not yet possible are clearly marked with their phase
   - Today's Tasks — **fully working** (add, complete, delete, priority, deadline)
   - Memory & Knowledge — real counts from the database (0 at start) with a clean empty state
7. **Other pages** — Settings page (General, Appearance, Local Models (read-only list from Ollama), Privacy, About; other categories with honest phase labels); every other menu page gets a designed "Coming in Phase N" screen describing what it will do — no dead buttons.
8. **Launcher** — `run.bat` (+ a PowerShell helper): checks if SX AI is already running on port 3000 → if yes, just opens the browser; if no, starts backend and opens `http://127.0.0.1:3000`. Plus `stop.bat`. Optional desktop shortcut (only if you say yes).
9. **Tests (actually executed)** — backend: pytest for health, system info, DB init, DB persistence, tasks CRUD, settings; frontend: TypeScript type-check + production build; end-to-end: launch app, open every page in the browser, screenshot the dashboard, check console for errors. Results written to `TEST_REPORT.md`.
10. **Report** — what works, what is labeled for later, screenshots, how to start/stop.

### Sprint 01 cost

**Everything in Sprint 01 is 100% free** (all open-source libraries, local SQLite, local Ollama already installed). No API keys, no accounts, no subscriptions.

### Optional costs (never required — for awareness only)

| Optional item | Cost | Free alternative |
|---|---|---|
| Claude / OpenAI API for "cloud brain" | Pay per use | Local Ollama models |
| ElevenLabs voices | Subscription | Piper / Windows voices |
| Native iPhone App Store app | Apple Developer ~US$99/year | Free PWA (Add to Home Screen) |
| Code-signing certificate for the installer | Yearly fee | Unsigned installer (Windows shows a warning) |
| Remote access VPN beyond free tier | Varies | Tailscale personal free plan (terms to verify in Phase 12) |

---

## 9. What I need from you before Sprint 01

1. **Approve the plan** and the location `E:\SX AI`.
2. **The reference image** — save it as `E:\SX AI\docs\design\reference.png` or attach it in chat.
3. **Git name** to put on commits for this project (e.g. "SX" — stored only in this project, not globally).
4. Your **display name** for the welcome message (optional).
