"""/api/voice — local speech-to-text and Bangla speech. Audio is processed in memory and never saved."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.voice import engine

router = APIRouter(prefix="/api/voice", tags=["voice"])

MAX_UPLOAD = 4 * 1024 * 1024  # ~2 minutes of 16 kHz WAV, well above MAX_SECONDS


@router.get("/status")
def voice_status():
    return engine.status()


@router.post("/transcribe")
async def transcribe(request: Request, language: str | None = None):
    if not engine.status()["stt_ready"]:
        raise HTTPException(503, "Speech-to-text model is not installed.")
    data = await request.body()
    if not data:
        raise HTTPException(400, "No audio received.")
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "Audio is too long.")
    try:
        audio = engine.read_wav(data)
    except Exception as exc:  # bad WAV header, wrong format, too long
        raise HTTPException(400, f"Unreadable audio: {exc}") from None
    return await run_in_threadpool(engine.transcribe, audio, language)


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=6000)
    speed: float = Field(default=1.0, ge=0.5, le=2.0)


@router.post("/speak")
async def speak(body: SpeakRequest):
    if not engine.status()["tts_bn_ready"]:
        raise HTTPException(503, "Bangla voice model is not installed.")
    try:
        wav = await run_in_threadpool(engine.speak_bn, body.text, body.speed)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    return Response(wav, media_type="audio/wav", headers={"Cache-Control": "no-store"})
