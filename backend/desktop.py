"""SX AI desktop app: opens SX AI in its own Windows window (no browser).

- Starts the SX AI backend inside this process, unless it is already running.
- Uses Microsoft Edge WebView2 (built into Windows 11), so no extra browser is needed.
- Only one SX AI window at a time: launching again brings the existing window to the front.
- Closing the window stops the backend it started.

Started by the "SX AI" desktop shortcut or run.bat (pythonw.exe desktop.py, no console window).
"""

import ctypes
import json
import logging
import os
import shutil
import sys
import threading
import time
import urllib.request
from pathlib import Path

# pythonw.exe has no console: give libraries somewhere harmless to write.
if sys.stdout is None or sys.stderr is None:
    sys.stdout = sys.stderr = open(os.devnull, "w", encoding="utf-8")

import uvicorn  # noqa: E402
import webview  # noqa: E402

from app.core.config import PROJECT_ROOT, get_settings, listen_host  # noqa: E402
from app.https_phone import start_https_for_phone  # noqa: E402
from app.main import create_app  # noqa: E402

log = logging.getLogger("sx_ai.desktop")

TITLE = "SX AI"
ICON = PROJECT_ROOT / "frontend" / "public" / "sxai.ico"
ICON_DIR = PROJECT_ROOT / "frontend" / "public" / "app-icons"
#: The desktop shortcut points here; it is a copy of the icon chosen in Settings -> Appearance.
SHORTCUT_ICON = PROJECT_ROOT / "data" / "app-icon.ico"
ICON_IDS = ("sx-ai", "lisa", "aaron", "nexus", "eva", "buddy")
APP_ID = "SXAI.PersonalAssistant"

from ctypes import wintypes  # noqa: E402

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
dwmapi = ctypes.WinDLL("dwmapi")

# Declare pointer-sized types so 64-bit window/icon handles are not truncated.
user32.FindWindowW.restype = wintypes.HWND
user32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
user32.SetForegroundWindow.argtypes = [wintypes.HWND]
user32.LoadImageW.restype = wintypes.HANDLE
user32.LoadImageW.argtypes = [wintypes.HINSTANCE, wintypes.LPCWSTR, wintypes.UINT, ctypes.c_int, ctypes.c_int, wintypes.UINT]
user32.SendMessageW.restype = ctypes.c_ssize_t
user32.SendMessageW.argtypes = [wintypes.HWND, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t]
user32.MessageBoxW.argtypes = [wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.UINT]
kernel32.CreateMutexW.restype = wintypes.HANDLE
kernel32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
dwmapi.DwmSetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]


def is_running(url: str) -> bool:
    try:
        with urllib.request.urlopen(f"{url}/api/health", timeout=1.5) as r:
            return b'"SX AI"' in r.read()
    except OSError:
        return False


def focus_existing_window() -> bool:
    hwnd = user32.FindWindowW(None, TITLE)
    if not hwnd:
        return False
    user32.ShowWindow(hwnd, 9)  # SW_RESTORE
    user32.SetForegroundWindow(hwnd)
    return True


def style_window(hwnd: int) -> None:
    """Dark title bar in SX AI colors, and the SX AI icon in the title bar and taskbar."""
    on = ctypes.c_int(1)
    dwmapi.DwmSetWindowAttribute(hwnd, 20, ctypes.byref(on), 4)  # immersive dark mode
    caption = ctypes.c_int(0x00180807)  # COLORREF 0x00BBGGRR → #070818
    dwmapi.DwmSetWindowAttribute(hwnd, 35, ctypes.byref(caption), 4)
    text = ctypes.c_int(0x00FFE6E6)
    dwmapi.DwmSetWindowAttribute(hwnd, 36, ctypes.byref(text), 4)
    set_window_icon(hwnd, ICON)


def set_window_icon(hwnd: int, path: Path) -> None:
    if path.exists():
        for size, which in ((16, 0), (32, 1)):  # ICON_SMALL, ICON_BIG
            hicon = user32.LoadImageW(None, str(path), 1, size * 2, size * 2, 0x10)  # IMAGE_ICON, LR_LOADFROMFILE
            if hicon:
                user32.SendMessageW(hwnd, 0x0080, which, hicon)  # WM_SETICON


class _GUID(ctypes.Structure):
    _fields_ = [("d1", wintypes.DWORD), ("d2", wintypes.WORD), ("d3", wintypes.WORD), ("d4", ctypes.c_ubyte * 8)]

    @classmethod
    def parse(cls, text: str) -> "_GUID":
        import uuid

        b = uuid.UUID(text).bytes_le
        g = cls()
        ctypes.memmove(ctypes.byref(g), b, 16)
        return g


