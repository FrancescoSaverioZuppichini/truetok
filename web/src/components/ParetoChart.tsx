import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatMetric, lower, frontier, points, type Axis } from "../metrics";
import type { ReceiptRow } from "../types";
import { EngineLogo, type ChartProps } from "./Engines";
import { Icon } from "./UI";

const overall = { y: "Composite quality", score: (row: ReceiptRow) => row.qualityPct };
const presets = {
  soloTps: { tab: "Overall × Solo", x: "Solo throughput (tok/s)", ...overall },
  c4AggTps: { tab: "Overall × C=4", x: "Multi-Thread C=4 throughput (tok/s)", ...overall },
  warmTtftMs: {
    tab: "Coding × Cache TTFT",
    x: "32K/128K warm next-turn TTFT (prefix cache)",
    y: "Coding average",
    score: ({ agenticPct, humanevalPct, bfclPct }: ReceiptRow) =>
      agenticPct === null || humanevalPct === null || bfclPct === null
        ? null
        : (agenticPct + humanevalPct + bfclPct) / 3,
  },
  tpsPerWatt: {
    tab: "Everyday × Efficiency",
    x: "Efficiency (tok/s/W)",
    y: "Everyday quality",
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
function layout(
  dots: Dot[],
  edge: Dot[],
  width: number,
  height: number,
  compact: boolean,
  reserved: Rect[] = [],
) {
  const occupied: Rect[] = [
    ...reserved,
    ...dots.map(({ x, y }) => ({ x: x - 10, y: y - 10, w: 20, h: 20 })),
    { x: 0, y: 0, w: compact ? 122 : 150, h: 32 },
    { x: width - 112, y: 0, w: 112, h: 32 },
    { x: 0, y: height - 32, w: 75, h: 32 },
    { x: width - 175, y: height - 32, w: 175, h: 32 },
  ];
  // In screen coordinates each frontier segment runs down and to the right.
  function coversFrontier(box: Rect) {
    return edge.some((end, i) => {
      if (!i) return false;
      const start = edge[i - 1];
      const left = Math.max(start.x, box.x - 4);
      const right = Math.min(end.x, box.x + box.w + 4);
      if (left > right) return false;
      if (start.x === end.x) return false;
      const slope = (end.y - start.y) / (end.x - start.x);
      const lineY = (x: number) => start.y + slope * (x - start.x);
      return lineY(left) < box.y + box.h + 4 && lineY(right) > box.y - 4;
    });
  }
  return dots.map(({ x, y, row }) => {
    const w = Math.min(
      width,
      compact ? 132 : 182,
      (compact ? 41 : 48) + row.engine.length * (compact ? 7 : 8),
    );
    const h = compact ? 29 : 32;
    const candidates: Rect[] = [];
    const index = edge.findIndex((p) => p.row === row);
    const centered = Math.max(0, Math.min(width - w, x - w / 2));
    if (index >= 0 && !compact) {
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
    let label = candidates.find((box) => fits(box) && !coversFrontier(box));
    if (!label) {
      let distance = Infinity;
      for (let left = 0; left <= width - w; left += 4) {
        for (let top = 0; top <= height - h; top += 4) {
          const box = { x: left, y: top, w, h };
          const d = Math.hypot(left + w / 2 - x, top + h / 2 - y);
          if (d >= distance || !fits(box)) continue;
          const cost = d + (coversFrontier(box) ? 60 : 0);
          if (cost < distance) {
            label = box;
            distance = cost;
          }
        }
      }
    }
    if (label) occupied.push(label);
    return label;
  });
}

const cloudRef: Partial<Record<Axis, { label: string; score: number }>> = {
  soloTps: { label: "Haiku 5.5 · 88.6%*", score: 88.64 },
  c4AggTps: { label: "Haiku 5.5 · 88.6%*", score: 88.64 },
  tpsPerWatt: { label: "Haiku 5.5 · 79.2%", score: 79.25 },
};

type YRefAnchor = {
  id: string;
  label: string;
  score: number;
  kind: "bf16" | "cloud";
  row?: ReceiptRow;
};

function buildYRefs(axis: Axis, bf16Ref: ReceiptRow | null | undefined, tier: "core" | "full"): YRefAnchor[] {
  const out: YRefAnchor[] = [];
  if (bf16Ref) {
    const score = presets[axis].score(bf16Ref);
    if (score !== null && Number.isFinite(score)) {
      out.push({
        id: "bf16",
        label: `Qwen4 BF16 · ${formatMetric("qualityPct", score)}`,
        score,
        kind: "bf16",
        row: bf16Ref,
      });
    }
  }
  if (tier === "core" && cloudRef[axis]) {
    out.push({
      id: "cloud",
      label: cloudRef[axis]!.label,
      score: cloudRef[axis]!.score,
      kind: "cloud",
    });
  }
  return out;
}

function refCaptionRect(label: string, y: number, compact: boolean): Rect {
  return { x: 0, y: y - 10, w: (compact ? 6 : 6.5) * label.length + 24, h: 20 };
}

function geometry(pts: Dot[], axis: Axis, width: number, yRefs: YRefAnchor[]) {
  const compact = width < 530;
  const ys = pts.map((p) => p.y);
  for (const r of yRefs) ys.push(r.score);
  const rawMin = Math.max(0, Math.min(...ys) - 1.5);
  const rawMax = Math.min(100, Math.max(...ys) + 1.0);
  const rawSpan = Math.max(4, rawMax - rawMin);
  // Choose a clean step and even interval count so the 50/50 crosshair splits 4 equal quadrants tightly around the data.
  const yStep = rawSpan <= 6 ? 1 : rawSpan <= 11 ? 2 : rawSpan <= 20 ? 4 : rawSpan <= 30 ? 5 : 10;
  let yMin = Math.max(0, Math.floor(rawMin / yStep) * yStep);
  let yMax = Math.min(100, Math.ceil(rawMax / yStep) * yStep);
  if (Math.round((yMax - yMin) / yStep) % 2 !== 0) {
    if (yMin - yStep >= 0) yMin -= yStep;
    else if (yMax + yStep <= 100) yMax += yStep;
  }
  const xs = pts.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const useLogX = axis === "warmTtftMs" && minX > 0 && maxX / minX > 8;
  const xMax = niceCeil(maxX * 1.12);
  const logMin = useLogX ? Math.log10(Math.max(10, minX * 0.7)) : 0;
  const logMax = useLogX ? Math.log10(maxX * 1.45) : 1;
  const sx = (x: number) =>
    useLogX
      ? width * (1 - (Math.log10(Math.max(1, x)) - logMin) / (logMax - logMin))
      : width * (lower(axis) ? 1 - x / xMax : x / xMax);
  let height = compact ? Math.max(300, pts.length * 32) : 340;
  const sy = (y: number) => (height * (yMax - y)) / (yMax - yMin);
  const positions = () => pts.map((p) => ({ row: p.row, x: sx(p.x), y: sy(p.y) }));
  const frontierRows = frontier(pts, axis);
  const edge = () => frontierRows.map((p) => ({ row: p.row, x: sx(p.x), y: sy(p.y) }));
  const placedRefs = () => {
    const sorted = [...yRefs]
      .map((r) => ({ ...r, dotY: sy(r.score), textY: sy(r.score) }))
      .sort((a, b) => a.dotY - b.dotY);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].textY - sorted[i - 1].textY < 18) {
        sorted[i].textY = sorted[i - 1].textY + 18;
      }
    }
    return sorted;
  };
  const reserved = () => placedRefs().map((r) => refCaptionRect(r.label, r.textY, compact));
  let dots = positions();
  let labels = layout(dots, edge(), width, height, compact, reserved());
  while (width > 0 && labels.some((label) => !label)) {
    height += 64;
    dots = positions();
    labels = layout(dots, edge(), width, height, compact, reserved());
  }
  const refs = placedRefs();
  // Exact 50% / 50% centered crosshairs -> 4 perfectly even quadrants (never skewed!).
  const mx = width / 2;
  const my = height / 2;
  const line = edge()
    .map((p) => [p.x, p.y].join(","))
    .join(" ");
  const ticks = compact ? 4 : 6;
  const xTicks: { value: number; label: string }[] = useLogX
    ? [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000]
        .filter((v) => Math.log10(v) >= logMin && Math.log10(v) <= logMax)
        .map((v) => ({ value: v, label: v >= 1000 ? `${v / 1000}s` : `${v}ms` }))
    : Array.from({ length: ticks + 1 }, (_, i) => {
        const x = (xMax * i) / ticks;
        return { value: x, label: String(Number(x.toFixed(2))) };
      });
  const yTicks: number[] = [];
  for (let y = yMin; y <= yMax; y += yStep) yTicks.push(y);
  return { dots, labels, frontierRows, height, mx, my, line, xMax, sx, sy, xTicks, yTicks, refs, useLogX };
}

