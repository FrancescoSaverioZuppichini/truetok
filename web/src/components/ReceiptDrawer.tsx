import { useEffect, useState } from "react";
import type { ReceiptRow } from "../types";
import { fmt, formatMetric, metric } from "../metrics";
import { original, validDigest, verify } from "../proof";
import { Command, Copy, Icon, Modal, siteUrl, xIntentUrl } from "./UI";
import { EngineLogo } from "./Engines";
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

function Digest({ digest }: { digest: string }) {
  return (
    <>
      <div className="subhead">
        SHA-256 digest <Copy value={digest} label="Copy digest" />
      </div>
      <div className="digest">{digest.match(/.{8}/g)?.map((block, i) => <code key={i}>{block}</code>)}</div>
    </>
  );
}

function buildEngineTweet(row: ReceiptRow) {
  const shortGpu = row.gpu.replace(/^NVIDIA (GeForce )?/, "");
  const slug = /5090/i.test(row.gpu) ? "5090" : /3090/i.test(row.gpu) ? "3090" : "5090";
  const parts = [
    row.qualityPct !== null ? `${row.qualityPct.toFixed(1)}% 5-suite Q` : null,
    row.soloTps !== null ? `${Math.round(row.soloTps)} tok/s solo` : null,
    row.c4AggTps !== null ? `${Math.round(row.c4AggTps)} tok/s C=4` : null,
    row.warmTtftMs !== null && row.warmTtftMs < 2000 ? `${Math.round(row.warmTtftMs)}ms warm TTFT` : null,
    row.peakVramMib > 0 ? `${(row.peakVramMib / 1024).toFixed(1)} GB VRAM` : null,
  ].filter(Boolean);
  const text = `${row.engine} (${row.quant}) on ${shortGpu} · ${row.model}:\n${parts.join(" · ")}\n\nSHA-256 sealed receipt on truetok:`;
  return xIntentUrl(text, `${siteUrl}/?gpu=${slug}`);
}

function Deployment({ row }: { row: ReceiptRow }) {
  const tweetHref = buildEngineTweet(row);
  return (
    <section className="deployment">
      <h3>One-line deploy</h3>
      <div className="actions">
        <a className="btn shareX" href={tweetHref} target="_blank" rel="noreferrer">
          <Icon name="x" size={15} /> Post on X
        </a>
        {/^https?:\/\//.test(row.engineRepo) && (
          <a className="btn" href={row.engineRepo} target="_blank" rel="noreferrer">
            <Icon name="github" size={16} /> GitHub <Icon name="external" size={14} />
          </a>
        )}
        {/^https?:\/\//.test(row.hfUrl) && (
          <a className="btn" href={row.hfUrl} target="_blank" rel="noreferrer">
            <Icon name="box" size={16} /> Hugging Face weights <Icon name="external" size={14} />
          </a>
        )}
      </div>
      {row.deployCmd ? (
        <Command value={row.deployCmd} label="Copy deploy command" />
      ) : (
        <p>No deploy command available.</p>
      )}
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
  const percent = (n: number | null) => formatMetric("qualityPct", n);
  const telemetry = row.raw.telemetry as Record<string, number> | undefined;
  const settings = [
    ["Model", row.model],
    ["Quant · KV", row.quant + " · " + row.kvDtype],
    ["Drafter", row.drafter],
    ["Recorded", row.timestampUtc],
  ];
  const quality = [
    ["Composite quality", percent(row.qualityPct)],
    ...suites.slice(0, 6).map(({ label: name, key }) => [name, percent(row[key])]),
    ["IFEval (Instruction Following)", percent(row.ifevalPct)],
    ["MMLU-Pro (Non-STEM)", percent(row.mmluProPct)],
    ["MATH-500", percent(row.math500Pct)],
    ["GPQA Diamond", percent(row.gpqaPct)],
    ["Median seconds per fix", fmt(row.agenticWallS)],
  ];
  const serving = [
    ["Solo · tok/s", formatMetric("soloTps", row.soloTps)],
    ["Warm TTFT", formatMetric("warmTtftMs", row.warmTtftMs)],
    ["Cold prefill · tok/s", formatMetric("coldPrefillTps", row.coldPrefillTps)],
    ["C=1 · tok/s", formatMetric("soloTps", row.c1AggTps)],
    ["C=4 · tok/s", formatMetric("c4AggTps", row.c4AggTps)],
    ["C=4 scaling", formatMetric("c4ScalingX", row.c4ScalingX)],
    ...((row.c8AggTps ?? 0) > 0
      ? [
          ["C=8 · tok/s", formatMetric("c8AggTps", row.c8AggTps)],
          ["C=8 scaling", formatMetric("c4ScalingX", row.c8ScalingX)],
        ]
      : []),
    ["Efficiency · tok/s/W", formatMetric("tpsPerWatt", row.tpsPerWatt)],
    ["Peak VRAM", formatMetric("peakVramMib", metric(row, "peakVramMib"))],
    ["Mean power", formatMetric("meanPowerW", metric(row, "meanPowerW"))],
    ["Peak power", formatMetric("meanPowerW", telemetry?.peak_power_w ?? null)],
    ["Swap Δ · MiB", telemetry?.swap_delta_mib],
    ["Loops / empty answers", row.loopCount + " / " + row.emptyAnswerCount],
  ];
  const sections = [
    ["Run settings", settings],
    ["Suites 1–6 · Quality", quality],
    ["Suite 7 · Serving and hardware", serving],
  ] as const;
  const file = /^[\w./-]+$/.test(row.sourceFile)
    ? row.sourceFile
    : "'" + row.sourceFile.replaceAll("'", "'\\''") + "'";
  return (
    <>
      {sections.map(([title, fields]) => (
        <section className="readings" key={title}>
          <h3>{title}</h3>
          <dl>
            {fields.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {row.emptyAnswerCount > 0 && (
        <p className="warn">
          {row.emptyAnswerCount} prompt{row.emptyAnswerCount === 1 ? "" : "s"} exhausted{" "}
          <code>max_tokens</code> inside <code>&lt;think&gt;</code> before emitting a final answer (Reasoning
          / Everyday). Engines with an answer-budget reserve avoid these truncations.
        </p>
      )}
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
        <EngineLogo row={row} size={40} />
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
