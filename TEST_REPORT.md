# Test Report — Sprint 01 (v0.1.0) — 2026-12-11

Everything below was actually executed on this PC (i5-13500, 32 GB RAM, RTX 3060 12 GB, Windows 11 build 26300).

## Automated backend tests: 15 passed, 0 failed

`backend\.venv\Scripts\python.exe -m pytest` (each test uses a temporary database and never touches real data)

| Test | Checks |
|---|---|
| test_health | `/api/health` → status ok, database ok |
| test_database_file_created_with_schema | DB file is created, all tables exist |
| test_untrusted_host_rejected | foreign `Host` header → 400 |
| test_system_snapshot_is_real | CPU/RAM/storage values present and in range |
| test_processes | process list respects the limit |
| test_ai_status_when_ollama_unreachable | clear error, cloud off, chat not available |
| test_agents_all_planned_none_active | 12 agents, 0 active |
| test_settings_defaults_update_and_validation | update works; invalid values → 422 |
| test_settings_persist_across_restart | a setting survives an app restart |
| test_tasks_crud_and_today_scope | create, today filter, complete, delete, 404s |
| test_task_validation | empty title, bad time, bad date, bad priority → 422 |
| test_memory_stats_empty | six categories, zero items |
| test_audit_log_records_actions | task creation is logged |
| test_weather_disabled_by_default_makes_no_request | weather off → no outside request |
| test_no_ui_fallback_page | helpful page when the UI is not built |

Note: one harmless library deprecation warning (Starlette test client).

## Frontend build

`npm run build` (TypeScript strict type-check + Vite production build): **passed, 0 errors**.

## Live tests against the running app

| Test | Result |
|---|---|
| `run.bat` starts SX AI and opens the browser | ✅ |
| Second `run.bat` while running → "already running", no duplicate | ✅ |
| `stop.bat` stops the server, no leftover Python process | ✅ |
| Start again after stop | ✅ |
| Real data: CPU name "13th Gen Intel Core i5-13500", RTX 3060 utilization + VRAM, 8 drives = 1.82 TB | ✅ |
| Real Ollama: v0.40.21, models gemma4:26b + gemma4:12b, default chosen = gemma4:12b (fits VRAM) | ✅ |
| Foreign Host header against the live server → 400 | ✅ |
| All 19 pages open in the browser, each with a heading and content | ✅ |
| Browser console errors across all pages | ✅ none |
| Command bar: `add task …` creates a task in Today's Tasks | ✅ |
| Character selection (LISA) changes the avatar, saved after restart | ✅ |
| Ticking a task updates the progress ("1 of 1 completed") | ✅ |
| Dashboard layout at 1672 × 941 compared with the reference image | ✅ visually checked |

## Not tested yet (needs you, or arrives later)

| Item | Why / how to test |
|---|---|
| Microphone test | Needs you to allow the microphone: Voice Studio → **Test**, speak, the level bar should move |
| TTS audio | Needs speakers: press ▶ next to a voice, you should hear it |
| Weather | Off by default. Turn it on in Settings → General, set the city, then check the dashboard |
| Small screens and the mobile layout | Responsive CSS is written. Checked at full size only |
| Voice engine, wake word, AI chat, computer control | Not built yet (Phases 3–6) |
