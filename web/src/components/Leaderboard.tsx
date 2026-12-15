import { useState, type ReactNode } from "react";
import type { ReceiptRow } from "../types";
import { compare, fmt, formatMetric, lower, metric, type Metric } from "../metrics";
import { Engine, EngineLogo, type ChartProps } from "./Engines";
import { suites } from "./Methodology";
import { Copy, Icon } from "./UI";

type Column = { key: Metric | "kvDtype" | "drafter" | "proof"; name: string };
const overview: Column[] = [
  { key: "qualityPct", name: "Quality %" },
  { key: "soloTps", name: "Solo tok/s" },
  { key: "c4AggTps", name: "C=4 tok/s" },
  { key: "warmTtftMs", name: "Cache TTFT" },
  { key: "totalTokens", name: "Tokens" },
  { key: "runTimeSec", name: "Run time" },
  { key: "peakVramMib", name: "VRAM" },
  { key: "tpsPerWatt", name: "tok/s/W" },
];
const breakdown: Column[] = suites
  .filter(({ key }) => key !== "rulerPct")
  .map(({ key, label }) => ({ key, name: label }));
const hardware: Column[] = [
  { key: "rulerPct", name: "128K RULER" },
  { key: "cacheSpeedupX", name: "128K Cache" },
  { key: "coldPrefillTps", name: "128K Prefill" },
  { key: "c4ScalingX", name: "C=4 Scale" },
  { key: "meanPowerW", name: "Power" },
  { key: "kvDtype", name: "KV" },
  { key: "drafter", name: "Drafter" },
  { key: "emptyAnswerCount", name: "Empty" },
];

const haikuRef: Partial<Record<Column["key"], string>> = {
  qualityPct: "88.6%*",
  humanevalPct: "96.7%",
  rulerPct: "100%",
  reasoningPct: "90.0%",
  everydayPct: "79.2%",
  kvDtype: "cloud",
  drafter: "cloud",
};
const views = { Overview: overview, "Suite Breakdown": breakdown, "Hardware & Telemetry": hardware };
type View = keyof typeof views;
const isMetric = (key: Column["key"]): key is Metric => !["kvDtype", "drafter", "proof"].includes(key);

