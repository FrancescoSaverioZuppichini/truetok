import React, { useEffect, useMemo, useState } from "react";
import { loadReceipts } from "./data";
import type { ReceiptRow } from "./types";
import { ParetoChart } from "./components/ParetoChart";
import { MultiThreadScales } from "./components/MultiThreadScales";
import { ReceiptDrawer } from "./components/ReceiptDrawer";

type SortKey =
  | "qualityPct"
  | "agenticPct"
  | "humanevalPct"
  | "bfclPct"
  | "rulerPct"
  | "reasoningPct"
  | "soloTps"
  | "warmTtftMs"
  | "c4AggTps"
  | "peakVramMib"
  | "tpsPerWatt";

export const App: React.FC = () => {
  const allRows = useMemo(() => loadReceipts(), []);
  const [search, setSearch] = useState("");
  const [gpuFilter, setGpuFilter] = useState("ALL");
  const [onlyConforming, setOnlyConforming] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("qualityPct");
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(allRows[0]?.id ?? null);
  const [drawerRow, setDrawerRow] = useState<ReceiptRow | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerRow(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const gpus = useMemo(
    () => ["ALL", ...Array.from(new Set(allRows.map((r) => r.gpu)))],
    [allRows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allRows.filter((r) => {
      if (onlyConforming && !r.conforming) return false;
      if (gpuFilter !== "ALL" && r.gpu !== gpuFilter) return false;
      if (!q) return true;
      return `${r.engine} ${r.engineVersion} ${r.gpu} ${r.model} ${r.quant} ${r.drafter} ${r.badges.join(" ")}`
        .toLowerCase()
        .includes(q);
    });
    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return sortAsc ? av - bv : bv - av;
    });
    return list;
  }, [allRows, search, gpuFilter, onlyConforming, sortKey, sortAsc]);

  const selectedRow =
    filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(k);
      setSortAsc(k === "warmTtftMs" || k === "peakVramMib");
    }
  };

  const p = (v: number | null) => (v !== null ? `${v.toFixed(1)}%` : "—");
  const n = (v: number | null, d = 1) => (v !== null ? v.toFixed(d) : "—");

  return (
    <div className="shell">
      {/* 00 / METROLOGY HERO INSTRUMENT */}
      <header className="hero-panel">
        <div className="hero-left">
          <div className="hero-eyebrow">
            <span className="cal-dot" />
            <span>PROTOCOL V2.0 · CRYPTOGRAPHICALLY VERIFIED KERNEL METROLOGY</span>
          </div>
          <div className="wordmark">
            <h1>truetok</h1>
            <span className="tagline">Real quality. Real throughput. Reproducible proof.</span>
          </div>
          <div className="hero-meta">
            <span><strong>{allRows.length}</strong> SEALED RECEIPTS</span>
            <span><strong>5</strong> FRONTIER SUITES (AGENTIC · HE+ · BFCL · RULER · MATH/GPQA)</span>
            <span><strong>SOLO + C=4/8</strong> MULTI-THREAD</span>
            <a className="btn" href="https://github.com/chenwainuo/truetok" target="_blank" rel="noreferrer">
              GITHUB / SUBMIT RECEIPT ↗
            </a>
          </div>
        </div>
        <div className="hero-art">
          <img src="/assets/metrology-instrument.jpg" alt="truetok Swiss metrology reference instrument" />
        </div>
      </header>

      {/* CALIBRATION FILTER STRIP */}
      <section className="cal-strip">
        <div className="cal-group">
          <span className="cal-label">Cohort</span>
          <select className="cal-select" value={gpuFilter} onChange={(e) => setGpuFilter(e.target.value)}>
            {gpus.map((g) => (
              <option key={g} value={g}>{g === "ALL" ? "All GPUs" : g}</option>
            ))}
          </select>
          <input
            className="cal-input"
            placeholder="Filter engine, quant, drafter..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label className="cal-toggle">
            <input
              type="checkbox"
              checked={onlyConforming}
              onChange={(e) => setOnlyConforming(e.target.checked)}
            />
            Conforming only
          </label>
        </div>
        <div className="cal-group">
          <span className="sub-code">Click any row to inspect SHA-256 certificate</span>
        </div>
      </section>

      {allRows.length === 0 ? (
        <div className="empty-state">
          <div style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
            Calibration Chamber Armed — Awaiting First Verified Receipts
          </div>
          <p style={{ color: "var(--ink-muted)", maxWidth: 620, margin: "0 auto 16px", fontSize: 13.5 }}>
            No synthetic placeholder rows are ever displayed on truetok. Run <code>truetok eval --tier core</code> on real hardware and commit the sealed <code>receipt.json</code> into <code>receipts/</code>.
          </p>
          <div className="cmd-box" style={{ maxWidth: 680, margin: "0 auto", textAlign: "left" }}>
            {`truetok eval --url http://127.0.0.1:8080/v1 --model qwen4-35b-a3b --engine qwen4_fast --tier core --out receipts/rtx3090_qwen4_fast.json`}
          </div>
        </div>
      ) : (
        <>
          {/* 01 + 02 INSTRUMENTATION ROW */}
          <section className="viz-grid">
            <ParetoChart
              rows={filtered}
              selectedId={selectedRow?.id ?? null}
              onSelect={(r) => setSelectedId(r.id)}
            />
            <MultiThreadScales row={selectedRow} />
          </section>

          {/* 03 VERIFIED LEADERBOARD TABLE */}
          <section className="panel">
            <div className="panel-head">
              <div className="panel-title">
                <span className="sec-num">03</span> Verified Engine &amp; Kernel Leaderboard ({filtered.length})
              </div>
              <span className="sub-code">Sorted by {sortKey} ({sortAsc ? "asc" : "desc"})</span>
            </div>
            <div className="table-wrap">
              <table className="board">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Engine / Build</th>
                    <th>GPU</th>
                    <th>Model / Quant</th>
                    <th>Badges</th>
                    <th className="r" onClick={() => toggleSort("qualityPct")}>Quality %</th>
                    <th className="r" onClick={() => toggleSort("agenticPct")}>Agentic</th>
                    <th className="r" onClick={() => toggleSort("humanevalPct")}>HE+</th>
                    <th className="r" onClick={() => toggleSort("bfclPct")}>BFCL</th>
                    <th className="r" onClick={() => toggleSort("rulerPct")}>RULER</th>
                    <th className="r" onClick={() => toggleSort("reasoningPct")}>Math/GPQA</th>
                    <th className="r" onClick={() => toggleSort("soloTps")}>Solo tok/s</th>
                    <th className="r" onClick={() => toggleSort("warmTtftMs")}>Warm TTFT</th>
                    <th className="r" onClick={() => toggleSort("c4AggTps")}>MT C=4</th>
                    <th className="r" onClick={() => toggleSort("peakVramMib")}>Peak VRAM</th>
                    <th className="r" onClick={() => toggleSort("tpsPerWatt")}>tok/s/W</th>
                    <th>Proof</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r, i) => {
                    const sel = selectedRow?.id === r.id;
                    return (
                      <tr
                        key={r.id}
                        className={sel ? "selected" : ""}
                        onClick={() => {
                          setSelectedId(r.id);
                          setDrawerRow(r);
                        }}
                      >
                        <td className="num">
                          <span className="idx-pip" />
                          {String(i + 1).padStart(2, "0")}
                        </td>
                        <td>
                          <div className="engine-name">{r.engine}</div>
                          <div className="sub-code">{r.engineVersion} · {r.drafter}</div>
                        </td>
                        <td className="sub-code">{r.gpu}</td>
                        <td>
                          <div className="sub-code" style={{ color: "var(--ink)" }}>{r.model}</div>
                          <div className="sub-code">{r.quant} · kv:{r.kvDtype}</div>
                        </td>
                        <td>
                          {r.badges.slice(0, 3).map((b) => (
                            <span
                              key={b}
                              className={`badge ${b === "LOSSY-SPEC" || b === "CACHE-TAINTED" || b === "QUALITY-WARN" ? "bad" : "ok"}`}
                            >
                              {b}
                            </span>
                          ))}
                        </td>
                        <td className="r num" style={{ fontWeight: 700 }}>{p(r.qualityPct)}</td>
                        <td className="r num">{p(r.agenticPct)}</td>
                        <td className="r num">{p(r.humanevalPct)}</td>
                        <td className="r num">{p(r.bfclPct)}</td>
                        <td className="r num">{p(r.rulerPct)}</td>
                        <td className="r num">{p(r.reasoningPct)}</td>
                        <td className="r num" style={{ fontWeight: 600 }}>{n(r.soloTps, 1)}</td>
                        <td className="r num">{r.warmTtftMs !== null ? `${r.warmTtftMs.toFixed(0)}ms` : "—"}</td>
                        <td className="r num">
                          {r.c4AggTps ? `${r.c4AggTps.toFixed(0)}${r.c4ScalingX ? ` (${r.c4ScalingX}×)` : ""}` : "—"}
                        </td>
                        <td className="r num">
                          {r.peakVramMib > 0 ? `${(r.peakVramMib / 1024).toFixed(1)}G` : "—"}
                        </td>
                        <td className="r num">{n(r.tpsPerWatt, 2)}</td>
                        <td>
                          <span className="sha-chip">{r.receiptSha256.slice(0, 8)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <ReceiptDrawer row={drawerRow} onClose={() => setDrawerRow(null)} />
    </div>
  );
};
