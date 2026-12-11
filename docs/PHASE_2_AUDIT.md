# SX AI — Phase 2 Audit Report

**Date:** 2026-12-11 · **Version audited:** 0.2.0 (commit `1af5b1d`, branch `develop`)
**Method:** every status below comes from a live test on this PC (API calls against the running app, UI checks in the app, Windows device/driver queries), not from reading code alone.

Status legend: **Working** · **Partially Working** · **UI Only** · **Not Implemented** · **Broken** · **Needs Testing**

---

## 1. The 15 questions

| # | Question | Status | Evidence (what was actually tested) |
|---|---|---|---|
| 1 | Frontend technology | **Working** | React 19 + TypeScript + Vite 7, own CSS design system. `npm run build` passes |
| 2 | Backend exists | **Working** | Python 3.12 + FastAPI + Pydantic, `backend/app` |
| 3 | Backend starts | **Working** | Desktop app starts it in-process. `GET /api/health` → `status=ok, database=ok`. 16/16 pytest pass |
| 4 | Database | **Working** | SQLite with migrations (settings, tasks, memory_items, audit_log). Task create → update → delete round-trip passed live |
| 5 | AI model connected | **Partially Working** | Ollama 0.40.21 detected live with `gemma4:12b` (8.0 GB) and `gemma4:26b` (18.7 GB). SX AI only *reads* status: it cannot chat, start, stop or download models yet |
| 6 | Chat works | **Not Implemented** | No chat endpoint exists. The command bar only understands "add task …" and page names; anything else shows "AI chat arrives in Phase 3" |
| 7 | Microphone capture | **Broken (hardware/driver, not app code)** | Windows reports **0 active microphones**: every input is `not_present`. See section 3 |
| 8 | Speech-to-Text | **Not Implemented** | No STT engine installed |
| 9 | Text-to-Speech | **Partially Working** | Windows' built-in offline voices (David, Mark, Zira, English only) speak, tested live; avatar animates while speaking. No Bengali voice. No natural local TTS (Piper etc.) yet |
| 10 | Voice Studio buttons | **Partially Working** | TTS tab: voice list, preview, pitch/speed, Apply Voice and Stop all work. Mic Test works but finds no mic (section 3). Clone / Voice Change / Effects tabs are **UI Only** (labeled "Phase 6") |
| 11 | Windows Computer Agent | **Not Implemented** | Read-only system info only. Cannot open/close apps or touch files |
| 12 | AI Agents | **UI Only** | `GET /api/agents` returns 12 agents, all honestly marked `planned`. No agent runs |
| 13 | Memory database | **Partially Working** | Table exists, `/api/memory/stats` returns real counts (all 0). No way to add/search/edit memories yet |
| 14 | CPU / RAM / GPU monitor | **Working** | Live values verified: CPU 15.8 %, RAM 38.5 %, RTX 3060 at 39 % with 2.0 / 12 GB VRAM used at 41 °C, 8 drives, network, top processes |
| 15 | Which dashboard buttons work | See section 2 | |

## 2. Dashboard: every part

| Part | Status | Notes |
|---|---|---|
| Sidebar navigation, collapse | **Working** | 19 pages; 13 of them show an honest "coming in Phase N" page |
| Top bar: back/forward/refresh, search (Ctrl+K), fullscreen, notifications | **Working** | |
| Pill "Local AI" | **Working** | Real Ollama status (green only when Ollama answers) |
| Pill "Cloud AI · Off" | **Working (honest)** | Cloud is off by default; no cloud code exists |
| Pill "PC Connected" | **Partially Working** | Means "SX AI backend reachable". Must become "Windows Agent connected" in the Computer Agent phase |
| AI Brain Core | **Partially Working** | Reasoning = model installed, Memory = DB ready (both real); Planning/Tools/Agents show their phase |
| System Status | **Working** | Real backend and DB state |
| Avatar + 12 agent cards | **Partially Working** | Avatar speaks/animates (tested). Agent cards open a details panel; agents themselves are planned |
| Character carousel | **Working** | Selection saved to DB and survives restart; personalities only matter once chat exists |
| Command bar | **Partially Working** | "add task …" and page names work. Attach is disabled (Phase 3). Mic button checks the mic and opens Voice Studio |
| Voice Studio card | **Partially Working** | As in #10 above |
| Date / Weather | **Working** | Clock is real. Weather is off by default (opt-in, Open-Meteo, free) |
| Quick Actions (6) | **UI Only → navigation** | They open the matching page, but those pages are mostly "coming soon" |
| Today's Tasks | **Working** | Add, tick, priority, move to tomorrow, delete: all saved in SQLite |
| Memory & Knowledge | **Partially Working** | Real counts (0); adding memories not built |
| Resource Monitor | **Working** | Real CPU, RAM, GPU, VRAM, storage |
| Settings (18 groups) | **Partially Working** | Profile, appearance, voice, weather, notifications save for real; 7 groups are labeled with their phase |

