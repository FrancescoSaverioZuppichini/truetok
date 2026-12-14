import { useEffect, useState } from "react";
import { loadReceipts } from "./data";
import type { ReceiptRow } from "./types";
import { ReceiptDrawer } from "./components/ReceiptDrawer";
import { Dashboard } from "./components/Dashboard";
import { Methodology, Setup } from "./components/Methodology";
import { KernelSubmission } from "./components/KernelSubmission";
import { Icon, Seal, repo } from "./components/UI";

const allRows = loadReceipts();

function Calibration({ preview }: { preview: () => void }) {
  return (
    <section className="calibration">
      <article className="panel">
        <div className="panelHead">
          <h2>
            <Icon name="chart" size={21} />
            Leaderboard
          </h2>
          <span className="count">0 sealed receipts</span>
          <span className="status">
            <i />
            Pending
          </span>
        </div>
        <div className="waiting">
          <div className="signal" aria-hidden="true">
            <svg viewBox="0 0 800 120" preserveAspectRatio="none">
              <defs>
                <linearGradient id="wave">
                  {[0, 0.2, 0.43, 0.5, 0.57, 0.8, 1].map((offset, i) => (
                    <stop
                      key={i}
                      offset={offset}
                      stopColor="currentColor"
                      stopOpacity={[0, 0.32, 0.94, 1, 0.94, 0.32, 0][i]}
                    />
                  ))}
                </linearGradient>
              </defs>
              {Array.from({ length: 26 }, (_, i) => {
                const points = Array.from({ length: 321 }, (_, j) => {
                  const x = j * 2.5,
                    t = (x - 400) / 85;
                  const y = 60 + (50 - i * 0.65) * Math.exp(-0.26 * t * t) * Math.sin(t * 4 + i * 0.14);
                  return x + "," + y.toFixed(2);
                });
                return (
                  <polyline
                    key={i}
                    points={points.join(" ")}
                    fill="none"
                    stroke="url(#wave)"
                    strokeWidth=".85"
                  />
                );
              })}
            </svg>
            <span>
              <Icon name="pulse" size={32} />
            </span>
          </div>
          <h3>No reference runs published yet</h3>
          <p>Results appear here after testing on the reference GPUs.</p>
          <a className="btn" href="#submit">
            Submit a kernel <Icon name="arrow" size={16} />
          </a>
        </div>
      </article>
      <article className="panel verifier">
        <div className="panelHead">
          <h2>
            <Icon name="scan" size={21} />
            Receipt verifier
          </h2>
          <span className="tag">SHA-256</span>
        </div>
        <button className="certificate" onClick={preview}>
          <span className="engraving">
            <Seal>
              <Icon name="shield" size={36} />
            </Seal>
          </span>
          <span className="btn">
            Verify a local receipt <Icon name="arrow" size={17} />
          </span>
        </button>
      </article>
    </section>
  );
}

export function App() {
  const [light, setLight] = useState(false);
  const [menu, setMenu] = useState(false);
  const [section, setSection] = useState("leaderboard");
  const [modal, setModal] = useState<"run" | "verify" | ReceiptRow | null>(null);
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", light ? "#F6F6F4" : "#0A0B0D");
  }, [light]);
  useEffect(() => {
    const update = () => {
      const active = ["methodology", "submit"].find(
        (id) => document.getElementById(id)!.getBoundingClientRect().top < innerHeight * 0.4,
      );
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
      setSection(atEnd ? "methodology" : (active ?? "leaderboard"));
    };
    update();
    window.addEventListener("scroll", update);
    return () => window.removeEventListener("scroll", update);
  }, []);
  const preview = () => setModal("verify");
  const close = () => setModal(null);
  return (
    <div className={light ? "app light" : "app"} id="top">
      <header>
        <div className="wrap topbar">
          <a className="brand" href="#top" onClick={() => setMenu(false)}>
            <Seal />
            truetok
          </a>
          <nav className={menu ? "open" : ""} onClick={() => setMenu(false)}>
            <a className={section === "leaderboard" ? "active" : ""} href="#leaderboard">
              <Icon name="chart" size={16} />
              Leaderboard
            </a>
            <a className={section === "methodology" ? "active" : ""} href="#methodology">
              <Icon name="layers" size={17} />
              Methodology
            </a>
            <button onClick={preview}>
              <Icon name="scan" size={17} />
              Verify receipt
            </button>
            <a className="mobileGithub" href={repo} target="_blank" rel="noreferrer">
              <Icon name="github" size={17} /> GitHub <Icon name="external" size={14} />
            </a>
          </nav>
          <a className="github" href={repo} target="_blank" rel="noreferrer" aria-label="GitHub">
            <Icon name="github" size={19} />
            <span>GitHub</span>
            <Icon name="external" size={14} />
          </a>
          <button
            className="iconBtn theme"
            aria-label={light ? "Dark mode" : "Light mode"}
            onClick={() => setLight(!light)}
          >
            <Icon name={light ? "moon" : "sun"} size={19} />
          </button>
          <a className="btn primary submitLink" href="#submit" onClick={() => setMenu(false)}>
            <Icon name="plus" size={16} /> Submit a kernel
          </a>
          <button
            className="iconBtn menu"
            aria-expanded={menu}
            aria-label="Navigation"
            onClick={() => setMenu(!menu)}
          >
            <Icon name={menu ? "close" : "menu"} />
          </button>
        </div>
      </header>
      <main onClick={() => setMenu(false)}>
        <div className="hero">
          <div className="instrument" />
          <div className="wrap intro">
            <div className="eyebrow">
              Protocol v2.0 <b />{" "}
              <a href="#methodology">
                Six suites <Icon name="arrow" size={14} />
              </a>
            </div>
            <h1>
              Controlled benchmarks <span>for local LLM kernels.</span>
            </h1>
            <p>
              Every engine is evaluated on identical reference GPUs across six standardized workloads —
              agentic coding, unit-tested codegen, tool calling, 32K–128K retrieval, reasoning, and concurrent
              serving — with hardware telemetry and SHA-256 sealed receipts.
            </p>
            <div className="actions">
              <a className="btn primary" href="#submit">
                <Icon name="plus" /> Submit a kernel
              </a>
              <button className="btn" onClick={() => setModal("run")}>
                <Icon name="terminal" /> Run locally
              </button>
            </div>
            <div className="ruler" aria-hidden="true" />
          </div>
        </div>
        <div className="wrap content" id="leaderboard">
          {allRows.length ? (
            <Dashboard rows={allRows} inspect={setModal} />
          ) : (
            <Calibration preview={preview} />
          )}
          <KernelSubmission />
          <Methodology />
        </div>
      </main>
      <footer className="wrap">
        <span>truetok · Protocol v2.0</span>
        <a href={repo + "/tree/main/truetok"} target="_blank" rel="noreferrer">
          Benchmark source <Icon name="external" size={14} />
        </a>
      </footer>
      {modal &&
        (modal === "run" ? (
          <Setup close={close} />
        ) : (
          <ReceiptDrawer row={modal === "verify" ? null : modal} close={close} />
        ))}
    </div>
  );
}
