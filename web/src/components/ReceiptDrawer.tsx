import React, { useState } from "react";
import type { ReceiptRow } from "../types";

interface Props {
  row: ReceiptRow | null;
  onClose: () => void;
}

/** Deterministic programmatic cryptographic fingerprint derived from the real 64-hex SHA-256 digest. */
const ShaFingerprint: React.FC<{ sha: string }> = ({ sha }) => {
  const hex = (sha || "0".repeat(64)).padEnd(64, "0").slice(0, 64);
  const rays: React.ReactNode[] = [];
  for (let i = 0; i < 64; i++) {
    const nib = parseInt(hex[i], 16) || 0;
    const angle = (i / 64) * Math.PI * 2 - Math.PI / 2;
    const r0 = 14 + (nib % 4) * 2.5;
    const r1 = 23 + (nib / 15) * 16;
    const x1 = 58 + Math.cos(angle) * r0;
    const y1 = 58 + Math.sin(angle) * r0;
    const x2 = 58 + Math.cos(angle) * r1;
    const y2 = 58 + Math.sin(angle) * r1;
    rays.push(
      <line
        key={i}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={i % 8 === 0 ? "#ff4f19" : "#181a1b"}
        strokeWidth={i % 8 === 0 ? 1.5 : 0.9}
        strokeOpacity={0.85}
      />
    );
  }
  return (
    <svg viewBox="0 0 116 116" style={{ width: 116, height: 116 }}>
      <circle cx="58" cy="58" r="11" fill="rgba(250,250,247,0.82)" stroke="#181a1b" strokeWidth="1" />
      <circle cx="58" cy="58" r="3.2" fill="#ff4f19" />
      {rays}
    </svg>
  );
};

export const ReceiptDrawer: React.FC<Props> = ({ row, onClose }) => {
  const [copied, setCopied] = useState(false);
  if (!row) return null;

  const groups = (row.receiptSha256 || "0".repeat(64)).match(/.{1,8}/g) ?? [];
  const copyJson = () => {
    navigator.clipboard?.writeText(JSON.stringify(row.raw, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const p = (v: number | null) => (v !== null ? `${v.toFixed(1)}%` : "—");

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div className="panel-title">
            <span className="sec-num">CERT</span> Calibration Receipt Inspector
          </div>
          <button className="btn" onClick={onClose}>CLOSE [ESC]</button>
        </div>

        <div className="cert-top">
          <div className="seal-box" title="Nano Banana brushed-aluminum medallion + programmatic SHA-256 fingerprint">
            <img src="/assets/metrology-seal.jpg" alt="Calibration medallion" />
            <div className="seal-overlay">
              <ShaFingerprint sha={row.receiptSha256} />
            </div>
          </div>
          <div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 21, fontWeight: 700 }}>
              {row.engine} <span className="sub-code">{row.engineVersion}</span>
            </div>
            <div className="sub-code" style={{ marginTop: 4 }}>
              {row.gpu} · {row.model} · {row.quant} · KV:{row.kvDtype} · drafter:{row.drafter}
            </div>
            <div style={{ marginTop: 8 }}>
              <span className={`badge ${row.conforming ? "ok" : "bad"}`}>
                {row.conforming ? "CONFORMING" : "NONCONFORMING"}
              </span>
              {row.badges.map((b) => (
                <span
                  key={b}
                  className={`badge ${b === "LOSSY-SPEC" || b === "CACHE-TAINTED" || b === "QUALITY-WARN" ? "bad" : "ok"}`}
                >
                  {b}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="cal-label">SHA-256 Receipt Digest (8 × 8 Segmented Proof)</div>
        <div className="sha-grid">
          {groups.map((grp, i) => (
            <span key={i}>{grp}</span>
          ))}
        </div>

        <div className="cal-label" style={{ marginBottom: 6 }}>Per-Suite Official Benchmark Scores</div>
        <div className="kv-grid">
          <div className="kv-card"><div className="k">Composite Quality</div><div className="v">{p(row.qualityPct)}</div></div>
          <div className="kv-card"><div className="k">Agentic SWE (Tools)</div><div className="v">{p(row.agenticPct)} {row.agenticWallS ? `(${row.agenticWallS}s)` : ""}</div></div>
          <div className="kv-card"><div className="k">EvalPlus HumanEval+</div><div className="v">{p(row.humanevalPct)}</div></div>
          <div className="kv-card"><div className="k">BFCL v3 Tool Calling</div><div className="v">{p(row.bfclPct)}</div></div>
          <div className="kv-card"><div className="k">NVIDIA RULER Long-Ctx</div><div className="v">{p(row.rulerPct)}</div></div>
          <div className="kv-card"><div className="k">MATH-500 / GPQA</div><div className="v">{p(row.math500Pct)} / {p(row.gpqaPct)}</div></div>
          <div className="kv-card"><div className="k">Loops / Empty Answers</div><div className="v">{row.loopCount} / {row.emptyAnswerCount}</div></div>
          <div className="kv-card"><div className="k">Mean Power / Swap Δ</div><div className="v">{row.meanPowerW ? `${row.meanPowerW} W` : "—"} · {row.swapDeltaMib} MiB</div></div>
        </div>

        {row.warnings.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div className="cal-label" style={{ marginBottom: 6 }}>Conformance Warnings</div>
            {row.warnings.map((w, i) => (
              <div key={i} className="badge warn" style={{ display: "block", marginBottom: 4, whiteSpace: "normal" }}>
                {w}
              </div>
            ))}
          </div>
        )}

        <div className="cal-label" style={{ marginBottom: 6 }}>Reproducible Launch Command</div>
        <div className="cmd-box">{row.launchCmd || "(not recorded in receipt)"}</div>

        <div className="cal-label" style={{ marginTop: 14, marginBottom: 6 }}>Independent Verification</div>
        <div className="cmd-box">{`truetok verify ${row.sourceFile}`}</div>

        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button className="btn primary" onClick={copyJson}>
            {copied ? "COPIED RECEIPT JSON ✓" : "COPY RAW RECEIPT JSON"}
          </button>
          {row.engineRepo && (
            <a className="btn" href={row.engineRepo} target="_blank" rel="noreferrer">
              ENGINE REPO ↗
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
