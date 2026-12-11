"""The specialist agents planned for SX AI. In Sprint 01 none of them is built, so every agent
reports status "planned" together with the phase it arrives in. The dashboard shows exactly this —
no agent is ever displayed as active until it really works."""

AGENTS: list[dict] = [
    {"id": "research", "name": "Research Agent", "tags": "Web • Analysis • Data", "icon": "search",
     "phase": 10, "description": "Searches public websites, reads pages, compares sources and writes cited reports."},
    {"id": "content", "name": "Content Agent", "tags": "Script • Idea • Writing", "icon": "pen",
     "phase": 8, "description": "Helps brainstorm ideas, write scripts and draft social media content."},
    {"id": "video", "name": "Video Agent", "tags": "Edit • Color • FX", "icon": "clapperboard",
     "phase": 11, "description": "Editing workflows, checklists, export settings and supported Premiere Pro help."},
    {"id": "broll", "name": "B-Roll Agent", "tags": "Find • Download • Organize", "icon": "film",
     "phase": 11, "description": "Suggests B-roll for a script and organizes footage folders."},
    {"id": "automation", "name": "Automation Agent", "tags": "Workflow • Task • Schedule", "icon": "workflow",
     "phase": 9, "description": "Runs scheduled tasks, reminders and multi-step workflows with permission checks."},
    {"id": "pc-control", "name": "PC Control Agent", "tags": "Control • File • App • System", "icon": "monitor",
     "phase": 5, "description": "Opens apps, manages files and reads system info — always within your permission level."},
    {"id": "creative", "name": "Creative Agent", "tags": "Design • Graphics • Motion", "icon": "palette",
     "phase": 8, "description": "Creative direction, thumbnail ideas, design and motion concepts."},
    {"id": "voice", "name": "Voice Agent", "tags": "TTS • Clone • Change", "icon": "audio",
     "phase": 6, "description": "Local speech-to-text, text-to-speech and wake word \"Hey SX\"."},
    {"id": "language", "name": "Language Agent", "tags": "Translate • Learn • Practice", "icon": "languages",
     "phase": 11, "description": "Translation between Bengali, English, Hindi and Arabic, plus practice."},
    {"id": "learning", "name": "Learning Agent", "tags": "Study • Quiz • Plan", "icon": "graduation",
     "phase": 11, "description": "Learning plans, vocabulary revision, quizzes and progress tracking."},
    {"id": "project", "name": "Project Agent", "tags": "Manage • Track • Build", "icon": "folder",
     "phase": 8, "description": "Creates projects, tracks tasks and milestones, writes summaries."},
    {"id": "development", "name": "Development Agent", "tags": "Code • App • Extension", "icon": "code",
     "phase": 8, "description": "Helps write and explain code and small tools."},
]


LIVE = {"pc-control": ("active", "Live now: opens apps and folders, finds files, opens websites after you approve.")}


def list_agents() -> list[dict]:
    out = []
    for a in AGENTS:
        status, note = LIVE.get(a["id"], ("planned", ""))
        out.append({**a, "status": status, **({"live_note": note} if note else {})})
    return out
