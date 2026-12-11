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


def test_agents_only_working_ones_active(client):
    """Only the PC Control Agent works so far; every other agent stays "planned" until it really works."""
    body = client.get("/api/agents").json()
    assert len(body["agents"]) == 12
    assert body["active"] == 1
    assert [a["id"] for a in body["agents"] if a["status"] == "active"] == ["pc-control"]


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


def test_phone_access_security(client):
    from fastapi.testclient import TestClient

    phone = TestClient(client.app, client=("192.168.1.50", 50000))
    # Off by default: another device gets nothing, even the page.
    assert phone.get("/api/health").status_code == 403
    assert client.get("/api/phone/status").json()["enabled"] is False
    # Only the PC may change phone access.
    assert phone.post("/api/phone/enable", json={"enabled": True}).status_code == 403

    client.post("/api/phone/enable", json={"enabled": True})
    assert phone.get("/api/health").status_code == 401  # on, but not paired
    # Pairing needs a home-network address; give the test one.
    import app.security.phone as ph
    ph_ip = ph.primary_lan_ip
    ph.primary_lan_ip = lambda: "192.168.1.10"
    try:
        paired = client.post("/api/phone/pair").json()
    finally:
        ph.primary_lan_ip = ph_ip
    assert paired["url"].startswith("http://192.168.1.10:") and "<svg" in paired["qr_svg"]
    token = paired["url"].split("#t=")[1]
    h = {"X-SX-Token": token}
    assert phone.get("/api/health", headers=h).status_code == 200
    assert phone.get("/api/phone/hello", headers=h).json()["ok"] is True
    assert phone.get("/api/health", headers={"X-SX-Token": "wrong"}).status_code == 401
    # PC-only actions stay blocked even with a valid token.
    assert phone.put("/api/settings", json={"display_name": "x"}, headers=h).status_code == 403
    assert phone.get("/api/audit", headers=h).status_code == 403
    assert phone.post("/api/phone/pair", headers=h).status_code == 403
    assert phone.delete("/api/tasks/1", headers=h).status_code == 403
    # Phone may add tasks.
    assert phone.post("/api/tasks", json={"title": "from phone"}, headers=h).status_code in (200, 201)
    # Full control (PC switch, off by default): the phone may use everything except phone access itself.
    assert phone.post("/api/phone/full-control", json={"enabled": True}, headers=h).status_code == 403
    assert client.post("/api/phone/full-control", json={"enabled": True}).json()["full_control"] is True
    assert phone.get("/api/phone/hello", headers=h).json()["full_control"] is True
    assert phone.get("/api/audit", headers=h).status_code == 200
    assert phone.get("/api/chat/conversations", headers=h).status_code == 200
    assert phone.post("/api/phone/pair", headers=h).status_code == 403
    assert phone.post("/api/phone/revoke", headers=h).status_code == 403
    assert phone.post("/api/phone/enable", json={"enabled": False}, headers=h).status_code == 403
    assert phone.get("/assets/../api/phone/status", headers=h).status_code in (403, 404)
    client.post("/api/phone/full-control", json={"enabled": False})
    assert phone.get("/api/audit", headers=h).status_code == 403
    # The token is never stored in plain text.
    with client.app.state.db.connect() as conn:
        values = [r["value"] for r in conn.execute("SELECT value FROM settings").fetchall()]
    assert token not in values
    # A new pairing revokes the old phone.
    ph.primary_lan_ip = lambda: "192.168.1.10"
    try:
        client.post("/api/phone/pair")
    finally:
        ph.primary_lan_ip = ph_ip
    assert phone.get("/api/health", headers=h).status_code == 401
    # Refusals are audited.
    entries = client.get("/api/audit").json()["entries"]
    assert any(e["action"] == "phone.refused" for e in entries)


