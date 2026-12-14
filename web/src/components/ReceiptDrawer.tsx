import { useEffect, useState } from "react";
import type { ReceiptRow } from "../types";
import { fmt } from "../metrics";
import { original, validDigest, verify } from "../proof";
import { Command, Copy, Icon, Modal, Seal } from "./UI";
import { suites } from "./Methodology";

function badgeClass(badge: string) {
  if (/LOSSY|TAINTED/.test(badge)) return "bad";
  if (badge.includes("WARN")) return "warn";
  return badge === "0-DIFF" || badge === "QUALITY-PASS" ? "good" : "";
}

function Badges({ row, showStatus = false }: { row: ReceiptRow; showStatus?: boolean }) {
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

function Fingerprint({ digest }: { digest: string }) {
  return (
    <div className="proofArt">
      <Seal>
        {validDigest(digest) && (
          <svg viewBox="-50 -50 100 100" aria-label="SHA-256 visual fingerprint" role="img">
            {Array.from(digest, (char, i) => {
              const n = parseInt(char, 16);
              return (
                <path
                  key={i}
                  transform={`rotate(${(i * 360) / 64})`}
                  d={`M0 -${15 + (n % 4)} V-${24 + n * 1.45}`}
                  stroke={i % 8 === 0 ? "var(--secondary)" : "currentColor"}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
              );
            })}
            <circle r="10" fill="none" stroke="currentColor" />
            <circle r="4" fill="var(--secondary)" />
          </svg>
        )}
      </Seal>
    </div>
  );
}

function Digest({ digest }: { digest: string }) {
  return (
    <>
      <div className="subhead">
        SHA-256 digest <Copy value={digest} label="Copy digest" />
      </div>
      <div className="digest">
        {digest.match(/.{8}/g)?.map((block, i) => (
          <code key={i}>{block}</code>
        ))}
      </div>
    </>
  );
}

function Deployment({ row }: { row: ReceiptRow }) {
  return (
    <section className="deployment">
      <h3>Links &amp; One-Line Deploy</h3>
      <div className="actions">
        {/^https?:\/\//.test(row.engineRepo) && (
          <a className="btn" href={row.engineRepo} target="_blank" rel="noreferrer">
            <Icon name="github" size={16} /> GitHub <Icon name="external" size={14} />
          </a>
        )}
        {/^https?:\/\//.test(row.hfUrl) && (
          <a className="btn" href={row.hfUrl} target="_blank" rel="noreferrer">
            <Icon name="box" size={16} /> HuggingFace <Icon name="external" size={14} />
          </a>
        )}
      </div>
      {row.deployCmd ? <Command value={row.deployCmd} /> : <p>No deploy command available.</p>}
    </section>
  );
}

function Verifier({ row }: { row: ReceiptRow }) {
  const [source, setSource] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setError("");
    setMessage("");
    setSource("");
    async function calculate() {
      const text = await original(row.sourceFile);
      if (!current) return;
      setSource(text);
      if (!crypto.subtle) throw new Error("Use HTTPS or localhost for browser hashing.");
      const result = await verify(text);
      if (!current) return;
      if (result.matches) setMessage("Receipt body matches its SHA-256 seal");
      else setError("Digest mismatch. Verify the original file with truetok verify.");
    }
    calculate().catch((e) => {
      if (current) setError(e.message);
    });
    return () => {
      current = false;
    };
  }, [row]);

  return (
    <>
      <div aria-live="polite">
        {message && (
          <div className="verified good">
            <Icon name="shield" />
            {message}
          </div>
        )}
        {error && <p className="bad">{error}</p>}
      </div>
      {validDigest(row.receiptSha256) && <Digest digest={row.receiptSha256} />}
      {source && <Copy value={source} label="Copy JSON" />}
    </>
  );
}

function Details({ row }: { row: ReceiptRow }) {
  const percent = (n: number | null) => (n === null ? "—" : fmt(n, 2) + "%");
  const telemetry = row.raw.telemetry as Record<string, number> | undefined;
  const fields = [
    ["Model", row.model],
    ["Quant · KV", row.quant + " · " + row.kvDtype],
    ["Drafter", row.drafter],
    ["Recorded", row.timestampUtc],
    ["Composite quality", percent(row.qualityPct)],
    ...suites.slice(0, 6).map(({ label: name, key }) => [name, percent(row[key])]),
    ["IFEval (Instruction Following)", percent(row.ifevalPct)],
    ["MMLU-Pro (Non-STEM)", percent(row.mmluProPct)],
    ["MATH-500", percent(row.math500Pct)],
    ["GPQA Diamond", percent(row.gpqaPct)],
    ["Median seconds per fix", fmt(row.agenticWallS, 2)],
    ["Solo tok/s", fmt(row.soloTps, 2)],
    ["Warm TTFT · ms", fmt(row.warmTtftMs, 2)],
    ["Cold prefill · tok/s", fmt(row.coldPrefillTps, 2)],
    ["C=1 / 4 · tok/s", [row.c1AggTps, row.c4AggTps].map((n) => fmt(n, 2)).join(" / ")],
    ...((row.c8AggTps ?? 0) > 0 ? [["C=8 · tok/s", fmt(row.c8AggTps, 2)]] : []),
    ["Efficiency · tok/s/W", fmt(row.tpsPerWatt, 3)],
    ["Peak VRAM · MiB", telemetry?.peak_vram_mib],
    ["Mean power · W", telemetry?.mean_power_w],
    ["Peak power · W", telemetry?.peak_power_w],
    ["Swap Δ · MiB", telemetry?.swap_delta_mib],
    ["Loops / empty answers", row.loopCount + " / " + row.emptyAnswerCount],
  ];
  const file = /^[\w./-]+$/.test(row.sourceFile)
    ? row.sourceFile
    : "'" + row.sourceFile.replaceAll("'", "'\\''") + "'";
  return (
    <>
      <h3>Run settings and measurements</h3>
      <dl>
        {fields.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {row.warnings.map((warning, i) => (
        <p key={i} className="warn">
          {warning}
        </p>
      ))}
      <h3>Launch command</h3>
      {row.launchCmd ? <Command value={row.launchCmd} /> : <p>Not recorded in this receipt.</p>}
      <h3>Dataset SHA-256</h3>
      <code>{row.datasetSha256 || "Not recorded"}</code>
      <h3>Verify with the CLI</h3>
      <Command value={"truetok verify " + file} />
    </>
  );
}

export function ReceiptDrawer({ row, close }: { row: ReceiptRow; close: () => void }) {
  return (
    <Modal drawer title="Benchmark receipt" close={close}>
      <div className="certHead">
        <Fingerprint digest={row.receiptSha256} />
        <div>
          <small>PROTOCOL {row.protocolVersion}</small>
          <h3>{row.engine}</h3>
          <p>
            {row.engineVersion} · {row.profile}
          </p>
          <p>{row.gpu}</p>
          <Badges row={row} showStatus />
        </div>
      </div>
      <Deployment row={row} />
      <Verifier row={row} />
      <Details row={row} />
    </Modal>
  );
}
