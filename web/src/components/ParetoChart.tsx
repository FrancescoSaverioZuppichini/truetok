import { useLayoutEffect, useRef, useState } from "react";
import { fmt, lower, frontier, points, type Axis } from "../metrics";
import type { ReceiptRow } from "../types";
import { EngineLogo, signature, type ChartProps } from "./Engines";
import { Icon } from "./UI";

const overall = { y: "Composite quality", score: (row: ReceiptRow) => row.qualityPct };
const presets = {
  soloTps: { tab: "Overall × Solo", x: "Solo throughput (tok/s)", ...overall },
  c4AggTps: { tab: "Overall × C=4", x: "Multi-Thread C=4 throughput (tok/s)", ...overall },
  warmTtftMs: {
    tab: "Coding × Warm TTFT",
    x: "Warm next-turn TTFT (ms)",
    y: "Coding average",
    score: ({ agenticPct, humanevalPct, bfclPct }: ReceiptRow) =>
      agenticPct === null || humanevalPct === null || bfclPct === null
        ? null
        : (agenticPct + humanevalPct + bfclPct) / 3,
  },
  tpsPerWatt: {
    tab: "Everyday × tok/s/W",
    x: "Efficiency (tok/s/W)",
    y: "Everyday · IFEval + MMLU-Pro",
    score: (row: ReceiptRow) => row.everydayPct,
  },
};

