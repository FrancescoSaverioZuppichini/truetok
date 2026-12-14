"""Unsloth / OpenCode-style zero-Docker sandboxed workspace environment for real agentic coding evals."""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from truetok.client import OpenAIClient, percentile

WORKSPACE_TOOLS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "list_files",
            "description": "List all files in the workspace directory.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative subdirectory (default '.')"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": "Read lines from a file in the workspace.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative file path"},
                    "start_line": {"type": "integer", "description": "1-based start line (default 1)"},
                    "end_line": {"type": "integer", "description": "1-based inclusive end line (default 200)"},
                },
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_files",
            "description": "Search for a substring or regex across workspace files.",
            "parameters": {
                "type": "object",
                "properties": {
                    "pattern": {"type": "string", "description": "Regex or substring to search for"},
                },
                "required": ["pattern"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "patch_file",
            "description": "Replace an exact unique substring in a workspace file.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative file path"},
                    "old_text": {"type": "string", "description": "Exact existing text to replace"},
                    "new_text": {"type": "string", "description": "Replacement text"},
                },
                "required": ["path", "old_text", "new_text"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "write_file",
            "description": "Overwrite or create a file in the workspace with full content.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative file path"},
                    "content": {"type": "string", "description": "Full file contents"},
                },
                "required": ["path", "content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_tests",
            "description": "Run the repository's Python unittest suite and return stdout/stderr + exit code.",
            "parameters": {
                "type": "object",
                "properties": {
                    "target": {"type": "string", "description": "Optional unittest module/path (default discovers tests/)"},
                },
            },
        },
    },
]

_XML_TC_RE = re.compile(r"<tool_call>\s*(.*?)\s*</tool_call>", re.DOTALL | re.IGNORECASE)
_QWEN_FN_RE = re.compile(r"<function=([^>\s]+)>\s*(.*?)\s*</function>", re.DOTALL)
_QWEN_PARAM_RE = re.compile(r"<parameter=([^>\s]+)>\s*(.*?)\s*</parameter>", re.DOTALL)


def parse_fallback_tool_calls(text: str) -> List[Dict[str, Any]]:
    """Parse raw `<tool_call>` JSON or Qwen XML tool calls when a server emits them in `content`."""
    calls: List[Dict[str, Any]] = []
    for idx, m in enumerate(_XML_TC_RE.finditer(text or "")):
        raw = m.group(1).strip()
        try:
            obj = json.loads(raw)
            if isinstance(obj, dict) and obj.get("name"):
                args = obj.get("arguments", {})
                calls.append({
                    "id": f"fallback_{idx}",
                    "type": "function",
                    "function": {
                        "name": str(obj["name"]),
                        "arguments": args if isinstance(args, str) else json.dumps(args),
                    },
                })
                continue
        except Exception:
            pass
        fm = _QWEN_FN_RE.search(raw)
        if fm:
            fn_name = fm.group(1).strip()
            args_d: Dict[str, Any] = {}
            for pm in _QWEN_PARAM_RE.finditer(fm.group(2)):
                k = pm.group(1).strip()
                v = pm.group(2).strip()
                try:
                    args_d[k] = json.loads(v)
                except Exception:
                    args_d[k] = v
            calls.append({
                "id": f"fallback_{idx}",
                "type": "function",
                "function": {"name": fn_name, "arguments": json.dumps(args_d)},
            })
    return calls


