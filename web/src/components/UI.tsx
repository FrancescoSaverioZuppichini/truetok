import { useEffect, useRef, useState, type ReactNode } from "react";

export const repo = "https://github.com/chenwainuo/truetok";
export const siteUrl = "https://truetok.dev";
export const core = "truetok eval --tier core";

export function xIntentUrl(text: string, url = siteUrl) {
  const params = new URLSearchParams({ text, url });
  return `https://x.com/intent/tweet?${params.toString()}`;
}

const paths = {
  box: "m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M8 4.5l9 5",
  gpu: "M2 5h20v12H2zM6 17v2h10v-2M11 11a3 3 0 1 1-6 0 3 3 0 0 1 6 0m3-2h5m-5 4h5",
  sort: "m8 9 4-4 4 4m0 6-4 4-4-4",
  target:
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0m-4 0a6 6 0 1 1-12 0 6 6 0 1 1 12 0m-5 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  layers: "m12 3 10 5-10 5L2 8zm-10 9 10 5 10-5M2 16l10 5 10-5",
  shield: "m12 2 8 3v6q0 7-8 11-8-4-8-11V5zm-4 10 3 3 5-6",
  external: "M5 19 19 5M6 5h13v13",
  copy: "M9 9h11v12H9zM5 15H3V3h11v2",
  check: "m4 12 5 5L20 6",
  plus: "M4 12h16M12 4v16",
  close: "M5 5l14 14M19 5 5 19",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4",
  moon: "M21 14A9.5 9.5 0 0 1 10 3a9 9 0 1 0 11 11Z",
  terminal: "m4 5 7 7-7 7m9-1h7",
  pin: "m15 2 7 7-3 1-5 5v4l-9-9h4l5-5zM3 21l6.5-6.5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6",
  x: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z",
  github:
    "M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.79-.25.79-.56v-2.16c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.71.08-.71 1.17.08 1.78 1.2 1.78 1.2 1.04 1.78 2.72 1.26 3.38.96.1-.75.41-1.26.74-1.55-2.58-.29-5.29-1.29-5.29-5.73 0-1.27.45-2.3 1.2-3.11-.12-.3-.52-1.48.11-3.07 0 0 .98-.31 3.2 1.19a11 11 0 0 1 5.82 0c2.22-1.5 3.2-1.19 3.2-1.19.63 1.59.23 2.77.11 3.07.75.81 1.2 1.84 1.2 3.11 0 4.45-2.72 5.43-5.31 5.72.42.36.79 1.07.79 2.16v3.18c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z",
};
export type IconName = keyof typeof paths;
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const filled = name === "github" || name === "x";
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

export function Command({ value, label }: { value: string; label?: string }) {
  return (
    <div className="command">
      <span aria-hidden="true">$</span>
      <code>{value}</code>
      <Copy value={value} label={label} />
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
