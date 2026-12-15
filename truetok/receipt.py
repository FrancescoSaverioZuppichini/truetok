"""Strict receipt.json schema, SHA-256 sealing, and anti-gaming conformance verification."""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

from truetok import PROTOCOL_VERSION, __version__
from truetok.datasets import DATASET_VERSION, dataset_sha256


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def compute_receipt_sha256(receipt: Dict[str, Any]) -> str:
    body = {k: v for k, v in receipt.items() if k != "receipt_sha256"}
    return hashlib.sha256(canonical_json(body).encode("utf-8")).hexdigest()


def compute_eval_manifest(tracks: Dict[str, Any]) -> Dict[str, Any]:
    """Build deterministic manifest of actual evaluated task counts & IDs per track."""
    manifest: Dict[str, Any] = {}
    for sk in ("agentic_swe", "humanevalplus", "bfcl_v3", "ruler", "reasoning", "everyday"):
        st = tracks.get(sk)
        if not isinstance(st, dict) or st.get("status") != "completed":
            continue
        tasks = st.get("tasks") if isinstance(st.get("tasks"), list) else []
        task_ids = [
            str(
                t.get("task_id")
                or t.get("id")
                or (f"{t.get('context')}:{t.get('kind')}" if "context" in t and "kind" in t else idx)
            )
            for idx, t in enumerate(tasks)
            if isinstance(t, dict)
        ]
        manifest[sk] = {
            "tier": st.get("tier"),
            "total": st.get("total", len(task_ids)),
            "task_count": len(task_ids),
            "task_ids_sha256": hashlib.sha256(canonical_json(task_ids).encode("utf-8")).hexdigest()[:16],
        }
    return manifest


def compute_eval_manifest_sha256(manifest: Dict[str, Any]) -> str:
    return hashlib.sha256(canonical_json(manifest).encode("utf-8")).hexdigest()


def build_receipt(
    *,
    hardware: Dict[str, Any],
    engine: Dict[str, Any],
    model: Dict[str, Any],
    profile: str,
    tracks: Dict[str, Any],
    telemetry: Dict[str, Any],
) -> Dict[str, Any]:
    conformance = evaluate_conformance(tracks, profile)
    eval_manifest = compute_eval_manifest(tracks)
    receipt: Dict[str, Any] = {
        "schema": "truetok.receipt.v1",
        "truetok_version": __version__,
        "protocol_version": PROTOCOL_VERSION,
        "dataset_version": DATASET_VERSION,
        "dataset_sha256": dataset_sha256(),
        "eval_manifest": eval_manifest,
        "eval_manifest_sha256": compute_eval_manifest_sha256(eval_manifest),
        "timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "profile": profile,
        "hardware": hardware,
        "engine": engine,
        "model": model,
        "conformance": conformance,
        "telemetry": telemetry,
        "tracks": tracks,
    }
    receipt["receipt_sha256"] = compute_receipt_sha256(receipt)
    return receipt


