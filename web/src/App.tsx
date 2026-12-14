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
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const cardMode = params?.get("card") === "1";
  const [light, setLight] = useState(() => params?.get("theme") === "light");
  const [modal, setModal] = useState<"run" | "submit" | ReceiptRow | null>(null);
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", light ? "#F4F5F8" : "#0C0D11");
  }, [light]);

  const close = () => setModal(null);
  return (
    <div className={`app${light ? " light" : ""}${cardMode ? " cardMode" : ""}`} id="top">
      <main className="wrap">
        <Dashboard
          rows={rows}
          inspect={setModal}
          light={light}
          toggleTheme={() => setLight(!light)}
          cardMode={cardMode}
        />
        {!cardMode && <Methodology />}
      </main>
      {!cardMode && (
        <footer className="wrap">
          <a href="#top">truetok ↑</a>
          <a href={repo + "/tree/main/truetok"} target="_blank" rel="noreferrer">
            Benchmark source <Icon name="external" size={14} />
          </a>
        </footer>
      )}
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
