# Changelog

## 0.2.0 — 2026-12-11 — Desktop app + living avatar

### Added
- **Desktop app**: SX AI opens in its own Windows window (pywebview + WebView2) with the SX AI icon, a dark title bar and one window only. Desktop shortcut created
- Living avatar: idle breathing, a speaking animation (pulse waves, equalizer, "Speaking…") and a listening animation during the mic test. Click the avatar to hear SX AI speak (local voice)
- Microphone check (`/api/system/audio`): reads Windows' own device list and explains how to connect a mic when none is found
- The command-bar mic button now checks the microphone and opens Voice Studio

### Fixed
- Layout on ultrawide monitors (e.g. 5120×1440) is now centered at a readable width
- An updated UI shows immediately (index page is never cached)
- Log no longer fills with status-polling requests

### Changed
- `run.bat` opens the desktop app; `open-in-browser.bat` keeps the browser option

## 0.1.0 — 2026-12-11 — Sprint 01: Foundation + Premium Dashboard

### Added
- FastAPI backend on 127.0.0.1:3000 serving the API and the built interface
- SQLite database with migrations (settings, tasks, memory_items, audit_log)
- Live system info: CPU, RAM, GPU, VRAM, temperature, drives, network, top processes
- Ollama status: running, version, installed and loaded models, automatic default model that fits 12 GB VRAM
- Dashboard following the reference design: sidebar, top bar with status pills, AI Brain Core, System Status,
  12 agent cards (honestly shown as planned), animated avatar, character carousel, command input, Voice Studio,
  date/time (+ optional weather), Quick Actions, Today's Tasks, Memory & Knowledge, Resource Monitor
- Pages: Task Manager, System Monitor, AI Brain, AI Agents, Voice Studio, Settings (18 categories), plus honest
  "Coming in Phase N" pages for features that are not built yet
- Command palette (Ctrl + K), notification center, toasts, collapsible sidebar, full-screen toggle
- Voice Studio: local Windows TTS preview with speed/pitch, microphone level test (no recording)
- Launcher: `setup.bat`, `run.bat` (no duplicate start), `stop.bat`
- 15 automated backend tests; documentation set
