import { useState } from "react";
import type { ReceiptRow } from "../types";
import { compare, fmt, frontier, lower, metric, points, type Metric } from "../metrics";
import { ParetoChart } from "./ParetoChart";
import { MultiThreadScales } from "./MultiThreadScales";
import { suites } from "./Methodology";
import { Icon, Seal } from "./UI";

type Inspect = (row: ReceiptRow) => void;
const summary = [
  ["qualityPct", "Top quality", "%", "scan"],
  ["soloTps", "Fastest solo", "tok/s", "pulse"],
  ["warmTtftMs", "Lowest warm TTFT", "ms", "timer"],
  ["c4AggTps", "Fastest C=4", "tok/s", "layers"],
] as const;
const metrics = [
  ["qualityPct", "Quality", "pp"],
  ["soloTps", "Solo", "tok/s"],
  ["warmTtftMs", "Warm TTFT", "ms"],
  ["c4AggTps", "C=4", "tok/s"],
  ["peakVramMib", "VRAM", "GiB"],
  ["tpsPerWatt", "tok/s/W", "tok/s/W"],
] as const;
const columns: [Metric, string, string][] = [
  ...metrics.map(([key, label, unit]): [Metric, string, string] => [
    key,
    label,
    key === "qualityPct" ? "%" : unit,
  ]),
  ["c8AggTps", "C=8", "tok/s"],
  ...suites.slice(0, 5).map(({ label: name, key }): [Metric, string, string] => [key, name, "%"]),
];

function Telemetry({ rows, inspect }: { rows: ReceiptRow[]; inspect: Inspect }) {
  const conforming = rows.filter((r) => r.conforming);
  const leader = frontier(points(conforming, "soloTps"), "soloTps")[0]?.row;
  return (
    <section className="panel telemetry" aria-label="Conforming leaders">
      <button
        className="leader"
        disabled={!leader}
        title="Highest quality on the conforming solo frontier, breaking ties by speed"
        onClick={() => inspect(leader)}
      >
        <Seal />
        <small>
          <Icon name="chart" />
          Frontier engine
        </small>
        <strong>{leader?.engine ?? "—"}</strong>
        <span>{leader?.gpu ?? "No qualifying run"}</span>
      </button>
      {summary.map(([key, label, unit, icon]) => {
        const winner = conforming.filter((r) => r[key] !== null).sort(compare(key, lower(key)))[0];
        return (
          <button
            key={key}
            disabled={!winner}
            onClick={() => inspect(winner)}
            title={winner ? winner.engine + " · View receipt" : "No conforming measurement"}
          >
            <small>
              <Icon name={icon} size={17} />
              {label}
            </small>
            <strong>
              {fmt(winner?.[key] ?? null)} {winner && <em>{unit}</em>}
            </strong>
            <span>{winner?.engine ?? "Unavailable"}</span>
          </button>
        );
      })}
    </section>
  );
}