def evaluate_conformance(tracks: Dict[str, Any], profile: str) -> Dict[str, Any]:
    """Audit receipt for common benchmark gaming / silent quality issues."""
    warnings: List[str] = []
    badges: List[str] = []

    if profile not in ("default", "custom"):
        warnings.append(f"Unknown profile '{profile}' (expected 'default' or 'custom').")

    # Track 0A: Speculative parity badge
    t0a = tracks.get("track0_parity")
    if isinstance(t0a, dict) and t0a.get("status") != "skipped":
        if t0a.get("exact_match_pct") == 100.0:
            badges.append("0-DIFF")
        else:
            badges.append("LOSSY-SPEC")
            warnings.append(
                f"Speculative parity mismatch: {t0a.get('matches')}/{t0a.get('total')} exact matches."
            )

    # Track 0B: Quality smoke & loop/empty-answer check
    t0b = tracks.get("track0_quality")
    if isinstance(t0b, dict) and t0b.get("status") != "skipped":
        pass_pct = float(t0b.get("pass_pct", 0.0))
        if pass_pct >= 80.0:
            badges.append("QUALITY-PASS")
        else:
            badges.append("QUALITY-WARN")
            warnings.append(f"Quality smoke pass rate is {pass_pct:.1f}% (<80%).")
        loops = int(t0b.get("loop_count", 0))
        empties = int(t0b.get("empty_answer_count", 0))
        if loops > 0:
            warnings.append(f"Detected {loops} degenerate repeating loop(s) in Track 0B.")
        if empties > 0:
            warnings.append(f"Detected {empties} empty answer(s) (e.g. thinking cap exhausted) in Track 0B.")

    # Official v2.0 frontier suites quality & cache audit
    suite_pcts: List[float] = []
    for sk in ("agentic_swe", "humanevalplus", "bfcl_v3", "ruler", "reasoning", "everyday"):
        st = tracks.get(sk)
        if isinstance(st, dict) and st.get("status") == "completed" and st.get("pass_pct") is not None:
            suite_pcts.append(float(st["pass_pct"]))
            loops = int(st.get("loop_count", 0))
            empties = int(st.get("empty_answer_count", 0))
            if loops > 0:
                warnings.append(f"Detected {loops} degenerate repeating loop(s) in {sk}.")
            if empties > 0:
                warnings.append(f"Detected {empties} empty answer(s) in {sk}.")
    if suite_pcts:
        avg_q = round(sum(suite_pcts) / len(suite_pcts), 2)
        badges.append(f"QUALITY:{avg_q:.1f}%")

    # Cold-cache audit on Track 1 (Solo), Track 2 (Long-Context cold), and RULER cold
    cold_cache_hits = 0
    missing_usage = 0
    for key in ("track1_solo", "track2_longctx", "ruler"):
        tr = tracks.get(key)
        if not isinstance(tr, dict):
            continue
        cold_cache_hits += int(tr.get("unexpected_cached_tokens", 0))
        missing_usage += int(tr.get("missing_usage_responses", 0))

    if cold_cache_hits > 0:
        badges.append("CACHE-TAINTED")
        warnings.append(
            f"Unexpected cached_tokens={cold_cache_hits} detected on cold tracks (run is nonconforming for cold prefill)."
        )
    if missing_usage > 0:
        warnings.append(
            f"Server omitted `usage.completion_tokens` on {missing_usage} response(s); tok/s fell back to SSE chunk count."
        )

    return {
        "conforming": (cold_cache_hits == 0 and "LOSSY-SPEC" not in badges),
        "badges": badges,
        "warnings": warnings,
    }


def verify_receipt(path: Path) -> Tuple[bool, List[str]]:
    errors: List[str] = []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:
        return False, [f"Invalid JSON: {e}"]

    for req in ("schema", "protocol_version", "dataset_sha256", "hardware", "engine", "model", "tracks", "receipt_sha256"):
        if req not in data:
            errors.append(f"Missing required field: {req}")

    if not errors:
        expected = compute_receipt_sha256(data)
        if data.get("receipt_sha256") != expected:
            errors.append(f"SHA-256 mismatch: stored={data.get('receipt_sha256')[:12]} computed={expected[:12]}")
        if data.get("dataset_version") == DATASET_VERSION and data.get("dataset_sha256") != dataset_sha256():
            errors.append("dataset_sha256 does not match frozen datasets/v1.0/")
        if "eval_manifest_sha256" in data:
            computed_manifest = compute_eval_manifest(data.get("tracks") or {})
            computed_msha = compute_eval_manifest_sha256(computed_manifest)
            if data.get("eval_manifest_sha256") != computed_msha:
                errors.append(
                    f"eval_manifest_sha256 mismatch: stored={str(data.get('eval_manifest_sha256'))[:12]} computed={computed_msha[:12]}"
                )

    return (len(errors) == 0), errors


def save_receipt(receipt: Dict[str, Any], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
