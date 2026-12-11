# SX AI — Personal AI Command Center

SX AI is your own personal AI assistant that runs on your Windows PC. It is **free-first** and **local-first**:
it works without internet, without any API key and without any subscription. You own all of the code and data.

> SX AI is a separate project from **SX Studio** (the Premiere Pro extension). They share nothing.

**Current version: 0.11.0 (8 more pages work: Memory, Computer Control, Projects, Files, Creative Studio, Video Editing, Learning, Tools; Android phones).** See [ROADMAP.md](ROADMAP.md) for what comes next.

## Quick start

| What | How |
|---|---|
| First-time setup (once) | Double-click **`setup.bat`** (needs internet for a few minutes) |
| Start SX AI (desktop app) | Double-click the **SX AI** icon on your Desktop, or `run.bat` |
| Open in a browser instead | `open-in-browser.bat` → http://127.0.0.1:3000 |
| Stop SX AI | Close the SX AI window, or double-click **`stop.bat`** |

SX AI opens in its own Windows window (not a browser tab). Opening it again brings the existing window to the front.

## What works today

- **AI Chat**: talk to SX AI in Bengali or English, fully offline, with streaming replies and saved history
- **Voice mode**: talk to SX AI hands-free like a phone call (AI Chat → sound-wave button). Speech is understood and spoken fully offline; audio is never saved
- **Phone Access**: use SX AI from your phone on home Wi-Fi (Settings → Phone Access → scan the QR code)
- Premium dashboard following the reference design (`docs/design/reference.png`)
- **Real** live CPU, RAM, GPU, VRAM, storage and network figures
- **Real** local AI status from Ollama (installed models, default model)
- Today's Tasks and a Task Manager, saved on your PC
- AI character selection (SX Core, LISA, AARON, NEXUS, EVA, BUDDY), saved
- Voice Studio: preview your Windows voices (offline) and test the microphone (nothing is recorded)
- Living avatar: breathes, reacts while speaking or listening. Click it to hear SX AI speak
- Microphone check: tells you if Windows cannot find a microphone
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