function rankColumn(rows: ReceiptRow[], key: Metric) {
  const values = rows.map((r) => metric(r, key)).filter((v) => v !== null);
  const ordered = [...new Set(values)].sort((a, b) => (lower(key) ? a - b : b - a));
  // Equal measurements share a rank, regardless of the table's sort order.
  const ranks = new Map(ordered.map((value, index) => [value, index + 1]));
  return {
    max: Math.max(...values),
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
          : (av > bv ? "+" : "") + Number(fmt(av - bv, 1)) + " pp";
    return { label, value };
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
            {changes.map(({ label, value }) => (
              <span key={label}>
                <b>{value ?? "—"}</b> {label}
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
  sorted,
}: {
  row: ReceiptRow;
  field: Metric;
  column: ReturnType<typeof rankColumn>;
  sorted: boolean;
}) {
  const value = metric(row, field);
  if (value === null) return <span className="missing">—</span>;
  if (field === "totalTokens") {
    return <span className="measurement second">{formatMetric(field, value)}</span>;
  }
  const { max, worst, ranks } = column;
  const rank = ranks.get(value)!;
  const tier =
    rank === 1 ? "best" : value === worst ? "last" : rank === 2 ? "second" : rank === 3 ? "third" : "";
  const scale = field === "c4AggTps" ? row.c4ScalingX : field === "c8AggTps" ? row.c8ScalingX : null;
  const description = [
    "Column rank " + rank,
    lower(field) ? "Lower is better" : "Higher is better",
    scale !== null && formatMetric("c4ScalingX", scale) + " vs C=1",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <span className={"measurement " + tier} title={description}>
      {field === "emptyAnswerCount" && value > 0 && (
        <span className="warn" aria-label="Empty answers detected">
          △{" "}
        </span>
      )}
      {formatMetric(field, value)}
      {sorted && max > 0 && <i style={{ width: (100 * value) / max + "%" }} />}
    </span>
  );
}

interface Props extends ChartProps {
  inspect: (row: ReceiptRow) => void;
  pins: ReceiptRow[];
  setPins: (pins: ReceiptRow[]) => void;
  filters: ReactNode;
  reset: () => void;
  bf16Ref?: ReceiptRow | null;
  tier?: "core" | "full";
}

export function Leaderboard({
  rows,
  active,
  highlight,
  inspect,
  pins,
  setPins,
  filters,
  reset,
  bf16Ref,
  tier = "core",
}: Props) {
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
          <div className="title">
            <span className="eyebrow">Table 1 · Ranked per column</span>
            <h2>
              Leaderboard<span className="count">{rows.length}</span>
            </h2>
          </div>
          <div className="modes" role="group" aria-label="Table view">
            {(Object.keys(views) as View[]).map((name) => (
              <button
                key={name}
                aria-pressed={name === view}
                aria-label={name}
                onClick={() => {
                  setView(name);
                  if (!views[name].some((c) => c.key === field)) {
                    setSort(
                      name === "Hardware & Telemetry"
                        ? "peakVramMib"
                        : name === "Overview"
                          ? "qualityPct"
                          : "agenticPct",
                    );
                    setAsc(name === "Hardware & Telemetry");
                  }
                }}
              >
                <span>{name}</span>
                <span className="compactView">
                  {name === "Overview" ? name : name === "Suite Breakdown" ? "Suites" : "Hardware"}
                </span>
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
          <div className="tableWrap">
            <table className={view === "Overview" ? undefined : "detailTable"} aria-label={view}>
            <thead>
              <tr>
                <th aria-label="Rank">#</th>
                <th>Engine</th>
                {columns.map(({ key, name }) =>
                  isMetric(key) ? (
                    <th
                      key={key}
                      title={lower(key) ? "Lower is better" : "Higher is better"}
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
                    className={active === r ? "selected" : ""}
                    onMouseEnter={() => highlight(r)}
                    onMouseLeave={() => highlight(null)}
                    onFocus={(e) => {
                      if (e.target.matches(":focus-visible")) highlight(r);
                    }}
                    onBlur={() => highlight(null)}
                    onClick={() => inspect(r)}
                  >
                    <td>
                      <div className="rank">
                        <span className="rankNo">{String(i + 1).padStart(2, "0")}</span>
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
                      <button className="engine" aria-label={"View receipt for " + r.engine}>
                        <EngineLogo row={r} size={24} />
                        <span>
                          <strong>{r.engine}</strong>
                          <small title={r.engineVersion + " · " + r.quant}>
                            {r.engineVersion} · {r.quant}
                          </small>
                          {!r.conforming && <small className="bad">Nonconforming</small>}
                        </span>
                      </button>
                    </td>
                    {columns.map(({ key, name }) => (
                      <td key={key} data-label={name} className={key === "proof" ? "proofCell" : undefined}>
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
                          <Measurement
                            row={r}
                            field={key}
                            column={rankings.get(key)!}
                            sorted={field === key}
                          />
                        ) : (
                          r[key]
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {bf16Ref && (
                <tr
                  className="cloudRow bf16Row"
                  title="Official unquantized BF16 Qwen/Qwen4-35B-A3B reference measured on RTX PRO 6000 (96 GB) via official vLLM recipe. Click to inspect its SHA-256 receipt."
                  onClick={() => inspect(bf16Ref)}
                >
                  <td>
                    <div className="rank">
                      <span className="cloudTag bf16Tag">BF16</span>
                    </div>
                  </td>
                  <td>
                    <button className="engine" aria-label="View receipt for Official Qwen4 BF16">
                      <EngineLogo row={bf16Ref} size={24} />
                      <span>
                        <strong>Qwen4 BF16</strong>
                        <small>Unquantized reference · {bf16Ref.gpu.replace(/^NVIDIA /, "")} · {bf16Ref.engineVersion}</small>
                      </span>
                    </button>
                  </td>
                  {columns.map(({ key, name }) => {
                    const val = isMetric(key) ? metric(bf16Ref, key) : null;
                    const text =
                      key === "proof"
                        ? bf16Ref.receiptSha256.slice(0, 8)
                        : isMetric(key)
                          ? val !== null
                            ? formatMetric(key, val)
                            : null
                          : bf16Ref[key];
                    return (
                      <td key={key} data-label={name} className={key === "proof" ? "proofCell" : undefined}>
                        <span className={text ? "cloudVal bf16Val" : "missing"}>{text ?? "—"}</span>
                      </td>
                    );
                  })}
                </tr>
              )}
              {tier === "core" && (
                <tr
                  className="cloudRow"
                  title="Cloud API reference measured via claude -p on 3 non-RULER text suites (HE+ 96.7%, MATH/GPQA 90.0%, Everyday 79.2%; RULER 100%). Agentic & BFCL omitted (no native OpenAI tool schema)."
                >
                  <td>
                    <div className="rank">
                      <span className="cloudTag">REF</span>
                    </div>
                  </td>
                  <td>
                    <div className="engine">
                      <EngineLogo row={{ engine: "Claude Haiku 5.5", logoUrl: "" } as ReceiptRow} size={24} />
                      <span>
                        <strong>Claude Haiku 5.5</strong>
                        <small>Cloud API reference · 3-suite text avg*</small>
                      </span>
                    </div>
                  </td>
                  {columns.map(({ key, name }) => (
                    <td key={key} data-label={name} className={key === "proof" ? "proofCell" : undefined}>
                      <span className={haikuRef[key] ? "cloudVal" : "missing"}>{haikuRef[key] ?? "—"}</span>
                    </td>
                  ))}
                </tr>
              )}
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
          Pin two engines to compare
          <span className="footHint">· &nbsp; Select a row to inspect its receipt</span>
          <span className="bestKey">Column leader</span>
        </div>
      </div>
    </section>
  );
}
