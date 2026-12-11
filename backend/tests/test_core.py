from datetime import date

from fastapi.testclient import TestClient

from app.main import create_app


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["database"] == "ok" and body["app"] == "SX AI"


def test_database_file_created_with_schema(client, config):
    assert config.database_path.exists()
    with client.app.state.db.connect() as conn:
        tables = {r["name"] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"settings", "tasks", "memory_items", "audit_log", "schema_version"} <= tables


def test_untrusted_host_rejected(client):
    r = client.get("/api/health", headers={"host": "evil.example.com"})
    assert r.status_code == 400


def test_system_snapshot_is_real(client):
    body = client.get("/api/system").json()
    assert body["cpu"]["threads"] >= 1
    assert 0 <= body["cpu"]["percent"] <= 100
    assert body["memory"]["total_bytes"] > 0
    assert body["storage"]["total_bytes"] > 0
    assert isinstance(body["gpus"], list)


def test_processes(client):
    procs = client.get("/api/system/processes?limit=5").json()["processes"]
    assert 1 <= len(procs) <= 5


def test_audio_devices_report(client):
    body = client.get("/api/system/audio").json()
    assert "inputs" in body and "outputs" in body
    if body["supported"]:
        assert body["active_inputs"] == sum(1 for d in body["inputs"] if d["state"] == "active")
        assert all(d["state"] in {"active", "disabled", "not_present", "unplugged", "unknown"}
                   for d in body["inputs"] + body["outputs"])


def test_ai_status_when_ollama_unreachable(client):
    body = client.get("/api/ai/status").json()
    assert body["local"]["running"] is False
    assert body["local"]["error"]
    assert body["cloud"]["enabled"] is False
    assert body["chat_available"] is False


def test_agents_all_planned_none_active(client):
    body = client.get("/api/agents").json()
    assert len(body["agents"]) == 12
    assert body["active"] == 0
    assert all(a["status"] == "planned" for a in body["agents"])


def test_settings_defaults_update_and_validation(client):
    assert client.get("/api/settings").json()["selected_character"] == "sx-core"
    r = client.put("/api/settings", json={"selected_character": "eva", "display_name": "Tester"})
    assert r.status_code == 200 and r.json()["selected_character"] == "eva"
    assert client.put("/api/settings", json={"selected_character": "nope"}).status_code == 422
    assert client.put("/api/settings", json={"tts_rate": 9}).status_code == 422


def test_settings_persist_across_restart(config):
    TestClient(create_app(config)).put("/api/settings", json={"display_name": "Persist"})
    again = TestClient(create_app(config))
    assert again.get("/api/settings").json()["display_name"] == "Persist"


def test_tasks_crud_and_today_scope(client):
    today = date.today().isoformat()
    a = client.post("/api/tasks", json={"title": "Edit video", "due_date": today,
                                        "due_time": "14:00", "priority": "high"})
    assert a.status_code == 201
    b = client.post("/api/tasks", json={"title": "Later", "due_date": "2099-01-01"}).json()
    c = client.post("/api/tasks", json={"title": "No date"}).json()

    today_ids = {t["id"] for t in client.get("/api/tasks?scope=today").json()["tasks"]}
    assert a.json()["id"] in today_ids and c["id"] in today_ids and b["id"] not in today_ids

    done = client.patch(f"/api/tasks/{a.json()['id']}", json={"completed": True}).json()
    assert done["completed"] is True and done["completed_at"]
    listing = client.get("/api/tasks?scope=today").json()
    assert listing["completed"] == 1 and listing["total"] == 2

    assert client.delete(f"/api/tasks/{c['id']}").status_code == 204
    assert client.delete(f"/api/tasks/{c['id']}").status_code == 404
    assert client.patch("/api/tasks/99999", json={"completed": True}).status_code == 404


def test_task_validation(client):
    assert client.post("/api/tasks", json={"title": ""}).status_code == 422
    assert client.post("/api/tasks", json={"title": "x", "due_time": "25:00"}).status_code == 422
    assert client.post("/api/tasks", json={"title": "x", "due_date": "not-a-date"}).status_code == 422
    assert client.post("/api/tasks", json={"title": "x", "priority": "urgent"}).status_code == 422


def test_memory_stats_empty(client):
    body = client.get("/api/memory/stats").json()
    assert body["total"] == 0 and set(body["categories"]) == {
        "personal", "work", "learning", "projects", "ideas", "resources"}


def test_audit_log_records_actions(client):
    client.post("/api/tasks", json={"title": "Audit me"})
    actions = [e["action"] for e in client.get("/api/audit").json()["entries"]]
    assert "task.create" in actions


def test_weather_disabled_by_default_makes_no_request(client):
    assert client.get("/api/weather").json() == {"enabled": False}


def test_no_ui_fallback_page(client):
    r = client.get("/")
    assert r.status_code == 200 and "SX AI backend is running" in r.text
    assert r.headers["cache-control"] == "no-cache"


def test_chat_history_endpoints(client):
    r = client.get("/api/chat/conversations")
    assert r.status_code == 200 and r.json()["conversations"] == []
    assert client.get("/api/chat/conversations/999").status_code == 404
    assert client.delete("/api/chat/conversations/999").status_code == 404
    assert client.get("/api/chat/search", params={"q": "x"}).json()["results"] == []


def test_chat_without_ollama_is_honest(client):
    r = client.post("/api/chat", json={"message": "hello"})
    assert r.status_code == 503 and "Ollama" in r.json()["detail"]
    assert client.post("/api/chat", json={"message": ""}).status_code == 422
    assert client.get("/api/ai/status").json()["chat_available"] is False
