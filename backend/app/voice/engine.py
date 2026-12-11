"""Offline speech engines. Nothing here touches the network, and audio is never written to disk.

* Speech-to-text: faster-whisper with a model from ``models/whisper/<name>``. A Bangla-tuned model in
  ``models/whisper/bn`` is preferred when present, otherwise ``models/whisper/small``.
* Bangla text-to-speech: Meta MMS (``models/tts-bn-mms``, CC-BY-NC 4.0, personal use) via sherpa-onnx.
  English replies are spoken by the Windows voices in the browser, so no model is needed for them.

Models load lazily on first use and stay in memory.
"""

from __future__ import annotations

import io
import logging
import os
import re
import threading
import time
import wave
from pathlib import Path

import numpy as np

from app.core.config import PROJECT_ROOT

log = logging.getLogger("sxai.voice")

MODELS = PROJECT_ROOT / "models"
WHISPER_DIR = MODELS / "whisper"
TTS_BN_DIR = MODELS / "tts-bn-mms"
STT_RATE = 16000
MAX_SECONDS = 60

_lock = threading.Lock()
_stt = None
_stt_name: str | None = None
_stt_device: str | None = None
_tts_bn = None

BENGALI = re.compile(r"[ঀ-৿]")


# ---------- status ----------

def stt_model_dir() -> Path | None:
    for name in ("bn", "small"):
        d = WHISPER_DIR / name
        if (d / "model.bin").is_file():
            return d
    return None


def status() -> dict:
    d = stt_model_dir()
    return {
        "stt_ready": d is not None,
        "stt_model": d.name if d else None,
        "stt_loaded": _stt is not None,
        "stt_device": _stt_device,
        "bangla_stt_tuned": d is not None and d.name == "bn",
        "tts_bn_ready": (TTS_BN_DIR / "model.onnx").is_file() and (TTS_BN_DIR / "tokens.txt").is_file(),
        "tts_bn_loaded": _tts_bn is not None,
    }


# ---------- speech-to-text ----------

def _cuda_dll_dirs() -> None:
    """Lets the speech model find NVIDIA's cuBLAS/cuDNN (pip packages in this venv) to run on the GPU."""
    import site

    for base in site.getsitepackages():
        for sub in ("cublas", "cudnn"):
            d = Path(base) / "nvidia" / sub / "bin"
            if d.is_dir():
                if hasattr(os, "add_dll_directory"):
                    os.add_dll_directory(str(d))
                os.environ["PATH"] = f"{d}{os.pathsep}{os.environ.get('PATH', '')}"