class _PROPERTYKEY(ctypes.Structure):
    _fields_ = [("fmtid", _GUID), ("pid", wintypes.DWORD)]


class _PROPVARIANT(ctypes.Structure):
    _fields_ = [("vt", ctypes.c_ushort), ("r1", ctypes.c_ushort), ("r2", ctypes.c_ushort), ("r3", ctypes.c_ushort),
                ("pwsz", ctypes.c_wchar_p), ("pad", ctypes.c_void_p)]


def set_taskbar_identity(hwnd: int, icon: Path) -> bool:
    """Lets "Pin to taskbar" pin SX AI itself (name, icon, how to start it) instead of "pythonw".

    Windows reads these from the window's own property store; nothing is written to disk or the registry.
    """
    fmtid = _GUID.parse("{9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3}")  # PKEY_AppUserModel_*
    pythonw = Path(sys.executable).with_name("pythonw.exe")
    command = f'"{pythonw}" "{Path(__file__).resolve()}"'
    values = (  # pid → value; the ID must match SetCurrentProcessExplicitAppUserModelID
        (5, APP_ID), (2, command), (4, TITLE), (3, f"{icon},0"),
    )
    store = ctypes.c_void_p()
    iid = _GUID.parse("{886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99}")  # IID_IPropertyStore
    shell32 = ctypes.windll.shell32
    shell32.SHGetPropertyStoreForWindow.argtypes = [wintypes.HWND, ctypes.POINTER(_GUID), ctypes.POINTER(ctypes.c_void_p)]
    if shell32.SHGetPropertyStoreForWindow(hwnd, ctypes.byref(iid), ctypes.byref(store)) != 0 or not store:
        return False
    vtbl = ctypes.cast(ctypes.cast(store, ctypes.POINTER(ctypes.c_void_p))[0], ctypes.POINTER(ctypes.c_void_p))
    set_value = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.POINTER(_PROPERTYKEY),
                                   ctypes.POINTER(_PROPVARIANT))(vtbl[6])
    commit = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p)(vtbl[7])
    release = ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(vtbl[2])
    ok = True
    try:
        for pid, text in values:
            pv = _PROPVARIANT(vt=31, pwsz=text)  # VT_LPWSTR
            ok &= set_value(store, ctypes.byref(_PROPERTYKEY(fmtid, pid)), ctypes.byref(pv)) == 0
        ok &= commit(store) == 0
    finally:
        release(store)
    return ok


def apply_app_icon(hwnd: int, icon_id: str) -> bool:
    """Shows the chosen icon on the window and taskbar, and copies it for the desktop shortcut."""
    if icon_id not in ICON_IDS:
        return False
    src = ICON_DIR / f"{icon_id}.ico"
    if not src.exists():
        return False
    set_window_icon(hwnd, src)
    try:
        SHORTCUT_ICON.parent.mkdir(parents=True, exist_ok=True)
        if not SHORTCUT_ICON.exists() or SHORTCUT_ICON.read_bytes() != src.read_bytes():
            shutil.copyfile(src, SHORTCUT_ICON)
            ctypes.windll.shell32.SHChangeNotify(0x08000000, 0, None, None)  # SHCNE_ASSOCCHANGED: refresh icons
    except OSError as exc:
        log.info("Shortcut icon not updated: %s", exc)
    return True


