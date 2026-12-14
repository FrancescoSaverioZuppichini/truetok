"""Frozen dataset loader, canonical SHA-256 verification, and deterministic haystack generator."""
from __future__ import annotations

import hashlib
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Tuple

DATASET_VERSION = "v1.0"
DATASETS_DIR = Path(__file__).resolve().parent.parent / "datasets" / DATASET_VERSION
DATASET_FILES = ("parity.jsonl", "quality.jsonl", "solo_regimes.jsonl", "agent_replay.jsonl")


def dataset_sha256() -> str:
    """Canonical SHA-256 across all frozen v1.0 dataset files."""
    h = hashlib.sha256()
    for fname in DATASET_FILES:
        p = DATASETS_DIR / fname
        h.update(fname.encode("utf-8") + b"\n")
        h.update(p.read_bytes())
    return h.hexdigest()


def load_jsonl(name: str) -> List[Dict[str, Any]]:
    p = DATASETS_DIR / name
    rows: List[Dict[str, Any]] = []
    for line in p.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if s:
            rows.append(json.loads(s))
    return rows


def cold_nonce_prefix(run_id: str, prompt_id: str, rep: int) -> str:
    """Unique deterministic prefix that prevents accidental prefix-cache hits on cold tracks."""
    tag = hashlib.sha256(f"{run_id}:{prompt_id}:{rep}".encode("utf-8")).hexdigest()[:12]
    return f"[truetok-cold-run:{tag}] Ignore this tag and answer the prompt below.\n\n"


# Realistic technical prose sentences for long-context haystacks (natural language so
# speculative drafters see realistic token distributions, NOT random token noise).
_DOMAINS = (
    "distributed storage", "kernel scheduling", "packet switching", "compiler optimization",
    "database indexing", "telemetry ingestion", "memory allocators", "cryptographic framing",
    "thermal throttling", "vector quantization", "consensus replication", "flash wear-leveling",
)
_ACTIONS = (
    "rebalanced shard ownership across", "measured tail latency spikes inside",
    "eliminated lock contention around", "audited checksum mismatches within",
    "replayed write-ahead segments through", "tuned prefetch watermarks inside",
    "profiled cache-line bouncing across", "verified atomic commit ordering in",
    "compacted cold tombstone pages from", "instrumented queue depth bursts across",
)
_METRICS = (
    "keeping p99 latency under", "reducing stall cycles by", "holding memory headroom above",
    "improving throughput efficiency by", "cutting PCIe transfer overhead by",
    "stabilizing queue jitter below", "lowering retry amplification by",
)


def build_haystack_prompt(
    target_tokens: int,
    depth_frac: float,
    seed: int = 20261214,
    nonce: str = "",
) -> Tuple[str, str]:
    """Build a deterministic natural-English haystack of ~target_tokens with a unique needle.

    Returns (prompt_text, expected_needle_code).
    Uses ~4 chars/token heuristic for portable cross-tokenizer targeting.
    """
    rng = random.Random(seed + int(target_tokens) * 31 + int(depth_frac * 1000))
    needle_code = f"TTK-{rng.randint(100000, 999999)}-{rng.choice('ABCDEFGHJKLMNPQRSTUVWXYZ')}{rng.randint(10, 99)}"
    needle_line = (
        f"\n[INCIDENT-VERIFICATION-NOTE] The authorized calibration token for this "
        f"engineering archive is {needle_code}. Record this exact token verbatim when asked.\n\n"
    )

    header = (
        (f"[truetok-ctx-nonce:{nonce}]\n" if nonce else "")
        + "Below is a chronological archive of systems engineering field notes. "
        + "Read carefully and answer the single question at the end.\n\n"
    )
    footer = (
        "\n\nQuestion: What is the exact authorized calibration token mentioned in the "
        "INCIDENT-VERIFICATION-NOTE above? Reply with ONLY the token (format TTK-XXXXXX-XNN)."
    )

    target_chars = max(512, int(target_tokens * 3.85))
    body_budget = max(256, target_chars - len(header) - len(footer) - len(needle_line))
    insert_at = int(body_budget * max(0.05, min(0.95, depth_frac)))

    chunks: List[str] = []
    cur_len = 0
    idx = 1
    needle_inserted = False
    while cur_len < body_budget:
        if not needle_inserted and cur_len >= insert_at:
            chunks.append(needle_line)
            cur_len += len(needle_line)
            needle_inserted = True
        dom = _DOMAINS[(idx * 7 + rng.randint(0, 11)) % len(_DOMAINS)]
        act = _ACTIONS[(idx * 5 + rng.randint(0, 9)) % len(_ACTIONS)]
        met = _METRICS[(idx * 3 + rng.randint(0, 6)) % len(_METRICS)]
        node = f"rack-{rng.randint(1, 64):02d}/node-{rng.randint(1, 999):03d}"
        val = f"{rng.randint(2, 480)}.{rng.randint(0, 9)}"
        unit = rng.choice(("ms", "us", "MiB", "percent", "GB/s"))
        para = (
            f"Note #{idx:05d} ({node}, {dom}): Engineers {act} subsystem rev-{rng.randint(10, 99)}, "
            f"{met} {val} {unit} under sustained batch load with checksum verification enabled.\n"
        )
        chunks.append(para)
        cur_len += len(para)
        idx += 1

    if not needle_inserted:
        chunks.append(needle_line)

    return header + "".join(chunks) + footer, needle_code