def test_voice_endpoints(client):
    """Local voice API: status shape, bad input rejected, Bangla speech returns a WAV (if the model is installed)."""
    s = client.get("/api/voice/status").json()
    assert {"stt_ready", "tts_bn_ready", "bangla_stt_tuned"} <= s.keys()
    if s["stt_ready"]:
        assert client.post("/api/voice/transcribe", content=b"not audio").status_code == 400
        assert client.post("/api/voice/transcribe", content=b"").status_code == 400
    if s["tts_bn_ready"]:
        assert client.post("/api/voice/speak", json={"text": "hello only english"}).status_code == 400
        r = client.post("/api/voice/speak", json={"text": "**হ্যালো!** আমি এসএক্স এআই।"})
        assert r.status_code == 200 and r.content[:4] == b"RIFF"

def test_phone_pairing_code(client):
    """The iPhone Home Screen app pairs with the 6-digit code: wrong code refused, right code once only."""
    from fastapi.testclient import TestClient
    import app.security.phone as ph

    phone = TestClient(client.app, client=("192.168.1.51", 50000))
    client.post("/api/phone/enable", json={"enabled": True})
    old = ph.primary_lan_ip
    ph.primary_lan_ip = lambda: "192.168.1.10"
    try:
        paired = client.post("/api/phone/pair").json()
    finally:
        ph.primary_lan_ip = old
    code = paired["code"]
    assert len(code) == 6 and code.isdigit()
    assert phone.get("/manifest.webmanifest").status_code in (200, 404)  # public (404 only without a UI build)
    wrong = "000000" if code != "000000" else "111111"
    assert phone.post("/api/phone/claim", json={"code": wrong}).status_code == 401
    r = phone.post("/api/phone/claim", json={"code": code})
    assert r.status_code == 200
    token = r.json()["token"]
    assert phone.get("/api/phone/hello", headers={"X-SX-Token": token}).status_code == 200
    # Safari, the Home Screen app and the secure page each claim once; then the code is used up.
    assert phone.post("/api/phone/claim", json={"code": code}).json()["token"] == token
    assert phone.post("/api/phone/claim", json={"code": code}).json()["token"] == token
    assert phone.post("/api/phone/claim", json={"code": code}).status_code == 410
    client.post("/api/phone/revoke")

def test_profile_photo_and_app_icon(client):
    """Profile picture: only real pictures accepted, stored locally, removable. App icon: only known ids."""
    assert client.put("/api/settings", json={"app_icon": "lisa"}).json()["app_icon"] == "lisa"
    assert client.put("/api/settings", json={"app_icon": "not-an-icon"}).status_code == 422
    assert client.put("/api/profile/photo", content=b"<script>alert(1)</script>").status_code == 400
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    assert client.put("/api/profile/photo", content=png).json()["avatar"] == "photo"
    r = client.get("/api/profile/photo")
    assert r.status_code == 200 and r.headers["content-type"] == "image/png"
    assert client.delete("/api/profile/photo").json()["avatar"] == ""
    assert client.get("/api/profile/photo").status_code == 404
    assert client.put("/api/settings", json={"avatar": "eva"}).json()["avatar"] == "eva"

def test_phone_https_certificate(client, tmp_path):
    """The phone's HTTPS: a CA limited to home-network addresses, a server cert for this PC, public CA download."""
    from cryptography import x509
    from app.security.tls import ensure_certs, ca_der

    crt, key = ensure_certs(tmp_path, ["192.168.1.10"])
    ca = x509.load_der_x509_certificate(ca_der(tmp_path))
    nc = ca.extensions.get_extension_for_class(x509.NameConstraints).value
    assert nc.permitted_subtrees and all(isinstance(s, x509.IPAddress) for s in nc.permitted_subtrees)
    server = x509.load_pem_x509_certificate(crt.read_bytes())
    ips = [str(i) for i in server.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
           .get_values_for_type(x509.IPAddress)]
    assert "192.168.1.10" in ips
    assert ensure_certs(tmp_path, ["192.168.1.10"]) == (crt, key)  # reused, not remade
    r = client.get("/api/phone/ca.crt")
    assert r.status_code == 200 and r.headers["content-type"] == "application/x-x509-ca-cert"
    assert b"PRIVATE" not in r.content
    c = client.get("/api/phone/cert").json()
    assert c["url"].endswith("/api/phone/ca.crt") and "<svg" in c["qr_svg"]


