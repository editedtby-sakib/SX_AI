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

## Phone Access (0.4.0)

- Off by default. When off, SX AI listens on `127.0.0.1` only.
- When on, SX AI listens on all adapters, but `app/security/phone.py` checks every request that does not come from this PC:
  - the request must carry `X-SX-Token`, a 256-bit random pairing token; only its SHA-256 hash is stored, compared in constant time
  - an allow-list limits phones to health, system status, AI status, settings (read), chat and tasks (no delete)
  - settings changes, phone pairing, model load/unload and the audit log are PC-only
  - refused requests are written to the audit log with the device address
- Pairing again replaces the token, so a lost phone is locked out by pressing **Pair again** or **Unpair**.
- The Host-header allow-list keeps blocking DNS-rebinding attacks from websites.
- Traffic is plain HTTP on the home network. Use Phone Access only on a network you trust (your home Wi-Fi). Access from outside the home needs a private VPN (planned).
