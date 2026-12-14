"""Markdown comparison tables, kernel noise-filter attribution, and static leaderboard rendering."""
from __future__ import annotations

import html
import json
from pathlib import Path
from typing import Any, Dict, List, Optional


def _g(d: Dict[str, Any], *keys: str, default: Any = None) -> Any:
    cur: Any = d
    for k in keys:
        if not isinstance(cur, dict) or k not in cur:
            return default
        cur = cur[k]
    return cur


def _fmt_delta(a: Optional[float], b: Optional[float], lower_is_better: bool = False) -> str:
    if a is None or b is None or a == 0:
        return "—"
    pct = ((b - a) / abs(a)) * 100.0
    sign = "+" if pct >= 0 else ""
    good = (pct < 0) if lower_is_better else (pct > 0)
    mark = "▲" if good and abs(pct) >= 1.0 else ("▼" if (not good) and abs(pct) >= 1.0 else "•")
    return f"{sign}{pct:.1f}% {mark}"


def compare_receipts_markdown(a: Dict[str, Any], b: Dict[str, Any]) -> str:
    """Render a side-by-side Markdown diff + automated kernel attribution between two receipts."""
    name_a = f"{_g(a, 'engine', 'name', default='A')} ({_g(a, 'engine', 'version', default='?')})"
    name_b = f"{_g(b, 'engine', 'name', default='B')} ({_g(b, 'engine', 'version', default='?')})"
    lines: List[str] = [
        f"# truetok Compare: `{name_a}` vs `{name_b}`",
        "",
        "## Metadata & Conformance",
        f"| Field | Baseline (`A`) | Candidate (`B`) |",
        f"|---|---|---|",
        f"| GPU / HW | `{_g(a, 'hardware', 'gpu_name', default='?')}` | `{_g(b, 'hardware', 'gpu_name', default='?')}` |",
        f"| Model | `{_g(a, 'model', 'name', default='?')}` (`{_g(a, 'model', 'quant', default='?')}`) | `{_g(b, 'model', 'name', default='?')}` (`{_g(b, 'model', 'quant', default='?')}`) |",
        f"| Profile | `{a.get('profile', '?')}` | `{b.get('profile', '?')}` |",
        f"| Badges | `{', '.join(_g(a, 'conformance', 'badges', default=[])) or 'none'}` | `{', '.join(_g(b, 'conformance', 'badges', default=[])) or 'none'}` |",
        f"| Peak VRAM (MiB) | `{_g(a, 'telemetry', 'peak_vram_mib', default=0)}` | `{_g(b, 'telemetry', 'peak_vram_mib', default=0)}` |",
        f"| Mean Power (W) | `{_g(a, 'telemetry', 'mean_power_w', default=0)}` | `{_g(b, 'telemetry', 'mean_power_w', default=0)}` |",
        "",
    ]

    # Warn immediately if comparing different quants or different GPUs!
    if _g(a, "model", "quant") != _g(b, "model", "quant"):
        lines.append(f"> **Warning:** Different quant formats (`{_g(a, 'model', 'quant')}` vs `{_g(b, 'model', 'quant')}`) — speed delta includes quant differences.")
        lines.append("")
    if _g(a, "hardware", "gpu_name") != _g(b, "hardware", "gpu_name"):
        lines.append(f"> **Warning:** Different hardware (`{_g(a, 'hardware', 'gpu_name')}` vs `{_g(b, 'hardware', 'gpu_name')}`).")
        lines.append("")

    # Track 0 Quality & Parity
    qa = _g(a, "tracks", "track0_quality", "pass_pct")
    qb = _g(b, "tracks", "track0_quality", "pass_pct")
    pa = _g(a, "tracks", "track0_parity", "exact_match_pct")
    pb = _g(b, "tracks", "track0_parity", "exact_match_pct")
    if qa is not None or qb is not None or pa is not None or pb is not None:
        lines += [
            "## Track 0 — Quality & Parity Gate",
            "| Metric | Baseline (`A`) | Candidate (`B`) | Delta |",
            "|---|---:|---:|---:|",
        ]
        if qa is not None or qb is not None:
            lines.append(f"| Quality Smoke Pass % | {qa if qa is not None else '—'} | {qb if qb is not None else '—'} | {_fmt_delta(qa, qb)} |")
            lines.append(
                f"| Loops / Empty Answers | {_g(a, 'tracks', 'track0_quality', 'loop_count', default=0)} / {_g(a, 'tracks', 'track0_quality', 'empty_answer_count', default=0)}"
                f" | {_g(b, 'tracks', 'track0_quality', 'loop_count', default=0)} / {_g(b, 'tracks', 'track0_quality', 'empty_answer_count', default=0)} | — |"
            )
        if pa is not None or pb is not None:
            lines.append(f"| Spec Parity (0-DIFF %) | {pa if pa is not None else '—'} | {pb if pb is not None else '—'} | {_fmt_delta(pa, pb)} |")
        lines.append("")

    # Track 1 Solo Decode
    for arm in ("greedy", "sampled"):
        ra = _g(a, "tracks", "track1_solo", "arms", arm, "regimes")
        rb = _g(b, "tracks", "track1_solo", "arms", arm, "regimes")
        if isinstance(ra, dict) and isinstance(rb, dict):
            lines += [
                f"## Track 1 — Solo Decode (`{arm}`, 0% cache reuse)",
                "| Regime | A (`tok/s`) | B (`tok/s`) | Delta | A ITL p95 (ms) | B ITL p95 (ms) |",
                "|---|---:|---:|---:|---:|---:|",
            ]
            for reg in ("hard_prose", "fresh_code", "structured_json", "file_edit"):
                va = _g(ra, reg, "median_decode_tps")
                vb = _g(rb, reg, "median_decode_tps")
                ia = _g(ra, reg, "median_itl_p95_ms")
                ib = _g(rb, reg, "median_itl_p95_ms")
                if va is not None or vb is not None:
                    lines.append(f"| `{reg}` | {va or '—'} | {vb or '—'} | {_fmt_delta(va, vb)} | {ia or '—'} | {ib or '—'} |")
            lines.append("")

    # Track 2 Long Context + Warm Next-Turn
    ta = _g(a, "tracks", "track2_longctx", "tiers", default=[])
    tb = _g(b, "tracks", "track2_longctx", "tiers", default=[])
    if ta and tb:
        by_ctx_b = {t["target_tokens"]: t for t in tb if isinstance(t, dict) and "target_tokens" in t}
        lines += [
            "## Track 2 — Long Context & Warm Next-Turn TTFT",
            "| Context | A Cold Prefill (`tok/s`) | B Cold Prefill (`tok/s`) | Delta | A Warm Turn TTFT (ms) | B Warm Turn TTFT (ms) | Delta | Needles (A/B) |",
            "|---:|---:|---:|---:|---:|---:|---:|:---:|",
        ]
        for t in ta:
            ctx = t.get("target_tokens")
            ot = by_ctx_b.get(ctx)
            if not ot:
                continue
            pfa = _g(t, "cold", "prefill_tps")
            pfb = _g(ot, "cold", "prefill_tps")
            wta = _g(t, "warm_next_turn", "ttft_ms")
            wtb = _g(ot, "warm_next_turn", "ttft_ms")
            na = "PASS" if _g(t, "cold", "needle_pass") else "FAIL"
            nb = "PASS" if _g(ot, "cold", "needle_pass") else "FAIL"
            lines.append(
                f"| `{ctx}` | {pfa or '—'} | {pfb or '—'} | {_fmt_delta(pfa, pfb)} "
                f"| {wta or '—'} | {wtb or '—'} | {_fmt_delta(wta, wtb, lower_is_better=True)} | {na}/{nb} |"
            )
        lines.append("")

    # Noise-Filter Attribution
    notes: List[str] = []
    hp_a = _g(a, "tracks", "track1_solo", "arms", "greedy", "regimes", "hard_prose", "median_decode_tps")
    hp_b = _g(b, "tracks", "track1_solo", "arms", "greedy", "regimes", "hard_prose", "median_decode_tps")
    fc_a = _g(a, "tracks", "track1_solo", "arms", "greedy", "regimes", "fresh_code", "median_decode_tps")
    fc_b = _g(b, "tracks", "track1_solo", "arms", "greedy", "regimes", "fresh_code", "median_decode_tps")
    fe_a = _g(a, "tracks", "track1_solo", "arms", "greedy", "regimes", "file_edit", "median_decode_tps")
    fe_b = _g(b, "tracks", "track1_solo", "arms", "greedy", "regimes", "file_edit", "median_decode_tps")

    if "LOSSY-SPEC" in _g(b, "conformance", "badges", default=[]):
        notes.append("Candidate B failed speculative parity (`LOSSY-SPEC`) — speed gain is not lossless.")
    if "CACHE-TAINTED" in _g(b, "conformance", "badges", default=[]):
        notes.append("Candidate B showed unexpected `cached_tokens > 0` on cold tracks — cold prefill numbers are tainted.")
    if hp_a and hp_b and ((hp_b - hp_a) / hp_a) >= 0.08:
        notes.append("`hard_prose` jumped >=8% — indicates a genuine trunk / MoE / attention / lm_head kernel win.")
    elif fc_a and fc_b and ((fc_b - fc_a) / fc_a) >= 0.10:
        notes.append("`fresh_code` jumped >=10% while `hard_prose` stayed close — indicates a drafter / speculative-verify win.")
    elif fe_a and fe_b and ((fe_b - fe_a) / fe_a) >= 0.12:
        notes.append("`file_edit` jumped >=12% while prose/code stayed flat — indicates a suffix / prompt-lookup drafter win.")

    if notes:
        lines.append("## Kernel Noise-Filter Attribution")
        for n in notes:
            lines.append(f"- {n}")
        lines.append("")

    return "\n".join(lines)


