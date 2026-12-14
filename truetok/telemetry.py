"""Cross-platform 10 Hz hardware telemetry monitor (NVIDIA / ROCm / Apple Silicon / Linux RAM)."""
from __future__ import annotations

import os
import platform
import re
import subprocess
import sys
import threading
import time
from typing import Any, Dict, List, Optional


def _run_quiet(cmd: List[str], timeout_s: float = 2.0) -> str:
    try:
        out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL, timeout=timeout_s)
        return out.decode("utf-8", errors="replace").strip()
    except Exception:
        return ""


def _read_linux_mem() -> Dict[str, float]:
    info: Dict[str, float] = {}
    try:
        with open("/proc/meminfo", "r", encoding="utf-8") as f:
            for line in f:
                parts = line.split()
                if len(parts) >= 2 and parts[0].endswith(":"):
                    info[parts[0][:-1]] = float(parts[1]) / 1024.0  # MiB
    except OSError:
        pass
    total = info.get("MemTotal", 0.0)
    avail = info.get("MemAvailable", info.get("MemFree", 0.0))
    swap_total = info.get("SwapTotal", 0.0)
    swap_free = info.get("SwapFree", 0.0)
    return {
        "ram_total_mib": round(total, 1),
        "ram_used_mib": round(max(0.0, total - avail), 1),
        "swap_used_mib": round(max(0.0, swap_total - swap_free), 1),
    }


def _read_macos_mem() -> Dict[str, float]:
    out = _run_quiet(["vm_stat"])
    total_b = _run_quiet(["sysctl", "-n", "hw.memsize"])
    total_mib = float(total_b) / (1024.0 * 1024.0) if total_b.isdigit() else 0.0
    ps_m = re.search(r"page size of (\d+) bytes", out)
    page_sz = int(ps_m.group(1)) if ps_m else 16384
    vals: Dict[str, int] = {}
    for line in out.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            digits = v.strip().rstrip(".")
            if digits.isdigit():
                vals[k.strip()] = int(digits)
    used_pages = vals.get("Pages active", 0) + vals.get("Pages wired down", 0) + vals.get("Pages occupied by compressor", 0)
    swap_out = _run_quiet(["sysctl", "-n", "vm.swapusage"])
    swap_m = re.search(r"used\s*=\s*([0-9.]+)([MG])", swap_out)
    swap_mib = 0.0
    if swap_m:
        sv = float(swap_m.group(1))
        swap_mib = sv * 1024.0 if swap_m.group(2) == "G" else sv
    return {
        "ram_total_mib": round(total_mib, 1),
        "ram_used_mib": round((used_pages * page_sz) / (1024.0 * 1024.0), 1),
        "swap_used_mib": round(swap_mib, 1),
    }


def _sample_nvidia() -> Optional[Dict[str, Any]]:
    out = _run_quiet([
        "nvidia-smi",
        "--query-gpu=name,memory.used,memory.total,power.draw,power.limit,utilization.gpu,temperature.gpu,driver_version",
        "--format=csv,noheader,nounits",
    ])
    if not out:
        return None
    gpus: List[Dict[str, Any]] = []
    for line in out.splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 8:
            continue
        def _f(x: str) -> float:
            try:
                return float(x)
            except ValueError:
                return 0.0
        gpus.append({
            "name": parts[0],
            "vram_used_mib": _f(parts[1]),
            "vram_total_mib": _f(parts[2]),
            "power_w": _f(parts[3]),
            "power_limit_w": _f(parts[4]),
            "gpu_util_pct": _f(parts[5]),
            "temp_c": _f(parts[6]),
            "driver": parts[7],
        })
    if not gpus:
        return None
    return {
        "vendor": "nvidia",
        "gpu_count": len(gpus),
        "gpu_name": gpus[0]["name"],
        "driver": gpus[0]["driver"],
        "vram_used_mib": round(sum(g["vram_used_mib"] for g in gpus), 1),
        "vram_total_mib": round(sum(g["vram_total_mib"] for g in gpus), 1),
        "power_w": round(sum(g["power_w"] for g in gpus), 2),
        "power_limit_w": round(sum(g["power_limit_w"] for g in gpus), 1),
        "gpu_util_pct": round(max(g["gpu_util_pct"] for g in gpus), 1),
        "temp_c": round(max(g["temp_c"] for g in gpus), 1),
    }


