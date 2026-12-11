"""Read-only connection to the local Ollama runtime (http://127.0.0.1:11434).
Sprint 01 only checks status and lists models; chat arrives in Phase 3."""

import logging
from typing import Any

import httpx

log = logging.getLogger(__name__)


async def ollama_status(base_url: str, timeout: float = 2.5) -> dict[str, Any]:
    result: dict[str, Any] = {
        "provider": "ollama",
        "url": base_url,
        "running": False,
        "version": None,
        "models": [],
        "loaded_models": [],
        "error": None,
    }
    try:
        async with httpx.AsyncClient(base_url=base_url, timeout=timeout) as client:
            version = await client.get("/api/version")
            version.raise_for_status()
            result["running"] = True
            result["version"] = version.json().get("version")

            tags = await client.get("/api/tags")
            tags.raise_for_status()
            for m in tags.json().get("models", []):
                details = m.get("details") or {}
                result["models"].append({
                    "name": m.get("name"),
                    "size_bytes": m.get("size"),
                    "family": details.get("family"),
                    "parameter_size": details.get("parameter_size"),
                    "quantization": details.get("quantization_level"),
                    "modified_at": m.get("modified_at"),
                })

            ps = await client.get("/api/ps")
            if ps.status_code == 200:
                for m in ps.json().get("models", []):
                    result["loaded_models"].append({
                        "name": m.get("name"),
                        "vram_bytes": m.get("size_vram"),
                    })
    except httpx.HTTPError as exc:
        result["error"] = "Ollama is not reachable. Start Ollama from the Start menu."
        log.info("Ollama status check failed: %s", exc.__class__.__name__)
    return result