def _extract_row(receipt: Dict[str, Any], source: str) -> Dict[str, Any]:
    g_reg = _g(receipt, "tracks", "track1_solo", "arms", "greedy", "regimes", default={})
    s_reg = _g(receipt, "tracks", "track1_solo", "arms", "sampled", "regimes", default={})
    tiers = _g(receipt, "tracks", "track2_longctx", "tiers", default=[])
    deepest = tiers[-1] if tiers else {}
    mean_w = float(_g(receipt, "telemetry", "mean_power_w", default=0.0) or 0.0)
    solo_med = float(_g(receipt, "tracks", "track1_solo", "arms", "greedy", "overall_median_decode_tps", default=0.0) or 0.0)
    return {
        "source": source,
        "engine": _g(receipt, "engine", "name", default="?"),
        "version": _g(receipt, "engine", "version", default="?"),
        "gpu": _g(receipt, "hardware", "gpu_name", default="?"),
        "model": _g(receipt, "model", "name", default="?"),
        "quant": _g(receipt, "model", "quant", default="?"),
        "profile": receipt.get("profile", "default"),
        "badges": _g(receipt, "conformance", "badges", default=[]),
        "conforming": bool(_g(receipt, "conformance", "conforming", default=False)),
        "quality_pct": _g(receipt, "tracks", "track0_quality", "pass_pct"),
        "hard_prose_tps": _g(g_reg, "hard_prose", "median_decode_tps"),
        "fresh_code_tps": _g(g_reg, "fresh_code", "median_decode_tps"),
        "sampled_tps": _g(receipt, "tracks", "track1_solo", "arms", "sampled", "overall_median_decode_tps"),
        "deep_ctx": deepest.get("target_tokens"),
        "deep_prefill_tps": _g(deepest, "cold", "prefill_tps"),
        "warm_ttft_ms": _g(deepest, "warm_next_turn", "ttft_ms"),
        "agent_wall_s": _g(receipt, "tracks", "track3_agent", "total_wall_s"),
        "peak_vram_mib": _g(receipt, "telemetry", "peak_vram_mib", default=0),
        "tps_per_watt": round(solo_med / mean_w, 3) if (solo_med > 0 and mean_w > 0) else None,
        "sha256": str(receipt.get("receipt_sha256", ""))[:12],
    }


