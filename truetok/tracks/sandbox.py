"""Isolated subprocess Python sandbox for deterministic Track 0B code grading."""
from __future__ import annotations

import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Tuple

_FENCE_RE = re.compile(r"```(?:python|py)?\s*\n(.*?)```", re.DOTALL | re.IGNORECASE)


def extract_python_code(text: str) -> str:
    m = _FENCE_RE.search(text)
    if m:
        return m.group(1).strip()
    return text.strip()


def run_python_tests(generated_text: str, test_code: str, timeout_s: float = 5.0) -> Tuple[bool, str]:
    code = extract_python_code(generated_text)
    if not code:
        return False, "empty_code"
    script = f"{code}\n\n# --- truetok tests ---\n{test_code}\nprint('TRUETOK_PASS')\n"
    with tempfile.TemporaryDirectory(prefix="truetok_sb_") as td:
        p = Path(td) / "test_task.py"
        p.write_text(script, encoding="utf-8")
        try:
            proc = subprocess.run(
                [sys.executable, "-I", str(p)],
                cwd=td,
                capture_output=True,
                text=True,
                timeout=timeout_s,
            )
        except subprocess.TimeoutExpired:
            return False, "timeout"
        except Exception as e:
            return False, f"exec_error:{e}"
    if proc.returncode == 0 and "TRUETOK_PASS" in proc.stdout:
        return True, "ok"
    err = (proc.stderr or proc.stdout or "").strip().splitlines()
    return False, (err[-1][:160] if err else f"rc={proc.returncode}")
