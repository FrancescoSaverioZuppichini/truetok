#!/usr/bin/env bash
# Example reproducible launch & benchmark recipe for any OpenAI-compatible engine.
# Usage:
#   MODEL_ID=qwen4-35b-a3b ENGINE=qwen4_fast QUANT=NVFP4-MXFP6 bash recipes/run_generic.sh http://127.0.0.1:8080/v1
set -euo pipefail

URL="${1:-http://127.0.0.1:8080/v1}"
MODEL_ID="${MODEL_ID:-qwen4-35b-a3b}"
ENGINE="${ENGINE:-custom-engine}"
ENGINE_VERSION="${ENGINE_VERSION:-dev}"
QUANT="${QUANT:-unknown}"
KV_DTYPE="${KV_DTYPE:-int8}"
DRAFTER="${DRAFTER:-none}"
CONTEXTS="${CONTEXTS:-4096,32768}"
CONCURRENCIES="${CONCURRENCIES:-1,4}"
OUT="${OUT:-receipts/${ENGINE}_${QUANT}.json}"

python3 -m truetok run \
  --url "$URL" \
  --model "$MODEL_ID" \
  --engine "$ENGINE" \
  --engine-version "$ENGINE_VERSION" \
  --quant "$QUANT" \
  --kv-dtype "$KV_DTYPE" \
  --drafter "$DRAFTER" \
  --contexts "$CONTEXTS" \
  --concurrencies "$CONCURRENCIES" \
  --out "$OUT"

python3 -m truetok verify "$OUT"
