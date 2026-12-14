import { useMemo, useState } from "react";
import type { ReceiptRow } from "../types";
import { Leaderboard } from "./Leaderboard";
import { ParetoChart } from "./ParetoChart";
import { suites } from "./Methodology";
import { Icon, repo } from "./UI";

interface Props {
  rows: ReceiptRow[];
  inspect: (target: ReceiptRow | "submit" | "run") => void;
  light: boolean;
  toggleTheme: () => void;
}

function Header({
  rows,
  allRows,
  inspect,
  light,
  toggleTheme,
  gpus,
  gpu,
  chooseGpu,
}: Props & {
  allRows: ReceiptRow[];
  gpus: string[];
  gpu: string;
  chooseGpu: (gpu: string) => void;
}) {
  const scopeSource = rows.length ? rows : allRows;
  function scope(get: (r: ReceiptRow) => string) {
    return [...new Set(scopeSource.map(get))].join(" / ");
  }
  return (
    <header>
      <div className="topbar">
        <a href="#top" className="brand">
          <svg viewBox="0 0 36 32" width="29" height="26" aria-hidden="true" fill="currentColor">
            <path d="M7 2h29l-3.6 6.4H3.4zM11.5 11H19L8.5 30H1zM22.4 11H30L19.5 30H12z" />
          </svg>
          truetok
        </a>
        <h1>Local LLM kernel benchmarks</h1>
        <div className="tools">
          <a className="iconBtn" href={repo} target="_blank" rel="noreferrer" aria-label="GitHub">
            <Icon name="github" size={19} />
          </a>
          <button className="iconBtn" aria-label={light ? "Dark mode" : "Light mode"} onClick={toggleTheme}>
            <Icon name={light ? "moon" : "sun"} size={19} />
          </button>
          <button
            className="btn run"
            aria-label="Run locally"
            title="Run locally"
            onClick={() => inspect("run")}
          >
            <Icon name="terminal" size={16} />
            <span>Run locally</span>
          </button>
          <button className="btn primary" onClick={() => inspect("submit")}>
            <Icon name="plus" size={16} />
            Submit a kernel
          </button>
        </div>
      </div>
      <section className="rig" aria-label="Benchmark scope">
        <div role="tablist" aria-label="Target GPU" className="gpuBar">
          {gpus.map((name) => {
            const matched = allRows.filter((r) => r.gpu === name);
            const count = matched.length;
            const vramGb = matched[0]?.vramTotalMib
              ? Math.round(matched[0].vramTotalMib / 1024)
              : name.includes("5090")
                ? 32
                : name.includes("3090") || name.includes("4090")
                  ? 24
                  : null;
            const vendor = name.match(/^NVIDIA (GeForce )?/)?.[0].trim();
            return (
              <button
                key={name}
                role="tab"
                aria-selected={gpu === name}
                className={`gpuTab${count === 0 ? " queued" : ""}`}
                title={name}
                onClick={() => chooseGpu(name)}
              >
                <span className="led" aria-hidden="true" />
                <span className="gpuName">
                  {vendor && <small>{vendor}</small>}
                  <strong>{name.replace(/^NVIDIA (GeForce )?/, "")}</strong>
                </span>
                <span className="gpuMeta">
                  {vramGb && <b>{vramGb} GB</b>}
                  <span>{count > 0 ? `${count} engine${count === 1 ? "" : "s"}` : "Queued"}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="scope">
          {scopeSource.length > 0 && (
            <>
              <span className="field">
                <small>Model</small>
                <b>{scope((r) => r.model)}</b>
              </span>
              <span className="field">
                <small>Quant</small>
                <b>{scope((r) => r.quant)}</b>
              </span>
            </>
          )}
          <a className="field methodLink" href="#methodology">
            <small>Protocol</small>
            <b>
              {suites.length} suites <span aria-hidden="true">↓</span>
            </b>
          </a>
        </div>
      </section>
    </header>
  );
}

export function Dashboard(props: Props) {
  const { rows, inspect } = props;
  const datasets = [...new Set(rows.map((r) => r.datasetSha256))];
  const [dataset, setDataset] = useState(datasets[0]);
  const [query, setQuery] = useState("");
  const [gpuFilter, setGpu] = useState("");
  const [only, setOnly] = useState(false);
  const [hover, highlight] = useState<ReceiptRow | null>(null);
  const [selection, setSelection] = useState<ReceiptRow | null>(null);
  const [pins, setPins] = useState<ReceiptRow[]>([]);
  const runs = useMemo(() => rows.filter((r) => r.datasetSha256 === dataset), [rows, dataset]);
  const gpus = [...new Set([...runs.map((r) => r.gpu), "NVIDIA GeForce RTX 5090"])];
  const gpu = gpuFilter || gpus[0];
  const scoped = useMemo(() => runs.filter((r) => r.gpu === gpu), [runs, gpu]);
  const filtered = useMemo(
    () =>
      scoped.filter(
        (r) =>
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
      ),
    [scoped, only, query],
  );
  const selected = selection && filtered.includes(selection) ? selection : null;
  const select = (row: ReceiptRow) => setSelection(row === selected ? null : row);
  const active = hover && filtered.includes(hover) ? hover : selected;
  const charts = { rows: filtered, selected, select, active, highlight };
  function chooseGpu(name: string) {
    if (name === gpu) return;
    setGpu(name);
    setPins([]);
    setSelection(null);
    highlight(null);
  }
  function reset() {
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
      <label className="only">
        <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Conforming only
      </label>
    </div>
  );
  return (
    <>
      <Header {...props} rows={scoped} allRows={runs} gpus={gpus} gpu={gpu} chooseGpu={chooseGpu} />
      {datasets.length > 1 && (
        <label className="dataset">
          Dataset SHA-256
          <select
            value={dataset}
            onChange={(e) => {
              setDataset(e.target.value);
              setPins([]);
              setGpu("");
              setSelection(null);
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
      {scoped.length ? (
        <>
          <ParetoChart {...charts} />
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
        <div className="panel queuedState">
          <span className="eyebrow">Next on the bench</span>
          <h3>{gpu.replace(/^NVIDIA (GeForce )?/, "")} results queued</h3>
          <p>10-engine Blackwell sweep is next up on this exact 7-suite protocol.</p>
          <div className="actions">
            {gpus[0] && gpus[0] !== gpu && (
              <button className="btn" onClick={() => chooseGpu(gpus[0])}>
                View {gpus[0].replace(/^NVIDIA (GeForce )?/, "")}
              </button>
            )}
            <button className="btn primary" onClick={() => inspect("submit")}>
              Submit a kernel
            </button>
          </div>
        </div>
      )}
    </>
  );
}
