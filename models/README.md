# models/

Reserved for local model files used by SX AI (speech-to-text, text-to-speech, wake word) in later phases.
Large model files are excluded from Git. Chat models are managed by Ollama, not stored here.

| Model | Used for | License | Status |
|---|---|---|---|
| gemma4:12b (in Ollama) | Default local chat model | Gemma Terms of Use | Already installed on this PC |
| gemma4:26b (in Ollama) | Optional slower "deep" model (exceeds 12 GB VRAM) | Gemma Terms of Use | Already installed on this PC |
| `whisper/small` (faster-whisper, ~464 MB) | Speech-to-text in voice mode (good English) | MIT | Installed 2026-12-11 |
| `tts-bn-mms` (Meta MMS Bangla, ~109 MB) | Bangla speech in voice mode | CC BY-NC 4.0 — personal use only | Installed 2026-12-11 |
| `whisper/bn` (kayees/whisper-medium-bn-en-cs-faster, ~739 MB) | Bangla + English (code-switched) speech-to-text; used automatically | Apache 2.0 | Installed 2026-12-11 |