def probe_hardware() -> Dict[str, Any]:
    """Collect static hardware & OS fingerprint for receipt metadata."""
    nv = _sample_nvidia()
    mem = _read_macos_mem() if sys.platform == "darwin" else _read_linux_mem()
    cpu = platform.processor() or platform.machine()
    if sys.platform == "darwin":
        brand = _run_quiet(["sysctl", "-n", "machdep.cpu.brand_string"])
        if brand:
            cpu = brand
    elif os.path.isfile("/proc/cpuinfo"):
        try:
            with open("/proc/cpuinfo", "r", encoding="utf-8") as f:
                for line in f:
                    if line.startswith("model name"):
                        cpu = line.split(":", 1)[1].strip()
                        break
        except OSError:
            pass
    return {
        "os": f"{platform.system()} {platform.release()}",
        "arch": platform.machine(),
        "cpu": cpu,
        "ram_total_mib": mem.get("ram_total_mib", 0.0),
        "gpu_vendor": nv["vendor"] if nv else ("apple" if sys.platform == "darwin" else "none"),
        "gpu_name": nv["gpu_name"] if nv else (cpu if sys.platform == "darwin" else "cpu-only"),
        "gpu_count": nv["gpu_count"] if nv else (1 if sys.platform == "darwin" else 0),
        "vram_total_mib": nv["vram_total_mib"] if nv else mem.get("ram_total_mib", 0.0),
        "power_limit_w": nv["power_limit_w"] if nv else 0.0,
        "driver": nv["driver"] if nv else "",
    }


class TelemetryMonitor:
    """Background 10 Hz sampler capturing VRAM, RAM, swap delta, and GPU power draw."""

    def __init__(self, interval_s: float = 0.1) -> None:
        self.interval_s = max(0.05, float(interval_s))
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self.samples: List[Dict[str, float]] = []
        self._start_swap_mib: float = 0.0
        self._start_vram_mib: float = 0.0

    def _take_sample(self) -> Dict[str, float]:
        mem = _read_macos_mem() if sys.platform == "darwin" else _read_linux_mem()
        nv = _sample_nvidia()
        return {
            "ts": time.monotonic(),
            "vram_used_mib": nv["vram_used_mib"] if nv else 0.0,
            "power_w": nv["power_w"] if nv else 0.0,
            "gpu_util_pct": nv["gpu_util_pct"] if nv else 0.0,
            "temp_c": nv["temp_c"] if nv else 0.0,
            "ram_used_mib": mem.get("ram_used_mib", 0.0),
            "swap_used_mib": mem.get("swap_used_mib", 0.0),
        }

    def start(self) -> None:
        s0 = self._take_sample()
        self._start_swap_mib = s0["swap_used_mib"]
        self._start_vram_mib = s0["vram_used_mib"]
        self.samples = [s0]
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def _loop(self) -> None:
        while not self._stop.wait(self.interval_s):
            self.samples.append(self._take_sample())

    def stop(self) -> Dict[str, Any]:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None
        if not self.samples:
            return {}
        vrams = [s["vram_used_mib"] for s in self.samples]
        powers = [s["power_w"] for s in self.samples if s["power_w"] > 0.0]
        rams = [s["ram_used_mib"] for s in self.samples]
        swaps = [s["swap_used_mib"] for s in self.samples]
        duration_s = round(max(0.0, self.samples[-1]["ts"] - self.samples[0]["ts"]), 2) if len(self.samples) >= 2 else 0.0
        return {
            "sample_count": len(self.samples),
            "duration_s": duration_s,
            "loaded_vram_mib": round(self._start_vram_mib, 1),
            "peak_vram_mib": round(max(vrams), 1),
            "peak_ram_used_mib": round(max(rams), 1),
            "swap_delta_mib": round(max(0.0, max(swaps) - self._start_swap_mib), 1),
            "mean_power_w": round(sum(powers) / len(powers), 2) if powers else 0.0,
            "peak_power_w": round(max(powers), 2) if powers else 0.0,
            "max_temp_c": round(max(s["temp_c"] for s in self.samples), 1),
        }
