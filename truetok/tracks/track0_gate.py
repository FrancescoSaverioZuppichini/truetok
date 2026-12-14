"""Track 0: Integrity & Quality Gate (0A Speculative Parity + 0B Quality Smoke & Loop/Empty Audit)."""
from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional

from truetok.client import OpenAIClient
from truetok.datasets import load_jsonl
from truetok.tracks.sandbox import run_python_tests

_FINAL_NUM_RE = re.compile(r"FINAL\s*:\s*([+-]?\d+(?:\.\d+)?)", re.IGNORECASE)
_ANY_NUM_RE = re.compile(r"([+-]?\d+(?:\.\d+)?)")
_JSON_FENCE_RE = re.compile(r"```(?:json)?\s*\n(.*?)```", re.DOTALL | re.IGNORECASE)


def _grade_math(text: str, expected: str) -> bool:
    m = _FINAL_NUM_RE.search(text)
    cand = m.group(1) if m else None
    if cand is None:
        nums = _ANY_NUM_RE.findall(text)
        cand = nums[-1] if nums else None
    if cand is None:
        return False
    try:
        return abs(float(cand) - float(expected)) < 1e-6
    except ValueError:
        return cand.strip() == expected.strip()


def _grade_json(text: str, expected: Any) -> Dict[str, Any]:
    raw = text.strip()
    strict_ok = False
    fenced_ok = False
    try:
        parsed = json.loads(raw)
        strict_ok = (parsed == expected)
    except Exception:
        pass
    if strict_ok:
        return {"pass": True, "strict_raw_json": True, "fenced_fallback": False}
    m = _JSON_FENCE_RE.search(raw)
    if m:
        try:
            parsed = json.loads(m.group(1).strip())
            fenced_ok = (parsed == expected)
        except Exception:
            pass
    return {"pass": fenced_ok, "strict_raw_json": False, "fenced_fallback": fenced_ok}


def run_track0_parity(
    client: OpenAIClient,
    nospec_client: Optional[OpenAIClient] = None,
    seed: int = 42,
    temperatures: Optional[List[float]] = None,
) -> Dict[str, Any]:
    """Compare spec-on vs spec-off exact text SHA-256 across frozen parity prompts."""
    if nospec_client is None:
        return {
            "status": "skipped",
            "reason": "No --nospec-url provided (supply a spec-off endpoint for 0-DIFF verification).",
        }
    prompts = load_jsonl("parity.jsonl")
    temps = temperatures if temperatures is not None else [0.0]
    cases: List[Dict[str, Any]] = []
    matches = 0
    total = 0

    for temp in temps:
        for row in prompts:
            msgs = [{"role": "user", "content": row["prompt"]}]
            r_spec = client.chat_stream(msgs, max_tokens=row["max_tokens"], temperature=temp, top_p=1.0, seed=seed)
            r_ref = nospec_client.chat_stream(msgs, max_tokens=row["max_tokens"], temperature=temp, top_p=1.0, seed=seed)
            exact = (r_spec.error is None and r_ref.error is None and r_spec.output_sha256 == r_ref.output_sha256)
            total += 1
            if exact:
                matches += 1
            cases.append({
                "id": row["id"],
                "temperature": temp,
                "exact_match": exact,
                "spec_sha256": r_spec.output_sha256[:16],
                "nospec_sha256": r_ref.output_sha256[:16],
                "spec_tokens": r_spec.completion_tokens,
                "nospec_tokens": r_ref.completion_tokens,
                "error": r_spec.error or r_ref.error,
            })

    return {
        "status": "completed",
        "matches": matches,
        "total": total,
        "exact_match_pct": round(100.0 * matches / max(1, total), 2),
        "cases": cases,
    }


def run_track0_quality(
    client: OpenAIClient,
    max_tokens: int = 512,
    seed: int = 42,
    limit: int = 0,
) -> Dict[str, Any]:
    """Run deterministic code + math + strict JSON quality smoke with loop & empty-answer detection."""
    tasks = load_jsonl("quality.jsonl")
    if limit > 0:
        tasks = tasks[:limit]

    cat_pass: Dict[str, int] = {"code": 0, "math": 0, "json": 0}
    cat_total: Dict[str, int] = {"code": 0, "math": 0, "json": 0}
    strict_json_pass = 0
    loop_count = 0
    empty_answer_count = 0
    results: List[Dict[str, Any]] = []

    for task in tasks:
        cat = task["category"]
        cat_total[cat] = cat_total.get(cat, 0) + 1
        r = client.chat_stream(
            [{"role": "user", "content": task["prompt"]}],
            max_tokens=max_tokens,
            temperature=0.0,
            top_p=1.0,
            seed=seed,
        )
        if r.loop_detected:
            loop_count += 1
        if r.empty_answer:
            empty_answer_count += 1

        passed = False
        detail = ""
        if r.error:
            detail = r.error
        elif cat == "code":
            passed, detail = run_python_tests(r.content, task["tests"])
        elif cat == "math":
            passed = _grade_math(r.content, str(task["answer"]))
            detail = "ok" if passed else "wrong_answer"
        elif cat == "json":
            jr = _grade_json(r.content, task["expected"])
            passed = bool(jr["pass"])
            if jr["strict_raw_json"]:
                strict_json_pass += 1
            detail = "strict" if jr["strict_raw_json"] else ("fenced" if jr["fenced_fallback"] else "mismatch")

        if passed:
            cat_pass[cat] = cat_pass.get(cat, 0) + 1
        results.append({
            "id": task["id"],
            "category": cat,
            "pass": passed,
            "detail": detail,
            "completion_tokens": r.completion_tokens,
            "ttft_ms": round(r.ttft_ms, 2),
            "ttfa_ms": round(r.ttfa_ms, 2) if r.ttfa_ms is not None else None,
            "loop_detected": r.loop_detected,
            "empty_answer": r.empty_answer,
            "output_sha256": r.output_sha256[:16],
        })

    tot_pass = sum(cat_pass.values())
    tot_n = sum(cat_total.values())
    return {
        "status": "completed",
        "passed": tot_pass,
        "total": tot_n,
        "pass_pct": round(100.0 * tot_pass / max(1, tot_n), 2),
        "by_category": {
            c: {
                "passed": cat_pass.get(c, 0),
                "total": cat_total.get(c, 0),
                "pass_pct": round(100.0 * cat_pass.get(c, 0) / max(1, cat_total.get(c, 0)), 2),
            }
            for c in ("code", "math", "json")
            if cat_total.get(c, 0) > 0
        },
        "strict_raw_json_passed": strict_json_pass,
        "loop_count": loop_count,
        "empty_answer_count": empty_answer_count,
        "tasks": results,
    }
