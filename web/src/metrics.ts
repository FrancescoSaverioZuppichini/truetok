import type { ReceiptRow } from "./types";

export const axes = {
  soloTps: "Solo tok/s",
  c4AggTps: "Multi-Thread C=4",
  warmTtftMs: "Warm Next-Turn TTFT",
  tpsPerWatt: "tok/s/W",
};
export type Axis = keyof typeof axes;
export type Metric =
  | Axis
  | "qualityPct"
  | "peakVramMib"
  | "c8AggTps"
  | "agenticPct"
  | "humanevalPct"
  | "bfclPct"
  | "rulerPct"
  | "reasoningPct"
  | "everydayPct";

export const lower = (key: Metric) => key === "warmTtftMs" || key === "peakVramMib";
export const fmt = (v: number | null, digits = 1) => (v === null ? "—" : v.toFixed(digits));
export const metric = (r: ReceiptRow, key: Metric) =>
  key === "peakVramMib" ? (r.peakVramMib > 0 ? r.peakVramMib / 1024 : null) : r[key];

export function compare(key: Metric, asc: boolean) {
  return (a: ReceiptRow, b: ReceiptRow) => {
    const av = metric(a, key),
      bv = metric(b, key);
    if (av === null || bv === null) return Number(av === null) - Number(bv === null);
    return asc ? av - bv : bv - av;
  };
}

export function points(rows: ReceiptRow[], axis: Axis) {
  return rows.flatMap((row) => {
    const x = row[axis],
      y = row.qualityPct;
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
