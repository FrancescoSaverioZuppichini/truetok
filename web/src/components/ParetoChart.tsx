import React, { useState } from "react";
import type { ReceiptRow } from "../types";

type XAxisMode = "soloTps" | "c4AggTps" | "warmTtftMs" | "tpsPerWatt";

interface Props {
  rows: ReceiptRow[];
  selectedId: string | null;
  onSelect: (row: ReceiptRow) => void;
}

const X_LABELS: Record<XAxisMode, { label: string; unit: string; lowerBetter?: boolean }> = {
  soloTps: { label: "Solo Decode", unit: "tok/s" },
  c4AggTps: { label: "Multi-Thread C=4", unit: "tok/s" },
  warmTtftMs: { label: "Warm Next-Turn TTFT", unit: "ms", lowerBetter: true },
  tpsPerWatt: { label: "Power Efficiency", unit: "tok/s/W" },
};

export const ParetoChart: React.FC<Props> = ({ rows, selectedId, onSelect }) => {
  const [xMode, setXMode] = useState<XAxisMode>("soloTps");
  const [hoverId, setHoverId] = useState<string | null>(null);

  const meta = X_LABELS[xMode];
  const pts = rows
    .map((r) => ({ row: r, x: r[xMode], y: r.qualityPct }))
    .filter((p): p is { row: ReceiptRow; x: number; y: number } => p.x !== null && p.y !== null && p.x > 0);

  const W = 760;
  const H = 310;
  const padL = 56;
  const padR = 24;
  const padT = 20;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const xMin = xs.length ? Math.max(0, Math.min(...xs) * 0.85) : 0;
  const xMax = xs.length ? Math.max(...xs) * 1.12 : 400;
  const yMin = ys.length ? Math.max(0, Math.floor((Math.min(...ys) - 8) / 5) * 5) : 0;
  const yMax = 100;

  const sx = (v: number) => {
    const t = (v - xMin) / Math.max(1e-6, xMax - xMin);
    return meta.lowerBetter ? padL + (1 - t) * plotW : padL + t * plotW;
  };
  const sy = (v: number) => padT + (1 - (v - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  // Compute Pareto frontier among conforming runs
  const conformingPts = pts.filter((p) => p.row.conforming);
  const sortedForFrontier = [...conformingPts].sort((a, b) =>
    meta.lowerBetter ? a.x - b.x : b.x - a.x
  );
  const frontier: typeof pts = [];
  let bestY = -Infinity;
  for (const p of sortedForFrontier) {
    if (p.y > bestY) {
      frontier.push(p);
      bestY = p.y;
    }
  }
  frontier.sort((a, b) => sx(a.x) - sx(b.x));

  const frontierPath = frontier
    .map((p, i) => {
      const px = sx(p.x);
      const py = sy(p.y);
      if (i === 0) return `M ${px} ${py}`;
      const prev = frontier[i - 1];
      return `L ${px} ${sy(prev.y)} L ${px} ${py}`;
    })
    .join(" ");

  const hovered = pts.find((p) => p.row.id === hoverId) ?? pts.find((p) => p.row.id === selectedId) ?? null;

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="panel-title">
          <span className="sec-num">01</span> Quality × {meta.label} Pareto Frontier
        </div>
        <div className="cal-group">
          {(Object.keys(X_LABELS) as XAxisMode[]).map((m) => (
            <button
              key={m}
              className={`btn ${xMode === m ? "active" : ""}`}
              onClick={() => setXMode(m)}
            >
              {X_LABELS[m].label}
            </button>
          ))}
        </div>
      </div>
      <div className="panel-body">
        {pts.length === 0 ? (
          <div style={{ padding: "54px 16px", textAlign: "center", fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--ink-muted)" }}>
            No receipts with both Quality % and {meta.label} in current cohort.
          </div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
            <defs>
              <pattern id="mmGrid" width="16" height="16" patternUnits="userSpaceOnUse">
                <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#e4e3dc" strokeWidth="0.7" />
              </pattern>
            </defs>
            <rect x={padL} y={padT} width={plotW} height={plotH} fill="url(#mmGrid)" stroke="#b9b7ae" strokeWidth="1" />

            {/* Major gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const yv = yMin + t * (yMax - yMin);
              const yp = sy(yv);
              const xv = meta.lowerBetter ? xMax - t * (xMax - xMin) : xMin + t * (xMax - xMin);
              const xp = padL + t * plotW;
              return (
                <g key={t}>
                  <line x1={padL} y1={yp} x2={padL + plotW} y2={yp} stroke="#d4d3cc" strokeWidth="0.9" />
                  <text x={padL - 8} y={yp + 3.5} textAnchor="end" fontSize="10" fontFamily="IBM Plex Mono" fill="#5b6064">
                    {yv.toFixed(0)}%
                  </text>
                  <line x1={xp} y1={padT} x2={xp} y2={padT + plotH} stroke="#d4d3cc" strokeWidth="0.9" />
                  <text x={xp} y={padT + plotH + 16} textAnchor="middle" fontSize="10" fontFamily="IBM Plex Mono" fill="#5b6064">
                    {xv.toFixed(xMode === "tpsPerWatt" ? 2 : 0)}
                  </text>
                </g>
              );
            })}

            {/* Axis titles */}
            <text x={padL + plotW / 2} y={H - 6} textAnchor="middle" fontSize="10.5" fontFamily="IBM Plex Mono" fill="#181a1b">
              {meta.label.toUpperCase()} ({meta.unit}) {meta.lowerBetter ? "← BETTER (RIGHT)" : "→ BETTER"}
            </text>
            <text
              x={14}
              y={padT + plotH / 2}
              textAnchor="middle"
              fontSize="10.5"
              fontFamily="IBM Plex Mono"
              fill="#181a1b"
              transform={`rotate(-90 14 ${padT + plotH / 2})`}
            >
              COMPOSITE QUALITY (%) ↑
            </text>

            {/* Stepped calibration-orange Pareto frontier */}
            {frontierPath && (
              <path d={frontierPath} fill="none" stroke="#ff4f19" strokeWidth="2" strokeLinejoin="miter" />
            )}

            {/* Hover projection hairlines */}
            {hovered && (
              <g>
                <line x1={padL} y1={sy(hovered.y)} x2={sx(hovered.x)} y2={sy(hovered.y)} stroke="#ff4f19" strokeDasharray="3 3" strokeWidth="1" />
                <line x1={sx(hovered.x)} y1={sy(hovered.y)} x2={sx(hovered.x)} y2={padT + plotH} stroke="#ff4f19" strokeDasharray="3 3" strokeWidth="1" />
              </g>
            )}

            {/* Data points */}
            {pts.map((p) => {
              const cx = sx(p.x);
              const cy = sy(p.y);
              const isSel = p.row.id === selectedId;
              const isHov = p.row.id === hoverId;
              return (
                <g
                  key={p.row.id}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoverId(p.row.id)}
                  onMouseLeave={() => setHoverId(null)}
                  onClick={() => onSelect(p.row)}
                >
                  {(isSel || isHov) && (
                    <>
                      <line x1={cx - 10} y1={cy} x2={cx + 10} y2={cy} stroke="#ff4f19" strokeWidth="1.2" />
                      <line x1={cx} y1={cy - 10} x2={cx} y2={cy + 10} stroke="#ff4f19" strokeWidth="1.2" />
                    </>
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSel ? 6 : 4.5}
                    fill={p.row.conforming ? (isSel ? "#ff4f19" : "#181a1b") : "#fafaf7"}
                    stroke={p.row.conforming ? "#181a1b" : "#c52f2f"}
                    strokeWidth="1.8"
                  />
                  <text
                    x={cx + 8}
                    y={cy - 6}
                    fontSize="10.5"
                    fontFamily="IBM Plex Mono"
                    fontWeight={isSel ? "600" : "400"}
                    fill="#181a1b"
                  >
                    {p.row.engine} ({p.row.quant})
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
};
