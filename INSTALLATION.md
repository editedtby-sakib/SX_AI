# Installation (ইনস্টলেশন)

## Requirements (already present on this PC)

- Windows 10/11 64-bit
- Python 3.11 or newer (this PC: 3.12.10)
- Node.js 20 or newer (this PC: 26.13.1)
- Optional: Ollama, for local AI (this PC: 0.40.21 with `gemma4:12b` and `gemma4:26b`)

No Administrator rights are needed. Nothing is installed system-wide. Everything goes inside the project folder.

## 1. Setup (once): `setup.bat`

Double-click `setup.bat`. It:

1. Checks Python and Node.js
2. Creates `backend\.venv` and installs the Python packages (FastAPI, psutil, …)
3. Installs the interface packages in `frontend\node_modules`
4. Builds the interface into `frontend\dist`

Setup needs internet only while it runs (around 200–400 MB of downloads). After that, SX AI works offline.

## 2. Start the desktop app

Double-click the **SX AI** icon on your Desktop (or `run.bat`). SX AI opens in its own window, with no browser needed.
It uses Microsoft Edge WebView2, which is built into Windows 11. Opening it a second time just brings the window to the front.

- Shortcut missing? Run `scripts\create-shortcut.ps1` (right-click → *Run with PowerShell*).
- Prefer a browser? Use `open-in-browser.bat` (http://127.0.0.1:3000).
- To pin it to the taskbar: open SX AI, then right-click its taskbar icon → *Pin to taskbar*.

## Use SX AI from your phone

1. In SX AI open **Settings → Phone Access** and turn it on.
2. Close the SX AI window and open it again. If Windows asks whether Python may use the network, choose **Allow**.
3. Press **Pair a phone** and scan the QR code with the phone camera (same Wi-Fi as the PC).
4. On iPhone: Safari → Share → **Add to Home Screen**.
5. To talk, tap the 🎤 on the phone keyboard. Turn on **Reads replies aloud** to hear the answers.

Only the paired phone can connect, and only to chat, tasks and status. To stop it: **Unpair**, or turn Phone Access off.

## 3. Stop

Close the SX AI window. This also stops the SX AI backend it started. `stop.bat` does the same from outside, and stops only the SX AI process recorded in `data\sx_ai.pid`.

## Update

After new code is added, run `setup.bat` again. It installs any new packages and rebuilds the interface.
Your data in `data\` is never touched by setup.

## Backup and restore (manual until Phase 4)

- **Backup:** stop SX AI, then copy the whole `data` folder (for example to `I:\SX-AI-Backups\2026-12-11`).
- **Restore:** stop SX AI, then copy the backed-up `data` folder back into the project.

## Configuration (optional)

Copy `.env.example` to `.env` to change the port, data folder, Ollama address or log level. No setting is required.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Port 3000 is already used by another program" | Close that program, or set `SX_AI_PORT=3001` in `.env` |
| "SX AI is not set up yet" | Run `setup.bat` |
| Top bar shows "Local AI off" | Start **Ollama** from the Start menu. The status updates within 15 seconds |
| "SX AI did not start" | Open `data\logs\sx_ai.log` and look at the last lines |
| Voice Studio says "Windows cannot find any microphone" | Windows sees no mic at all. A headset with **one** plug needs a splitter (Y-cable) on a PC with separate jacks. With **two** plugs, the pink plug goes in the pink jack. USB/Bluetooth headsets work too. Check in Windows Settings → System → Sound → Input |
| Microphone test says "Permission denied" | Click the lock/mic icon in the browser address bar and allow the microphone |
| No Bengali voice in Voice Studio | Windows has no Bengali voice installed. Bengali TTS is planned for Phase 6 |

## For developers

```powershell
cd backend; .\.venv\Scripts\python.exe -m pytest      # backend tests
cd frontend; npm.cmd run dev                          # UI with hot reload on :5173 (backend must run on :3000)
cd frontend; npm.cmd run build                        # type-check + production build
```
