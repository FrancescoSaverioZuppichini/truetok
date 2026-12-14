import { useEffect, useRef, useState } from "react";
import type { ReceiptRow } from "../types";
import { fmt } from "../metrics";
import { original, sha256, validDigest, verify } from "../proof";
import { Command, Copy, Icon, Modal, Seal } from "./UI";
import { Badges } from "./Dashboard";
import { suites } from "./Methodology";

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

function Verifier({ row }: { row: ReceiptRow | null }) {
  const [seed, setSeed] = useState("truetok");
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState("");
  const [digest, setDigest] = useState(row?.receiptSha256 ?? "");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setError("");
    setMessage("");
    setDigest(row?.receiptSha256 ?? "");
    async function calculate() {
      const text = row ? await original(row.sourceFile) : await file?.text();
      if (!current) return;
      if (row && text) setSource(text);
      if (!crypto.subtle) throw new Error("Use HTTPS or localhost for browser hashing.");
      if (text === undefined) {
        const hash = await sha256(seed);
        if (current) setDigest(hash);
        return;
      }
      const result = await verify(text);
      if (!current) return;
      setDigest(result.digest);
      if (result.matches) setMessage("Receipt body matches its SHA-256 seal");
      else setError("Digest mismatch. Verify the original file with truetok verify.");
    }
    calculate().catch((e) => {
      if (current)
        setError(e instanceof SyntaxError ? "Invalid JSON. Choose an original receipt file." : e.message);
    });
    return () => {
      current = false;
    };
  }, [seed, file, row]);

  return (
    <>
      <div className="certHead">
        <Fingerprint digest={digest} />
        <div>
          <small>{row ? "PROTOCOL " + row.protocolVersion : file ? "LOCAL FILE" : "SHA-256 PREVIEW"}</small>
          <h3>{row?.engine ?? file?.name ?? "Digest preview"}</h3>
          {row ? (
            <>
              <p>
                {row.engineVersion} · {row.profile}
              </p>
              <p>{row.gpu}</p>
              <Badges row={row} showStatus />
            </>
          ) : (
            <p>
              {file
                ? "Your JSON stays in this browser."
                : "Choose a JSON receipt to check its seal locally, or hash sample text below."}
            </p>
          )}
        </div>
      </div>
      {!row && (
        <>
          {!file && (
            <label>
              Preview text
              <input value={seed} onChange={(e) => setSeed(e.target.value)} />
            </label>
          )}
          <label>
            Verify a local receipt
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
            />
          </label>
          {file && (
            <button
              className="btn"
              onClick={() => {
                if (fileInput.current) fileInput.current.value = "";
                setFile(null);
              }}
            >
              Back to preview
            </button>
          )}
        </>
      )}
      <div aria-live="polite">
        {message && (
          <div className="verified good">
            <Icon name="shield" />
            {message}
          </div>
        )}
        {error && <p className="bad">{error}</p>}
      </div>
      {validDigest(digest) && <Digest digest={digest} />}
      {row ? (
        <div className="actions">
          {source && <Copy value={source} label="Copy JSON" />}
          {/^https?:\/\//.test(row.engineRepo) && (
            <a href={row.engineRepo} target="_blank" rel="noreferrer">
              Engine repo <Icon name="external" size={15} />
            </a>
          )}
        </div>
      ) : (
        <p>
          The browser checks the receipt body without uploading the file. Run <code>truetok verify</code>{" "}
          locally to check the dataset digest as well.
        </p>
      )}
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
    ["C=1 / 4 / 8 · tok/s", [row.c1AggTps, row.c4AggTps, row.c8AggTps].map((n) => fmt(n, 2)).join(" / ")],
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

export function ReceiptDrawer({ row, close }: { row: ReceiptRow | null; close: () => void }) {
  return (
    <Modal drawer title={row ? "Benchmark receipt" : "Receipt verifier"} close={close}>
      <Verifier row={row} />
      {row && <Details row={row} />}
    </Modal>
  );
}