def test_chat_action_tags_hidden_and_run(client):
    """Only the ADD_TASK tag is carried out (max 3), and it never shows in the reply."""
    from app.ai.actions import TagFilter, run_actions, strip_tags

    db = client.app.state.db
    reply = "Done.\n[[ADD_TASK: Call the client | 9:30]]\n[[RUN: format c:]]"
    f = TagFilter()
    shown = "".join(f.feed(reply[i:i + 4]) for i in range(0, len(reply), 4)) + f.flush()
    assert "ADD_TASK" not in shown and "Call the client" not in shown
    done = run_actions(db, reply)
    assert done == [{"kind": "task.add", "title": "Call the client", "time": "09:30", "task_id": done[0]["task_id"]}]
    assert strip_tags("Hi [[ADD_TASK: x]]") == "Hi"
    assert len(run_actions(db, "[[ADD_TASK: a]][[ADD_TASK: b]][[ADD_TASK: c]][[ADD_TASK: d]]")) == 3

def test_ai_task_not_duplicated(client):
    from app.ai.actions import run_actions

    db = client.app.state.db
    a = run_actions(db, "[[ADD_TASK: Upload video | 21:00]]")
    b = run_actions(db, "[[ADD_TASK: Upload video | 21:00]]")
    assert a[0]["task_id"] == b[0]["task_id"]

def test_pc_control_agent_safety(client, monkeypatch):
    """The agent only does listed things; risky ones wait for Approve; Emergency Stop blocks everything."""
    from app.agents import pc_control as pc

    launched = []
    monkeypatch.setattr(pc, "_launch", lambda t: launched.append(str(t)))
    db = client.app.state.db
    # Invented commands, programs and plain http are refused and never launched.
    monkeypatch.setattr(pc, "search_files", lambda q, **k: [])
    for tag in ("[[DO: run_command | format c:]]", "[[DO: open_website | http://evil.example]]",
                "[[DO: open_file | C:\\Windows\\System32\\cmd.exe]]", "[[DO: open_folder | C:\\Windows]]"):
        card = pc.run_tags(db, tag)[0]
        assert card["status"] in ("blocked", "failed"), tag
    assert launched == []
    # A known folder opens at once.
    assert pc.run_tags(db, "[[DO: open_folder | Desktop]]")[0]["status"] == "done"
    # Websites and searches open at once (https only).
    assert pc.run_tags(db, "[[DO: open_website | https://example.com]]")[0]["status"] == "done"
    assert launched[-1] == "https://example.com"
    pc.run_tags(db, "[[DO: youtube_search | premiere pro color grading]]")
    assert launched[-1] == "https://www.youtube.com/results?search_query=premiere+pro+color+grading"
    # Closing an app waits for Approve; Deny means nothing happens. Windows' own programs are never closed.
    closed = []
    monkeypatch.setattr(pc, "_find_window_app", lambda name: (4242, "Notepad"))
    monkeypatch.setattr(pc.subprocess, "run", lambda *a, **k: closed.append(a[0]))
    card = pc.run_tags(db, "[[DO: close_app | Notepad]]")[0]
    assert card["status"] == "pending" and closed == []
    assert client.post(f"/api/agent/pending/{card['id']}", json={"approve": False}).json()["status"] == "denied"
    card = pc.run_tags(db, "[[DO: close_app | Notepad]]")[0]
    assert client.post(f"/api/agent/pending/{card['id']}", json={"approve": True}).json()["status"] == "done"
    assert "4242" in closed[-1][-1]
    assert pc.run_tags(db, "[[DO: lock_pc]]")[0]["status"] == "pending"  # never locks without Approve
    # Emergency Stop: waiting actions are dropped and nothing runs until Resume.
    waiting = pc.run_tags(db, "[[DO: close_app | Notepad]]")[0]
    assert client.post("/api/agent/stop").json()["stopped"] is True
    assert pc.run_tags(db, "[[DO: open_folder | Desktop]]")[0]["status"] == "blocked"
    assert client.post(f"/api/agent/pending/{waiting['id']}", json={"approve": True}).json()["status"] == "failed"
    client.post("/api/agent/resume")
    # "ask" mode: even safe actions wait.
    client.put("/api/agent/mode", json={"mode": "ask"})
    assert pc.run_tags(db, "[[DO: open_folder | Desktop]]")[0]["status"] == "pending"
    client.put("/api/agent/mode", json={"mode": "normal"})
    assert pc.strip_tags("Opening.\n[[DO: open_app | Notepad]]") == "Opening."
    assert any(e["action"] == "agent.emergency_stop" for e in client.get("/api/audit").json()["entries"])


