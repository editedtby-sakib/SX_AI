"""Files: search your folders and read documents (TXT, SRT, CSV, PDF, DOCX, PPTX, XLSX…). Read-only:
SX AI never changes, moves or deletes your files from here. Opening a file goes through the PC Control Agent."""

import re
import zipfile
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query, Request

from app.agents import pc_control

router = APIRouter(prefix="/api/files", tags=["files"])

TEXT = {".txt", ".md", ".srt", ".vtt", ".csv", ".tsv", ".json", ".log", ".xml", ".html", ".htm", ".css", ".py",
        ".ts", ".tsx", ".ini", ".yaml", ".yml", ".ass", ".rtf"}
MAX_BYTES = 60 * 1024 * 1024
MAX_CHARS = 200_000


def _xml_text(xml: str, para: str) -> str:
    xml = re.sub(para, "\n", xml)
    text = re.sub(r"<[^>]+>", "", xml)
    for a, b in (("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", '"'), ("&apos;", "'")):
        text = text.replace(a, b)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def extract_text(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in TEXT:
        raw = path.read_bytes()[: MAX_CHARS * 4]
        for enc in ("utf-8-sig", "utf-16", "cp1252"):
            try:
                return raw.decode(enc)
            except UnicodeDecodeError:
                continue
        return raw.decode("utf-8", "replace")
    if ext == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(str(path))
        out = []
        for page in reader.pages[:300]:
            out.append(page.extract_text() or "")
            if sum(map(len, out)) > MAX_CHARS:
                break
        return "\n\n".join(out).strip()
    if ext in (".docx", ".pptx", ".xlsx"):
        with zipfile.ZipFile(path) as z:
            if ext == ".docx":
                return _xml_text(z.read("word/document.xml").decode("utf-8", "replace"), r"</w:p>")
            if ext == ".pptx":
                slides = sorted((n for n in z.namelist() if re.match(r"ppt/slides/slide\d+\.xml$", n)),
                                key=lambda n: int(re.findall(r"\d+", n)[-1]))
                return "\n\n".join(f"— Slide {i} —\n" + _xml_text(z.read(n).decode("utf-8", "replace"), r"</a:p>")
                                   for i, n in enumerate(slides, 1))
            names = z.namelist()
            shared = _xml_text(z.read("xl/sharedStrings.xml").decode("utf-8", "replace"), r"</si>") \
                if "xl/sharedStrings.xml" in names else ""
            return shared
    raise HTTPException(415, f"SX AI can't read {ext or 'this'} files yet. It reads TXT, SRT, CSV, PDF, DOCX, PPTX and XLSX.")


def file_by_id(fid: str) -> Path:
    path = pc_control._found.get(fid)  # only files that came from a search
    if not path or not path.is_file():
        raise HTTPException(404, "Search again: this file is not in the latest results.")
    return path


@router.get("/search")
def search(q: str = Query(min_length=1, max_length=120)) -> dict:
    return {"results": pc_control.search_files(q, limit=40, budget_s=6.0)}


@router.get("/read/{fid}")
def read(fid: str) -> dict:
    path = file_by_id(fid)
    size = path.stat().st_size
    if size > MAX_BYTES:
        raise HTTPException(413, "This file is too big to read (over 60 MB).")
    try:
        text = extract_text(path)
    except HTTPException:
        raise
    except Exception as exc:  # a damaged or protected document
        raise HTTPException(422, f"Could not read this file: {exc}") from exc
    return {"id": fid, "name": path.name, "folder": str(path.parent), "size": size,
            "text": text[:MAX_CHARS], "truncated": len(text) > MAX_CHARS, "chars": len(text)}
