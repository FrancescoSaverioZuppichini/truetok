import { useState } from "react";
import { Command, core, Icon, Modal, repo } from "./UI";

export const suites = [
  {
    icon: "agent",
    label: "Agentic coding",
    key: "agenticPct",
    name: "Agentic Coding + Tools",
    mode: "Thinking ON",
    summary:
      "Fix bugs in 10 isolated, multi-file Python repositories. Only hidden unit tests determine a pass.",
    details: [
      [
        "Workspace",
        <>
          Each task starts in a clean sandbox with six native OpenAI tools. The runner exposes{" "}
          <code>list_files</code>, <code>read_file</code>, <code>write_file</code> and <code>run_tests</code>.
          It implements <code>edit_file</code> as <code>patch_file</code> and <code>search_code</code> as{" "}
          <code>search_files</code>.
        </>,
      ],
      [
        "Measurements",
        "Solve rate, median wall-clock time per solved task, tool-call schema errors and next-turn time to first token (TTFT) across the conversation.",
      ],
    ],
  },
  {
    icon: "code",
    label: "HumanEval+",
    key: "humanevalPct",
    name: "EvalPlus HumanEval+",
    mode: "Thinking ON",
    summary: "Run generated Python against roughly 80× as many edge-case assertions as classic HumanEval.",
    details: [
      [
        "Workload",
        <>
          A stratified sample of 30 tasks for core or all 164 for full from{" "}
          <code>evalplus/humanevalplus</code>. Adversarial inputs expose rounding errors and quantization
          drift.
        </>,
      ],
      [
        "Measurements",
        <>
          Pass rate, decode speed and time to first visible answer token (TTFA). Repeated{" "}
          <code>&lt;think&gt;</code> loops and empty answers are counted separately.
        </>,
      ],
    ],
  },
  {
    icon: "function",
    label: "BFCL v3",
    key: "bfclPct",
    name: "BFCL v3 Function Calling",
    mode: "60 core / 300 full",
    summary: "Match function names and arguments against the expected abstract syntax tree (AST).",
    details: [
      [
        "Workload",
        <>
          Sample <code>simple</code>, <code>multiple</code> and <code>parallel</code> calls equally from{" "}
          <code>gorilla-llm/Berkeley-Function-Calling-Leaderboard</code>.
        </>,
      ],
      [
        "Grading",
        <>
          Strict AST argument matching scores each category. The receipt distinguishes native OpenAI{" "}
          <code>tool_calls</code> from calls recovered from raw text, exposing chat-template and grammar
          parser failures.
        </>,
      ],
    ],
  },
  {
    icon: "ruler",
    label: "RULER",
    key: "rulerPct",
    name: "NVIDIA RULER Long Context",
    mode: "32K & 128K",
    summary:
      "Retrieve keys and trace four variable assignments across calibrated 32K and 128K token contexts.",
    details: [
      [
        "Workload",
        "RULER-style multi-key Needle-in-a-Haystack and 4-hop Variable Tracking tasks use deterministic technical prose. Accuracy at each depth reveals KV-cache degradation.",
      ],
      [
        "Cold prefill (tok/s)",
        "Measure uncached prompt tokens processed per second. The runner flags unexpected prefix-cache hits.",
      ],
      [
        "Warm next-turn TTFT (ms)",
        "Time the first token of a follow-up request that reuses the prefix. This latency stays separate from cold prefill.",
      ],
    ],
  },
  {
    icon: "math",
    label: "MATH + GPQA",
    key: "reasoningPct",
    name: "MATH-500 & GPQA Diamond",
    mode: "Thinking ON",
    summary: "Check final answers on competition math and graduate-level STEM questions.",
    details: [
      [
        "Workload",
        <>
          Core draws 25 problems from <code>HuggingFaceH4/MATH-500</code> and 15 from{" "}
          <code>fingertap/GPQA-Diamond</code> for 40 total. Full covers all 698 questions.
        </>,
      ],
      [
        "Grading",
        "Score final answers separately for each dataset. Long reasoning chains expose precision loss, premature truncation and repetitive reasoning that short coding prompts can miss.",
      ],
    ],
  },
  {
    icon: "layers",
    label: "IFEval + MMLU-Pro",
    key: "everydayPct",
    name: "Everyday Writing & General Knowledge",
    mode: "53 core / 720 full",
    summary:
      "Programmatically verify everyday instruction-following constraints and 10-choice non-STEM professional knowledge.",
    details: [
      [
        "Instruction Following (IFEval)",
        <>
          Core draws 25 real-world prompts (emails, summaries, itineraries, structured rewrites) from{" "}
          <code>google/IFEval</code> with strict programmatic checks across 24 deterministic rules (word/sentence/paragraph counts, JSON/bullet format, forbidden/required keywords, casing, punctuation) — zero LLM-as-a-judge.
        </>,
      ],
      [
        "General Knowledge (MMLU-Pro)",
        <>
          Core draws 28 10-choice questions equally across 7 non-STEM domains (Law, Business, Economics, Health, History, Psychology, Philosophy) from <code>TIGER-Lab/MMLU-Pro</code> to catch world-knowledge drift that coding benchmarks miss.
        </>,
      ],
    ],
  },
  {
    icon: "thread",
    label: "Serving",
    key: "c4AggTps",
    name: "Multi-Thread Serving",
    mode: "C=1, 4, 8",
    summary: "Stream simultaneous OpenAI requests and compare aggregate throughput with a single stream.",
    details: [
      ["Throughput", "Report aggregate tok/s and the scaling factor (× vs C=1) at each concurrency level."],
      [
        "Latency",
        "Measure per-request TTFT p50/p95 and inter-token latency (ITL) p50/p95/p99 in milliseconds. Empty stream frames do not count as tokens.",
      ],
      [
        "Telemetry",
        "Sample host swap and, on NVIDIA rigs, live NVML readings via nvidia-smi for peak VRAM and mean/peak power in watts. Efficiency (tok/s/W) divides solo throughput by mean power.",
      ],
    ],
  },
] as const;

