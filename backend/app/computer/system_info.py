"""Real, read-only system information (permission level 1). No values are invented:
anything that cannot be measured is returned as None."""

import logging
import platform
import threading
import time
from typing import Any

import psutil

log = logging.getLogger(__name__)

_lock = threading.Lock()
_nvml_ready: bool | None = None
_last_net: tuple[float, int, int] | None = None


def _cpu_name() -> str:
    if platform.system() == "Windows":
        try:
            import winreg

            with winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0"
            ) as key:
                return str(winreg.QueryValueEx(key, "ProcessorNameString")[0]).strip()
        except OSError:
            pass
    return platform.processor() or "Unknown CPU"


_CPU_NAME = _cpu_name()


def prime() -> None:
    """psutil needs a first call to start measuring CPU usage between calls."""
    psutil.cpu_percent(interval=None)


def _init_nvml() -> bool:
    global _nvml_ready
    if _nvml_ready is None:
        try:
            import pynvml

            pynvml.nvmlInit()
            _nvml_ready = True
        except Exception as exc:  # no NVIDIA GPU or driver
            log.info("NVIDIA GPU monitoring unavailable: %s", exc)
            _nvml_ready = False
    return _nvml_ready


def gpu_info() -> list[dict[str, Any]]:
    with _lock:
        if not _init_nvml():
            return []
        import pynvml

        gpus = []
        try:
            for index in range(pynvml.nvmlDeviceGetCount()):
                handle = pynvml.nvmlDeviceGetHandleByIndex(index)
                name = pynvml.nvmlDeviceGetName(handle)
                if isinstance(name, bytes):
                    name = name.decode()
                mem = pynvml.nvmlDeviceGetMemoryInfo(handle)
                util = pynvml.nvmlDeviceGetUtilizationRates(handle)
                try:
                    temp = pynvml.nvmlDeviceGetTemperature(handle, pynvml.NVML_TEMPERATURE_GPU)
                except Exception:
                    temp = None
                gpus.append({
                    "name": name,
                    "utilization_percent": float(util.gpu),
                    "vram_total_bytes": int(mem.total),
                    "vram_used_bytes": int(mem.used),
                    "vram_percent": round(mem.used / mem.total * 100, 1) if mem.total else None,
                    "temperature_c": temp,
                })
        except Exception as exc:
            log.warning("Reading GPU info failed: %s", exc)
        return gpus


def disk_info() -> dict[str, Any]:
    drives = []
    for part in psutil.disk_partitions(all=False):
        if "cdrom" in part.opts or not part.fstype:
            continue
        try:
            usage = psutil.disk_usage(part.mountpoint)
        except (PermissionError, OSError):
            continue
        drives.append({
            "mount": part.mountpoint,
            "fstype": part.fstype,
            "total_bytes": usage.total,
            "used_bytes": usage.used,
            "free_bytes": usage.free,
            "percent": usage.percent,
        })
    total = sum(d["total_bytes"] for d in drives)
    used = sum(d["used_bytes"] for d in drives)
    return {
        "drives": drives,
        "total_bytes": total,
        "used_bytes": used,
        "percent": round(used / total * 100, 1) if total else None,
    }


def network_info() -> dict[str, Any]:
    global _last_net
    stats = psutil.net_if_stats()
    active = [name for name, s in stats.items() if s.isup and "loopback" not in name.lower()]
    io = psutil.net_io_counters()
    now = time.monotonic()
    up_rate = down_rate = None
    with _lock:
        if _last_net:
            elapsed = now - _last_net[0]
            if elapsed > 0:
                up_rate = max(0.0, (io.bytes_sent - _last_net[1]) / elapsed)
                down_rate = max(0.0, (io.bytes_recv - _last_net[2]) / elapsed)
        _last_net = (now, io.bytes_sent, io.bytes_recv)
    return {
        "active_adapters": active,
        "connected": bool(active),
        "bytes_sent": io.bytes_sent,
        "bytes_recv": io.bytes_recv,
        "upload_bytes_per_sec": up_rate,
        "download_bytes_per_sec": down_rate,
    }


def system_snapshot() -> dict[str, Any]:
    vm = psutil.virtual_memory()
    freq = psutil.cpu_freq()
    battery = None
    try:
        b = psutil.sensors_battery()
        if b is not None:
            battery = {"percent": b.percent, "plugged_in": b.power_plugged}
    except Exception:
        battery = None
    return {
        "timestamp": time.time(),
        "os": f"{platform.system()} {platform.release()} (build {platform.version()})",
        "uptime_seconds": int(time.time() - psutil.boot_time()),
        "cpu": {
            "name": _CPU_NAME,
            "percent": psutil.cpu_percent(interval=None),
            "cores": psutil.cpu_count(logical=False),
            "threads": psutil.cpu_count(logical=True),
            "frequency_mhz": round(freq.current) if freq else None,
        },
        "memory": {
            "total_bytes": vm.total,
            "used_bytes": vm.total - vm.available,
            "available_bytes": vm.available,
            "percent": vm.percent,
        },
        "gpus": gpu_info(),
        "storage": disk_info(),
        "network": network_info(),
        "battery": battery,
    }


_AUDIO_STATES = {1: "active", 2: "disabled", 4: "not_present", 8: "unplugged"}
_NAME_KEY = "{a45c254e-df1c-4efd-8020-67d146a850e0},2"
_ADAPTER_KEY = "{b3f8fa53-0004-438e-9003-51a46e139bfc},6"


def audio_devices() -> dict[str, Any]:
    """Microphones and outputs exactly as Windows reports them (read-only registry view).
    Lets SX AI tell the user when Windows itself cannot see a microphone."""
    result: dict[str, Any] = {"supported": platform.system() == "Windows", "inputs": [], "outputs": []}
    if not result["supported"]:
        return result
    import winreg

    base = r"SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio"
    for kind, bucket in (("Capture", "inputs"), ("Render", "outputs")):
        try:
            root = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, f"{base}\\{kind}")
        except OSError:
            continue
        with root:
            index = 0
            while True:
                try:
                    guid = winreg.EnumKey(root, index)
                except OSError:
                    break
                index += 1
                try:
                    with winreg.OpenKey(root, guid) as dev:
                        state = int(winreg.QueryValueEx(dev, "DeviceState")[0]) & 0xF
                    with winreg.OpenKey(root, guid + r"\Properties") as props:
                        name = str(winreg.QueryValueEx(props, _NAME_KEY)[0])
                        try:
                            adapter = str(winreg.QueryValueEx(props, _ADAPTER_KEY)[0])
                        except OSError:
                            adapter = ""
                except OSError:
                    continue
                result[bucket].append({
                    "name": name,
                    "adapter": adapter,
                    "state": _AUDIO_STATES.get(state, "unknown"),
                })
    result["active_inputs"] = sum(1 for d in result["inputs"] if d["state"] == "active")
    return result


def top_processes(limit: int = 12) -> list[dict[str, Any]]:
    procs = []
    for p in psutil.process_iter(["pid", "name", "memory_info"]):
        info = p.info
        mem = info.get("memory_info")
        if mem is None:
            continue
        procs.append({"pid": info["pid"], "name": info["name"] or "?", "memory_bytes": mem.rss})
    procs.sort(key=lambda x: x["memory_bytes"], reverse=True)
    return procs[:limit]
