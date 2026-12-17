import { useState, type CSSProperties } from "react";
import type { ReceiptRow } from "../types";

export type ChartProps = {
  rows: ReceiptRow[];
  selected: ReceiptRow | null;
  active: ReceiptRow | null;
  select: (row: ReceiptRow) => void;
  highlight: (row: ReceiptRow | null) => void;
};

// Filled silhouettes on a 24-unit grid keep the marks legible at badge size.
const marks: Record<string, string> = {
  qwen4_fast: "M3 3h12L9 10h6L4 22l3-9H1L9 6H3zm14 0h6l-6 7h-6zm0 9h5L10 22z",
  tqllm: "M2 3h20v4H2zm4 6h4v12H6zm6 1h10v9h-2l2 3h-4l-2-3h-4zm3 3v3h4v-3z",
  strata:
    "M1 7l11-5 11 5-11 5zm0 5 3.5-1.6L12 14l7.5-3.6L23 12l-11 5zm0 5 3.5-1.6L12 19l7.5-3.6L23 17l-11 5z",
  "llama.cpp": "M2 2h2l2 3h1l1-3h2v4l4 2v3H9v2h10l3-3v6l-2 1v5h-3v-4H8v4H5v-6L2 9zm4 5v2h2V7z",
  betelgeuse:
    "M12 0l2.3 7.6L21 3l-4.6 6.7L24 12l-7.6 2.3L21 21l-6.7-4.6L12 24l-2.3-7.6L3 21l4.6-6.7L0 12l7.6-2.3L3 3l6.7 4.6z",
  qengine:
    "M11 1a10 10 0 1 0 5 18.7l4 4 3-3-4-4A10 10 0 0 0 11 1m0 4a6 6 0 1 1 0 12 6 6 0 1 1 0-12m-1 4h6v4h-6z",
  ollama:
    "M5 9Q2-5 10 6h4q8-11 5 3C28 26-4 26 5 9m2 4a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0m7 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0m-4 3 2 3 2-3z",
  koboldcpp: "M2 2l7 4v5l9-9h5L13 12l10 10h-6l-8-8v8H4V10z",
  basalt: "M2 8l5-3v15l-5-3zm7-4 5-3v19l-5 3zm7 4 5-3v12l-5 3z",
  vllm: "M1 4h6l5 11-3 7zm9 0h5l-2.5 6zm7 0h6l-8 18h-4z",
  sglang: "M7 3h16l-3 4H9l-2 3h14l-6 11H1l3-4h9l2-3H1z",
  exllamav3: "M2 3h6l4 6 4-6h6l-7 9 7 9h-6l-4-6-4 6H2l7-9z",
  qwengine: "M12 2a9 9 0 1 0 6.4 15.4L22 21l-2.2 2.2-3.6-3.6A9 9 0 0 0 12 2m0 4a5 5 0 1 1 0 10 5 5 0 0 1 0-10m-2 3h4l-2 4z",
  hyperqwen: "M3 3h5v7h8V3h5v18h-5v-7H8v7H3z",
  perence: "M4 3h11a6 6 0 0 1 0 12H9v6H4zm5 4v4h6a2 2 0 0 0 0-4z",
  quasar: "M12 1l2 8 8 2-8 2-2 8-2-8-8-2 8-2zm0 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  "litert-lm": "M4 3h5v14h11v4H4z",
  "claude haiku 5.5": "M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z",
};

// Mineral pigment tints: each mark reads instantly, yet every tile is cut
// from the same warm graphite stock as the rest of the instrument.
const brandTints: Record<string, string> = {
  qwen4_fast: "#A99CDB", // Qwen violet, dusted
  tqllm: "#7EA3C8", // blued steel
  strata: "#D3A95C", // ochre
  "llama.cpp": "#D6CBB6", // bone
  betelgeuse: "#D5846A", // iron oxide
  qengine: "#C98DA0", // rose clay
  ollama: "#B9B2A5", // pebble
  koboldcpp: "#B693BE", // mauve
  basalt: "#8FA595", // lichen
  vllm: "#7198C9", // cobalt slate
  sglang: "#D89A6E", // raw sienna
  exllamav3: "#959FD2", // periwinkle
  qwengine: "#78B8C8", // glacial steel
  hyperqwen: "#CF8B78", // terracotta
  perence: "#D0A678", // sandstone
  quasar: "#9E8ED4", // amethyst
  "litert-lm": "#84B898", // eucalyptus
  seppia: "#C7A27C", // sepia ochre
  "buun-llama": "#D49B6A", // amber bronze
  "claude haiku 5.5": "#8A8377", // muted neutral reference
};

const localLogos: Record<string, string> = {
  qwen4_fast: "/assets/logos/qwen4_fast.png",
  tqllm: "/assets/logos/tqllm.png",
  strata: "/assets/logos/strata.png",
  "llama.cpp": "/assets/logos/llama.cpp.png",
  betelgeuse: "/assets/logos/betelgeuse.png",
  qengine: "/assets/logos/qengine.png",
  qwengine: "/assets/logos/qwengine.png",
  hyperqwen: "/assets/logos/hyperqwen.png",
  basalt: "/assets/logos/basalt.png",
  ollama: "/assets/logos/ollama.png",
  koboldcpp: "/assets/logos/koboldcpp.png",
  exllamav3: "/assets/logos/exllamav3.png",
  vllm: "/assets/logos/vllm.png",
  sglang: "/assets/logos/sglang.png",
  perence: "/assets/logos/perence.png",
  quasar: "/assets/logos/quasar.png",
  "litert-lm": "/assets/logos/litert-lm.png",
  seppia: "/assets/logos/seppia.png",
  "buun-llama": "/assets/logos/buun-llama.png",
  "qwen4 bf16": "/assets/logos/qwen4-bf16.png",
  "claude haiku 5.5": "/assets/logos/claude-haiku-5.5.png",
};

export function EngineLogo({ row, size = 22 }: { row: ReceiptRow; size?: number }) {
  const [failed, setFailed] = useState("");
  const key = row.engine.trim().toLowerCase();
  const path = marks[key];
  const src = localLogos[key] || row.logoUrl;
  const tint = brandTints[key] ?? "#A8A196";
  const tileStyle = {
    width: size,
    height: size,
    "--tile": tint,
  } as CSSProperties;
  return (
    <span className="mark" style={tileStyle} aria-hidden="true">
      {src && failed !== src ? (
        <img
          key={src}
          src={src}
          alt=""
          onError={() => setFailed(src)}
        />
      ) : (
        <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd">
          {path ? (
            <path d={path} />
          ) : (
            <>
              <path d="M1 9V1h8v2H3v6zm22 6v8h-8v-2h6v-6z" />
              <text x="12" y="18" textAnchor="middle" fontSize="16" fontWeight="700">
                {row.engine.match(/[a-z0-9]/i)?.[0].toUpperCase() ?? "K"}
              </text>
            </>
          )}
        </svg>
      )}
    </span>
  );
}

export function Engine({ row }: { row: ReceiptRow }) {
  return (
    <span className="identity">
      <EngineLogo row={row} />
      {row.engine}
    </span>
  );
}
