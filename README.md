# SX AI — Personal AI Command Center

SX AI is your own personal AI assistant that runs on your Windows PC. It is **free-first** and **local-first**:
it works without internet, without any API key and without any subscription. You own all of the code and data.

> SX AI is a separate project from **SX Studio** (the Premiere Pro extension). They share nothing.

**Current version: 0.1.0 (Sprint 01, the foundation).** See [ROADMAP.md](ROADMAP.md) for what comes next.

## Quick start

| What | How |
|---|---|
| First-time setup (once) | Double-click **`setup.bat`** (needs internet for a few minutes) |
| Start SX AI | Double-click **`run.bat`** → opens http://127.0.0.1:3000 |
| Stop SX AI | Double-click **`stop.bat`** |

If SX AI is already running, `run.bat` just opens the browser. It never starts a second copy.

## What works today (Sprint 01)

- Premium dashboard following the reference design (`docs/design/reference.png`)
- **Real** live CPU, RAM, GPU, VRAM, storage and network figures
- **Real** local AI status from Ollama (installed models, default model)
- Today's Tasks and a Task Manager, saved on your PC
- AI character selection (SX Core, LISA, AARON, NEXUS, EVA, BUDDY), saved
- Voice Studio: preview your Windows voices (offline) and test the microphone (nothing is recorded)
- Command palette (Ctrl + K), notifications, collapsible sidebar, settings and an action log

Features that are not built yet are clearly labeled "Phase N" in the app. Nothing is faked.

## Documents

- [INSTALLATION.md](INSTALLATION.md): setup, start, stop, update
- [USER_GUIDE.md](USER_GUIDE.md): how to use SX AI (simple Bangla + English)
- [ARCHITECTURE.md](ARCHITECTURE.md): how it is built
- [SECURITY.md](SECURITY.md): privacy and safety
- [ROADMAP.md](ROADMAP.md): the phases
- [TEST_REPORT.md](TEST_REPORT.md): what was tested and the results
- [CHANGELOG.md](CHANGELOG.md): version history
- [docs/PHASE_0_REPORT.md](docs/PHASE_0_REPORT.md): environment inspection and plan
