"""Track 2: Long-Context Cold Prefill, Decode, Needle Recall, and Labeled Warm Next-Turn TTFT."""
from __future__ import annotations

import uuid
from typing import Any, Dict, List

from truetok.client import OpenAIClient
from truetok.datasets import build_haystack_prompt


def run_track2_longctx(
    client: OpenAIClient,
    contexts: List[int],
    needle_depth: float = 0.5,
    max_decode_tokens: int = 128,
    measure_warm_turn: bool = True,
    seed: int = 42,
) -> Dict[str, Any]:
    """Measure cold prefill, needle recall, post-prefill decode, and separate labeled warm next-turn TTFT."""
    run_id = uuid.uuid4().hex[:8]
    tiers: List[Dict[str, Any]] = []
    unexpected_cached = 0
    missing_usage = 0

    for ctx_len in contexts:
        nonce = f"{run_id}-{ctx_len}"
        prompt, needle = build_haystack_prompt(ctx_len, depth_frac=needle_depth, seed=seed, nonce=nonce)

        # Arm A (COLD): fresh nonce guarantees 0% prefix reuse
        r_cold = client.chat_stream(
            [{"role": "user", "content": prompt}],
            max_tokens=max_decode_tokens,
            temperature=0.0,
            top_p=1.0,
            seed=seed,
        )
        if r_cold.cached_tokens > 0:
            unexpected_cached += r_cold.cached_tokens
        if not r_cold.usage_reported and r_cold.error is None:
            missing_usage += 1

        needle_hit = (r_cold.error is None and needle in (r_cold.content + "\n" + r_cold.reasoning))
        tier: Dict[str, Any] = {
            "target_tokens": ctx_len,
            "needle_depth": needle_depth,
            "cold": {
                "prompt_tokens": r_cold.prompt_tokens,
                "completion_tokens": r_cold.completion_tokens,
                "cached_tokens": r_cold.cached_tokens,
                "ttfr_ms": round(r_cold.ttfr_ms, 2),
                "ttft_ms": round(r_cold.ttft_ms, 2),
                "ttfa_ms": round(r_cold.ttfa_ms, 2) if r_cold.ttfa_ms is not None else None,
                "prefill_tps": round(r_cold.prefill_tps, 2),
                "decode_tps": round(r_cold.decode_tps, 2),
                "needle_pass": needle_hit,
                "error": r_cold.error,
            },
        }

        # Arm B (WARM NEXT-TURN): explicitly labeled follow-up turn sharing the exact long prompt!
        if measure_warm_turn and r_cold.error is None:
            followup_msgs = [
                {"role": "user", "content": prompt},
                {"role": "assistant", "content": r_cold.content or needle},
                {"role": "user", "content": "Confirm the calibration token once more and summarize the archive in 2 sentences."},
            ]
            r_warm = client.chat_stream(
                followup_msgs,
                max_tokens=max_decode_tokens,
                temperature=0.0,
                top_p=1.0,
                seed=seed + 1,
            )
            tier["warm_next_turn"] = {
                "prompt_tokens": r_warm.prompt_tokens,
                "completion_tokens": r_warm.completion_tokens,
                "cached_tokens": r_warm.cached_tokens,
                "ttfr_ms": round(r_warm.ttfr_ms, 2),
                "ttft_ms": round(r_warm.ttft_ms, 2),
                "ttfa_ms": round(r_warm.ttfa_ms, 2) if r_warm.ttfa_ms is not None else None,
                "decode_tps": round(r_warm.decode_tps, 2),
                "needle_pass": (r_warm.error is None and needle in (r_warm.content + "\n" + r_warm.reasoning)),
                "error": r_warm.error,
            }

        tiers.append(tier)

    return {
        "status": "completed",
        "unexpected_cached_tokens": unexpected_cached,
        "missing_usage_responses": missing_usage,
        "tiers": tiers,
    }
