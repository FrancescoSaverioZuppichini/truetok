import React from "react";
import type { ReceiptRow } from "../types";

interface Props {
  row: ReceiptRow | null;
}

export const MultiThreadScales: React.FC<Props> = ({ row }) => {
  if (!row) {
    return (
      <div className="panel">
        <div className="panel-head">
          <div className="panel-title">
            <span className="sec-num">02</span> Multi-Thread Precision Scales
          </div>
        </div>
        <div className="panel-body" style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--ink-muted)" }}>
          Select any receipt row to inspect Solo, C=4, and C=8 scaling against ideal linear throughput.
        </div>
      </div>
    );
  }

  const c1 = row.c1AggTps ?? row.soloTps ?? 0;
  const c4 = row.c4AggTps ?? 0;
  const c8 = row.c8AggTps ?? 0;
  const maxRef = Math.max(c1 * 4, c4, c8, 1);

  const scales = [
    { label: "SOLO (C=1)", val: c1, ideal: c1, mult: c1 > 0 ? "1.00×" : "—" },
    { label: "CONCURRENT (C=4)", val: c4, ideal: c1 * 4, mult: row.c4ScalingX ? `${row.c4ScalingX}×` : "—" },
    { label: "CONCURRENT (C=8)", val: c8, ideal: c1 * 8, mult: row.c8ScalingX ? `${row.c8ScalingX}×` : "—" },
  ];

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="panel-title">
          <span className="sec-num">02</span> Multi-Thread Precision Scales
        </div>
        <span className="sub-code">{row.engine} · {row.quant}</span>
      </div>
      <div className="panel-body">
        {scales.map((s) => {
          const pct = Math.min(100, (s.val / maxRef) * 100);
          const idealPct = Math.min(100, (s.ideal / maxRef) * 100);
          return (
            <div className="scale-row" key={s.label}>
              <div className="scale-head">
                <span>{s.label}</span>
                <span>
                  <strong>{s.val > 0 ? `${s.val.toFixed(1)} tok/s` : "—"}</strong>{" "}
                  <span style={{ color: "var(--ink-muted)" }}>({s.mult})</span>
                </span>
              </div>
              <div className="scale-track">
                {s.ideal > 0 && <div className="scale-ideal" style={{ width: `${idealPct}%` }} />}
                {s.val > 0 && <div className="scale-fill" style={{ width: `${pct}%` }} />}
                {s.val > 0 && <div className="scale-index" style={{ left: `calc(${pct}% - 1.5px)` }} />}
              </div>
            </div>
          );
        })}

        <div className="kv-grid" style={{ marginTop: 14, marginBottom: 0 }}>
          <div className="kv-card">
            <div className="k">Warm Next-Turn TTFT</div>
            <div className="v">{row.warmTtftMs !== null ? `${row.warmTtftMs.toFixed(1)} ms` : "—"}</div>
          </div>
          <div className="kv-card">
            <div className="k">Cold Prefill</div>
            <div className="v">{row.coldPrefillTps !== null ? `${row.coldPrefillTps.toFixed(0)} tok/s` : "—"}</div>
          </div>
          <div className="kv-card">
            <div className="k">Peak VRAM / Limit</div>
            <div className="v">
              {row.peakVramMib > 0 ? `${(row.peakVramMib / 1024).toFixed(2)} GiB` : "—"}
            </div>
          </div>
          <div className="kv-card">
            <div className="k">Efficiency</div>
            <div className="v">
              {row.tpsPerWatt !== null ? `${row.tpsPerWatt.toFixed(2)} tok/s/W` : "—"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