function Comparison({
  pins,
  toggle,
  reset,
  canCompare,
}: {
  canCompare: boolean;
  pins: ReceiptRow[];
  toggle: Inspect;
  reset: () => void;
}) {
  const [a, b] = pins;
  return (
    <aside className="panel comparison">
      <div className="versus">
        {pins.map((r, i) => (
          <button
            key={r.sourceFile}
            title={r.engineVersion + " · " + r.gpu + " · Unpin"}
            onClick={() => toggle(r)}
          >
            <b>{i ? "B" : "A"}</b>
            {r.engine}
            <Icon name="close" size={13} />
          </button>
        ))}
        {b ? (
          <small>Δ B − A</small>
        ) : (
          <span>{canCompare ? "Pin a second run to compare" : "Only one run in this dataset"}</span>
        )}
        <button className="iconBtn" aria-label="Clear comparison" onClick={reset}>
          <Icon name="close" />
        </button>
      </div>
      {b && (
        <div className="deltas">
          {metrics.map(([key, label, unit]) => {
            const av = metric(a, key),
              bv = metric(b, key);
            const delta = av === null || bv === null ? null : bv - av;
            const change = delta && (lower(key) ? -delta : delta);
            return (
              <div key={key}>
                <small>{label} Δ</small>
                <span className={!change ? "" : change > 0 ? "improved" : "bad"}>
                  {delta === null
                    ? "—"
                    : (delta > 0 ? "+" : "") +
                      fmt(delta, key === "tpsPerWatt" ? 3 : 2) +
                      " " +
                      (key === "tpsPerWatt" ? "" : unit)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}

function badgeClass(badge: string) {
  if (/LOSSY|TAINTED/.test(badge)) return "bad";
  if (badge.includes("WARN")) return "warn";
  return badge === "0-DIFF" || badge === "QUALITY-PASS" ? "good" : "";
}

export function Badges({ row, showStatus = false }: { row: ReceiptRow; showStatus?: boolean }) {
  return (
    <div className="badges">
      {(showStatus || !row.conforming || !row.badges.length) && (
        <span className={row.conforming ? "good" : "bad"}>
          {row.conforming ? "Conforming" : "Nonconforming"}
        </span>
      )}
      {row.badges.map((b) => (
        <span key={b} className={badgeClass(b)}>
          {b}
        </span>
      ))}
    </div>
  );
}

export function Dashboard({ rows, inspect }: { rows: ReceiptRow[]; inspect: Inspect }) {
  const [query, setQuery] = useState("");
  const [gpu, setGpu] = useState("");
  const [only, setOnly] = useState(false);
  const [key, setKey] = useState<Metric>("qualityPct");
  const [asc, setAsc] = useState(false);
  const [selection, select] = useState<ReceiptRow | null>(null);
  const [pins, setPins] = useState<ReceiptRow[]>([]);
  const datasets = [...new Set(rows.map((r) => r.datasetSha256))];
  const [dataset, setDataset] = useState(datasets[0]);
  const filtered = rows
    .filter(
      (r) =>
        r.datasetSha256 === dataset &&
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
    )
    .sort(compare(key, asc));
  const selected = selection && filtered.includes(selection) ? selection : filtered[0];
  function toggle(r: ReceiptRow) {
    setPins(pins.includes(r) ? pins.filter((p) => p !== r) : [...pins.slice(0, 1), r]);
  }
  function reset() {
    setGpu("");
    setQuery("");
    setOnly(false);
  }
  return (
    <>
      {pins.length > 0 && (
        <Comparison
          canCompare={rows.filter((r) => r.datasetSha256 === dataset).length > 1}
          pins={pins}
          toggle={toggle}
          reset={() => setPins([])}
        />
      )}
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
      {selected && (
        <>
          <Telemetry rows={filtered} inspect={inspect} />
          <section className="visuals">
            <ParetoChart rows={filtered} selected={selected} select={select} />
            <MultiThreadScales row={selected} inspect={() => inspect(selected)} />
          </section>
        </>
      )}
      <section className="panel leaderboard">
        <div className="panelHead">
          <h2>
            <Icon name="chart" />
            Leaderboard
          </h2>
          <span className="count">
            {filtered.length} sealed receipt{filtered.length === 1 ? "" : "s"}
          </span>
          <div className="filters">
            <label className="search">
              <Icon name="search" size={16} />
              <input
                type="search"
                placeholder="Engine, model, quant…"
                aria-label="Filter receipts"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select aria-label="GPU" value={gpu} onChange={(e) => setGpu(e.target.value)}>
              <option value="">All GPUs</option>
              {[...new Set(rows.filter((r) => r.datasetSha256 === dataset).map((r) => r.gpu))].map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            <label>
              <input type="checkbox" checked={only} onChange={() => setOnly(!only)} /> Conforming only
            </label>
          </div>
        </div>
        {selected ? (
          <div className="tableWrap">
            <table>
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Engine / Build</th>
                  <th>Receipt</th>
                  {columns.map(([k, name, unit]) => (
                    <th key={k} aria-sort={k === key ? (asc ? "ascending" : "descending") : "none"}>
                      <button
                        onClick={() => {
                          setKey(k);
                          setAsc(key === k ? !asc : lower(k));
                        }}
                      >
                        {k === "tpsPerWatt" ? "Efficiency" : name} {k !== key ? "↕" : asc ? "↑" : "↓"}
                        <small>{unit}</small>
                      </button>
                    </th>
                  ))}
                  <th>GPU</th>
                  <th>Model / Quant</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, i) => {
                  const pinned = pins.indexOf(r);
                  return (
                    <tr
                      key={r.sourceFile}
                      className={r === selected ? "selected" : ""}
                      onClick={() => {
                        select(r);
                        inspect(r);
                      }}
                    >
                      <td>
                        <div className="rank">
                          {String(i + 1).padStart(2, "0")}
                          <button
                            className="iconBtn"
                            aria-pressed={pinned >= 0}
                            aria-label={"Pin " + r.engine}
                            title={pinned >= 0 ? "Unpin" : pins.length === 2 ? "Replace B" : "Pin to compare"}
                            onClick={(e) => {
                              e.stopPropagation();
                              select(r);
                              toggle(r);
                            }}
                          >
                            {pinned >= 0 ? pinned ? "B" : "A" : <Icon name="pin" size={16} />}
                          </button>
                        </div>
                      </td>
                      <td>
                        <button
                          className="engine"
                          onClick={(e) => {
                            e.stopPropagation();
                            select(r);
                          }}
                          title="Show in both charts"
                        >
                          {r.engine}
                        </button>
                        <small>
                          {r.engineVersion} · {r.quant}
                        </small>
                        <Badges row={r} />
                      </td>
                      <td>
                        <button
                          className="chip"
                          title="View receipt"
                          aria-label={"View SHA-256 receipt for " + r.engine}
                        >
                          <Icon name="shield" size={14} />
                          {r.receiptSha256.slice(0, 8) || "Inspect"}
                        </button>
                      </td>
                      {columns.map(([k]) => (
                        <td key={k}>{fmt(metric(r, k), k === "tpsPerWatt" ? 3 : 1)}</td>
                      ))}
                      <td>{r.gpu}</td>
                      <td>
                        {r.model}
                        <small>
                          {r.quant} · KV {r.kvDtype} · {r.drafter}
                        </small>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="noResults">
            No matching receipts.{" "}
            <button className="btn" onClick={reset}>
              Reset filters
            </button>
          </div>
        )}
        <div className="tableFoot">
          <Icon name="pin" size={15} />
          {rows.length > 1 && "Pin two runs to compare. "}Select an engine to update the charts or a digest to
          inspect the receipt.
        </div>
      </section>
    </>
  );
}
