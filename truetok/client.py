"""Zero-dependency OpenAI HTTP/SSE streaming client with honest TTFR / TTFT / TTFA / ITL metrics."""
from __future__ import annotations

import hashlib
import http.client
import json
import ssl
import time
import urllib.parse
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


def percentile(values: List[float], p: float) -> float:
    if not values:
        return 0.0
    xs = sorted(values)
    k = (len(xs) - 1) * (p / 100.0)
    f = int(k)
    c = min(f + 1, len(xs) - 1)
    if f == c:
        return xs[f]
    return xs[f] + (xs[c] - xs[f]) * (k - f)


def detect_text_loop(text: str, min_period: int = 24, max_period: int = 320, min_repeats: int = 4) -> bool:
    """Detect degenerate verbatim repeating suffix loops in generated text."""
    n = len(text)
    if n < min_period * min_repeats:
        return False
    tail = text[-min(n, max_period * (min_repeats + 1)):]
    tn = len(tail)
    last = tail[-1]
    max_p = min(max_period, tn // min_repeats)
    for p in range(min_period, max_p + 1):
        if tail[-1 - p] != last or tail[-1 - 2 * p] != last:
            continue
        block = tail[tn - p:]
        if not block.strip():
            continue
        ok = True
        for r in range(2, min_repeats + 1):
            if tail[tn - r * p : tn - (r - 1) * p] != block:
                ok = False
                break
        if ok:
            return True
    return False


@dataclass
class StreamResult:
    content: str = ""
    reasoning: str = ""
    full_text: str = ""
    tool_calls: List[Dict[str, Any]] = field(default_factory=list)
    native_tool_calls: bool = False
    output_sha256: str = ""
    finish_reason: str = ""
    prompt_tokens: int = 0
    completion_tokens: int = 0
    cached_tokens: int = 0
    usage_reported: bool = False
    chunk_count: int = 0
    ttfr_ms: float = 0.0        # Time to first SSE data chunk (even empty role frame)
    ttft_ms: float = 0.0        # Time to first non-empty token (reasoning OR content)
    ttfa_ms: Optional[float] = None  # Time to first non-empty answer token (content)
    total_ms: float = 0.0
    decode_tps: float = 0.0
    prefill_tps: float = 0.0
    itl_p50_ms: float = 0.0
    itl_p95_ms: float = 0.0
    itl_p99_ms: float = 0.0
    itl_ms: List[float] = field(default_factory=list)
    loop_detected: bool = False
    empty_answer: bool = False
    error: Optional[str] = None


class OpenAIClient:
    """Stdlib-only OpenAI-compatible HTTP/SSE client."""

    def __init__(
        self,
        base_url: str,
        model: str,
        api_key: str = "",
        timeout_s: float = 300.0,
        extra_body: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        parsed = urllib.parse.urlparse(self.base_url)
        if parsed.scheme not in ("http", "https"):
            raise ValueError(f"Unsupported URL scheme: {self.base_url}")
        self.scheme = parsed.scheme
        self.host = parsed.hostname or "127.0.0.1"
        self.port = parsed.port or (443 if self.scheme == "https" else 80)
        self.base_path = parsed.path.rstrip("/")
        self.model = model
        self.api_key = api_key
        self.timeout_s = timeout_s
        self.extra_body = dict(extra_body or {})

    def _connect(self) -> http.client.HTTPConnection:
        if self.scheme == "https":
            ctx = ssl.create_default_context()
            return http.client.HTTPSConnection(self.host, self.port, timeout=self.timeout_s, context=ctx)
        return http.client.HTTPConnection(self.host, self.port, timeout=self.timeout_s)

    def _endpoint(self, suffix: str) -> str:
        if self.base_path.endswith("/v1"):
            return f"{self.base_path}{suffix}"
        return f"{self.base_path}/v1{suffix}"

    def _headers(self) -> Dict[str, str]:
        h = {"Content-Type": "application/json", "Accept": "text/event-stream"}
        if self.api_key:
            h["Authorization"] = f"Bearer {self.api_key}"
        return h

    def probe_models(self) -> List[str]:
        conn = self._connect()
        try:
            conn.request("GET", self._endpoint("/models"), headers=self._headers())
            resp = conn.getresponse()
            raw = resp.read()
            if resp.status >= 400:
                return []
            data = json.loads(raw.decode("utf-8"))
            return [str(m.get("id", "")) for m in data.get("data", []) if isinstance(m, dict)]
        except Exception:
            return []
        finally:
            conn.close()

    def chat_stream(
        self,
        messages: List[Dict[str, Any]],
        max_tokens: int = 256,
        temperature: float = 0.0,
        top_p: float = 1.0,
        top_k: Optional[int] = None,
        seed: Optional[int] = 42,
        tools: Optional[List[Dict[str, Any]]] = None,
        tool_choice: Optional[Any] = None,
        extra: Optional[Dict[str, Any]] = None,
    ) -> StreamResult:
        body: Dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "max_tokens": int(max_tokens),
            "temperature": float(temperature),
            "top_p": float(top_p),
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        if top_k is not None:
            body["top_k"] = int(top_k)
        if seed is not None:
            body["seed"] = int(seed)
        if tools:
            body["tools"] = tools
            if tool_choice is not None:
                body["tool_choice"] = tool_choice
        body.update(self.extra_body)
        if extra:
            body.update(extra)

        payload = json.dumps(body).encode("utf-8")
        res = StreamResult()
        conn = self._connect()
        t_start = time.perf_counter()
        t_first_chunk: Optional[float] = None
        t_first_tok: Optional[float] = None
        t_first_ans: Optional[float] = None
        t_prev_tok: Optional[float] = None
        content_parts: List[str] = []
        reason_parts: List[str] = []
        tc_acc: Dict[int, Dict[str, Any]] = {}
        in_inline_think = False

        try:
            conn.request("POST", self._endpoint("/chat/completions"), body=payload, headers=self._headers())
            resp = conn.getresponse()
            if resp.status >= 400:
                err_txt = resp.read().decode("utf-8", errors="replace")[:400]
                res.error = f"HTTP {resp.status}: {err_txt}"
                res.total_ms = (time.perf_counter() - t_start) * 1000.0
                return res

            while True:
                raw_line = resp.readline()
                if not raw_line:
                    break
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line or line.startswith(":"):
                    continue
                if not line.startswith("data:"):
                    continue
                data_s = line[5:].strip()
                if data_s == "[DONE]":
                    break
                now = time.perf_counter()
                if t_first_chunk is None:
                    t_first_chunk = now
                try:
                    obj = json.loads(data_s)
                except json.JSONDecodeError:
                    continue

                usage = obj.get("usage")
                if isinstance(usage, dict):
                    pt = usage.get("prompt_tokens")
                    ct = usage.get("completion_tokens")
                    if isinstance(pt, int):
                        res.prompt_tokens = pt
                    if isinstance(ct, int):
                        res.completion_tokens = ct
                        res.usage_reported = True
                    ptd = usage.get("prompt_tokens_details")
                    if isinstance(ptd, dict) and isinstance(ptd.get("cached_tokens"), int):
                        res.cached_tokens = ptd["cached_tokens"]

                choices = obj.get("choices") or []
                if not choices:
                    continue
                ch0 = choices[0]
                fr = ch0.get("finish_reason")
                if fr:
                    res.finish_reason = str(fr)
                delta = ch0.get("delta") or {}
                r_txt = delta.get("reasoning_content") or delta.get("reasoning") or ""
                c_txt = delta.get("content") or ""
                tc_deltas = delta.get("tool_calls") or []

                # Handle inline <think>...</think> emitted inside `content` by some engines
                if c_txt and "<think>" in c_txt:
                    in_inline_think = True
                has_non_empty = bool(r_txt or c_txt or tc_deltas)
                if has_non_empty:
                    res.chunk_count += 1
                    if t_first_tok is None:
                        t_first_tok = now
                    elif t_prev_tok is not None:
                        res.itl_ms.append((now - t_prev_tok) * 1000.0)
                    t_prev_tok = now

                if tc_deltas and isinstance(tc_deltas, list):
                    if t_first_ans is None:
                        t_first_ans = now
                    for tcd in tc_deltas:
                        if not isinstance(tcd, dict):
                            continue
                        idx = int(tcd.get("index", 0))
                        slot = tc_acc.setdefault(idx, {
                            "id": f"call_{idx}",
                            "type": "function",
                            "function": {"name": "", "arguments": ""},
                        })
                        if tcd.get("id"):
                            slot["id"] = str(tcd["id"])
                        fn = tcd.get("function") or {}
                        if isinstance(fn, dict):
                            if fn.get("name"):
                                slot["function"]["name"] += str(fn["name"])
                            if fn.get("arguments"):
                                slot["function"]["arguments"] += str(fn["arguments"])

                if r_txt:
                    reason_parts.append(r_txt)
                if c_txt:
                    content_parts.append(c_txt)
                    if in_inline_think:
                        if "</think>" in c_txt:
                            in_inline_think = False
                            after = c_txt.split("</think>", 1)[1]
                            if after.strip() and t_first_ans is None:
                                t_first_ans = now
                    else:
                        if c_txt.strip() and t_first_ans is None:
                            t_first_ans = now
        except Exception as e:
            res.error = f"{type(e).__name__}: {e}"
        finally:
            conn.close()

        t_end = time.perf_counter()
        res.total_ms = (t_end - t_start) * 1000.0
        res.ttfr_ms = ((t_first_chunk - t_start) * 1000.0) if t_first_chunk is not None else res.total_ms
        res.ttft_ms = ((t_first_tok - t_start) * 1000.0) if t_first_tok is not None else res.total_ms
        res.ttfa_ms = ((t_first_ans - t_start) * 1000.0) if t_first_ans is not None else None

        raw_content = "".join(content_parts)
        raw_reason = "".join(reason_parts)
        # Split inline <think>...</think> if server packed thinking into content
        if not raw_reason and "<think>" in raw_content:
            if "</think>" in raw_content:
                pre, post = raw_content.split("</think>", 1)
                raw_reason = pre.replace("<think>", "", 1)
                raw_content = post.lstrip("\n")
            else:
                raw_reason = raw_content.replace("<think>", "", 1)
                raw_content = ""

        res.reasoning = raw_reason
        res.content = raw_content
        if tc_acc:
            res.tool_calls = [tc_acc[i] for i in sorted(tc_acc.keys())]
            res.native_tool_calls = True
        tc_sig = json.dumps(res.tool_calls, sort_keys=True) if res.tool_calls else ""
        res.full_text = (f"<think>{raw_reason}</think>{raw_content}" if raw_reason else raw_content) + tc_sig
        res.output_sha256 = hashlib.sha256(res.full_text.encode("utf-8")).hexdigest()
        res.loop_detected = detect_text_loop(res.reasoning) or detect_text_loop(res.content)
        res.empty_answer = (len(res.content.strip()) == 0 and not res.tool_calls)

        # Honest token throughput: never divide by TTFR, always prefer server usage completion_tokens.
        eff_toks = res.completion_tokens if res.usage_reported and res.completion_tokens > 0 else res.chunk_count
        if not res.usage_reported:
            res.completion_tokens = res.chunk_count
        if t_first_tok is not None and eff_toks > 1:
            gen_s = t_end - t_first_tok
            # Guard against buffered SSE flushes (e.g. tool_calls emitted in 1-2 chunks in <20ms)
            # where (eff_toks - 1) / gen_s would exceed physical HBM bandwidth.
            if res.chunk_count >= 3 and gen_s >= 0.02:
                res.decode_tps = (eff_toks - 1) / gen_s
            elif res.total_ms > 0:
                res.decode_tps = eff_toks / (res.total_ms / 1000.0)
        elif eff_toks == 1 and res.total_ms > 0:
            res.decode_tps = 1000.0 / res.total_ms

        if res.prompt_tokens > 0 and res.ttft_ms > 0:
            # Exclude cached tokens from effective cold prefill throughput when reported
            eff_prompt = max(0, res.prompt_tokens - res.cached_tokens)
            res.prefill_tps = (eff_prompt * 1000.0) / res.ttft_ms if eff_prompt > 0 else 0.0

        res.itl_p50_ms = percentile(res.itl_ms, 50.0)
        res.itl_p95_ms = percentile(res.itl_ms, 95.0)
        res.itl_p99_ms = percentile(res.itl_ms, 99.0)
        return res