function median(values: number[]) {
  values.sort((a, b) => a - b);
  return (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
}

function niceCeil(n: number) {
  if (n <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(n));
  const step = magnitude / (n < 3 * magnitude ? 2 : 1);
  return Math.ceil(n / step) * step;
}

type Rect = { x: number; y: number; w: number; h: number };
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w + 4 && b.x < a.x + a.w + 4 && a.y < b.y + b.h + 4 && b.y < a.y + a.h + 4;

type Dot = ReturnType<typeof points>[number];

// Reserve markers and corner captions first. Prefer a short side label, then
// search around the point. Extend the plot for very dense sets of receipts.
function layout(dots: Dot[], edge: Dot[], width: number, height: number, compact: boolean) {
  const occupied: Rect[] = [
    ...dots.map(({ x, y }) => ({ x: x - 10, y: y - 10, w: 20, h: 20 })),
    { x: 0, y: 0, w: compact ? 108 : 150, h: 32 },
    { x: width - (compact ? 110 : 260), y: 0, w: compact ? 110 : 260, h: 32 },
    { x: 0, y: height - 32, w: 75, h: 32 },
    { x: width - 160, y: height - 32, w: 160, h: 32 },
  ];
  // In screen coordinates each frontier segment runs down and to the right.
  function coversFrontier(box: Rect) {
    return edge.some((end, i) => {
      if (!i) return false;
      const start = edge[i - 1];
      const left = Math.max(start.x, box.x - 4);
      const right = Math.min(end.x, box.x + box.w + 4);
      if (left > right) return false;
      const slope = (end.y - start.y) / (end.x - start.x);
      const lineY = (x: number) => start.y + slope * (x - start.x);
      return lineY(left) < box.y + box.h + 4 && lineY(right) > box.y - 4;
    });
  }
  return dots.map(({ x, y, row }) => {
    const w = Math.min(width, Math.max(compact ? 100 : 118, row.engine.length * 8 + 16));
    const h = compact ? 39 : 45;
    const candidates: Rect[] = [];
    const index = edge.findIndex((p) => p.row === row);
    const centered = Math.max(0, Math.min(width - w, x - w / 2));
    if (index >= 0) {
      // Leave the sloping frontier visible between its two endpoints.
      const below = index === edge.length - 1 && index > 0;
      candidates.push({ x: centered, y: below ? y + 16 : y - 16 - h, w, h });
    }
    for (const offset of [0, -h / 2, h / 2]) {
      for (const left of [x + 16, x - 16 - w]) {
        candidates.push({ x: left, y: y - h / 2 + offset, w, h });
      }
    }
    for (const top of [y - h - 16, y + 16]) {
      candidates.push({ x: centered, y: top, w, h });
    }
    const fits = (box: Rect) =>
      box.x >= 0 &&
      box.x + w <= width &&
      box.y >= 0 &&
      box.y + h <= height &&
      !occupied.some((other) => overlaps(box, other));
    let label = candidates.find((box) => fits(box) && !coversFrontier(box)) ?? candidates.find(fits);
    if (!label) {
      let distance = Infinity;
      for (let left = 0; left <= width - w; left += 4) {
        for (let top = 0; top <= height - h; top += 4) {
          const box = { x: left, y: top, w, h };
          const d = Math.hypot(left + w / 2 - x, top + h / 2 - y);
          if (d < distance && fits(box)) {
            label = box;
            distance = d;
          }
        }
      }
    }
    if (label) occupied.push(label);
    return label;
  });
}

type DiagramProps = Pick<ChartProps, "selected" | "select"> & {
  axis: Axis;
  pts: Dot[];
};

function Diagram({ pts, selected, select, axis }: DiagramProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const preset = presets[axis];
  const efficiency = axis === "tpsPerWatt";
  const compact = width < 530;
  const yMin = Math.floor(Math.min(...pts.map((p) => p.y)) - 3);
  const yMax = Math.min(100, Math.ceil(Math.max(...pts.map((p) => p.y)) + 3));
  const xMax = niceCeil(Math.max(...pts.map((p) => p.x)) * 1.15);
  const sx = (x: number) => width * (lower(axis) ? 1 - x / xMax : x / xMax);
  let height = Math.max(compact ? 320 : 286, pts.length * 36);
  const sy = (y: number) => (height * (yMax - y)) / (yMax - yMin);
  const positions = () => pts.map((p) => ({ row: p.row, x: sx(p.x), y: sy(p.y) }));
  const frontierRows = frontier(pts, axis);
  const edge = () => frontierRows.map((p) => ({ row: p.row, x: sx(p.x), y: sy(p.y) }));
  let dots = positions();
  let labels = layout(dots, edge(), width, height, compact);
  while (width > 0 && labels.some((label) => !label)) {
    height += 64;
    dots = positions();
    labels = layout(dots, edge(), width, height, compact);
  }
  const mx = sx(median(pts.map((p) => p.x)));
  const my = sy(median(pts.map((p) => p.y)));
  const line = edge()
    .map((p) => [p.x, p.y].join(","))
    .join(" ");
  const span = xMax / 10 ** Math.floor(Math.log10(xMax));
  const intervals = span < 3 ? span * 4 : span < 5 ? span * 2 : span;
  const ticks = Math.round(compact ? intervals / 2 : intervals);
  const yStep = Math.max(1, Math.ceil((yMax - yMin) / 6));
  const yTicks = [yMin];
  for (let y = yMin + yStep; y <= yMax - yStep / 2; y += yStep) yTicks.push(y);
  yTicks.push(yMax);

  return (
    <div
      className="plot"
      ref={ref}
      style={{ height }}
      role="group"
      aria-label={preset.y + " versus " + preset.x}
    >
      <div className="axisY">{preset.y} (%) ↑</div>
      <svg width="100%" height={height} aria-hidden="true">
        <defs>
          <pattern id="targetGrid" width="9" height="9" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".75" fill="var(--accent)" opacity=".16" />
          </pattern>
        </defs>
        <rect width={mx} height={my} fill="var(--skyWash)" />
        <rect x={mx} width={width - mx} height={my} fill="rgba(62,207,142,0.06)" />
        <rect x={mx} width={width - mx} height={my} fill="url(#targetGrid)" />
        <rect y={my} width={mx} height={height - my} fill="var(--wash)" />
        <rect x={mx} y={my} width={width - mx} height={height - my} fill="var(--amberWash)" />
        {yTicks.map((y) => (
          <g key={y}>
            <path d={`M0 ${sy(y)}h${width}`} stroke="var(--grid)" />
            <text x={-10} y={sy(y) + 4} textAnchor="end">
              {y}%
            </text>
          </g>
        ))}
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const x = (xMax * i) / ticks;
          return (
            <g key={i}>
              <path d={`M${sx(x)} 0v${height}`} stroke="var(--grid)" />
              <text x={sx(x)} y={height + 19} textAnchor="middle">
                {Number(x.toFixed(2))}
              </text>
            </g>
          );
        })}
        <path d={`M0 ${my}h${width} M${mx} 0v${height}`} stroke="var(--muted)" strokeDasharray="4 5" />
        <polyline points={line} className="frontier" fill="none" strokeWidth="2" strokeDasharray="6 4" />
        {dots.map(({ row, x, y }, i) => {
          const box = labels[i];
          if (!box) return null;
          const endX = Math.max(box.x, Math.min(box.x + box.w, x));
          const endY = Math.max(box.y, Math.min(box.y + box.h, y));
          return (
            Math.hypot(endX - x, endY - y) > 18 && (
              <line
                key={row.id}
                style={signature(row)}
                stroke="var(--engine)"
                opacity=".7"
                x1={x}
                y1={y}
                x2={endX}
                y2={endY}
              />
            )
          );
        })}
      </svg>
      <span className="corner slow">{efficiency ? "Less efficient" : "High quality, slower"}</span>
      <span className="corner target">
        <Icon name="target" size={14} />
        Target zone
        {!compact && <span> · High quality &amp; {efficiency ? "efficiency" : "high speed"}</span>}
      </span>
      <span className="corner trailing">Trailing</span>
      <span className="corner trade">{efficiency ? "Efficient" : "Fast"}, quality trade-off</span>
      {dots.map(({ row, x, y }, i) => {
        const box = labels[i];
        if (!box) return null;
        const measurement = fmt(pts[i].x, efficiency ? 3 : 2);
        const quality = fmt(pts[i].y, 2) + "%";
        return (
          <button
            key={row.id}
            className="point"
            aria-pressed={row === selected}
            style={{ ...signature(row), left: x, top: y }}
            onClick={() => select(row)}
            title={`${row.engine} ${row.engineVersion} · ${preset.x} ${measurement} · ${preset.y} ${quality}`}
          >
            <i />
            <span
              className="pointLabel"
              style={{
                left: box.x - x + 12,
                top: box.y - y + 12,
                width: box.w,
                height: box.h,
              }}
            >
              <b style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <EngineLogo row={row} size={14} />
                {row.engine}
              </b>
              <span>
                {measurement} · {quality}
              </span>
            </span>
          </button>
        );
      })}
      <div className="axisX">
        {preset.x}{lower(axis) ? " · faster →" : " →"}
      </div>
    </div>
  );
}

export function ParetoChart(props: ChartProps) {
  const [axis, setAxis] = useState<Axis>("soloTps");
  const preset = presets[axis];
  const pts = points(props.rows, axis, preset.score);
  return (
    <article className="panel pareto">
      <div className="chartHead">
        <h2>
          <Icon name="scatter" size={21} />
          Quality × {axis === "tpsPerWatt" ? "Efficiency" : "Speed"}
        </h2>
        <span className="legend">Pareto frontier</span>
        <span className="legend medians">Medians</span>
        <div className="modes" role="group" aria-label="Quadrant presets">
          {(Object.keys(presets) as Axis[]).map((k) => (
            <button
              key={k}
              aria-pressed={k === axis}
              title={
                k === "warmTtftMs"
                  ? "Average of Agentic SWE, HumanEval+ and BFCL v3 versus " + presets[k].x
                  : presets[k].y + " versus " + presets[k].x
              }
              onClick={() => setAxis(k)}
            >
              {presets[k].tab}
            </button>
          ))}
        </div>
      </div>
      {pts.length ? (
        <Diagram {...props} pts={pts} axis={axis} />
      ) : (
        <p className="noResults">No runs report both {preset.y} and {preset.x}.</p>
      )}
    </article>
  );
}
