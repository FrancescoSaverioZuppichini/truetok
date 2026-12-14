import type { ReceiptRow } from "./types";

export type Axis = "soloTps" | "c4AggTps" | "warmTtftMs" | "tpsPerWatt";
export type Metric =
  | Axis
  | "coldPrefillTps"
  | "meanPowerW"
  | "emptyAnswerCount"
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
  ["warmTtftMs", "peakVramMib", "meanPowerW", "emptyAnswerCount"].includes(key);
export const fmt = (v: number | null, digits = 1) => (v === null ? "—" : v.toFixed(digits));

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
  return pts
    .filter((p) => p.row.conforming)
    .sort((a, b) => (lower(axis) ? a.x - b.x : b.x - a.x) || b.y - a.y)
    .filter((p) => {
      if (p.y <= best) return false;
      best = p.y;
      return true;
    })
    .reverse();
}
