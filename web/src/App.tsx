import { useEffect, useState } from "react";
import { loadReceipts } from "./data";
import type { ReceiptRow } from "./types";
import { ReceiptDrawer } from "./components/ReceiptDrawer";
import { Dashboard } from "./components/Dashboard";
import { Methodology, Setup } from "./components/Methodology";
import { KernelSubmission } from "./components/KernelSubmission";
import { Icon, repo } from "./components/UI";

const rows = loadReceipts();

export function App() {
  const [light, setLight] = useState(false);
  const [modal, setModal] = useState<"run" | "submit" | ReceiptRow | null>(null);
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", light ? "#F6F6F4" : "#0A0B0D");
  }, [light]);

  const close = () => setModal(null);
  return (
    <div className={light ? "app light" : "app"} id="top">
      <main className="wrap">
        <Dashboard rows={rows} inspect={setModal} light={light} toggleTheme={() => setLight(!light)} />
        <Methodology />
      </main>
      <footer className="wrap">
        <a href="#top">truetok ↑</a>
        <a href={repo + "/tree/main/truetok"} target="_blank" rel="noreferrer">
          Benchmark source <Icon name="external" size={14} />
        </a>
      </footer>
      {modal === "run" ? (
        <Setup close={close} />
      ) : modal === "submit" ? (
        <KernelSubmission close={close} />
      ) : (
        modal && <ReceiptDrawer row={modal} close={close} />
      )}
    </div>
  );
}
