import { useState, type CSSProperties } from "react";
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
  Basalt: "#FB7185",
  vLLM: "#38BDF8",
  SGLang: "#C084FC",
};

export function signature({ engine }: ReceiptRow) {
  const hash = Array.from(engine).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);
  return { "--engine": colors[engine] ?? `hsl(${hash % 360} 80% 68%)` } as CSSProperties;
}

export function EngineLogo({ row, size = 16 }: { row: ReceiptRow; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initials = row.engine
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 2)
    .toUpperCase();
  if (row.logoUrl && !failed) {
    return (
      <img
        src={row.logoUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        style={{
          width: size,
          height: size,
          borderRadius: 4,
          objectFit: "cover",
          flexShrink: 0,
          border: "1px solid color-mix(in srgb, var(--engine) 55%, transparent)",
          background: "var(--surface)",
        }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: 4,
        flexShrink: 0,
        fontSize: Math.max(8, Math.round(size * 0.56)),
        fontWeight: 700,
        letterSpacing: "-0.03em",
        color: "var(--bg)",
        background: "var(--engine)",
      }}
    >
      {initials || "•"}
    </span>
  );
}

export function Engine({ row }: { row: ReceiptRow }) {
  return (
    <span className="identity" style={signature(row)}>
      <EngineLogo row={row} size={17} />
      {row.engine}
    </span>
  );
}