def main() -> None:
    settings = get_settings()
    url = f"http://127.0.0.1:{settings.port}"

    # One SX AI window only.
    _mutex = kernel32.CreateMutexW(None, False, "Local\\SXAI.Desktop.SingleInstance")  # noqa: F841 (kept open)
    if ctypes.get_last_error() == 183:  # ERROR_ALREADY_EXISTS
        focus_existing_window()
        return

    ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_ID)

    server: uvicorn.Server | None = None
    thread: threading.Thread | None = None
    pid_file: Path = settings.data_dir / "sx_ai.pid"

    if not is_running(url):
        settings.host = listen_host(settings)  # 0.0.0.0 only when Phone Access is on
        app = create_app(settings)
        server = uvicorn.Server(uvicorn.Config(app, host=settings.host, port=settings.port,
                                               log_level="warning", access_log=False))
        thread = threading.Thread(target=server.run, name="sx-ai-server", daemon=True)
        thread.start()
        start_https_for_phone(app, settings)  # the iPhone needs HTTPS for its microphone
        from app.voice import engine as voice_engine

        threading.Thread(target=voice_engine.warm_up, name="sx-ai-voice-warmup", daemon=True).start()
        from app.automation.routes import start_scheduler

        start_scheduler(app.state.db)  # reminders and scheduled actions
        for _ in range(80):
            if is_running(url):
                break
            time.sleep(0.25)
        else:
            user32.MessageBoxW(None, "SX AI could not start. See data\\logs\\sx_ai.log.", TITLE, 0x10)
            return
        pid_file.parent.mkdir(parents=True, exist_ok=True)
        pid_file.write_text(str(os.getpid()), encoding="ascii")
        log.info("Desktop app started the backend at %s", url)

    class DesktopApi:
        """Functions the SX AI page may call in the desktop window (window.pywebview.api)."""

        def __init__(self) -> None:
            self._full = False

        def is_fullscreen(self) -> bool:
            return self._full

        def toggle_fullscreen(self) -> bool:
            window.toggle_fullscreen()
            self._full = not self._full
            return self._full

        def set_app_icon(self, icon_id: str) -> bool:
            try:
                return apply_app_icon(int(window.native.Handle.ToInt64()), str(icon_id))
            except Exception as exc:
                log.info("App icon not changed: %s", exc)
                return False

    api = DesktopApi()
    window = webview.create_window(
        TITLE, url, width=1600, height=940, min_size=(1100, 680),
        background_color="#05060f", text_select=True, js_api=api,
    )

    def on_shown() -> None:
        try:
            hwnd = int(window.native.Handle.ToInt64())
            style_window(hwnd)
            try:
                with urllib.request.urlopen(f"{url}/api/settings", timeout=3) as r:
                    apply_app_icon(hwnd, json.loads(r.read()).get("app_icon", "sx-ai"))
            except (OSError, ValueError) as exc:
                log.info("Saved app icon not applied: %s", exc)
            pinned = set_taskbar_identity(hwnd, SHORTCUT_ICON if SHORTCUT_ICON.exists() else ICON)
            log.info("Taskbar pin identity %s", "set" if pinned else "not set")
            user32.ShowWindow(hwnd, 3)  # SW_MAXIMIZE
            if not api._full:  # open full screen: the whole monitor, no title bar or taskbar (F11 to leave)
                api.toggle_fullscreen()
        except Exception as exc:  # cosmetic only
            log.info("Window styling skipped: %s", exc)

    window.events.shown += on_shown

    # WebView2 silently blocks the microphone unless the app answers its permission request.
    # Allow the microphone (only) for SX AI's own page, so voice mode works. Nothing else is granted.
    mic_hook: dict = {}

    def allow_microphone() -> None:
        if mic_hook:
            return
        try:
            from System import Action  # pythonnet (comes with pywebview on Windows)
            from Microsoft.Web.WebView2.Core import CoreWebView2PermissionKind, CoreWebView2PermissionState

            form = window.native

            def on_permission(_sender, args) -> None:
                own_page = str(args.Uri).startswith(url)
                if args.PermissionKind == CoreWebView2PermissionKind.Microphone and own_page:
                    args.State = CoreWebView2PermissionState.Allow
                    log.info("Microphone allowed for the SX AI page")

            def attach() -> None:
                core = form.browser.webview.CoreWebView2
                core.PermissionRequested += on_permission
                # Also overrides an earlier saved "block" for this page (WebView2 does not ask again).
                try:
                    core.Profile.SetPermissionStateAsync(
                        CoreWebView2PermissionKind.Microphone, url, CoreWebView2PermissionState.Allow)
                except Exception as exc:  # older WebView2 runtimes
                    log.info("Saved microphone permission not updated: %s", exc)
                log.info("Microphone permission hook attached")

            mic_hook["handler"] = on_permission  # keep a reference so it is not garbage-collected
            form.Invoke(Action(attach))  # WebView2 must be touched on its UI thread
        except Exception as exc:
            mic_hook.clear()
            log.warning("Microphone permission hook failed: %s", exc)

    window.events.loaded += allow_microphone

    # Persistent WebView2 profile inside data/ so the microphone permission and storage are remembered.
    webview.start(private_mode=False, storage_path=str(settings.data_dir / "webview"))

    if server is not None:
        server.should_exit = True
        if thread is not None:
            thread.join(timeout=5)
        pid_file.unlink(missing_ok=True)
        log.info("Desktop app closed; backend stopped")


if __name__ == "__main__":
    main()
