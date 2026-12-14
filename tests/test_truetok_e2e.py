"""End-to-end unit tests for truetok against a real local OpenAI SSE mock server."""
from __future__ import annotations

import json
import re
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from truetok.cli import main as cli_main
from truetok.client import OpenAIClient, detect_text_loop
from truetok.receipt import verify_receipt

_NEEDLE_RE = re.compile(r"(TTK-\d{6}-[A-Z]\d{2})")


def _make_mock_server(*, divergent: bool = False, leak_cache: bool = False):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            pass

        def do_GET(self):
            if self.path.endswith("/models"):
                body = json.dumps({"data": [{"id": "mock-model"}]}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            self.send_response(404)
            self.end_headers()

        def do_POST(self):
            n = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(n).decode("utf-8"))
            msgs = body.get("messages") or []
            all_txt = "\n".join(str(m.get("content", "")) for m in msgs)
            last_txt = str(msgs[-1].get("content", "")) if msgs else ""

            # Produce realistic deterministic responses per task type
            reason = "Checking carefully."
            if "merge_intervals" in last_txt:
                ans = (
                    "```python\n"
                    "def merge_intervals(intervals):\n"
                    "    if not intervals:\n"
                    "        return []\n"
                    "    intervals = sorted(intervals)\n"
                    "    out = [list(intervals[0])]\n"
                    "    for s, e in intervals[1:]:\n"
                    "        if s <= out[-1][1]:\n"
                    "            out[-1][1] = max(out[-1][1], e)\n"
                    "        else:\n"
                    "            out.append([s, e])\n"
                    "    return out\n"
                    "```"
                )
            elif "longest_unique_substring" in last_txt:
                ans = (
                    "def longest_unique_substring(s):\n"
                    "    seen = {}\n"
                    "    lo = best = 0\n"
                    "    for i, c in enumerate(s):\n"
                    "        if c in seen and seen[c] >= lo:\n"
                    "            lo = seen[c] + 1\n"
                    "        seen[c] = i\n"
                    "        best = max(best, i - lo + 1)\n"
                    "    return best\n"
                )
            elif "37 * 48 - 19 * 23" in last_txt:
                ans = "37*48=1776, 19*23=437. FINAL: 1339"
            elif 'string "truetok"' in last_txt:
                ans = json.dumps({"service": "truetok", "ports": [8080, 8443], "tls": True, "retries": 3})
            elif _NEEDLE_RE.search(all_txt):
                m = _NEEDLE_RE.search(all_txt)
                ans = m.group(1)
            else:
                ans = "Deterministic mock output for truetok benchmark."
                if divergent:
                    ans += " [SPEC-DRIFT]"

            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()

            def emit(obj):
                self.wfile.write(f"data: {json.dumps(obj)}\n\n".encode("utf-8"))
                self.wfile.flush()

            # 1. Empty role frame first (verifies TTFR < TTFT!)
            emit({"choices": [{"delta": {"role": "assistant"}}]})
            time.sleep(0.005)
            # 2. Reasoning token (verifies TTFT < TTFA!)
            emit({"choices": [{"delta": {"reasoning_content": reason}}]})
            time.sleep(0.005)
            # 3. Stream answer in chunks
            step = max(1, len(ans) // 4)
            for i in range(0, len(ans), step):
                emit({"choices": [{"delta": {"content": ans[i : i + step]}}]})
                time.sleep(0.002)
            # 4. Usage frame
            ptoks = max(8, len(all_txt) // 4)
            ctoks = max(4, (len(reason) + len(ans)) // 4)
            usage = {
                "prompt_tokens": ptoks,
                "completion_tokens": ctoks,
                "total_tokens": ptoks + ctoks,
            }
            if leak_cache:
                usage["prompt_tokens_details"] = {"cached_tokens": 128}
            emit({"choices": [{"delta": {}, "finish_reason": "stop"}], "usage": usage})
            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()

    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv


class TestTrueTokE2E(unittest.TestCase):
    def test_ttfr_ttft_ttfa_and_loop_detector(self):
        srv = _make_mock_server()
        try:
            url = f"http://127.0.0.1:{srv.server_address[1]}/v1"
            cli = OpenAIClient(url, "mock-model")
            self.assertEqual(cli.probe_models(), ["mock-model"])
            res = cli.chat_stream([{"role": "user", "content": "hello"}], max_tokens=32)
            self.assertIsNone(res.error)
            self.assertTrue(res.usage_reported)
            self.assertGreater(res.ttft_ms, res.ttfr_ms)
            self.assertIsNotNone(res.ttfa_ms)
            self.assertGreater(res.ttfa_ms, res.ttft_ms)
            self.assertEqual(res.reasoning, "Checking carefully.")
            self.assertIn("Deterministic mock output", res.content)
        finally:
            srv.shutdown()
            srv.server_close()

        self.assertFalse(detect_text_loop("Normal systems explanation without cycles."))
        self.assertTrue(detect_text_loop("prefix text " + ("Wait, let me re-check that step. " * 5)))

    def test_full_cli_run_verify_compare_and_leaderboard(self):
        srv_ok = _make_mock_server(divergent=False, leak_cache=False)
        srv_bad = _make_mock_server(divergent=True, leak_cache=True)
        try:
            url_ok = f"http://127.0.0.1:{srv_ok.server_address[1]}/v1"
            url_bad = f"http://127.0.0.1:{srv_bad.server_address[1]}/v1"
            with tempfile.TemporaryDirectory() as td:
                td_p = Path(td)
                rec_a = td_p / "receipts" / "engine_a.json"
                rec_b = td_p / "receipts" / "engine_b.json"

                # Run conforming receipt A (0-DIFF parity against identical nospec endpoint)
                rc = cli_main([
                    "run", "--url", url_ok, "--nospec-url", url_ok, "--model", "mock-model",
                    "--engine", "engineA", "--engine-version", "v1.0", "--quant", "Q4_K_M",
                    "--tracks", "all", "--reps", "1", "--greedy-only",
                    "--quality-limit", "2", "--contexts", "512", "--concurrencies", "1,2",
                    "--out", str(rec_a),
                ])
                self.assertEqual(rc, 0)
                ok, errs = verify_receipt(rec_a)
                self.assertTrue(ok, errs)
                data_a = json.loads(rec_a.read_text(encoding="utf-8"))
                self.assertTrue(data_a["conformance"]["conforming"])
                self.assertIn("0-DIFF", data_a["conformance"]["badges"])
                self.assertIn("QUALITY-PASS", data_a["conformance"]["badges"])
                self.assertTrue(data_a["tracks"]["track2_longctx"]["tiers"][0]["cold"]["needle_pass"])
                self.assertTrue(data_a["tracks"]["track2_longctx"]["tiers"][0]["warm_next_turn"]["needle_pass"])
                self.assertEqual(data_a["tracks"]["track3_agent"]["turns_count"], 6)
                self.assertEqual(len(data_a["tracks"]["track3_concurrency"]["levels"]), 2)

                # Run nonconforming receipt B (divergent spec + leaked cold cache)
                rc_b = cli_main([
                    "run", "--url", url_bad, "--nospec-url", url_ok, "--model", "mock-model",
                    "--engine", "engineB", "--engine-version", "v2.0", "--quant", "Q4_K_M",
                    "--tracks", "parity,solo,longctx", "--reps", "1", "--greedy-only",
                    "--contexts", "512", "--out", str(rec_b),
                ])
                self.assertEqual(rc_b, 0)
                data_b = json.loads(rec_b.read_text(encoding="utf-8"))
                self.assertFalse(data_b["conformance"]["conforming"])
                self.assertIn("LOSSY-SPEC", data_b["conformance"]["badges"])
                self.assertIn("CACHE-TAINTED", data_b["conformance"]["badges"])

                # Compare A vs B
                cmp_md = td_p / "compare.md"
                self.assertEqual(cli_main(["compare", str(rec_a), str(rec_b), "--out", str(cmp_md)]), 0)
                cmp_txt = cmp_md.read_text(encoding="utf-8")
                self.assertIn("LOSSY-SPEC", cmp_txt)
                self.assertIn("CACHE-TAINTED", cmp_txt)

                # Leaderboard Markdown + HTML
                lb_md = td_p / "LB.md"
                lb_html = td_p / "lb.html"
                self.assertEqual(
                    cli_main(["leaderboard", str(td_p / "receipts"), "--md", str(lb_md), "--html", str(lb_html)]),
                    0,
                )
                self.assertIn("engineA", lb_md.read_text(encoding="utf-8"))
                self.assertIn("truetok Leaderboard", lb_html.read_text(encoding="utf-8"))

                # Tamper detection: mutating one byte breaks `truetok verify`
                data_a["engine"]["version"] = "TAMPERED"
                rec_a.write_text(json.dumps(data_a), encoding="utf-8")
                ok_t, errs_t = verify_receipt(rec_a)
                self.assertFalse(ok_t)
                self.assertTrue(any("SHA-256 mismatch" in e for e in errs_t))
        finally:
            srv_ok.shutdown()
            srv_ok.server_close()
            srv_bad.shutdown()
            srv_bad.server_close()


if __name__ == "__main__":
    unittest.main()