type DiagramProps = ChartProps & {
  axis: Axis;
  pts: Dot[];
  yRefs: YRefAnchor[];
};

function Diagram({ pts, selected, select, active, highlight, axis, yRefs }: DiagramProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(980);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setWidth(w);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { dots, labels, frontierRows, height, mx, my, line, sx, sy, xTicks, yTicks, refs, useLogX } = useMemo(
    () => geometry(pts, axis, width, yRefs),
    [pts, axis, width, yRefs],
  );
  const preset = presets[axis];
  const efficiency = axis === "tpsPerWatt";
  const detail = (p: Dot) => {
    const unit = efficiency ? " tok/s/W" : lower(axis) ? "" : " tok/s";
    return formatMetric("qualityPct", p.y) + " · " + formatMetric(axis, p.x) + unit;
  };
  const current = pts.find((p) => p.row === active);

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
          <linearGradient id="targetWash" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--signal)" stopOpacity="0.015" />
            <stop offset="100%" stopColor="var(--signal)" stopOpacity="0.09" />
          </linearGradient>
          <pattern
            id="targetHatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <path d="M0 0v6" stroke="var(--signal)" strokeWidth="1" opacity=".13" />
          </pattern>
        </defs>
        <rect x={mx} width={width - mx} height={my} fill="url(#targetWash)" />
        <rect x={mx} width={width - mx} height={my} fill="url(#targetHatch)" />
        {yTicks.map((y) => (
          <g key={y}>
            <path d={`M0 ${sy(y)}h${width}`} stroke="var(--grid)" shapeRendering="crispEdges" />
            <text x={-10} y={sy(y) + 4} textAnchor="end">
              {y}%
            </text>
          </g>
        ))}
        {xTicks.map(({ value, label }) => (
          <g key={value}>
            <path d={`M${sx(value)} 0v${height}`} stroke="var(--grid)" shapeRendering="crispEdges" />
            <text x={sx(value)} y={height + 19} textAnchor="middle">
              {label}
            </text>
          </g>
        ))}
        <path d={`M0 ${height}h${width}M0 0v${height}`} stroke="var(--line)" shapeRendering="crispEdges" />
        <path
          d={`M0 ${my}h${width} M${mx} 0v${height}`}
          stroke="var(--muted)"
          strokeDasharray="2 4"
          opacity=".8"
        />
        {refs.map((r) => (
          <g
            key={r.id}
            className={r.kind === "bf16" ? "bf16Ref" : "cloudRef"}
            style={r.row ? { cursor: "pointer" } : undefined}
            onClick={r.row ? () => select(r.row!) : undefined}
          >
            {r.kind === "bf16" && (
              <path
                d={`M0 ${r.dotY}h${width}`}
                stroke="var(--bf16, #A99CDB)"
                strokeDasharray="3 5"
                strokeWidth="1"
                opacity="0.32"
              />
            )}
            <circle
              cx={0}
              cy={r.dotY}
              r={r.kind === "bf16" ? 5 : 4.5}
              fill={r.kind === "bf16" ? "var(--bf16, #A99CDB)" : "var(--secondary)"}
              stroke="var(--paper)"
              strokeWidth="2"
            />
            <text
              x={11}
              y={r.textY + 3.5}
              className={r.kind === "bf16" ? "refCaption bf16Caption" : "refCaption"}
            >
              {r.label}
            </text>
          </g>
        ))}
        <polyline points={line} className="frontier" fill="none" strokeWidth="1.5" strokeLinejoin="round" />
        {dots.map(({ row, x, y }, i) => {
          const box = labels[i];
          if (!box) return null;
          const endX = Math.max(box.x, Math.min(box.x + box.w, x));
          const endY = Math.max(box.y, Math.min(box.y + box.h, y));
          return (
            (Math.hypot(endX - x, endY - y) > 18 || (endX !== x && endY !== y)) && (
              <line
                key={row.id}
                stroke={active === row ? "var(--text)" : "var(--muted)"}
                opacity=".8"
                x1={x}
                y1={y}
                x2={endX}
                y2={endY}
              />
            )
          );
        })}
      </svg>
      <span
        className="corner slow"
        style={
          refs.some((r) => r.textY < 34)
            ? { top: Math.max(...refs.filter((r) => r.textY < 34).map((r) => r.textY)) + 24 }
            : undefined
        }
      >{efficiency ? "Less efficient" : "High quality · Slower"}</span>
      <span className="corner target">
        <Icon name="target" size={14} />
        Target zone
      </span>
      <span className="corner trailing">Trailing</span>
      <span className="corner trade">{efficiency ? "Efficient" : "Fast"} · Quality trade-off</span>
      {dots.map(({ row, x, y }, i) => {
        const box = labels[i];
        if (!box) return null;
        const leader = frontierRows.some((p) => p.row === row);
        return (
          <button
            key={row.id}
            className={`point${leader ? " optimal" : ""}${active === row ? " active" : ""}`}
            aria-pressed={row === selected}
            aria-label={`${row.engine} ${row.engineVersion}, ${detail(pts[i])}${leader ? ", Pareto frontier" : ""}`}
            style={{ left: x, top: y }}
            onMouseEnter={() => highlight(row)}
            onMouseLeave={() => highlight(null)}
            onFocus={(e) => {
              if (e.target.matches(":focus-visible")) highlight(row);
            }}
            onBlur={() => highlight(null)}
            onClick={() => select(row)}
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
              <EngineLogo row={row} size={20} />
              <b>{row.engine}</b>
            </span>
          </button>
        );
      })}
      <div className="axisX">
        {preset.x}
        {useLogX ? " · log scale, faster →" : lower(axis) ? " · faster →" : " →"}
      </div>
      {current && <output className="reading">{detail(current)}</output>}
    </div>
  );
}