class WorkspaceEnv:
    """Isolated temporary workspace executing safe file & unittest tool calls."""

    def __init__(self, files: Dict[str, str]) -> None:
        self._td = tempfile.TemporaryDirectory(prefix="truetok_env_")
        self.root = Path(self._td.name).resolve()
        for rel, content in files.items():
            p = self._safe_path(rel)
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(content, encoding="utf-8")

    def close(self) -> None:
        self._td.cleanup()

    def _safe_path(self, rel: str) -> Path:
        if not rel or rel.startswith("/") or ".." in Path(rel).parts:
            raise ValueError(f"Unsafe path: {rel!r}")
        p = (self.root / rel).resolve()
        p.relative_to(self.root)  # raises ValueError if outside root
        return p

    def execute_tool(self, name: str, raw_args: Any) -> Tuple[str, bool]:
        """Execute a tool call. Returns (tool_output_str, schema_ok)."""
        if isinstance(raw_args, str):
            try:
                args = json.loads(raw_args) if raw_args.strip() else {}
            except Exception as e:
                return f"ERROR: invalid JSON arguments: {e}", False
        elif isinstance(raw_args, dict):
            args = raw_args
        else:
            return "ERROR: arguments must be a JSON object", False

        if not isinstance(args, dict):
            return "ERROR: arguments must be a JSON object", False

        try:
            if name == "list_files":
                sub = str(args.get("path", ".") or ".")
                base = self.root if sub in (".", "./") else self._safe_path(sub)
                if not base.is_dir():
                    return f"ERROR: directory not found: {sub}", True
                rels = sorted(
                    str(p.relative_to(self.root))
                    for p in base.rglob("*")
                    if p.is_file() and "__pycache__" not in p.parts
                )
                return "\n".join(rels) or "(empty)", True

            if name == "read_file":
                path_s = args.get("path")
                if not isinstance(path_s, str):
                    return "ERROR: missing string parameter 'path'", False
                p = self._safe_path(path_s)
                if not p.is_file():
                    return f"ERROR: file not found: {path_s}", True
                lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
                s = max(1, int(args.get("start_line", 1) or 1))
                e = min(len(lines), int(args.get("end_line", 200) or 200))
                numbered = [f"{i}: {lines[i - 1]}" for i in range(s, e + 1)]
                return "\n".join(numbered) or "(empty file)", True

            if name == "search_files":
                pat = args.get("pattern")
                if not isinstance(pat, str) or not pat:
                    return "ERROR: missing string parameter 'pattern'", False
                rx = re.compile(pat)
                hits: List[str] = []
                for p in sorted(self.root.rglob("*")):
                    if not p.is_file() or "__pycache__" in p.parts:
                        continue
                    rel = str(p.relative_to(self.root))
                    for idx, line in enumerate(p.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
                        if rx.search(line):
                            hits.append(f"{rel}:{idx}: {line}")
                            if len(hits) >= 40:
                                return "\n".join(hits) + "\n...(truncated)", True
                return "\n".join(hits) or "(no matches)", True

            if name == "patch_file":
                path_s = args.get("path")
                old_t = args.get("old_text")
                new_t = args.get("new_text")
                if not (isinstance(path_s, str) and isinstance(old_t, str) and isinstance(new_t, str)):
                    return "ERROR: patch_file requires string parameters path, old_text, new_text", False
                p = self._safe_path(path_s)
                if not p.is_file():
                    return f"ERROR: file not found: {path_s}", True
                src = p.read_text(encoding="utf-8")
                cnt = src.count(old_t)
                if cnt == 0:
                    return f"ERROR: old_text not found in {path_s}", True
                if cnt > 1:
                    return f"ERROR: old_text matched {cnt} times in {path_s}; provide more context", True
                p.write_text(src.replace(old_t, new_t, 1), encoding="utf-8")
                return f"OK: patched {path_s}", True

            if name == "write_file":
                path_s = args.get("path")
                content = args.get("content")
                if not (isinstance(path_s, str) and isinstance(content, str)):
                    return "ERROR: write_file requires string parameters path and content", False
                p = self._safe_path(path_s)
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text(content, encoding="utf-8")
                return f"OK: wrote {path_s} ({len(content)} bytes)", True

            if name == "run_tests":
                target = str(args.get("target", "") or "").strip()
                if target and not re.fullmatch(r"[A-Za-z0-9_./-]+", target):
                    return "ERROR: invalid test target", False
                cmd = (
                    [sys.executable, "-s", "-m", "unittest", target, "-v"]
                    if target
                    else [sys.executable, "-s", "-m", "unittest", "discover", "-s", "tests", "-v"]
                )
                sub_env = {"PATH": os.environ.get("PATH", ""), "PYTHONPATH": str(self.root)}
                proc = subprocess.run(cmd, cwd=str(self.root), env=sub_env, capture_output=True, text=True, timeout=10.0)
                out = (proc.stdout + "\n" + proc.stderr).strip()
                return f"exit_code={proc.returncode}\n{out[-2500:]}", True

            return f"ERROR: unknown tool {name!r}", False
        except subprocess.TimeoutExpired:
            return "ERROR: test execution timed out (10s)", True
        except Exception as e:
            return f"ERROR: {e}", True

    def verify_hidden_tests(self, hidden_test_code: str) -> Tuple[bool, str]:
        p = self.root / "_truetok_hidden_verify.py"
        p.write_text(hidden_test_code, encoding="utf-8")
        try:
            sub_env = {"PATH": os.environ.get("PATH", ""), "PYTHONPATH": str(self.root)}
            proc = subprocess.run(
                [sys.executable, "-s", "-m", "unittest", "_truetok_hidden_verify.py", "-v"],
                cwd=str(self.root),
                env=sub_env,
                capture_output=True,
                text=True,
                timeout=10.0,
            )
            out = (proc.stdout + "\n" + proc.stderr).strip()
            return (proc.returncode == 0), out[-1200:]
        except subprocess.TimeoutExpired:
            return False, "hidden_test_timeout"
        finally:
            try:
                p.unlink()
            except OSError:
                pass


def run_agentic_task(
    client: OpenAIClient,
    task: Dict[str, Any],
    *,
    max_turns: int = 8,
    max_tokens_per_turn: int = 1536,
    temperature: float = 0.0,
    top_p: float = 1.0,
    seed: int = 42,
) -> Dict[str, Any]:
    """Run one complete multi-turn agentic coding task in a fresh sandboxed WorkspaceEnv."""
    env = WorkspaceEnv(task["files"])
    t_start = time.perf_counter()
    messages: List[Dict[str, Any]] = [
        {
            "role": "system",
            "content": (
                "You are an autonomous software engineer working inside a local Python repository. "
                "Use the provided tools to inspect the code, fix the bug or implement the feature, "
                "and run tests until everything passes. Stop calling tools once the fix is verified."
            ),
        },
        {"role": "user", "content": task["prompt"]},
    ]
    turn_ttfts: List[float] = []
    decode_tps_list: List[float] = []
    tool_calls_total = 0
    tool_schema_errors = 0
    native_tc_turns = 0
    fallback_tc_turns = 0
    loops_detected = 0
    total_output_tokens = 0
    turns_used = 0
    last_error: Optional[str] = None

    try:
        for turn in range(max_turns):
            turns_used = turn + 1
            res = client.chat_stream(
                messages,
                max_tokens=max_tokens_per_turn,
                temperature=temperature,
                top_p=top_p,
                seed=seed + turn,
                tools=WORKSPACE_TOOLS,
                tool_choice="auto",
            )
            if res.error:
                last_error = res.error
                break
            turn_ttfts.append(res.ttft_ms)
            if res.decode_tps > 0:
                decode_tps_list.append(res.decode_tps)
            total_output_tokens += res.completion_tokens
            if res.loop_detected:
                loops_detected += 1

            calls = list(res.tool_calls)
            if calls:
                native_tc_turns += 1
            else:
                fb = parse_fallback_tool_calls(res.content)
                if fb:
                    calls = fb
                    fallback_tc_turns += 1

            if not calls:
                # Agent believes it is done.
                messages.append({"role": "assistant", "content": res.content})
                break

            messages.append({
                "role": "assistant",
                "content": res.content or "",
                "tool_calls": calls,
            })
            for tc in calls:
                tool_calls_total += 1
                fn = tc.get("function") or {}
                out_str, schema_ok = env.execute_tool(str(fn.get("name", "")), fn.get("arguments", "{}"))
                if not schema_ok:
                    tool_schema_errors += 1
                messages.append({
                    "role": "tool",
                    "tool_call_id": str(tc.get("id", f"call_{tool_calls_total}")),
                    "content": out_str,
                })

        solved, hidden_log = env.verify_hidden_tests(task["hidden_tests"])
    finally:
        env.close()

    wall_s = time.perf_counter() - t_start
    next_turn_ttfts = turn_ttfts[1:] if len(turn_ttfts) > 1 else []
    return {
        "id": task["id"],
        "solved": solved,
        "wall_s": round(wall_s, 3),
        "turns_used": turns_used,
        "total_output_tokens": total_output_tokens,
        "cold_ttft_ms": round(turn_ttfts[0], 2) if turn_ttfts else 0.0,
        "median_next_turn_ttft_ms": round(percentile(next_turn_ttfts, 50.0), 2) if next_turn_ttfts else None,
        "median_decode_tps": round(percentile(decode_tps_list, 50.0), 2) if decode_tps_list else 0.0,
        "tool_calls_total": tool_calls_total,
        "tool_schema_errors": tool_schema_errors,
        "native_tc_turns": native_tc_turns,
        "fallback_tc_turns": fallback_tc_turns,
        "loops_detected": loops_detected,
        "error": last_error,
        "hidden_tail": hidden_log.splitlines()[-1][:140] if hidden_log else "",
    }
