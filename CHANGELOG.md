# Changelog

## 0.12.0 — 2026-12-11

### Faster, more reliable voice
- Voice mode uses the small, fast **gemma4:e4b** model: the answer starts in ~0.5 s (was 1.2–2.3 s). Typed chat keeps gemma4:12b.
- The reply is spoken **sentence by sentence** while the AI is still writing.
- Speech recognition and the Bangla voice load when SX AI starts (the first sentence was 5 s late).
- SX AI waits 1.0 s (was 1.3 s) of silence before answering.
- The live PC facts now go with the newest message, so the AI re-uses what it already read (faster first word).
- When an action can't run (e.g. Emergency Stop is on), SX AI now says so — aloud too — instead of only "opening…".
- Backups when the model forgets its action: misspelt app names from speech ("outen premiar") still open the
  right app (from Windows' app list only); promised reminders and "মনে রাখো" are still saved.
- Phone: in the full SX AI view, voice mode over plain http now shows the setup steps instead of a dead end.

### PC Control Agent — more actions
- Open a file by name ("আমার thumbnail ফাইলটা খোলো"), Google and YouTube search, volume up/down/mute,
  play/pause/next/previous, show desktop, screenshot (saved in Pictures\Screenshots).
- Close an app and lock the PC — only after you press Approve. Windows' own programs are never closed.
- Websites and documents open directly in Normal mode (programs and scripts are still never opened).

### New pages (every sidebar page now works)
- **Automation**: reminders and scheduled PC actions (every day / Mon–Fri / weekends / once), on/off, Run now,
  history. Tasks with a time remind you too. "বিকাল ৫টায় মনে করিয়ে দিও …" in chat or by voice sets one.
- **Research**: searches the web (DuckDuckGo, no account), reads the top pages and answers with numbered sources;
  save to Memory. Pages on your home network are never opened; DuckDuckGo human checks are never bypassed.
- **Voice Change**: choose or record audio, effects (deep, male/female-like, chipmunk, robot, radio, echo, hall)
  with exact pitch change (WSOLA), play and save WAV. All on the PC, nothing uploaded.

## 0.11.0 — 2026-12-11

### Added
- **Memory**: save, search, edit, delete, export and import. Say "মনে রাখো …" in chat or by voice and SX AI saves it and uses it in later answers.
- **Computer Control**: buttons to open folders and apps, any app by name, what uses the most memory, and the PC Control Agent panel.
- **Projects**: projects with a To do / Doing / Done board, deadline, progress and notes. "নতুন প্রজেক্ট বানাও: …" in chat creates one.
- **Files**: search your folders and read TXT, SRT, CSV, PDF, DOCX, PPTX and XLSX; summarise or ask questions with the local AI; open in its app. Read-only.
- **Creative Studio**: content ideas, video scripts, titles & thumbnail ideas, captions & hashtags.
- **Video Editing Assistant**: fix subtitles (SRT, timings kept), B-roll ideas, Premiere Pro export settings, editing checklist, open Premiere Pro.
- **Learning Assistant**: English / Hindi / Arabic vocabulary, sentence checking, quizzes and translation, explained in Bangla.
- **Tools**: timecode ⇄ frames, export file size, aspect-ratio size, text tools, AI rewrite / translate.
- **Open pages by voice or chat**: "মেমরি পেজ খোলো" opens that page.
- **Android phones**: the phone app works in Chrome on Android, with Android steps for the microphone certificate and "Add to Home screen".
- System Monitor and the Dashboard show the real voice engine and PC Control Agent state instead of "Phase" labels.
- New free dependency: `pypdf` (BSD-3-Clause) to read PDF text.

## 0.10.0 — 2026-12-11

### Added
- **PC Control Agent — the first working AI agent.** Ask in chat or by voice, on the PC or the phone:
  - "Premiere Pro খোলো" → opens any app Windows lists in the Start menu (classic and Microsoft Store apps).
  - "Downloads ফোল্ডার খোলো" → opens Desktop, Downloads, Documents, Videos, Pictures, Music or a folder path.
  - "thumbnail ফাইল খুঁজে দাও" → searches your folders; click a result to open it (asks first).
  - "open YouTube" → opens an https website after you press **Approve**.
  - Safety: only these actions exist; apps come only from Windows' own list and files only from a search, program files are never opened, nothing is deleted, installed or typed. Every action is audited.
- **Approve / Deny cards** under replies (chat, voice mode, phone).
- **Emergency Stop** in the top bar (and on the Agents page, and from the phone): blocks every PC action at once until Resume.
- **Agents page**: the PC Control Agent shows as Active, with modes (Normal / Ask me every time / Off), waiting requests and its recent actions. The Dashboard's "PC Control" and "Tools" now show the real state.
- **Fast speech recognition on the GPU**: NVIDIA cuBLAS/cuDNN in the project venv; understanding speech went from ~3 s to ~0.45 s on the RTX 3060.

## 0.9.2 — 2026-12-11

### Fixed
- **Voice mode heard you but never answered** (PC and phone): voice mode restarted itself whenever the app refreshed (PC status every few seconds), which cancelled the answer being prepared. It now runs undisturbed until you close it. Tested on the PC: "কেমন আছো?" → spoken Bangla answer.
- First voice answer was ~10 s late after a break: voice mode now wakes the AI model as soon as it opens.
- Short clips were sometimes recognised as an unrelated language (e.g. Maori) and came out as nonsense: SX AI now retries them as Bangla.
- iPhone certificate setup: the phone checks by itself whether the iPhone trusts SX AI yet, shows which step is missing, and only enables "Open secure SX AI" when it will open without the "Not Private" warning. Clearer steps (where "Profile Downloaded" is in the Settings app).
- iPhone Home Screen app fills the whole screen edge to edge (no white strip at the bottom, no faded top in voice mode).

## 0.9.1 — 2026-12-11

### Fixed
- iPhone showed "This Connection Is Not Private": the pairing QR opened the secure address before the SX AI certificate was installed. The QR now opens the plain address, which always works; tapping **Talk** on the phone walks through the one-time certificate setup right on the iPhone (Get certificate → install → trust → Open secure SX AI).
- The Home Screen app said the code was not valid: the code was single-use and Safari had already used it. The same code now works in Safari, the Home Screen app and the secure page (3 uses, still 10 minutes and 5 wrong tries).
- The phone kept showing an old version (no **All** tab): the phone page now reloads itself when SX AI on the PC is updated.

## 0.9.0 — 2026-12-11

### Added
- **All of SX AI on the phone**: a new **All** tab in the phone app opens the complete SX AI (Dashboard, AI Chat, Agents, every sidebar page) in a phone layout, with the sidebar as a slide-in menu and a button back to the simple phone view.
- **Full control from phone** switch (Settings → Phone Access, off by default, PC-only): when on, the paired phone may use every SX AI function like the PC. Phone Access itself (on/off, pairing, this switch) can still only be changed on the PC, so a lost phone can never unlock itself. Audited.
- **Pin to taskbar**: the SX AI window now tells Windows its own name, icon and start command, so "Pin to taskbar" pins SX AI with its icon (not "pythonw") and a click opens SX AI. Nothing is written to the registry.

### Fixed
- Profile photo now shows on the phone too (loaded with the pairing token, never in a URL).

## 0.8.0 — 2026-12-11

### Added
- **Talk to SX AI from the iPhone**: a "Talk to SX AI" button in the phone app opens hands-free voice mode with the character's face. SX AI hears you, answers out loud (Bangla with its own voice), and listens again.
- **Secure phone link (HTTPS, port 3443)**: the iPhone only allows its microphone on a secure page. SX AI makes its own private certificate (data/tls/, never in git). It is limited to home-network addresses, so it can never vouch for a real website. One-time setup in Settings → Phone Access → "Talk from iPhone" (QR, steps, fingerprint). Runs only while Phone Access is on.
- **First agent actions**: the AI sees real, current PC facts (time, CPU, RAM, GPU, free disk space, today's tasks) and can **add tasks** when asked ("আজকে বিকাল ৪টায় ভিডিও এডিট টাস্ক যোগ করো"). Only this one undoable action exists. It is checked strictly, limited to 3 per reply, never duplicated, hidden from the reply and audited. Nothing else the model writes is ever executed.
- Voice mode shows "✓ Task added: …" when SX AI did something.

### Changed
- The phone may now send voice to the PC for understanding (`/api/voice/transcribe`): audio is kept in memory only and never saved.
- New dependency: `cryptography` (Apache-2.0 / BSD, free), installed in the project's own venv.
## 0.7.0 — 2026-12-11

### Added
- **Your character pictures**: SX AI, LISA, AARON, NEXUS, EVA and BUDDY use the new 768 px artwork (sharp on big monitors).
- **Talking faces**: while SX AI speaks, the character's mouth opens and closes (lips for the human characters, BUDDY's LED smile and NEXUS's visor glow). The face is also shown inside voice mode.
- **Voice talk from anywhere**: the dashboard mic button, Voice Studio ("Talk to SX AI") and AI Chat all open the hands-free voice conversation.
- **App icon chooser** (Settings → Appearance): six icons made from the artwork, SX AI logo by default. Changes the window, taskbar, desktop shortcut and sidebar logo at once.
- **Profile picture**: click the picture next to your name to pick a character, your own photo (kept only on this PC, in `data/profile/`), or your initials.

### Fixed
- Voice mode never answered on quiet microphones: the speech detector now hears much quieter input, shows a live mic level bar, and has tap-to-talk (tap the face, talk, tap again).
- Bangla written in English letters ("ki koro") got romanized replies that the Bangla voice could not read; SX AI now answers Banglish in Bengali script.
- The Bangla voice skipped English words ("SX AI", "video", names); they are now pronounced in Bangla.

## 0.6.0 — 2026-12-11

### Added
- **iPhone app**: the phone page installs on the Home Screen (manifest + SX AI icon). Because a Home Screen app has its own storage, it pairs with a **6-digit code** shown next to the QR code (single use, 10 minutes, 5 tries, memory only, audited).
- AI Chat **reads every reply aloud** (toggle under the message box, on by default).

### Fixed
- Replies in Bangla were silent: Windows and iPhone have no Bangla voice. Bangla text now uses SX AI's offline Bangla voice on the PC and on the phone (iPhone sound is unlocked by the Send tap).
- Desktop app opens truly full screen (no title bar/taskbar; F11 or the top-right button to leave). The layout now fills the whole width (no side gaps), and on the dashboard the size adapts so everything fits without scrolling; sidebar items shrink slightly so all pages fit.

## 0.5.1 — 2026-12-11

### Added
- Bangla speech understanding: Bangla-English Whisper model (`models/whisper/bn`) used automatically; tested "আমার নাম সাকিব আজকে আমি একটা নতুন video edit…" recognised correctly, ~4 s per sentence on the CPU (all cores).

### Fixed
- Voice mode said "Microphone permission was blocked" in the desktop app: WebView2 blocked the mic because nothing answered its permission request. The desktop window now allows the microphone for SX AI's own page only.
- AI Chat page was taller than the window on enlarged interfaces and pushed the whole app up (sidebar cut off, message box hidden). Heights now use the real window height; the chat only scrolls its own message list.

## 0.5.0 — 2026-12-11

### Added
- **Voice mode** (AI Chat → sound-wave button): hands-free conversation. Talk; SX AI notices when you stop, understands, answers in 1–3 short sentences and says it out loud, then listens again. Tap the circle to interrupt, mic button to pause, Esc or the red button to end. The conversation is saved in the chat like typed messages.
- Offline speech-to-text: `POST /api/voice/transcribe` (faster-whisper, model in `models/whisper`). Audio is handled in memory only, never saved.
- Offline Bangla speech: `POST /api/voice/speak` (Meta MMS Bangla via sherpa-onnx); English uses the Windows voice. Phones may use `/api/voice/speak` for Bangla read-aloud.
- Settings → Voice shows voice mode and model status.

### Known limits
- The Whisper small model understands English well but not Bangla; a Bangla-tuned model is needed for Bangla speech input.
- Speech-to-text runs on the CPU (~2–4 s per sentence); the GPU needs the CUDA cuBLAS/cuDNN libraries.
- Voice mode needs a microphone on the PC (rear pink jack); not yet available on the phone (needs HTTPS).

## 0.4.2 — 2026-12-11

### Added
- Interface size for big monitors: Auto (default) scales the UI to the screen height, so on a 5120x1440 monitor the dashboard fills the screen without scrolling. Manual 100–175% in Settings → Appearance.
- Real full screen in the desktop app (top-bar button or F11) — the window itself goes full screen, not just the page.

## 0.4.1 — 2026-12-11

### Fixed
- Phone pairing QR code could not be scanned: the code was cropped (246 px drawn into a 220 px box), cutting off its corner markers. It now scales without cropping, has the full white border cameras need, and is larger (280 px). Verified with a QR decoder

## 0.4.0 — 2026-12-11 — Phone Access

### Added
- **Use SX AI from your phone** over home Wi-Fi: open `http://<PC>:3000/phone`. Chat (type, or speak with the phone keyboard's microphone), replies read aloud, today's tasks, live PC status
- **Settings → Phone Access**: on/off switch (off by default), pairing by QR code, unpair
- Add to Home Screen support (opens like an app on iPhone)

### Security
- Off by default; SX AI only listens on the home network when Phone Access is on
- Each request from another device needs a 256-bit pairing token; only its SHA-256 hash is stored
- A phone may use only chat, tasks (no delete), status and settings (read). Settings changes, pairing, model control and the audit log are PC-only
- Pairing again revokes the old phone. Every refused attempt is written to the audit log
- Host-header check now also accepts the PC's own home-network address

### Tested
- 19 backend tests (incl. phone security). Live over Wi-Fi address: no token → 401, wrong token → 401, PC-only actions → 403, bad Host → 400, chat in Bengali and PC status work

## 0.3.0 — 2026-12-11 — Local AI Chat

### Added
- **AI Chat page**: talk to SX AI in Bengali or English, fully offline, using your local Ollama model (default `gemma4:12b`)
- Streaming replies (words appear as they are written), Stop button, read-aloud button
- Conversation history saved on this PC: list, search, open, delete (with confirmation)
- Follow-up questions remember the earlier messages in the same chat
- Model picker plus Load/Unload buttons (load into GPU for fast replies, unload to free GPU memory)
- The selected character (SX Core, LISA…) shapes the reply style
- Dashboard command bar sends questions straight to AI Chat. Summarize/Translate quick actions open chat with a ready prompt
- Safe formatting of replies (lists, bold, headings, code) without running any HTML
- API: `POST /api/chat` (streamed), `/api/chat/conversations`, `/api/chat/search`, `/api/ai/models/{name}/load|unload`

### Tested
- Bengali and English replies; first reply ~10 s (model loading), then ~0.6 s to first word at ~36 tokens/s on the RTX 3060
- 18 backend tests pass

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
