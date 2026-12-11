"""AI tools for the Creative Studio, Video Editing Assistant, Learning Assistant and Files pages.

Each tool is a fixed instruction for the local model. The result is only text shown to you: nothing is
executed, saved or sent anywhere. Runs fully offline on Ollama.
"""

import json
import logging
from collections.abc import AsyncIterator

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.ai.chat import _pick_model

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/studio", tags=["studio"])

LANG = (" Write your whole answer, including any introduction, in the language of the user's text (Bengali script "
        "if it is Bengali or Banglish, otherwise English) unless they ask otherwise. Start directly with the result, "
        "no preamble about your role. Use clear markdown headings and lists.")

TOOLS: dict[str, str] = {
    # Creative Studio
    "ideas": "You are a YouTube / Facebook / TikTok content strategist. Give 10 fresh, specific content ideas for "
             "the topic. For each: a catchy working title, the hook in one line and why it can perform well.",
    "script": "You are a scriptwriter for short and long social videos. Write a complete video script for the "
              "topic: a strong 5-second hook, the main points in spoken style, B-roll notes in [brackets] and a "
              "call to action at the end.",
    "titles": "You are a YouTube packaging expert. For the video described, give 10 click-worthy but honest titles "
              "(under 60 characters) and 5 thumbnail ideas (text on the thumbnail, the image, colours, emotion).",
    "caption": "Write a social media post caption for the content described: 3 variations (short, medium, story), "
               "plus 15 relevant hashtags.",
    # Video Editing Assistant
    "srt_fix": "You proofread subtitle files. The user's text is an SRT. Fix spelling, grammar and punctuation of "
               "the subtitle lines only. Keep every number and timing line exactly unchanged. Output only the "
               "corrected SRT, nothing else.",
    "broll": "You are a video editor. For the script or topic, suggest B-roll shots line by line: what to show, "
             "search keywords for stock footage, and a transition idea.",
    "export": "You are a Premiere Pro export expert. Give exact export settings (format, codec, resolution, frame "
              "rate, bitrate VBR targets, audio) for the platform or need the user describes, as steps in Premiere "
              "Pro's Export window.",
    "checklist": "You are a senior video editor. Make a practical, ordered editing checklist for the project the "
                 "user describes (prep, rough cut, fine cut, colour, audio, captions, export, upload).",
    # Learning Assistant
    "vocab": "You are a language teacher for a Bengali speaker. Teach 10 useful words or phrases about the topic in "
             "the target language the user names (English, Hindi or Arabic; default English). For each: the word, "
             "pronunciation in Bengali letters, Bengali meaning and one example sentence.",
    "grammar": "You are a patient language teacher for a Bengali speaker. Correct the user's sentence(s), show the "
               "correct version, and explain each mistake simply in Bengali.",
    "quiz": "You are a teacher. Make a 5-question multiple-choice quiz about the topic for a Bengali speaker. Put the "
            "answers with short Bengali explanations at the very end under 'Answers'.",
    "translate": "Translate the user's text. If it is Bengali, translate to English; otherwise translate to Bengali. "
                 "Then give a short note on any tricky phrase.",
    # Files / text tools
    "summary": "Summarise the document below for a busy reader: a 2-line overview, the key points as bullets, and "
               "any dates, numbers or action items.",
    "ask": "Answer the user's question using only the document below. If the answer is not in it, say so.",
    "rewrite": "Rewrite the user's text so it is clearer and more polished, keeping the meaning and language.",
}


class RunBody(BaseModel):
    tool: str = Field(max_length=40)
    text: str = Field(default="", max_length=60000)
    question: str = Field(default="", max_length=2000)
    file_id: str | None = Field(default=None, max_length=40)
    model: str | None = Field(default=None, max_length=200)


@router.get("/tools")
def tools() -> dict:
    return {"tools": list(TOOLS)}


@router.post("/run")
async def run(request: Request, body: RunBody) -> StreamingResponse:
    if body.tool not in TOOLS:
        raise HTTPException(422, "Unknown tool")
    text = body.text
    if body.file_id:
        from app.files.routes import extract_text, file_by_id

        text = extract_text(file_by_id(body.file_id))[:40000]
    if not text.strip():
        raise HTTPException(422, "Write something first.")
    model = await _pick_model(request, body.model)
    user = text if body.tool != "ask" else f"QUESTION: {body.question}\n\nDOCUMENT:\n{text}"
    if body.tool in ("summary",):
        user = f"DOCUMENT:\n{text}"
    messages = [{"role": "system", "content": TOOLS[body.tool] + ("" if body.tool == "srt_fix" else LANG)},
                {"role": "user", "content": user}]
    url = request.app.state.config.ollama_url

    async def stream() -> AsyncIterator[bytes]:
        def ev(obj: dict) -> bytes:
            return (json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8")

        yield ev({"type": "start", "model": model})
        try:
            async with httpx.AsyncClient(base_url=url, timeout=httpx.Timeout(10, read=300)) as client:
                async with client.stream("POST", "/api/chat", json={
                        "model": model, "messages": messages, "stream": True, "think": False,
                        "keep_alive": "15m", "options": {"num_ctx": 16384}}) as resp:
                    if resp.status_code != 200:
                        raise RuntimeError(f"Ollama answered {resp.status_code}")
                    async for line in resp.aiter_lines():
                        if await request.is_disconnected():
                            break
                        if line.strip():
                            chunk = json.loads(line)
                            if chunk.get("error"):
                                raise RuntimeError(chunk["error"])
                            piece = (chunk.get("message") or {}).get("content", "")
                            if piece:
                                yield ev({"type": "token", "text": piece})
        except (httpx.HTTPError, RuntimeError, json.JSONDecodeError) as exc:
            log.warning("Studio tool failed: %s", exc)
            yield ev({"type": "error", "message": f"Local AI error: {exc}"})
        yield ev({"type": "done"})

    return StreamingResponse(stream(), media_type="application/x-ndjson", headers={"Cache-Control": "no-cache"})
