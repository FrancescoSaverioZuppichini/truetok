import { useEffect, useRef, useState, type ReactNode } from "react";

export const repo = "https://github.com/chenwainuo/truetok";
export const core = "truetok eval --tier core";

const paths = {
  trophy: "M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v4m-4 2h8m-6-2h4",
  bolt: "M14 2 4 14h7l-1 8 10-12h-7z",
  box: "m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M8 4.5l9 5",
  cpu: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3",
  gpu: "M2 5h20v12H2zM6 17v2h10v-2M11 11a3 3 0 1 1-6 0 3 3 0 0 1 6 0m3-2h5m-5 4h5",
  scatter:
    "M3 3v18h18M10 14a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0m5-6a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m6-3a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0m-2 10a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0",
  bars: "M3 3v18h18M7 5h14v2H7zm0 5h10v2H7zm0 5h6v2H7z",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  down: "m6 9 6 6 6-6",
  sort: "m8 9 4-4 4 4m0 6-4 4-4-4",
  target:
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0m-4 0a6 6 0 1 1-12 0 6 6 0 1 1 12 0m-5 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  timer: "M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0M9 2h6m-3 0v4m0 8 3-4m3-2 2-2",
  chart: "M4 20V10h3v10zm6.5 0V4h3v16zm6.5 0V7h3v13z",
  layers: "m12 3 10 5-10 5L2 8zm-10 9 10 5 10-5M2 16l10 5 10-5",
  scan: "M3 8V4q0-1 1-1h4m8 0h4q1 0 1 1v4m0 8v4q0 1-1 1h-4m-8 0H4q-1 0-1-1v-4M7 12l3.5 3.5L17 9",
  shield: "m12 2 8 3v6q0 7-8 11-8-4-8-11V5zm-4 10 3 3 5-6",
  external: "M5 19 19 5M6 5h13v13",
  arrow: "M3 12h17m-7-7 7 7-7 7",
  copy: "M9 9h11v12H9zM5 15H3V3h11v2",
  check: "m4 12 5 5L20 6",
  plus: "M4 12h16M12 4v16",
  close: "M5 5l14 14M19 5 5 19",
  menu: "M3 6h18M3 12h18M3 18h18",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4",
  moon: "M21 14A9.5 9.5 0 0 1 10 3a9 9 0 1 0 11 11Z",
  terminal: "m4 5 7 7-7 7m9-1h7",
  code: "m7 6-6 6 6 6M17 6l6 6-6 6M14 3l-4 18",
  agent: "M12 2v4M9 2h3M3 9q0-3 3-3h12q3 0 3 3v9q0 2-2 2H5q-2 0-2-2zM8 12v2m8-2v2M1 11v4m22-4v4",
  function: "M8 3C1 3 10 12 2 12c8 0-1 9 6 9M16 3c7 0-2 9 6 9-8 0 1 9-6 9M10 12h.1m4 0h.1",
  ruler: "m2 16 14-14 6 6L8 22zM6 12l3 3m0-6 2 2m1-5 3 3",
  math: "M20 7V4H5l8 8-8 8h15v-3",
  thread: "M9 5h12M9 12h12M9 19h12M3 3h3v4H3zm0 7h3v4H3zm0 7h3v4H3z",
  pulse: "M1 12h5l3-9 5 18 3-9h6",
  pin: "m15 2 7 7-3 1-5 5v4l-9-9h4l5-5zM3 21l6.5-6.5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6",
  github:
    "M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.79-.25.79-.56v-2.16c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.71.08-.71 1.17.08 1.78 1.2 1.78 1.2 1.04 1.78 2.72 1.26 3.38.96.1-.75.41-1.26.74-1.55-2.58-.29-5.29-1.29-5.29-5.73 0-1.27.45-2.3 1.2-3.11-.12-.3-.52-1.48.11-3.07 0 0 .98-.31 3.2 1.19a11 11 0 0 1 5.82 0c2.22-1.5 3.2-1.19 3.2-1.19.63 1.59.23 2.77.11 3.07.75.81 1.2 1.84 1.2 3.11 0 4.45-2.72 5.43-5.31 5.72.42.36.79 1.07.79 2.16v3.18c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z",
};
export type IconName = keyof typeof paths;
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const filled = name === "github" || name === "chart";
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Copy({ value, label }: { value: string; label?: string }) {
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), 1900);
    return () => clearTimeout(timer);
  }, [status]);
  async function copy(event: React.MouseEvent<HTMLButtonElement>) {
    if (event.currentTarget.form && !event.currentTarget.form.reportValidity()) return;
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Copy failed");
    }
  }
  return (
    <button
      type="button"
      aria-live="polite"
      className={label ? "btn" : "iconBtn"}
      onClick={copy}
      aria-label={status || label || "Copy command"}
      title={status || label || "Copy command"}
    >
      <Icon name={status === "Copied" ? "check" : "copy"} size={16} />
      {label ? status || label : status && <span className="notice">{status}</span>}
    </button>
  );
}

export function Command({ value }: { value: string }) {
  return (
    <div className="command">
      <span aria-hidden="true">$</span>
      <code>{value}</code>
      <Copy value={value} />
    </div>
  );
}

export function Modal({
  title,
  children,
  close,
  drawer = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={drawer ? "drawer" : ""}
      aria-labelledby="modal-title"
      onCancel={close}
      onClick={(event) => {
        if (event.target === ref.current) close();
      }}
    >
      <div className="modalContent">
        <div className="panelHead">
          <h2 id="modal-title">{title}</h2>
          <button className="iconBtn" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <div className="modalBody">{children}</div>
      </div>
    </dialog>
  );
}

export function Seal({ children }: { children?: ReactNode }) {
  return (
    <span className="seal">
      <img src="/assets/dark-rosette.jpg" alt="" />
      {children}
    </span>
  );
}