def test_memory_projects_files_and_chat_actions(client, tmp_path):
    from app.agents import pc_control as pc
    from app.ai.actions import run_actions, strip_tags

    db = client.app.state.db
    # Memory: add, search, edit, delete, export/import
    m = client.post("/api/memory", json={"category": "work", "title": "Channel name is SX Studio"}).json()
    assert client.get("/api/memory?q=SX%20Studio").json()["items"][0]["id"] == m["id"]
    assert client.patch(f"/api/memory/{m['id']}", json={"content": "YouTube"}).json()["content"] == "YouTube"
    assert client.post("/api/memory", json={"category": "bad", "title": "x"}).status_code == 422
    exported = client.get("/api/memory/export").json()["items"]
    assert client.post("/api/memory/import", json={"items": exported}).json()["added"] == 0  # no duplicates
    assert client.delete(f"/api/memory/{m['id']}").status_code == 204
    # Projects board
    p = client.post("/api/projects", json={"name": "Eid video", "deadline": "2027-03-01"}).json()
    p = client.post(f"/api/projects/{p['id']}/cards", json={"title": "Record voice-over"}).json()
    card = p["cards"][0]
    assert client.patch(f"/api/projects/cards/{card['id']}", json={"status": "done"}).json()["cards"][0]["status"] == "done"
    assert client.post("/api/projects", json={"name": "x", "deadline": "tomorrow"}).status_code == 422
    assert client.delete(f"/api/projects/{p['id']}").status_code == 204
    # Files: only files from a search can be read; DOCX text comes out
    import zipfile
    doc = tmp_path / "plan.docx"
    with zipfile.ZipFile(doc, "w") as z:
        z.writestr("word/document.xml", "<w:document><w:p><w:t>Hello</w:t></w:p><w:p><w:t>World &amp; more</w:t></w:p></w:document>")
    pc._found["testdoc"] = doc
    body = client.get("/api/files/read/testdoc").json()
    assert body["text"] == "Hello\nWorld & more"
    assert client.get("/api/files/read/unknown").status_code == 404
    assert client.post("/api/studio/run", json={"tool": "run_shell", "text": "x"}).status_code == 422
    # Chat tags: remember, project, open a page; tags never shown
    reply = ("ঠিক আছে।\n[[REMEMBER: personal | আমার প্রিয় রং নীল]]\n[[PROJECT: Wedding film]]\n[[GO: memory]]\n[[GO: hacker]]")
    acts = run_actions(db, reply)
    kinds = [a["kind"] for a in acts]
    assert kinds == ["memory.add", "project.add", "navigate"] and acts[2]["page"] == "memory"
    assert strip_tags(reply) == "ঠিক আছে।"
    assert any(i["content"] == "আমার প্রিয় রং নীল" for i in client.get("/api/memory").json()["items"])
    # A pressed button may open apps/folders only
    assert client.post("/api/agent/do", json={"tool": "close_app", "arg": "Notepad"}).status_code == 422
    assert client.post("/api/agent/do", json={"tool": "lock_pc", "arg": ""}).status_code == 422


def test_guess_app_backup(monkeypatch):
    """If the AI says it is opening an app but forgot the tag, SX AI finds the app — only from Windows' list."""
    from app.agents import pc_control as pc

    monkeypatch.setattr(pc, "_start_menu_apps", lambda: {"Adobe Premiere Pro 2026": "x", "Notepad": "y", "WhatsApp": "z"})
    said = "আমি আপনার জন্য Premiere Pro খুলছি।"
    assert pc.guess_app("outen premiar পরও।", said) == "Adobe Premiere Pro 2026"
    assert pc.guess_app("open notpad", "Opening Notepad.") == "Notepad"
    assert pc.guess_app("কেমন আছো", said) is None  # no request to open
    assert pc.guess_app("how to open premiere", "Use the Start menu.") is None  # the reply did not say it opens
    assert pc.guess_app("open format c drive", said) is None  # nothing in the app list


