import { useState } from "react";
import { compare, fmt, lower, metric } from "../metrics";
import { type ChartProps, Engine, signature } from "./Engines";
import { Icon } from "./UI";

const modes = [
  ["soloTps", "Solo", "Solo tok/s", "tok/s"],
  ["c4AggTps", "C=4", "C=4 Aggregate", "tok/s"],
  ["agenticPct", "Agentic SWE", "Agentic SWE", "%"],
  ["warmTtftMs", "Warm TTFT", "Warm TTFT", "ms"],
  ["everydayPct", "Everyday", "Everyday (IFEval+MMLU)", "%"],
] as const;

export function RankedBars({ rows, selected, select }: ChartProps) {
  const [[key, , title, unit], setMode] = useState<(typeof modes)[number]>(modes[0]);
  const reverse = lower(key);
  const ordered = [...rows].sort(compare(key, reverse));
  const measured = ordered.filter((r) => metric(r, key) !== null);
  const best = measured[0];
  const base = measured.at(-1);
  const max = best && metric(best, key);
  const baseline = base && metric(base, key);
  return (
    <article className="panel ranking">
      <div className="chartHead">
        <h2>
          <Icon name="bars" size={20} />
          Engine ranking
        </h2>
        <span className="direction">{reverse ? "↓ Lower" : "↑ Higher"} is better</span>
      </div>
      <div className="rankModes" role="group" aria-label="Ranking metric">
        {modes.map((mode) => (
          <button
            key={mode[0]}
            aria-pressed={key === mode[0]}
            aria-label={mode[2]}
            title={mode[2]}
            onClick={() => setMode(mode)}
          >
            {mode[1]}
            {mode[0] === "soloTps" && <span> tok/s</span>}
            {mode[0] === "c4AggTps" && <span> Aggregate</span>}
          </button>
        ))}
      </div>
      <div className="barList" aria-label={title}>
        {ordered.map((row) => {
          const v = metric(row, key);
          const score = v === null || !max ? 0 : reverse ? max / v : v / max;
          const ratio = v === null || !baseline ? null : reverse ? baseline / v : v / baseline;
          return (
            <button
              key={row.id}
              className="barRow"
              style={signature(row)}
              aria-pressed={selected === row}
              onClick={() => select(row)}
              title={row.engineVersion}
            >
              <span className="barInfo">
                <Engine row={row} />
                <strong>
                  {fmt(v, 2)}
                  {v !== null && <small>{unit}</small>}
                </strong>
                <span className="ratio">{ratio === null ? "—" : fmt(ratio, 2) + "×"}</span>
              </span>
              <span className="track">
                <i style={{ width: score * 100 + "%" }} />
              </span>
            </button>
          );
        })}
      </div>
      <div className="baseline">
        {base ? (
          <>
            <span>
              {unit === "%" ? "Score ratio" : "Speedup"} vs {base.engine}
            </span>
            <span>1.00× baseline</span>
          </>
        ) : (
          "No measurements for this metric"
        )}
      </div>
    </article>
  );
}
