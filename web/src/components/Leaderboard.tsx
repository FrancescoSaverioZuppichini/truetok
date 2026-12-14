import { useState, type ReactNode } from "react";
import type { ReceiptRow } from "../types";
import { compare, fmt, lower, metric, type Metric } from "../metrics";
import { Engine, signature, type ChartProps } from "./Engines";
import { suites } from "./Methodology";
import { Copy, Icon } from "./UI";

type Column = { key: Metric | "quant" | "kvDtype" | "drafter" | "proof"; name: string };
const overview: Column[] = [
  { key: "qualityPct", name: "Quality %" },
  { key: "soloTps", name: "Solo tok/s" },
  { key: "c4AggTps", name: "C=4 tok/s" },
  { key: "warmTtftMs", name: "Warm TTFT" },
  { key: "peakVramMib", name: "VRAM" },
  { key: "tpsPerWatt", name: "tok/s/W" },
  { key: "proof", name: "Proof" },
];
const breakdown: Column[] = [
  { key: "qualityPct", name: "Composite" },
  ...suites.slice(0, 6).map(({ key, label }) => ({ key, name: label })),
];
const hardware: Column[] = [
  { key: "quant", name: "Quant" },
  { key: "kvDtype", name: "KV" },
  { key: "drafter", name: "Drafter" },
  { key: "coldPrefillTps", name: "Cold Prefill" },
  { key: "peakVramMib", name: "Peak VRAM" },
  { key: "meanPowerW", name: "Mean Power" },
  { key: "emptyAnswerCount", name: "Empty Ans" },
  { key: "proof", name: "SHA-256" },
];
const views = { Overview: overview, "7-Suite Breakdown": breakdown, "Hardware & Config": hardware };
type View = keyof typeof views;
const isMetric = (key: Column["key"]): key is Metric =>
  !["quant", "kvDtype", "drafter", "proof"].includes(key);

function rankColumn(rows: ReceiptRow[], key: Metric) {
  const values = rows.map((r) => metric(r, key)).filter((v) => v !== null);
  const ordered = [...new Set(values)].sort((a, b) => (lower(key) ? a - b : b - a));
  // Equal measurements share a rank, regardless of the table's sort order.
  const ranks = new Map(ordered.map((value, index) => [value, index + 1]));
  return {
    best: ordered[0],
    worst: values.length >= 3 ? ordered.at(-1) : undefined,
    ranks,
  };
}

function Comparison({ pins, setPins }: Pick<Props, "pins" | "setPins">) {
  const [a, b] = pins;
  const changes = (["soloTps", "qualityPct", "agenticPct"] as const).map((key, index) => {
    const av = a[key],
      bv = b?.[key];
    const label = ["Solo speed", "Quality", "Agentic SWE"][index];
    const value =
      av === null || bv == null || (key === "soloTps" && !bv)
        ? null
        : key === "soloTps"
          ? fmt(av / bv, 2) + "×"
          : (av > bv ? "+" : "") + Number(fmt(av - bv, 2)) + " pp";
    return { label, value, change: value && av !== null && bv != null ? av - bv : 0 };
  });
  const description = (r: ReceiptRow) =>
    `${r.engine} ${r.engineVersion} · ${r.model} · ${r.quant} · ${r.gpu} · ${r.receiptSha256}`;
  return (
    <aside className="panel comparison">
      <div className="versus">
        {pins.map((r, i) => (
          <button
            key={r.id}
            title={r.engineVersion + " · Unpin"}
            onClick={() => setPins(pins.filter((p) => p !== r))}
          >
            <b>{i ? "B" : "A"}</b>
            <Engine row={r} />
            <Icon name="close" size={14} />
          </button>
        ))}
      </div>
      {b ? (
        <>
          <button
            className="swap"
            title="Swap A and B"
            aria-label="Swap A and B"
            onClick={() => setPins([b, a])}
          >
            A vs B ⇄
          </button>
          <div className="deltas">
            {changes.map(({ label, value, change }) => (
              <span key={label}>
                <b className={change === 0 ? "" : change > 0 ? "good" : "bad"}>{value ?? "—"}</b> {label}
              </span>
            ))}
          </div>
          <Copy
            label="Copy Markdown"
            value={
              `**truetok · ${a.engine} vs ${b.engine}**\n\n` +
              changes.map(({ label, value }) => `${value ?? "—"} ${label}`).join(" · ") +
              `\n\n- A: ${description(a)}\n- B: ${description(b)}`
            }
          />
          <button className="iconBtn" aria-label="Clear comparison" onClick={() => setPins([])}>
            <Icon name="close" />
          </button>
        </>
      ) : (
        <span>Pin a second engine to compare</span>
      )}
    </aside>
  );
}

function Measurement({
  row,
  field,
  column,
  view,
}: {
  row: ReceiptRow;
  field: Metric;
  column: ReturnType<typeof rankColumn>;
  view: View;
}) {
  const value = metric(row, field);
  if (value === null) return <>—</>;
  const { best, worst, ranks } = column;
  const rank = ranks.get(value);
  const tier = rank === 1 ? "best" : value === worst ? "worst" : rank === 2 ? "second" : "mid";
  const digits = field === "tpsPerWatt" ? 3 : field === "emptyAnswerCount" ? 0 : 2;
  const unit = field.endsWith("Pct")
    ? "%"
    : field === "peakVramMib"
      ? " GiB"
      : field === "warmTtftMs"
        ? " ms"
        : field === "meanPowerW"
          ? " W"
          : field === "coldPrefillTps"
            ? " tok/s"
            : "";
  const scale = field === "c4AggTps" ? row.c4ScalingX : field === "c8AggTps" ? row.c8ScalingX : null;
  return (
    <span className={"measurement " + tier} title={"Column rank " + rank}>
      {fmt(value, digits)}
      {unit}
      {scale !== null && <small title="Scaling vs C=1">{fmt(scale, 2)}×</small>}
      {view === "Overview" && (field === "qualityPct" || field === "soloTps") && (
        <span className="track">
          <i style={{ width: (100 * value) / (field === "qualityPct" ? 100 : best || 1) + "%" }} />
        </span>
      )}
    </span>
  );
}

