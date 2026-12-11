"""Research: searches the public web (DuckDuckGo, no account or key), reads the top pages and lets the local AI
write an answer with numbered sources. Only your question goes to DuckDuckGo and the pages' websites; nothing
else from your PC is sent. Pages on your home network or this PC are never fetched."""

import asyncio
import html as htmllib
import ipaddress
import json
import logging
import re
import socket
from collections.abc import AsyncIterator
from urllib.parse import parse_qs, unquote, urlparse

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.ai.chat import _pick_model

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/research", tags=["research"])
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) SX-AI/1.0 (personal assistant)"  # honest name; no disguise
MAX_PAGES = 4
PAGE_CHARS = 6000


class Ask(BaseModel):
    question: str = Field(min_length=2, max_length=400)
    model: str | None = Field(default=None, max_length=200)


def _public(url: str) -> bool:
    """Only normal public websites: never this PC or the home network (protects your devices)."""
    try:
        u = urlparse(url)
        if u.scheme not in ("http", "https") or not u.hostname:
            return False
        for info in socket.getaddrinfo(u.hostname, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return False
        return True
    except (OSError, ValueError):
        return False


def _clean(raw: str) -> str:
    raw = re.sub(r"(?is)<(script|style|noscript|svg|header|footer|nav|form)[^>]*>.*?</\1>", " ", raw)
    raw = re.sub(r"(?i)<br\s*/?>|</(p|div|li|h[1-6]|tr)>", "\n", raw)
    text = htmllib.unescape(re.sub(r"<[^>]+>", " ", raw))
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in text.split("\n")]
    return "\n".join(ln for ln in lines if len(ln) > 40)[:PAGE_CHARS]


async def search(client: httpx.AsyncClient, q: str) -> list[dict]:
    r = await client.post("https://html.duckduckgo.com/html/", data={"q": q})
    if r.status_code != 200 or "anomaly" in r.text.lower():
        # DuckDuckGo asks for a human check: SX AI never tries to get around that.
        raise HTTPException(503, "The web search asked for a human check. Try again later, or search in your browser.")
    out = []
    for m in re.finditer(r'class="result__a" href="([^"]+)"[^>]*>(.*?)</a>.*?class="result__snippet"[^>]*>(.*?)</a>', r.text, re.S):
        href = htmllib.unescape(m.group(1))
        if "duckduckgo.com/l/" in href:  # redirect link → real address
            href = unquote(parse_qs(urlparse(href).query).get("uddg", [""])[0])
        if "duckduckgo.com/y.js" in href or not href.startswith("http"):
            continue  # ads
        out.append({"url": href, "title": htmllib.unescape(re.sub("<[^>]+>", "", m.group(2))).strip(),
                    "snippet": htmllib.unescape(re.sub("<[^>]+>", "", m.group(3))).strip()})
        if len(out) >= 8:
            break
    return out


async def read_page(client: httpx.AsyncClient, url: str) -> str:
    if not await asyncio.to_thread(_public, url):
        return ""
    try:
        r = await client.get(url, timeout=8)
        if r.status_code != 200 or "html" not in r.headers.get("content-type", "") or len(r.content) > 3_000_000:
            return ""
        return _clean(r.text)
    except httpx.HTTPError:
        return ""


@router.post("")
async def research(request: Request, body: Ask) -> StreamingResponse:
    model = await _pick_model(request, body.model)
    url = request.app.state.config.ollama_url
    request.app.state.db.audit("user", "research.search", details=body.question[:200])

    async def stream() -> AsyncIterator[bytes]:
        def ev(o: dict) -> bytes:
            return (json.dumps(o, ensure_ascii=False) + "\n").encode("utf-8")

        try:
            async with httpx.AsyncClient(headers={"User-Agent": UA}, timeout=10, follow_redirects=True,
                                         max_redirects=3) as web:
                yield ev({"type": "status", "text": "Searching the web…"})
                results = await search(web, body.question)
                if not results:
                    yield ev({"type": "error", "message": "No results found."})
                    yield ev({"type": "done"})
                    return
                yield ev({"type": "status", "text": f"Reading {min(MAX_PAGES, len(results))} pages…"})
                texts = await asyncio.gather(*(read_page(web, r["url"]) for r in results[:MAX_PAGES]))
        except HTTPException as exc:
            yield ev({"type": "error", "message": exc.detail})
            yield ev({"type": "done"})
            return
        except httpx.HTTPError as exc:
            yield ev({"type": "error", "message": f"No internet connection? ({exc.__class__.__name__})"})
            yield ev({"type": "done"})
            return
        sources = [{"n": i + 1, **r} for i, r in enumerate(results[:MAX_PAGES])]
        yield ev({"type": "sources", "sources": sources})
        docs = "\n\n".join(f"[{s['n']}] {s['title']} ({s['url']})\n{texts[i] or s['snippet']}" for i, s in enumerate(sources))
        messages = [
            {"role": "system", "content": "You are a careful research assistant. Answer the question using only the "
             "numbered sources. Put the source number in brackets after each fact, like [2]. If the sources disagree "
             "or do not answer it, say so. Write the whole answer in the language of the question (Bengali script "
             "for Bengali or Banglish). Start with a 2-3 sentence answer, then key points as bullets."},
            {"role": "user", "content": f"QUESTION: {body.question}\n\nSOURCES:\n{docs}"},
        ]
        yield ev({"type": "status", "text": "Writing the answer…"})
        try:
            async with httpx.AsyncClient(base_url=url, timeout=httpx.Timeout(10, read=300)) as ai:
                async with ai.stream("POST", "/api/chat", json={"model": model, "messages": messages, "stream": True,
                                                                "think": False, "keep_alive": "15m",
                                                                "options": {"num_ctx": 16384}}) as resp:
                    async for line in resp.aiter_lines():
                        if await request.is_disconnected():
                            break
                        if line.strip():
                            piece = (json.loads(line).get("message") or {}).get("content", "")
                            if piece:
                                yield ev({"type": "token", "text": piece})
        except (httpx.HTTPError, json.JSONDecodeError) as exc:
            yield ev({"type": "error", "message": f"Local AI error: {exc}"})
        yield ev({"type": "done"})

    return StreamingResponse(stream(), media_type="application/x-ndjson", headers={"Cache-Control": "no-cache"})
