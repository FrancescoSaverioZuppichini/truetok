"""Track 3: Real Multi-Turn Coding-Agent Replay (Warm Cache) + Concurrent Batch Serving."""
from __future__ import annotations

import concurrent.futures
import time
import uuid
from typing import Any, Dict, List

from truetok.client import OpenAIClient, percentile
from truetok.datasets import cold_nonce_prefix, load_jsonl


def run_track3_agent_replay(client: OpenAIClient, seed: int = 42) -> Dict[str, Any]:
    """Replay a 6-turn coding-agent conversation (explicitly measuring warm multi-turn wall-clock & TTFT)."""
    turns_data = load_jsonl("agent_replay.jsonl")
    run_id = uuid.uuid4().hex[:8]
    messages: List[Dict[str, str]] = []
    turns: List[Dict[str, Any]] = []
    t0 = time.perf_counter()
    tot_ttft = 0.0
    tot_out_toks = 0

    for idx, row in enumerate(turns_data):
        content = row["content"]
        if idx == 0:
            content = cold_nonce_prefix(run_id, "agent_t1", 0) + content
        messages.append({"role": "user", "content": content})
        r = client.chat_stream(
            list(messages),
            max_tokens=row["max_tokens"],
            temperature=0.0,
            top_p=1.0,
            seed=seed + idx,
        )
        messages.append({"role": "assistant", "content": r.content or "OK"})
        tot_ttft += r.ttft_ms
        tot_out_toks += r.completion_tokens
        turns.append({
            "turn": row["turn"],
            "prompt_tokens": r.prompt_tokens,
            "completion_tokens": r.completion_tokens,
            "cached_tokens": r.cached_tokens,
            "ttft_ms": round(r.ttft_ms, 2),
            "ttfa_ms": round(r.ttfa_ms, 2) if r.ttfa_ms is not None else None,
            "decode_tps": round(r.decode_tps, 2),
            "total_ms": round(r.total_ms, 2),
            "error": r.error,
        })

    wall_s = time.perf_counter() - t0
    followup_ttfts = [t["ttft_ms"] for t in turns[1:] if t["error"] is None]
    return {
        "status": "completed",
        "turns_count": len(turns),
        "total_wall_s": round(wall_s, 3),
        "total_output_tokens": tot_out_toks,
        "cumulative_ttft_ms": round(tot_ttft, 2),
        "median_next_turn_ttft_ms": round(percentile(followup_ttfts, 50.0), 2),
        "turns": turns,
    }


def run_track3_concurrency(
    client: OpenAIClient,
    concurrencies: List[int],
    max_tokens: int = 128,
    seed: int = 42,
) -> Dict[str, Any]:
    """Measure explicitly labeled aggregate vs per-request throughput and ITL tails at C=1, 4, 8..."""
    prompts = load_jsonl("solo_regimes.jsonl")
    run_id = uuid.uuid4().hex[:8]
    levels: List[Dict[str, Any]] = []

    for c in concurrencies:
        if c < 1:
            continue
        def _one(i: int):
            row = prompts[i % len(prompts)]
            txt = cold_nonce_prefix(run_id, f"conc{c}_{i}", 0) + row["prompt"]
            return client.chat_stream(
                [{"role": "user", "content": txt}],
                max_tokens=max_tokens,
                temperature=0.0,
                top_p=1.0,
                seed=seed + i,
            )

        t0 = time.perf_counter()
        with concurrent.futures.ThreadPoolExecutor(max_workers=c) as ex:
            results = list(ex.map(_one, range(c)))
        wall_s = max(1e-6, time.perf_counter() - t0)

        ok = [r for r in results if r.error is None]
        tot_toks = sum(r.completion_tokens for r in ok)
        per_req_tps = [r.decode_tps for r in ok]
        ttfts = [r.ttft_ms for r in ok]
        itls: List[float] = []
        for r in ok:
            itls.extend(r.itl_ms)

        levels.append({
            "concurrency": c,
            "completed": len(ok),
            "errors": len(results) - len(ok),
            "wall_s": round(wall_s, 3),
            "total_output_tokens": tot_toks,
            "aggregate_output_tps": round(tot_toks / wall_s, 2),
            "per_request_p50_tps": round(percentile(per_req_tps, 50.0), 2),
            "per_request_p95_tps": round(percentile(per_req_tps, 95.0), 2),
            "ttft_p50_ms": round(percentile(ttfts, 50.0), 2),
            "ttft_p95_ms": round(percentile(ttfts, 95.0), 2),
            "itl_p50_ms": round(percentile(itls, 50.0), 2),
            "itl_p95_ms": round(percentile(itls, 95.0), 2),
            "itl_p99_ms": round(percentile(itls, 99.0), 2),
        })

    return {
        "status": "completed",
        "levels": levels,
    }
