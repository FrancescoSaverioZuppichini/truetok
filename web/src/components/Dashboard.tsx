import { useState } from "react";
import type { ReceiptRow } from "../types";
import { compare, fmt, lower, metric } from "../metrics";
import { validDigest } from "../proof";
import { Engine } from "./Engines";
import { Leaderboard } from "./Leaderboard";
import { ParetoChart } from "./ParetoChart";
import { RankedBars } from "./RankedBars";
import { suites } from "./Methodology";
import { Icon, repo } from "./UI";

interface Props {
  rows: ReceiptRow[];
  inspect: (target: ReceiptRow | "submit" | "run") => void;
  light: boolean;
  toggleTheme: () => void;
}

function Header({ rows, inspect, light, toggleTheme }: Props) {
  function scope(get: (r: ReceiptRow) => string) {
    return [...new Set(rows.map(get))].join(" / ");
  }
  const gpu = scope(
    (r) =>
      r.gpu.replace("GeForce ", "") + (r.vramTotalMib ? " " + Math.round(r.vramTotalMib / 1024) + " GB" : ""),
  );
  const sealed = rows.length > 0 && rows.every((r) => validDigest(r.receiptSha256));
  return (
    <header>
      <div className="topbar">
        <a href="#top" className="brand">
          <img src="/assets/mark.svg" alt="" width="34" />
          truetok
        </a>
        <h1>Controlled local LLM kernel benchmarks</h1>
        <div className="tools">
          <a className="iconBtn" href={repo} target="_blank" rel="noreferrer" aria-label="GitHub">
            <Icon name="github" size={19} />
          </a>
          <button className="iconBtn" aria-label={light ? "Dark mode" : "Light mode"} onClick={toggleTheme}>
            <Icon name={light ? "moon" : "sun"} size={19} />
          </button>
          <button className="btn" onClick={() => inspect("run")}>
            <Icon name="terminal" size={16} />
            Run locally
          </button>
          <button className="btn primary" onClick={() => inspect("submit")}>
            <Icon name="plus" size={16} />
            Submit a kernel
          </button>
        </div>
      </div>
      <div className="scope">
        {rows.length > 0 && (
          <>
            <span>
              <Icon name="box" size={15} />
              Model: <b>{scope((r) => r.model)}</b>
            </span>
            <span>
              <Icon name="cpu" size={15} />
              Quant: <b>{scope((r) => r.quant)}</b>
            </span>
            <span>
              <Icon name="gpu" size={16} />
              GPU: <b>{gpu}</b>
            </span>
          </>
        )}
        <a href="#methodology">
          <Icon name="layers" size={15} />
          {suites.length} Official Suites
        </a>
        <span className={sealed ? "sealed" : ""}>
          <Icon name="shield" size={15} />
          {sealed ? "SHA-256 Sealed" : "SHA-256 Unsealed"}
        </span>
        <a className="methodLink" href="#methodology">
          <Icon name="book" size={16} />
          Methodology
          <Icon name="down" size={14} />
        </a>
      </div>
    </header>
  );
}

const summary = [
  ["qualityPct", "Top Quality", "%", "trophy"],
  ["soloTps", "Fastest Solo", "tok/s", "bolt"],
  ["c4AggTps", "Fastest C=4", "tok/s", "layers"],
  ["warmTtftMs", "Lowest Warm TTFT", "ms", "timer"],
] as const;

function Winners({ rows, inspect }: Pick<Props, "rows" | "inspect">) {
  return (
    <section className="winners" aria-label="Conforming leaders">
      {summary.map(([key, label, unit, icon]) => {
        const [winner, next] = rows
          .filter((r) => r.conforming && metric(r, key) !== null)
          .sort(compare(key, lower(key)));
        const a = winner?.[key] ?? null;
        const b = next?.[key] ?? null;
        let delta: string | undefined;
        if (a !== null && b !== null) {
          if (a === b) delta = "Tied";
          else if (key === "qualityPct") delta = "+" + fmt(a - b, 2) + " pp";
          else if (lower(key)) delta = "−" + fmt(b - a, 2) + " ms";
          else delta = b ? fmt(a / b, 2) + "×" : "+" + fmt(a, 2) + " " + unit;
        }
        return (
          <button
            key={key}
            className="panel winner"
            disabled={!winner}
            title={winner ? winner.engine + " · View receipt" : "No conforming result"}
            onClick={() => inspect(winner)}
          >
            <span className="kpiTitle">
              <Icon name={icon} />
              {label}
              <Icon name="external" size={15} />
            </span>
            <strong>
              {fmt(a, 2)}
              {winner && <span className={unit === "%" ? "pct" : ""}>{unit}</span>}
            </strong>
            <span className="kpiFoot">
              {winner ? <Engine row={winner} /> : "Unavailable"}
              {delta && (
                <span>
                  <b>{delta}</b> vs {next.engine}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </section>
  );
}

export function Dashboard(props: Props) {
  const { rows, inspect } = props;
  const datasets = [...new Set(rows.map((r) => r.datasetSha256))];
  const [dataset, setDataset] = useState(datasets[0]);
  const [query, setQuery] = useState("");
  const [gpu, setGpu] = useState("");
  const [only, setOnly] = useState(false);
  const [selection, setSelection] = useState<ReceiptRow | null>(null);
  const [pins, setPins] = useState<ReceiptRow[]>([]);
  const runs = rows.filter((r) => r.datasetSha256 === dataset);
  const gpus = [...new Set(runs.map((r) => r.gpu))];
  const filtered = runs.filter(
    (r) =>
      (!gpu || r.gpu === gpu) &&
      (!only || r.conforming) &&
      [
        r.engine,
        r.engineVersion,
        r.gpu,
        r.model,
        r.quant,
        r.kvDtype,
        r.drafter,
        r.profile,
        r.receiptSha256,
        ...r.badges,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const selected = selection && filtered.includes(selection) ? selection : null;
  const select = (row: ReceiptRow) => setSelection(row === selected ? null : row);
  const charts = { rows: filtered, selected, select };
  function reset() {
    setGpu("");
    setQuery("");
    setOnly(false);
  }
  const filters = (
    <div className="filters">
      <label className="search">
        <Icon name="search" size={16} />
        <input
          type="search"
          placeholder="Search engines…"
          aria-label="Filter receipts"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {gpus.length > 1 && (
        <select aria-label="GPU" value={gpu} onChange={(e) => setGpu(e.target.value)}>
          <option value="">All GPUs</option>
          {gpus.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      )}
      <label className="only">
        <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Conforming only
      </label>
    </div>
  );
  return (
    <>
      <Header {...props} rows={filtered.length ? filtered : runs} />
      {datasets.length > 1 && (
        <label className="dataset">
          Dataset SHA-256
          <select
            value={dataset}
            onChange={(e) => {
              setDataset(e.target.value);
              setPins([]);
              reset();
            }}
          >
            {datasets.map((d) => (
              <option value={d} key={d}>
                {d || "Missing digest"}
              </option>
            ))}
          </select>
        </label>
      )}
      {runs.length ? (
        <>
          <Winners rows={filtered} inspect={inspect} />
          <section className="visuals">
            <ParetoChart {...charts} />
            <RankedBars {...charts} />
          </section>
          <Leaderboard
            {...charts}
            inspect={inspect}
            pins={pins}
            setPins={setPins}
            filters={filters}
            reset={reset}
          />
        </>
      ) : (
        <p className="panel noResults">No reference runs published yet.</p>
      )}
    </>
  );
}
