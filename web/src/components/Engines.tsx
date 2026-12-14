import type { CSSProperties } from "react";
import type { ReceiptRow } from "../types";

export type ChartProps = {
  rows: ReceiptRow[];
  selected: ReceiptRow | null;
  select: (row: ReceiptRow) => void;
};

const colors: Record<string, string> = {
  qwen4_fast: "#3ECF8E",
  tqLLM: "#60A5FA",
  Strata: "#F59E0B",
  "llama.cpp": "#A78BFA",
  QEngine: "#F472B6",
  Betelgeuse: "#22D3EE",
};

export function signature({ engine }: ReceiptRow) {
  const hash = Array.from(engine).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);
  return { "--engine": colors[engine] ?? `hsl(${hash % 360} 80% 68%)` } as CSSProperties;
}

export function Engine({ row }: { row: ReceiptRow }) {
  return (
    <span className="identity" style={signature(row)}>
      <i />
      {row.engine}
    </span>
  );
}