**Fake values:** none found. No hard-coded percentages, no fake "Active"/"Connected".

## 3. Microphone: root cause

What Windows itself reports (registry `MMDevices` and Device Manager, tested 2026-12-11):

| Device | State |
|---|---|
| Headphones (High Definition Audio Device) | plugged in, working (music plays) |
| Microphone (High Definition Audio Device) ×2 | **Not present** (jack is empty) |
| Line In | **Not present** |
| Odyssey G93SC monitor (NVIDIA HDMI/DP audio) | output only, no microphone |
| Webcam | none connected |
| Windows microphone privacy | Allowed |

Hardware: **ASUS TUF GAMING B760-PLUS WIFI**, onboard chip **Realtek ALC897**, but it runs Microsoft's **generic** "High Definition Audio Device" driver, not the Realtek driver.

**Conclusion:** SX AI's code is not the problem. Windows' own sound system sees no microphone plugged in, so no app on this PC (Discord, Chrome, SX AI) can hear you right now. The two likely causes, in order:

1. **Plug/jack mismatch.** A headset with **one** 4-pole plug puts headphones *and* mic on one plug. The ALC897's separate jacks (green = headphones, pink = mic) only carry the sound part, so music works and the mic is silent. That matches exactly what you see.
2. **Generic driver.** With the generic driver the front-panel mic jack can stay undetected. ASUS's own Realtek driver (free, from ASUS support for this board) adds jack detection and the Realtek Audio Console.

**Ways to fix it without buying a new microphone:**
- If the headset has **two plugs**: put the pink one in the **pink** jack (back panel, or the front mic jack).
- Install the free ASUS Realtek driver for TUF GAMING B760-PLUS WIFI, then check Settings → System → Sound → Input.
- **Use your phone as SX AI's microphone** over your home Wi-Fi. This can be built into SX AI (it fits the planned iPhone access) at no cost.
- Last resort only: a one-plug headset needs a cheap splitter (Y-cable).

The mic code in SX AI (device list, level meter, permission check) will be finished and **tested with real audio** as soon as Windows shows an active microphone.

## 4. Recommended local technology (free, for RTX 3060 12 GB + 32 GB RAM)

| Need | Choice | License | Size | Notes |
|---|---|---|---|---|
| Chat model (default) | `gemma4:12b` (already installed) | Gemma terms (free) | 8 GB | Fits fully in 12 GB VRAM, good Bengali + English |
| Bigger model (optional) | `gemma4:26b` (already installed) | same | 18.7 GB | Spills into RAM, so slower; for hard questions only |
| Speech-to-Text | faster-whisper, `large-v3-turbo` | MIT | ~1.6 GB | Bengali + English + mixed. Download only with your approval |
| Wake word "Hey SX" | openWakeWord (custom model) or Vosk keyword | Apache-2.0 | <50 MB | Runs on CPU, always local |
| Natural TTS (English) | Piper | MIT (voices vary) | ~60 MB/voice | |
| Natural TTS (Bengali) | Indic Parler-TTS **or** MMS-TTS Bengali | Apache-2.0 / CC-BY-NC (personal use OK) | 0.1–1 GB | Piper has no Bengali voice; Bengali quality must be tested |
| Windows control | pywinauto, psutil, Windows APIs | BSD | small | |
| Memory search | SQLite FTS5 first, local embeddings later | built in | 0 | |

Nothing is downloaded without showing size, disk space and expected resource use, and getting your OK.

## 5. Development plan (one feature at a time, each tested, pushed and reported)

| Step | Work | Version tag |
|---|---|---|
| 1–2 | Audit + backend verification (**this report**) | |
| 3 | Microphone: device list, default device, selection, level meter, mute, real-audio test, error log (+ phone-as-mic option) | |
| 4–5 | Local AI: model list/select/start/stop/download (with approval), **streaming chat** (WebSocket/SSE), Bengali + English, conversation history | **v0.3.0** |
| 6 | Text-to-Speech: natural local voices, Bengali test | |
| 7 | Speech-to-Text + wake word "Hey SX", push-to-talk, hands-free, interrupt/stop | **v0.4.0** |
| 8 | Windows Computer Agent with permission levels, confirmations and an **Emergency Stop** | **v0.5.0** |
| 9 | Memory system (add/search/edit/delete/export/import, user approves what is remembered) | **v0.6.0** |
| 10–11 | Master Agent + specialist agents (real status and progress on the dashboard) | **v0.7.0** |
| 12–18 | Browser automation, files, automation engine, research, learning, video-editing assistant, monitoring | 0.8–0.9 |
| 19 | Secure iPhone access | |
| 20 | Final security pass and testing | **v1.0.0** |

The audit found no broken app code. The next work is **steps 3–5** (microphone + local AI chat).
