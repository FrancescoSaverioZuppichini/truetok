"""Track 1: 4-Regime Cold-Cache Solo Decode (Hard Prose, Fresh Code, Structured JSON, File Edit)."""
from __future__ import annotations

import statistics
import uuid
from typing import Any, Dict, List

from truetok.client import OpenAIClient
from truetok.datasets import cold_nonce_prefix, load_jsonl


def _med(xs: List[float]) -> float:
    return round(statistics.median(xs), 2) if xs else 0.0


def run_track1_solo(
    client: OpenAIClient,
    reps: int = 2,
    sample_temp: float = 0.7,
    sample_top_p: float = 0.95,
    sample_top_k: int = 20,
    seed: int = 42,
    include_sampled: bool = True,
) -> Dict[str, Any]:
    """Run all 4 orthogonal decode regimes with unique cold-cache nonces (1 warmup discarded)."""
    prompts = load_jsonl("solo_regimes.jsonl")
    run_id = uuid.uuid4().hex[:8]

    # Discard 1 short warmup request so CUDA graphs / JIT kernels are hot.
    client.chat_stream([{"role": "user", "content": "Reply with OK."}], max_tokens=8, temperature=0.0, seed=seed)

    arms = [("greedy", 0.0, 1.0, None)]
    if include_sampled and sample_temp > 0.0:
        arms.append(("sampled", sample_temp, sample_top_p, sample_top_k))

    arm_results: Dict[str, Any] = {}
    unexpected_cached = 0
    missing_usage = 0

    for arm_name, temp, top_p, top_k in arms:
        by_regime: Dict[str, Dict[str, List[float]]] = {}
        rows: List[Dict[str, Any]] = []
        for row in prompts:
            reg = row["regime"]
            bucket = by_regime.setdefault(reg, {
                "decode_tps": [], "prefill_tps": [], "ttft_ms": [], "ttfa_ms": [],
                "itl_p50_ms": [], "itl_p95_ms": [], "itl_p99_ms": [],
            })
            for rep in range(reps):
                text = cold_nonce_prefix(run_id, f"{arm_name}:{row['id']}", rep) + row["prompt"]
                r = client.chat_stream(
                    [{"role": "user", "content": text}],
                    max_tokens=row["max_tokens"],
                    temperature=temp,
                    top_p=top_p,
                    top_k=top_k,
                    seed=seed + rep,
                )
                if r.cached_tokens > 0:
                    unexpected_cached += r.cached_tokens
                if not r.usage_reported and r.error is None:
                    missing_usage += 1
                if r.error is None:
                    bucket["decode_tps"].append(r.decode_tps)
                    if r.prefill_tps > 0:
                        bucket["prefill_tps"].append(r.prefill_tps)
                    bucket["ttft_ms"].append(r.ttft_ms)
                    if r.ttfa_ms is not None:
                        bucket["ttfa_ms"].append(r.ttfa_ms)
                    bucket["itl_p50_ms"].append(r.itl_p50_ms)
                    bucket["itl_p95_ms"].append(r.itl_p95_ms)
                    bucket["itl_p99_ms"].append(r.itl_p99_ms)
                rows.append({
                    "id": row["id"],
                    "regime": reg,
                    "rep": rep,
                    "prompt_tokens": r.prompt_tokens,
                    "completion_tokens": r.completion_tokens,
                    "cached_tokens": r.cached_tokens,
                    "decode_tps": round(r.decode_tps, 2),
                    "prefill_tps": round(r.prefill_tps, 2),
                    "ttfr_ms": round(r.ttfr_ms, 2),
                    "ttft_ms": round(r.ttft_ms, 2),
                    "ttfa_ms": round(r.ttfa_ms, 2) if r.ttfa_ms is not None else None,
                    "itl_p50_ms": round(r.itl_p50_ms, 2),
                    "itl_p95_ms": round(r.itl_p95_ms, 2),
                    "itl_p99_ms": round(r.itl_p99_ms, 2),
                    "loop_detected": r.loop_detected,
                    "empty_answer": r.empty_answer,
                    "output_sha256": r.output_sha256[:16],
                    "error": r.error,
                })

        regime_summary = {
            reg: {
                "median_decode_tps": _med(b["decode_tps"]),
                "median_prefill_tps": _med(b["prefill_tps"]),
                "median_ttft_ms": _med(b["ttft_ms"]),
                "median_ttfa_ms": _med(b["ttfa_ms"]) if b["ttfa_ms"] else None,
                "median_itl_p50_ms": _med(b["itl_p50_ms"]),
                "median_itl_p95_ms": _med(b["itl_p95_ms"]),
                "median_itl_p99_ms": _med(b["itl_p99_ms"]),
            }
            for reg, b in by_regime.items()
        }
        all_dec = [v["median_decode_tps"] for v in regime_summary.values() if v["median_decode_tps"] > 0]
        arm_results[arm_name] = {
            "temperature": temp,
            "top_p": top_p,
            "top_k": top_k,
            "overall_median_decode_tps": _med(all_dec),
            "regimes": regime_summary,
            "runs": rows,
        }

    return {
        "status": "completed",
        "reps": reps,
        "unexpected_cached_tokens": unexpected_cached,
        "missing_usage_responses": missing_usage,
        "arms": arm_results,
    }
