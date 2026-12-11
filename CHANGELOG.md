# Changelog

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