def _load_stt():
    global _stt, _stt_name, _stt_device
    d = stt_model_dir()
    if d is None:
        raise RuntimeError("No speech-to-text model installed (models/whisper).")
    if _stt is not None and _stt_name == d.name:
        return _stt
    _cuda_dll_dirs()
    from faster_whisper import WhisperModel

    try:  # GPU when the CUDA libraries exist, otherwise CPU
        model = WhisperModel(str(d), device="cuda", compute_type="float16")
        model.transcribe(np.zeros(STT_RATE // 2, np.float32))  # fails here if cuBLAS is missing
        _stt_device = "gpu"
    except Exception:
        model = WhisperModel(str(d), device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)
        _stt_device = "cpu"
    _stt, _stt_name = model, d.name
    log.info("speech-to-text model %s loaded on %s", d.name, _stt_device)
    return model


def read_wav(data: bytes) -> np.ndarray:
    """16-bit PCM mono WAV → float32 at 16 kHz."""
    with wave.open(io.BytesIO(data)) as w:
        if w.getsampwidth() != 2 or w.getnchannels() != 1:
            raise ValueError("Audio must be 16-bit mono WAV.")
        rate = w.getframerate()
        if w.getnframes() > rate * MAX_SECONDS:
            raise ValueError(f"Audio is longer than {MAX_SECONDS} seconds.")
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768.0
    if rate != STT_RATE and len(x):
        n = int(len(x) * STT_RATE / rate)
        x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)
    return x


def transcribe(audio: np.ndarray, language: str | None = None) -> dict:
    t = time.perf_counter()
    with _lock:
        model = _load_stt()
        kwargs: dict = {"beam_size": 2, "vad_filter": True}
        if _stt_name == "bn":
            # The Bangla-English model's own vocabulary: the default suppress list would ban spaces.
            kwargs["suppress_tokens"] = []
        if language in ("bn", "en"):
            kwargs["language"] = language
        segments, info = model.transcribe(audio, **kwargs)
        text = "".join(s.text for s in segments).strip()
        if "language" not in kwargs and info.language not in ("bn", "en") and len(audio) > STT_RATE // 2:
            # Short clips are sometimes guessed as an unrelated language (e.g. Maori) and come out as
            # nonsense. SX AI is used in Bangla and English, so try again as Bangla.
            kwargs["language"] = "bn"
            segments, info = model.transcribe(audio, **kwargs)
            text = "".join(s.text for s in segments).strip()
    return {
        "text": text,
        "language": info.language,
        "language_probability": round(float(info.language_probability), 2),
        "seconds": round(time.perf_counter() - t, 2),
        "model": _stt_name,
        "device": _stt_device,
    }


# ---------- Bangla text-to-speech ----------

def _load_tts_bn():
    global _tts_bn
    if _tts_bn is None:
        import sherpa_onnx

        cfg = sherpa_onnx.OfflineTtsConfig(
            model=sherpa_onnx.OfflineTtsModelConfig(
                vits=sherpa_onnx.OfflineTtsVitsModelConfig(
                    model=str(TTS_BN_DIR / "model.onnx"), tokens=str(TTS_BN_DIR / "tokens.txt")),
                num_threads=4),
        )
        _tts_bn = sherpa_onnx.OfflineTts(cfg)
        log.info("Bangla voice loaded")
    return _tts_bn


#: English words that often appear inside Bangla replies, written the way they are said in Bangla.
SAY_IN_BANGLA = {
    "sx": "এস এক্স", "ai": "এ আই", "ok": "ওকে", "okay": "ওকে", "video": "ভিডিও", "videos": "ভিডিও",
    "app": "অ্যাপ", "apps": "অ্যাপ", "pc": "পিসি", "computer": "কম্পিউটার", "file": "ফাইল", "files": "ফাইল",
    "folder": "ফোল্ডার", "youtube": "ইউটিউব", "facebook": "ফেসবুক", "google": "গুগল", "chat": "চ্যাট",
    "voice": "ভয়েস", "mic": "মাইক", "microphone": "মাইক্রোফোন", "hello": "হ্যালো", "hi": "হাই",
    "thanks": "থ্যাংকস", "thank": "থ্যাংক", "you": "ইউ", "sorry": "সরি", "sakib": "সাকিব", "nazmus": "নাজমুস",
    "edit": "এডিট", "editing": "এডিটিং", "editor": "এডিটর", "content": "কনটেন্ট", "creator": "ক্রিয়েটর",
    "lisa": "লিসা", "aaron": "অ্যারন", "nexus": "নেক্সাস", "eva": "ইভা", "buddy": "বাডি", "core": "কোর",
    "settings": "সেটিংস", "setting": "সেটিং", "task": "টাস্ক", "tasks": "টাস্ক", "internet": "ইন্টারনেট",
    "phone": "ফোন", "iphone": "আইফোন", "windows": "উইন্ডোজ", "email": "ইমেইল", "online": "অনলাইন",
    "offline": "অফলাইন", "assistant": "অ্যাসিস্ট্যান্ট", "dashboard": "ড্যাশবোর্ড", "script": "স্ক্রিপ্ট",
    "thumbnail": "থাম্বনেইল", "premiere": "প্রিমিয়ার", "photoshop": "ফটোশপ", "after": "আফটার",
    "effects": "ইফেক্টস", "the": "দ্য", "and": "অ্যান্ড", "is": "ইজ", "my": "মাই", "name": "নেম",
}
_LETTER = {"a": "এ", "b": "বি", "c": "সি", "d": "ডি", "e": "ই", "f": "এফ", "g": "জি", "h": "এইচ", "i": "আই",
           "j": "জে", "k": "কে", "l": "এল", "m": "এম", "n": "এন", "o": "ও", "p": "পি", "q": "কিউ", "r": "আর",
           "s": "এস", "t": "টি", "u": "ইউ", "v": "ভি", "w": "ডাবলিউ", "x": "এক্স", "y": "ওয়াই", "z": "জেড"}
_CONS = [("sh", "শ"), ("ch", "চ"), ("th", "থ"), ("ph", "ফ"), ("kh", "খ"), ("gh", "ঘ"), ("bh", "ভ"), ("dh", "ধ"),
         ("ng", "ং"), ("ck", "ক"), ("b", "ব"), ("c", "ক"), ("d", "ড"), ("f", "ফ"), ("g", "গ"), ("h", "হ"),
         ("j", "জ"), ("k", "ক"), ("l", "ল"), ("m", "ম"), ("n", "ন"), ("p", "প"), ("q", "ক"), ("r", "র"),
         ("s", "স"), ("t", "ট"), ("v", "ভ"), ("w", "ও"), ("x", "ক্স"), ("y", "য়"), ("z", "জ")]
_VOW = [("ee", "ী", "ঈ"), ("oo", "ু", "উ"), ("ai", "াই", "আই"), ("ay", "ে", "এ"), ("ou", "াউ", "আউ"),
        ("a", "া", "আ"), ("e", "ে", "এ"), ("i", "ি", "ই"), ("o", "ো", "ও"), ("u", "ু", "উ")]


def _latin_to_bangla(word: str) -> str:
    """Rough Bangla spelling of an English (or Banglish) word, so the Bangla voice says it instead of skipping it."""
    low = word.lower()
    if low in SAY_IN_BANGLA:
        return SAY_IN_BANGLA[low]
    if word.isupper() and len(word) <= 5:  # an acronym such as PC or USB: say the letters
        return " ".join(_LETTER[c] for c in low if c in _LETTER)
    out, i, after_cons = "", 0, False
    while i < len(low):
        for pat, sign, full in _VOW:
            if low.startswith(pat, i):
                out += sign if after_cons else full
                i, after_cons = i + len(pat), False
                break
        else:
            for pat, letter in _CONS:
                if low.startswith(pat, i):
                    if after_cons and letter != "ং":
                        out += "্"  # join consonant clusters (st → স্ট)
                    out += letter
                    i, after_cons = i + len(pat), letter != "ং"
                    break
            else:
                i += 1
    return out


def clean_for_speech(text: str) -> list[str]:
    """Markdown/emoji-free sentences the MMS Bangla voice can read."""
    text = re.sub(r"```.*?```", " ", text, flags=re.S)
    text = re.sub(r"https?://\S+", " ", text)
    text = re.sub(r"[*_`#>|\[\]()]", " ", text)
    text = re.sub(r"[A-Za-z]+", lambda m: " " + _latin_to_bangla(m.group(0)) + " ", text)
    parts = re.split(r"[।!?.\n:;]+", text)
    out = []
    for p in parts:
        p = re.sub(r"[^ঀ-৿0-9\s,'\-]", " ", p)  # the model only knows Bangla letters and digits
        p = re.sub(r"\s+", " ", p.replace(",", " ")).strip()
        if BENGALI.search(p):
            out.append(p)
    return out


def speak_bn(text: str, speed: float = 1.0) -> bytes:
    if not BENGALI.search(text):  # English replies are read by the Windows English voice instead
        raise ValueError("Nothing Bangla to read aloud.")
    sentences = clean_for_speech(text)
    if not sentences:
        raise ValueError("Nothing Bangla to read aloud.")
    with _lock:
        tts = _load_tts_bn()
        chunks, rate = [], 16000
        for s in sentences[:40]:
            a = tts.generate(s, sid=0, speed=speed)
            rate = a.sample_rate
            chunks.append(np.asarray(a.samples, np.float32))
            chunks.append(np.zeros(int(rate * 0.28), np.float32))  # pause between sentences
    pcm = (np.clip(np.concatenate(chunks), -1, 1) * 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


def warm_up() -> None:
    """Loads the speech models when SX AI starts, so the first thing you say is not 5 seconds late."""
    try:
        with _lock:
            if stt_model_dir() is not None:
                _load_stt()
            _load_tts_bn()
    except Exception as exc:  # a missing model only means voice is not set up yet
        log.info("Voice warm-up skipped: %s", exc)