export function ParetoChart(
  props: ChartProps & { gpu?: string; cardMode?: boolean; bf16Ref?: ReceiptRow | null; tier?: "core" | "full" },
) {
  const [axis, setAxis] = useState<Axis>("soloTps");
  const preset = presets[axis];
  const tier = props.tier ?? "core";
  const pts = useMemo(() => points(props.rows, axis, preset.score), [props.rows, axis, preset]);
  const yRefs = useMemo(() => buildYRefs(axis, props.bf16Ref, tier), [axis, props.bf16Ref, tier]);
  const shortGpu = (props.gpu ?? "").replace(/^NVIDIA (GeForce )?/, "");
  const vramGb = props.rows[0]?.vramTotalMib ? Math.round(props.rows[0].vramTotalMib / 1024) : null;
  const tierBadge =
    tier === "full"
      ? "2M-token Deep · 128K context · Prefix cache · C=4 batch"
      : "7 suites · 128K context · Prefix cache · C=4 batch";
  return (
    <article className="panel pareto">
      <div className="chartHead">
        <div className="title">
          {props.cardMode ? (
            <>
              <span className="eyebrow">
                Qwen4-35B-A3B · {props.rows.length} engines · {tierBadge}
              </span>
              <h2>
                {shortGpu}
                {vramGb ? ` (${vramGb} GB)` : ""} — Quality × Speed
              </h2>
            </>
          ) : (
            <>
              <span className="eyebrow">Fig. 1 · Quadrant</span>
              <h2>Quality × {axis === "tpsPerWatt" ? "Efficiency" : "Speed"}</h2>
            </>
          )}
        </div>
        <div className="legends">
          <span
            className="legend"
            title="No other conforming engine improves one metric without sacrificing the other"
          >
            Pareto frontier
          </span>
          <span className="legend medians">Quadrant midlines</span>
        </div>
        {props.cardMode ? (
          <div className="cardBrand">
            <svg viewBox="0 0 36 32" width="22" height="20" aria-hidden="true" fill="currentColor">
              <path d="M7 2h29l-3.6 6.4H3.4zM11.5 11H19L8.5 30H1zM22.4 11H30L19.5 30H12z" />
            </svg>
            <strong>truetok.dev</strong>
          </div>
        ) : (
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
        )}
      </div>
      {pts.length ? (
        <Diagram {...props} pts={pts} axis={axis} yRefs={yRefs} />
      ) : (
        <p className="noResults">
          No runs report both {preset.y} and {preset.x}.
        </p>
      )}
    </article>
  );
}