interface Props extends ChartProps {
  inspect: (row: ReceiptRow) => void;
  pins: ReceiptRow[];
  setPins: (pins: ReceiptRow[]) => void;
  filters: ReactNode;
  reset: () => void;
}

export function Leaderboard({ rows, selected, select, inspect, pins, setPins, filters, reset }: Props) {
  const [view, setView] = useState<View>("Overview");
  const [sort, setSort] = useState<Metric>("qualityPct");
  const [asc, setAsc] = useState(false);
  const columns = [...views[view]];
  if (view === "Overview" && rows.some((r) => (r.c8AggTps ?? 0) > 0)) {
    columns.splice(3, 0, { key: "c8AggTps", name: "C=8 tok/s" });
  }
  const field = columns.some((c) => c.key === sort) ? sort : "qualityPct";
  const ascending = field === sort && asc;
  const ordered = [...rows].sort(compare(field, ascending));
  const rankings = new Map<Metric, ReturnType<typeof rankColumn>>();
  for (const { key } of columns) {
    if (isMetric(key)) rankings.set(key, rankColumn(rows, key));
  }
  return (
    <section id="leaderboard">
      {pins.length > 0 && <Comparison pins={pins} setPins={setPins} />}
      <div className="panel leaderboard">
        <div className="tableHead">
          <h2>
            <Icon name="chart" size={19} />
            Leaderboard<span className="count">{rows.length}</span>
          </h2>
          <div className="modes" role="group" aria-label="Table view">
            {(Object.keys(views) as View[]).map((name) => (
              <button
                key={name}
                aria-pressed={name === view}
                onClick={() => {
                  setView(name);
                  if (!views[name].some((c) => c.key === field)) {
                    setSort(name === "Hardware & Config" ? "peakVramMib" : "qualityPct");
                    setAsc(name === "Hardware & Config");
                  }
                }}
              >
                {name}
              </button>
            ))}
          </div>
          {filters}
          <div className="mobileSort">
            Sort by
            <select
              aria-label="Sort by"
              value={field}
              onChange={(e) => {
                const key = e.target.value as Metric;
                setSort(key);
                setAsc(lower(key));
              }}
            >
              {columns.map(
                ({ key, name }) =>
                  isMetric(key) && (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ),
              )}
            </select>
            <button className="iconBtn" aria-label="Reverse sort order" onClick={() => setAsc(!ascending)}>
              {ascending ? "↑" : "↓"}
            </button>
          </div>
        </div>
        {rows.length ? (
          <table className={view === "7-Suite Breakdown" ? "breakdown" : ""} aria-label={view}>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Engine</th>
                {columns.map(({ key, name }) =>
                  isMetric(key) ? (
                    <th
                      key={key}
                      aria-sort={key === field ? (ascending ? "ascending" : "descending") : "none"}
                    >
                      <button
                        onClick={() => {
                          setSort(key);
                          setAsc(field === key ? !ascending : lower(key));
                        }}
                      >
                        <span>{name}</span>
                        {key === field ? ascending ? "↑" : "↓" : <Icon name="sort" size={15} />}
                      </button>
                    </th>
                  ) : (
                    <th key={key}>{name}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {ordered.map((r, i) => {
                const pin = pins.indexOf(r);
                return (
                  <tr
                    key={r.id}
                    style={signature(r)}
                    className={selected === r ? "selected" : ""}
                    onClick={() => inspect(r)}
                  >
                    <td>
                      <div className="rank">
                        {i + 1}
                        <button
                          className="iconBtn"
                          aria-pressed={pin >= 0}
                          aria-label={(pin < 0 ? "Pin " : "Unpin ") + r.engine}
                          title={pin >= 0 ? "Unpin" : pins.length === 2 ? "Replace B" : "Pin to compare"}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPins(pin >= 0 ? pins.filter((p) => p !== r) : [...pins.slice(0, 1), r]);
                          }}
                        >
                          {pin >= 0 ? pin ? "B" : "A" : <Icon name="pin" size={15} />}
                        </button>
                      </div>
                    </td>
                    <td>
                      <button
                        className="engine"
                        aria-pressed={selected === r}
                        title="Highlight in both charts"
                        onClick={(e) => {
                          e.stopPropagation();
                          select(r);
                        }}
                      >
                        <Engine row={r} />
                        <small>
                          {r.engineVersion} {view === "Overview" && <span>{r.quant}</span>}
                        </small>
                        {!r.conforming && <small className="bad">Nonconforming</small>}
                      </button>
                    </td>
                    {columns.map(({ key, name }) => (
                      <td key={key} data-label={name}>
                        {key === "proof" ? (
                          <button
                            className="chip"
                            title={r.receiptSha256}
                            aria-label={"View SHA-256 receipt for " + r.engine}
                          >
                            <Icon name="shield" size={14} />
                            {r.receiptSha256.slice(0, 8) || "Inspect"}
                          </button>
                        ) : isMetric(key) ? (
                          <Measurement row={r} field={key} column={rankings.get(key)!} view={view} />
                        ) : (
                          r[key]
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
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
          Pin two engines to compare. Select an engine to highlight it or a digest to inspect the receipt.
        </div>
      </div>
    </section>
  );
}
