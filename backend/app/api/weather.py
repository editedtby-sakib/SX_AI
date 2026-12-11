"""Optional weather (off by default). When the user enables it in Settings, only the city name
is sent to the free Open-Meteo service (no API key, no account). Results are cached for 15 minutes."""

import time
from typing import Any

import httpx
from fastapi import APIRouter, Request

router = APIRouter(prefix="/api/weather", tags=["weather"])

_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_TTL = 15 * 60

# WMO weather codes → short description + icon key used by the UI.
_CODES = {
    0: ("Clear sky", "sun"), 1: ("Mainly clear", "sun"), 2: ("Partly cloudy", "cloud-sun"),
    3: ("Overcast", "cloud"), 45: ("Fog", "fog"), 48: ("Fog", "fog"),
    51: ("Drizzle", "drizzle"), 53: ("Drizzle", "drizzle"), 55: ("Drizzle", "drizzle"),
    61: ("Rain", "rain"), 63: ("Rain", "rain"), 65: ("Heavy rain", "rain"),
    71: ("Snow", "snow"), 73: ("Snow", "snow"), 75: ("Snow", "snow"),
    80: ("Showers", "rain"), 81: ("Showers", "rain"), 82: ("Heavy showers", "rain"),
    95: ("Thunderstorm", "storm"), 96: ("Thunderstorm", "storm"), 99: ("Thunderstorm", "storm"),
}


@router.get("")
async def get_weather(request: Request) -> dict[str, Any]:
    prefs = request.app.state.settings_store.get_all()
    if not prefs["weather_enabled"]:
        return {"enabled": False}
    city = prefs["weather_city"].strip()
    if not city:
        return {"enabled": True, "error": "Set your city in Settings → General."}

    cached = _cache.get(city.lower())
    if cached and time.time() - cached[0] < _TTL:
        return cached[1]

    try:
        async with httpx.AsyncClient(timeout=5) as client:
            geo = await client.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params={"name": city, "count": 1},
            )
            geo.raise_for_status()
            places = geo.json().get("results") or []
            if not places:
                return {"enabled": True, "error": f"City '{city}' was not found."}
            place = places[0]
            fc = await client.get(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": place["latitude"],
                    "longitude": place["longitude"],
                    "current": "temperature_2m,weather_code",
                },
            )
            fc.raise_for_status()
            current = fc.json()["current"]
    except (httpx.HTTPError, KeyError, ValueError):
        return {"enabled": True, "error": "Weather unavailable (offline or service error)."}

    desc, icon = _CODES.get(int(current.get("weather_code", -1)), ("Unknown", "cloud"))
    data = {
        "enabled": True,
        "city": place.get("name", city),
        "temperature_c": current.get("temperature_2m"),
        "description": desc,
        "icon": icon,
        "source": "Open-Meteo",
    }
    _cache[city.lower()] = (time.time(), data)
    return data
