import { useState } from "react";
import type { ReceiptRow } from "../types";
import { axes, fmt, lower, frontier, points, type Axis } from "../metrics";
import { Icon } from "./UI";

interface Props {
  rows: ReceiptRow[];
  selected: ReceiptRow;
  select: (row: ReceiptRow) => void;
}

export function ParetoChart({ rows, selected, select }: Props) {
  const [axis, setAxis] = useState<Axis>("soloTps");
  const [hover, setHover] = useState<ReceiptRow | null>(null);
  const pts = points(rows, axis);
  const best = frontier(pts, axis);
  const focus = pts.find((p) => p.row === hover) ?? pts.find((p) => p.row === selected);
  const digits = axis === "tpsPerWatt" ? 3 : 1;
  const unit = axis === "warmTtftMs" ? "ms" : axis === "tpsPerWatt" ? "tok/s/W" : "tok/s";
  const max = Math.max(...pts.map((p) => p.x), 0);
  const step = max > 0 ? 10 ** Math.floor(Math.log10(max)) / 2 : 1;
  const ceiling = Math.ceil((max * 1.15) / step) * step || 1;
  const floor = Math.max(0, Math.floor((Math.min(...pts.map((p) => p.y), 100) - 12) / 20) * 20);
  const sx = (x: number) => 48 + 680 * (lower(axis) ? 1 - x / ceiling : x / ceiling);
  const sy = (y: number) => 14 + (192 * (100 - y)) / (100 - floor);
  const path = best
    .map(({ x, y }, i) => (i ? "V" + sy(y) + "H" + sx(x) : "M" + sx(x) + "," + sy(y)))
    .join(" ");
  const ticks = Array.from({ length: 6 }, (_, i) => i / 5);
  return (
    <article className="panel pareto">
      <div className="panelHead">
        <h2>
          <Icon name="pulse" size={22} />
          Pareto frontier
        </h2>
        <div className="legend">
          <span>Conforming</span>
          <span>Nonconforming</span>
        </div>
      </div>
      <div className="modes">
        {(Object.keys(axes) as Axis[]).map((k) => (
          <button key={k} aria-pressed={k === axis} onClick={() => setAxis(k)}>
            {axes[k]}
          </button>
        ))}
      </div>
      <div className="plot">
        <div className="axis">Quality (%) ↑</div>
        {!pts.length ? (
          <p>No receipts with quality and {axes[axis]} in this selection.</p>
        ) : (
          <svg viewBox="0 0 756 240" role="group" aria-label={"Quality versus " + axes[axis]}>
            <defs>
              <pattern id="minor" width="17" height="9.6" x="48" y="14" patternUnits="userSpaceOnUse">
                <path d="M0 9.6V0H17" fill="none" stroke="var(--grid)" strokeWidth="1.5" />
              </pattern>
            </defs>
            <rect x="48" y="14" width="680" height="192" fill="url(#minor)" />
            {ticks.map((t) => {
              const x = (lower(axis) ? 1 - t : t) * ceiling;
              const y = floor + (100 - floor) * t;
              return (
                <g key={t}>
                  <path d={`M48 ${sy(y)}h680 M${sx(x)} 14v192`} stroke="var(--border)" />
                  <text textAnchor="end" x="39" y={sy(y) + 4}>
                    {y.toFixed()}%
                  </text>
                  <text textAnchor="middle" x={sx(x)} y="228">
                    {Number(x.toFixed(digits))}
                  </text>
                </g>
              );
            })}
            <path d="M48 23v-9h9 M719 14h9v9 M48 197v9h9 M719 206h9v-9" stroke="var(--muted)" fill="none" />
            <path className="front" d={path} stroke="var(--orange)" fill="none" strokeWidth="2" />
            {focus && (
              <path
                d={`M48 ${sy(focus.y)}H${sx(focus.x)}V206`}
                fill="none"
                stroke="var(--orange)"
                strokeDasharray="4 4"
              />
            )}
            {pts.map((p) => {
              const active = p === focus;
              const color = active ? "var(--orange)" : "var(--mint)";
              return (
                <g
                  key={p.row.sourceFile}
                  transform={`translate(${sx(p.x)} ${sy(p.y)})`}
                  tabIndex={0}
                  role="button"
                  aria-label={p.row.engine + " " + p.y + "% " + p.x + " " + unit}
                  onMouseEnter={() => setHover(p.row)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(p.row)}
                  onBlur={() => setHover(null)}
                  onClick={() => select(p.row)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      select(p.row);
                    }
                  }}
                >
                  <circle r="13" fill="transparent" stroke={active ? color : "none"} opacity=".6" />
                  <circle
                    r="6"
                    className={active ? "point activePoint" : "point"}
                    fill={p.row.conforming ? color : "var(--paper)"}
                    stroke={color}
                    strokeWidth="2"
                  />
                </g>
              );
            })}
            {focus && (
              <g
                className="annotation"
                pointerEvents="none"
                transform={`translate(${sx(focus.x) + (sx(focus.x) > 510 ? -212 : 21)} ${Math.max(5, sy(focus.y) - 29)})`}
              >
                <rect width="191" height="54" rx="5" fill="var(--surface)" stroke="var(--line)" />
                <text x="12" y="21" className="pointName">
                  {focus.row.engine.length > 19 ? focus.row.engine.slice(0, 18) + "…" : focus.row.engine}
                </text>
                <text x="12" y="41">
                  {fmt(focus.y)}% · {fmt(focus.x, digits)} {unit}
                </text>
              </g>
            )}
          </svg>
        )}
        <div className="axis bottom">
          {axes[axis]} {axis === "c4AggTps" ? "(tok/s)" : lower(axis) ? "(ms, lower is better)" : ""} →
        </div>
        {focus && (
          <div className="compactPoint">
            {focus.row.engine} · {fmt(focus.y)}% · {fmt(focus.x, digits)} {unit}
          </div>
        )}
      </div>
    </article>
  );
}