const rules = [
  [
    "Greedy parity",
    <>
      At <code>temp=0</code>, compare outputs with speculative decoding on and off. Any mismatch fails parity.
    </>,
  ],
  [
    "Cache isolation",
    <>
      A unique prefix isolates cold runs. Unexpected cached tokens trigger <code>CACHE-TAINTED</code>.
    </>,
  ],
  [
    "Answer audit",
    "Count repetitive loops and empty answers, including runs that exhaust the token budget while thinking.",
  ],
  [
    "SHA-256 seal",
    "Hash the receipt body, including build settings and telemetry. Compare runs only when dataset digests match.",
  ],
] as const;

export function Methodology() {
  return (
    <section id="methodology">
      <div className="sectionTitle">
        <h2>
          <Icon name="layers" size={21} /> Benchmark suites
        </h2>
        <a href={repo + "/blob/main/truetok/suites.py"} target="_blank" rel="noreferrer">
          Suite source <Icon name="external" size={15} />
        </a>
      </div>
      <div className="overview">
        <p>
          A faster kernel can change the answer. Quantization drift can break a unit test, a chat template can
          misformat a tool call, and a model can spend its entire token budget in a <code>&lt;think&gt;</code>{" "}
          loop. truetok measures correctness and speed on the same tasks.
        </p>
        <p>
          A short, single-stream test can also miss KV-cache degradation at 128K or rising latency under load.
          Five suites contribute equally to the quality score. The sixth measures how serving throughput and
          latency change as requests overlap.
        </p>
      </div>
      <div className="suites">
        {suites.map(({ icon, name, mode, summary, details }) => (
          <details className="panel suite" key={name}>
            <summary>
              <span className="suiteHead">
                <Icon name={icon} size={21} />
                <small>{mode}</small>
                <Icon name="plus" size={17} />
              </span>
              <strong>{name}</strong>
              {summary}
            </summary>
            {details.map(([title, text]) => (
              <div className="suiteDetail" key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </details>
        ))}
      </div>
      <div className="sectionTitle">
        <h2>
          <Icon name="shield" size={21} /> How conformance &amp; anti-gaming works
        </h2>
      </div>
      <div className="panel rules">
        {rules.map(([title, text]) => (
          <div key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function quote(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

export function Setup({ close }: { close: () => void }) {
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
    <Modal title="Run a local benchmark" close={close}>
      <h3>01 · Install truetok</h3>
      <p>
        In a local checkout of{" "}
        <a href={repo} target="_blank" rel="noreferrer">
          truetok
        </a>{" "}
        use Python 3.10 or later.
      </p>
      <Command value="pip install -e ." />
      <h3>02 · Configure the core run</h3>
      <p>
        Enter the URL and model ID of your running inference server. Include the build and launch settings to
        reproduce the run.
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
          Enter a server URL and model ID to generate the <code>{core}</code> command.
        </p>
      )}
      <h3>03 · Verify the local receipt</h3>
      <Command value="truetok verify receipts/receipt.json" />
      <p>
        This checks the receipt and dataset digests locally. Only results from the reference rigs appear on
        the official board.
      </p>
    </Modal>
  );
}
