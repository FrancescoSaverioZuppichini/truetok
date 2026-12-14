# `truetok` — Honest, Verifiable Local LLM Inference & Kernel Benchmark

**Zero dependencies (Python 3.10+ stdlib only). Model-agnostic. Engine-agnostic.**

`truetok` benchmarks **any** local LLM inference engine or kernel (`qwen4_fast`, `Strata`, `llama.cpp`, `Basalt`, `tqLLM`, `QEngine`, `vLLM`, `SGLang`, `oMLX`, `MLX`, `Ollama`, `LiteRT-LM`, etc.) over standard OpenAI `/v1/chat/completions` SSE streaming and emits a SHA-256-sealed `receipt.json`.

---

## Why `truetok` Exists (Anti-Gaming Rules)

Most local LLM benchmarks on X/Reddit collapse into noisy screenshots because of hidden confounders. `truetok` enforces 8 non-negotiable rules by construction:

1. **Cold vs. Warm Prefix Cache Separated:** Cold tracks (`Track 1`, `Track 2 cold`) inject deterministic per-run nonces and audit `usage.prompt_tokens_details.cached_tokens`. Any unexpected reuse tags the receipt `CACHE-TAINTED`. Warm prefix-cache next-turn TTFT is measured in its own explicitly labeled arm (`Track 2 warm_next_turn` and `Track 3A`).
2. **Honest Latency Accounting (`TTFR` vs. `TTFT` vs. `TTFA`):** Separates time-to-first-SSE-chunk (`ttfr_ms`), time-to-first-non-empty-token (`ttft_ms`, ignoring empty role frames), and time-to-first-**answer**-token (`ttfa_ms`, after `</think>` / reasoning blocks).
3. **Real Token Counts, Never Chunk Counts:** Requests `stream_options: {"include_usage": true}` and warns if a server omits `usage.completion_tokens`.
4. **4 Orthogonal Decode Regimes:** Never collapses decode into one cherry-picked peak. Splits solo decode into `hard_prose` (pure trunk/MoE/lm_head), `fresh_code` (neural drafter), `structured_json`, and `file_edit` (suffix/prompt-lookup drafter) — at **both** `temp=0` and sampled `temp>0`.
5. **Mandatory Integrity & Quality Gate (`Track 0`):**
   - **0A (`--nospec-url`):** Spec-on vs. spec-off SHA-256 parity (`0-DIFF` vs. `LOSSY-SPEC`).
   - **0B:** 24 deterministic tasks (unit-tested Python code in an isolated subprocess, exact math, strict raw JSON) + automatic **repeating-loop** and **empty-answer** (`thinking_cap_exhausted`) counters.
6. **Natural Language Haystacks (Not Random Token Noise):** Long-context needles (`4K`..`1M`) use deterministic systems-engineering prose so speculative drafters see realistic entropy.
7. **Continuous 10 Hz Hardware Telemetry:** Logs `loaded_vram_mib`, `peak_vram_mib`, `peak_ram_used_mib`, `swap_delta_mib`, `mean_power_w`, `peak_power_w`, and `tok/s/W`.
8. **Strict Track Separation & SHA-256 Seals:** Every receipt locks `dataset_sha256`, `receipt_sha256`, exact engine commit/tag, launch command, quant format, and `profile: default | custom`.

---

## Quickstart

```bash
git clone https://github.com/chenwainuo/truetok.git
cd truetok
pip install -e .   # zero external dependencies (or run directly via `python3 -m truetok`)
```

### 1. Run Official Frontier Suites (`truetok eval`, Quality × Solo Speed × Multi-Thread)
```bash
truetok eval \
  --url http://127.0.0.1:8080/v1 \
  --model qwen4-35b-a3b \
  --engine qwen4_fast \
  --engine-version main \
  --quant NVFP4-MXFP6 \
  --kv-dtype fp8 \
  --drafter dflash2 \
  --tier core \
  --contexts 32768,131072 \
  --concurrencies 1,4,8 \
  --out receipts/rtx5090_qwen4_fast.json
```

`truetok eval --tier core` (~20–30 min, ~150 real tasks) runs **5 official real-world suites + multi-thread concurrency**, measuring speed, TTFT/TTFA, warm next-turn latency, VRAM, and Watts *while running the real tasks*:
1. **Agentic Coding + Tools (`Thinking ON`):** 10 sandboxed multi-file repo bug fixes (`list_files`, `read_file`, `search_files`, `patch_file`, `write_file`, `run_tests`) graded on hidden tests.
2. **EvalPlus HumanEval+ (`Thinking ON`):** Pinned stratified slice (`30` core / `164` full) from `evalplus/humanevalplus`.
3. **BFCL v3 (`gorilla-llm/Berkeley-Function-Calling-Leaderboard`):** `60` core / `300` full (`simple`, `multiple`, `parallel`) AST-graded tool calling.
4. **NVIDIA RULER-style Long Context (`32K` + `128K`):** Multi-key NIAH + 4-hop variable tracking + separate labeled warm next-turn TTFT.
5. **MATH-500 + GPQA Diamond (`Thinking ON`):** `40` core / `698` full exact-graded reasoning.
6. **Multi-Thread Serving Score (`C=1, 4, 8`):** Explicitly separated aggregate `tok/s`, scaling factor, `TTFT p95`, and `ITL p95/p99`.

Optional: pass `--nospec-url http://127.0.0.1:8081/v1` to verify `0-DIFF` speculative parity, or use `truetok run` for the fast offline smoke harness.

### 2. Compare two engines (Kernel Noise-Filter Diff)
```bash
truetok compare receipts/baseline.json receipts/candidate.json
```

### 3. Verify receipts & build a static leaderboard
```bash
truetok verify receipts/
truetok leaderboard receipts/ --md LEADERBOARD.md --html leaderboard.html
```

---

## Kernel Noise-Filter Matrix (`truetok compare`)

| Which Cell Moved | Root Cause |
|---|---|
| `hard_prose` jumps (`>=8%`) + `0-DIFF` + `QUALITY-PASS` | Genuine trunk / MoE / attention / `lm_head` kernel win |
| `fresh_code` jumps while `hard_prose` stays flat | Neural drafter / speculative-verify win |
| `file_edit` jumps while prose/code stay flat | Suffix / prompt-lookup / SAM drafter win |
| `Track 2 warm_next_turn` drops sharply | Prefix cache / GDN state snapshot / delta IPC win |
| `LOSSY-SPEC` or `QUALITY-WARN` or `CACHE-TAINTED` | Non-lossless shortcut, broken quant, or cache-leaked run |

See [PROTOCOL.md](PROTOCOL.md) for exact formulas and submission rules.
