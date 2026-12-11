# Security & Privacy

## What is in place (Sprint 01)

- **Local only:** the server binds to `127.0.0.1`. Other devices on your network cannot connect. `run.py` refuses
  any other address.
- **DNS-rebinding protection:** requests whose `Host` is not `127.0.0.1`/`localhost` are rejected (HTTP 400), so a
  malicious website cannot talk to SX AI through your browser. Cross-origin access is allowed only for the local
  development server.
- **Input validation:** every API input is validated with Pydantic (lengths, dates, times, allowed values).
- **Audit log:** every change (settings, tasks) is written to `audit_log` with a permission level. View it in
  Settings → Logs.
- **No secrets needed:** no API keys are stored. The log formatter masks anything that looks like an API key.
- **Personal data stays out of Git:** `data/`, `.env` and models are git-ignored.
- **Read-only system access:** Sprint 01 only reads system information. It cannot start, stop or change anything
  on the PC except its own database.
- **Stop is safe:** `stop.bat` only stops the process recorded in `data\sx_ai.pid` after confirming it is SX AI.

## Network use

| Feature | Sends | Default |
|---|---|---|
| Weather | your city name only, to Open-Meteo (free, no account) | **Off** |
| Everything else | nothing | n/a |

## Microphone and voice

- The microphone is used only while you press **Test**. Audio is never recorded or saved.
- Text-to-speech lists only **local** Windows voices, so spoken text never leaves the PC.

## Planned (later phases)

- Permission levels 1–4 with confirmations, and **Emergency Stop All** (Phase 5)
- Local authentication before remote/iPhone access, through a private VPN, never exposed to the public internet (Phase 12)
- Secure secret storage for optional cloud API keys (Windows Credential Manager), never in plain text (Phase 3)
- Validated backup/restore (Phase 4), and a full security review before release (Phase 13)
- SX AI will never execute AI-generated shell commands without validation and your approval
