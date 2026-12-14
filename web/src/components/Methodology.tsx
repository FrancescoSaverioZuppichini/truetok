import { useState } from "react";
import { Command, core, Icon, Modal, repo } from "./UI";

export const suites = [
  [
    "agent",
    "Agentic SWE",
    "Coding & tools",
    "agenticPct",
    "Repair 10 multi-file repositories with sandboxed search, edit and test tools. Hidden tests grade each fix. The receipt also records wall time per solved task.",
  ],
  [
    "code",
    "HumanEval+",
    "Code generation",
    "humanevalPct",
    "Generate Python solutions for a pinned EvalPlus sample. The core tier runs 30 tasks and the full tier runs 164, with expanded tests for correctness.",
  ],
  [
    "function",
    "BFCL v3",
    "Function calling",
    "bfclPct",
    "Compare generated tool calls against expected syntax trees across simple, multiple and parallel calls. Core uses 60 tasks and full uses 300.",
  ],
  [
    "ruler",
    "RULER",
    "Long context",
    "rulerPct",
    "Retrieve multiple keys and track variables across four hops at 32K and 128K context. Cold prefill and warm next-turn time to first token (TTFT) are recorded separately.",
  ],
  [
    "math",
    "MATH + GPQA",
    "Reasoning",
    "reasoningPct",
    "Grade exact answers on MATH-500 and GPQA Diamond with thinking enabled. Core samples 40 problems and full covers 698.",
  ],
  [
    "thread",
    "Multi-Thread",
    "C=1 · C=4 · C=8",
    "c4AggTps",
    "This serving test runs alongside the five frontier suites. Measure aggregate tokens per second at one, four and eight concurrent requests. Compare each level with the single-request baseline and inspect p95 first-token and p95/p99 inter-token latency.",
  ],
] as const;

const rules = [
  [
    "Separate cold and warm caches",
    "Cold tracks inject a per-run nonce. Unexpected cached tokens trigger CACHE-TAINTED and make a run nonconforming. Warm next-turn latency has its own track.",
  ],
  [
    "Time the first real token",
    "Record the first streaming frame, the first non-empty token and the first answer after reasoning separately. Empty role frames do not count toward TTFT.",
  ],
  [
    "Count tokens from server usage",
    "Use completion_tokens from the server. Missing usage generates a warning when the harness falls back to counting stream chunks.",
  ],
  [
    "Test all four decode regimes",
    "Measure hard prose, fresh code, structured JSON and file edits under greedy and sampled decoding to expose workload-specific speedups.",
  ],
  [
    "Check parity and answer quality",
    "0-DIFF requires exact agreement with speculative decoding off and on. A mismatch earns LOSSY-SPEC and fails conformance. Track 0B flags scores below 80%, loops and empty answers.",
  ],
  [
    "Use realistic long contexts",
    "Embed retrieval tasks in deterministic technical prose so the model processes natural language at each context depth.",
  ],
  [
    "Record hardware telemetry",
    "Sample at 10 Hz to capture VRAM, RAM, swap and power usage. Efficiency divides solo throughput by mean watts.",
  ],
  [
    "Seal the run and label its profile",
    "Record the exact engine version, launch command and quantization. Separate default and custom profiles and compare matching dataset digests. SHA-256 seals the receipt body.",
  ],
];

export function Methodology() {
  const [active, setActive] = useState<number | null>(null);
  return (
    <section id="methodology">
      <div className="sectionTitle">
        <h2>
          <Icon name="layers" size={21} />
          Benchmark suites
        </h2>
        <a href={repo + "#quickstart"} target="_blank" rel="noreferrer">
          View methodology <Icon name="external" size={15} />
        </a>
      </div>
      <div className="suites">
        {suites.map(([icon, name, caption], i) => (
          <button
            key={name}
            className="panel suite"
            aria-expanded={i === active}
            onClick={() => setActive(i === active ? null : i)}
          >
            <span>
              <Icon name={icon} size={26} />
              <small>0{i + 1}</small>
            </span>
            <strong>{name}</strong>
            {caption}
          </button>
        ))}
      </div>
      {active !== null && (
        <div className="panel detail">
          <button aria-label="Close details" className="iconBtn" onClick={() => setActive(null)}>
            <Icon name="close" />
          </button>
          <h3>{suites[active][1]}</h3>
          <p>{suites[active][4]}</p>
        </div>
      )}
      <div className="sectionTitle">
        <h2>
          <Icon name="shield" size={21} />
          Conformance rules
        </h2>
        <span className="tag">Anti-gaming</span>
      </div>
      <div className="rules">
        {rules.map(([title, text], i) => (
          <details key={title}>
            <summary>
              <small>0{i + 1}</small>
              {title}
              <Icon name="plus" size={16} />
            </summary>
            <p>{text}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function quote(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

export function Setup({ submit, close }: { submit: boolean; close: () => void }) {
  const [url, setUrl] = useState("http://127.0.0.1:8080/v1");
  const [model, setModel] = useState("");
  const [engine, setEngine] = useState("");
  const [version, setVersion] = useState("");
  const [launch, setLaunch] = useState("");
  const [quant, setQuant] = useState("");
  const [kv, setKv] = useState("");
  const args = { url, model, engine, "engine-version": version, "launch-cmd": launch, quant, "kv-dtype": kv };
  const command =
    core +
    Object.entries(args)
      .filter(([, v]) => v.trim())
      .map(([k, v]) => " --" + k + " " + quote(v.trim()))
      .join("") +
    " --out receipts/receipt.json";
  return (
    <Modal title={submit ? "Submit a receipt" : "Run benchmark"} close={close}>
      <h3>01 · Install truetok</h3>
      <p>
        From a local checkout of{" "}
        <a href={repo} target="_blank" rel="noreferrer">
          truetok
        </a>{" "}
        with Python 3.10 or later, run
      </p>
      <Command value="pip install -e ." />
      <h3>02 · Configure the core run</h3>
      <p>
        Start your inference server, then enter its URL and model ID. Include build details for a reproducible
        submission.
      </p>
      <div className="fields">
        <label>
          Server URL
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label>
          Model ID
          <input value={model} onChange={(e) => setModel(e.target.value)} />
        </label>
        <label>
          Engine
          <input value={engine} onChange={(e) => setEngine(e.target.value)} />
        </label>
        <label>
          Commit or release tag
          <input value={version} onChange={(e) => setVersion(e.target.value)} />
        </label>
        <label>
          Quantization
          <input value={quant} onChange={(e) => setQuant(e.target.value)} />
        </label>
        <label>
          KV data type
          <input value={kv} onChange={(e) => setKv(e.target.value)} />
        </label>
      </div>
      <label>
        Launch command (omit secrets)
        <input value={launch} onChange={(e) => setLaunch(e.target.value)} />
      </label>
      {url.trim() && model.trim() ? (
        <Command value={command} />
      ) : (
        <p>
          Enter both required fields to generate the <code>{core}</code> command.
        </p>
      )}
      <h3>03 · Verify and submit</h3>
      <Command value="truetok verify receipts/receipt.json" />
      <p>
        Move the verified JSON to <code>receipts/&lt;hardware&gt;/&lt;engine&gt;/</code> and open a pull
        request with the file.
      </p>
      <a className="btn primary" href={repo + "/compare"} target="_blank" rel="noreferrer">
        Open GitHub <Icon name="external" />
      </a>
    </Modal>
  );
}
