import type { ReceiptRow } from "./types";

export type Axis = "soloTps" | "c4AggTps" | "warmTtftMs" | "tpsPerWatt";
export type Metric =
  | Axis
  | "cacheSpeedupX"
  | "c4ScalingX"
  | "coldPrefillTps"
  | "meanPowerW"
  | "emptyAnswerCount"
  | "totalTokens"
  | "runTimeSec"
  | "qualityPct"
  | "peakVramMib"
  | "c8AggTps"
  | "agenticPct"
  | "humanevalPct"
  | "bfclPct"
  | "rulerPct"
  | "reasoningPct"
  | "everydayPct";

export const lower = (key: Metric) =>
  ["warmTtftMs", "peakVramMib", "meanPowerW", "emptyAnswerCount", "runTimeSec"].includes(key);
export const fmt = (v: number | null, digits = 1) => (v === null ? "—" : v.toFixed(digits));

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export function formatMetric(key: Metric, value: number | null) {
  if (value === null) return "—";
  if (key.endsWith("Pct")) return value === 100 ? "100%" : value.toFixed(1) + "%";
  switch (key) {
    case "peakVramMib":
      return value.toFixed(1) + " GB";
    case "warmTtftMs":
      return value >= 1000 ? (value / 1000).toFixed(1) + " s" : integer.format(value) + " ms";
    case "cacheSpeedupX":
      return value >= 10 ? Math.round(value) + "×" : value.toFixed(1) + "×";
    case "meanPowerW":
      return integer.format(value) + " W";
    case "tpsPerWatt":
      return value.toFixed(2);
    case "c4ScalingX":
      return value.toFixed(2) + "×";
    case "totalTokens":
      return value >= 1000 ? Math.round(value / 1000) + "k" : integer.format(value);
    case "runTimeSec": {
      const s = Math.round(value);
      const m = Math.floor(s / 60);
      const rem = s % 60;
      return m > 0 ? `${m}m ${String(rem).padStart(2, "0")}s` : `${s}s`;
    }
    default:
      return integer.format(value);
  }
}

export function metric(r: ReceiptRow, key: Metric) {
  if (key === "peakVramMib") return r.peakVramMib > 0 ? r.peakVramMib / 1024 : null;
  if (key === "meanPowerW" || key === "c8AggTps" || key === "c4AggTps") {
    return (r[key] ?? 0) > 0 ? r[key] : null;
  }
  return r[key];
}

export function compare(key: Metric, asc: boolean) {
  return (a: ReceiptRow, b: ReceiptRow) => {
    const av = metric(a, key),
      bv = metric(b, key);
    if (av === null || bv === null) return Number(av === null) - Number(bv === null);
    return asc ? av - bv : bv - av;
  };
}

export function points(rows: ReceiptRow[], axis: Axis, score: (row: ReceiptRow) => number | null) {
  return rows.flatMap((row) => {
    const x = metric(row, axis),
      y = score(row);
    return x === null || y === null ? [] : [{ row, x, y }];
  });
}

// Visit the best x first. At tied x, only the highest quality can be optimal.
export function frontier(pts: ReturnType<typeof points>, axis: Axis) {
  let best = -Infinity;
  let bestX: number | undefined;
  return pts
    .filter((p) => p.row.conforming)
    .sort((a, b) => (lower(axis) ? a.x - b.x : b.x - a.x) || b.y - a.y)
    .filter((p) => {
      if (p.y <= best) return p.y === best && p.x === bestX;
      bestX = p.x;
      best = p.y;
      return true;
    })
    .reverse();
}