def render_leaderboard_markdown(receipts: List[tuple[str, Dict[str, Any]]]) -> str:
    rows = [_extract_row(r, src) for src, r in receipts]
    rows.sort(key=lambda x: (not x["conforming"], -(x["hard_prose_tps"] or 0.0)))
    lines = [
        "# truetok Leaderboard",
        "",
        "| Engine | GPU | Model / Quant | Profile | Badges | Quality | Prose (`tok/s`) | Code (`tok/s`) | Warm TTFT (ms) | Peak VRAM (MiB) | `tok/s/W` | Receipt |",
        "|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---|",
    ]
    for r in rows:
        b = " ".join(f"`{x}`" for x in r["badges"]) or "—"
        q = f"{r['quality_pct']:.1f}%" if r["quality_pct"] is not None else "—"
        lines.append(
            f"| **{r['engine']}** `{r['version']}` | {r['gpu']} | `{r['model']}` `{r['quant']}` "
            f"| `{r['profile']}` | {b} | {q} | {r['hard_prose_tps'] or '—'} | {r['fresh_code_tps'] or '—'} "
            f"| {r['warm_ttft_ms'] or '—'} | {r['peak_vram_mib'] or '—'} | {r['tps_per_watt'] or '—'} | `{r['sha256']}` |"
        )
    return "\n".join(lines) + "\n"


