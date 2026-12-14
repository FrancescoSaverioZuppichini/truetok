# truetok Leaderboard (Quality × Solo Speed × Multi-Thread Serving)

| Engine | GPU | Model / Quant | Badges | Quality % | Agentic % | HE+ % | BFCL % | RULER % | Math/GPQA % | Solo (`tok/s`) | Warm TTFT (ms) | Multi-Thread `C=4` (`tok/s`) | Peak VRAM (MiB) | `tok/s/W` | Receipt |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **tqLLM** `v3.2.0-mtp-fast` | NVIDIA GeForce RTX 3090 | `Qwen4-35B-A3B` `UD-IQ4_XS` | `QUALITY:85.0%` | 87.7% | 80.0% | 96.7% | 76.7% | 100.0% | 85.0% | 102077.93 | 431.47 | 277.32 (1.15×) | 23560.0 | 330.328 | `85cadd2cbaf7` |
| **qwen4_fast** `v0.4.1-a8e97bc` | NVIDIA GeForce RTX 3090 | `Qwen4-35B-A3B` `UD-IQ4_XS` | `QUALITY:82.5%` | 87.3% | 90.0% | 90.0% | 86.7% | 100.0% | 70.0% | 765.43 | 304.11 | 326.7 (1.14×) | 22214.0 | 2.316 | `1a7baf62193e` |
| **qwen4_fast** `v0.4.1-a8e97bc-nospec` | NVIDIA GeForce RTX 3090 | `Qwen4-35B-A3B` `UD-IQ4_XS` | `QUALITY:82.5%` | 87.3% | 90.0% | 90.0% | 86.7% | 100.0% | 70.0% | 684.06 | 339.55 | 180.06 (1.0×) | 22214.0 | 2.087 | `480bda32e9b6` |
| **llama.cpp** `1.1.1-dev` | NVIDIA GeForce RTX 3090 | `Qwen4-35B-A3B` `UD-IQ4_XS` | `QUALITY:83.1%` | 86.2% | 80.0% | 93.3% | 90.0% | 100.0% | 67.5% | 118.22 | 190.04 | 245.99 (2.16×) | 21660.0 | 0.39 | `0e957e3c4701` |
| **Strata** `v0.2.30-0.1.79` | NVIDIA GeForce RTX 3090 | `Qwen4-35B-A3B` `UD-IQ4_XS` | `QUALITY:81.5%` | 84.2% | 70.0% | 90.0% | 88.3% | 100.0% | 72.5% | 335.81 | 150.52 | 208.09 (1.07×) | 22424.0 | 1.041 | `570e82771f8a` |
| **tqLLM** `v3.2.0-mtp` | NVIDIA GeForce RTX 3090 | `Qwen4-35B-A3B` `UD-IQ4_XS` | `QUALITY:80.5%` | 82.7% | 80.0% | 93.3% | 70.0% | 100.0% | 70.0% | 105341.76 | 416.72 | 266.27 (1.15×) | 23474.0 | 343.133 | `4133258d86a1` |