def test_automation_schedules_and_reminders(client, monkeypatch):
    from datetime import datetime

    from app.agents import pc_control as pc
    from app.ai.actions import run_actions
    from app.automation import routes as auto

    launched = []
    monkeypatch.setattr(pc, "_launch", lambda t: launched.append(str(t)))
    db = client.app.state.db
    a = client.post("/api/automation", json={"name": "Drink water", "action": "remind", "arg": "পানি খাও", "at_time": "09:30"}).json()
    b = client.post("/api/automation", json={"name": "Open Downloads", "action": "open_folder", "arg": "Downloads",
                                              "at_time": "09:30", "days": "weekdays"}).json()
    assert client.post("/api/automation", json={"name": "x", "action": "close_app", "arg": "Notepad", "at_time": "09:30"}).status_code == 422
    assert client.post("/api/automation", json={"name": "x", "action": "remind", "at_time": "25:00"}).status_code == 422
    last = client.get("/api/automation/events").json()["last"]
    monday = datetime(2026, 12, 14, 9, 30)
    assert auto.tick(db, monday) == 2
    assert auto.tick(db, monday) == 0  # never twice in the same minute
    assert any(e["message"] == "পানি খাও" for e in client.get(f"/api/automation/events?after={last}").json()["events"])
    assert launched and launched[-1].endswith("Downloads")
    assert auto.tick(db, datetime(2026, 12, 19, 9, 30)) == 1  # Saturday: only the daily reminder
    # Emergency Stop also stops scheduled PC actions
    client.post("/api/agent/stop")
    n = len(launched)
    client.post(f"/api/automation/{b['id']}/run")
    assert len(launched) == n
    client.post("/api/agent/resume")
    runs = client.get("/api/automation").json()["runs"]
    assert runs[0]["result"] == "blocked"
    # Chat: "remind me at …" creates a one-time reminder
    acts = run_actions(db, "ঠিক আছে।\n[[REMIND: 17:00 | ভিডিও রেন্ডার চেক করো]]")
    assert acts[0]["kind"] == "reminder.add" and acts[0]["time"] == "17:00"
    for x in client.get("/api/automation").json()["automations"]:
        assert client.delete(f"/api/automation/{x['id']}").status_code == 204
    del a


def test_research_never_fetches_home_network():
    from app.ai.research import _clean, _public

    for url in ("http://127.0.0.1:3000/api/settings", "http://192.168.0.1/", "http://localhost/", "file:///C:/x", "ftp://example.com"):
        assert _public(url) is False, url
    text = _clean("<script>evil()</script><p>" + "Real content sentence that is long enough to keep. " * 2 + "</p><p>short</p>")
    assert "evil" not in text and "Real content" in text and "short" not in text


def test_fallback_reminder_and_memory(client):
    """The fast voice model sometimes promises a reminder without the tag: SX AI still sets it from the user's words."""
    from app.ai.actions import fallback_actions, parse_time

    db = client.app.state.db
    assert parse_time("বিকাল ৫টায়") == "17:00" and parse_time("৩টা ভিডিও এডিট") is None
    acts = fallback_actions(db, "বিকাল ৫টায় মনে করিয়ে দিও ভিডিও রেন্ডার চেক করতে", "আমি বিকেল ৫টায় মনে করিয়ে দেব।", [])
    assert acts[0]["kind"] == "reminder.add" and acts[0]["time"] == "17:00"
    assert fallback_actions(db, "বিকাল ৫টায় মনে করিয়ে দিও", "ঠিক আছে", []) == []  # reply did not promise
    acts = fallback_actions(db, "মনে রাখো আমার প্রিয় রং নীল", "ঠিক আছে, আমি মনে রাখব।", [])
    assert acts[0]["kind"] == "memory.add" and "নীল" in acts[0]["title"]
    # nothing twice when the tag was there
    assert fallback_actions(db, "মনে রাখো x y z", "মনে রাখলাম", [{"kind": "memory.add"}]) == []