def render_leaderboard_html(receipts: List[tuple[str, Dict[str, Any]]]) -> str:
    rows = [_extract_row(r, src) for src, r in receipts]
    rows.sort(key=lambda x: (not x["conforming"], -(x["hard_prose_tps"] or 0.0)))
    data_json = json.dumps(rows, ensure_ascii=False)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>truetok — Verifiable Inference & Kernel Leaderboard</title>
<style>
  body {{ font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background:#0b0f17; color:#e6edf3; margin:0; padding:24px; }}
  h1 {{ margin:0 0 6px; font-size:24px; }}
  p.sub {{ color:#8b949e; margin:0 0 18px; }}
  .bar {{ display:flex; gap:10px; flex-wrap:wrap; margin-bottom:14px; }}
  input, select {{ background:#161b22; color:#e6edf3; border:1px solid #30363d; border-radius:6px; padding:6px 10px; }}
  table {{ width:100%; border-collapse:collapse; font-size:13px; }}
  th, td {{ border-bottom:1px solid #21262d; padding:8px 10px; text-align:left; }}
  th {{ color:#8b949e; font-weight:600; background:#161b22; position:sticky; top:0; }}
  .num {{ text-align:right; font-variant-numeric:tabular-nums; }}
  .badge {{ display:inline-block; padding:2px 6px; border-radius:4px; font-size:11px; margin-right:4px; background:#1f6feb33; color:#58a6ff; }}
  .badge.bad {{ background:#f8514933; color:#ff7b72; }}
  .badge.ok {{ background:#23863633; color:#3fb950; }}
</style>
</head>
<body>
<h1>truetok Leaderboard</h1>
<p class="sub">Verifiable local LLM inference &amp; kernel receipts — cold vs warm separated, TTFT vs TTFA separated, quality &amp; 0-DIFF gated.</p>
<div class="bar">
  <input id="q" placeholder="Filter engine, GPU, model, quant..."/>
  <label><input type="checkbox" id="onlyConf" checked/> Conforming only</label>
</div>
<table>
  <thead>
    <tr>
      <th>Engine</th><th>GPU</th><th>Model / Quant</th><th>Badges</th>
      <th class="num">Quality</th><th class="num">Prose tok/s</th><th class="num">Code tok/s</th>
      <th class="num">Warm TTFT ms</th><th class="num">Peak VRAM MiB</th><th class="num">tok/s/W</th><th>Receipt</th>
    </tr>
  </thead>
  <tbody id="tb"></tbody>
</table>
<script>
const ROWS = {data_json};
function esc(s) {{ return String(s ?? "—").replace(/[&<>]/g, c => ({{"&":"&amp;","<":"&lt;",">":"&gt;"}}[c])); }}
function render() {{
  const q = document.getElementById("q").value.trim().toLowerCase();
  const oc = document.getElementById("onlyConf").checked;
  const tb = document.getElementById("tb");
  tb.innerHTML = ROWS.filter(r => {{
    if (oc && !r.conforming) return false;
    if (!q) return true;
    return (r.engine+" "+r.gpu+" "+r.model+" "+r.quant+" "+r.profile).toLowerCase().includes(q);
  }}).map(r => {{
    const badges = (r.badges || []).map(b => {{
      const cls = (b === "LOSSY-SPEC" || b === "CACHE-TAINTED" || b === "QUALITY-WARN") ? "badge bad" : "badge ok";
      return `<span class="${{cls}}">${{esc(b)}}</span>`;
    }}).join("");
    return `<tr>
      <td><b>${{esc(r.engine)}}</b> <code>${{esc(r.version)}}</code></td>
      <td>${{esc(r.gpu)}}</td>
      <td><code>${{esc(r.model)}}</code> <code>${{esc(r.quant)}}</code></td>
      <td>${{badges || "—"}}</td>
      <td class="num">${{r.quality_pct != null ? r.quality_pct.toFixed(1)+"%" : "—"}}</td>
      <td class="num">${{r.hard_prose_tps ?? "—"}}</td>
      <td class="num">${{r.fresh_code_tps ?? "—"}}</td>
      <td class="num">${{r.warm_ttft_ms ?? "—"}}</td>
      <td class="num">${{r.peak_vram_mib || "—"}}</td>
      <td class="num">${{r.tps_per_watt ?? "—"}}</td>
      <td><code>${{esc(r.sha256)}}</code></td>
    </tr>`;
  }}).join("");
}}
document.getElementById("q").addEventListener("input", render);
document.getElementById("onlyConf").addEventListener("change", render);
render();
</script>
</body>
</html>
"""
