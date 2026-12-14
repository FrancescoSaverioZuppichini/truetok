import type { ReceiptRow } from "../types";
import { fmt } from "../metrics";
import { Icon } from "./UI";

export function MultiThreadScales({ row, inspect }: { row: ReceiptRow; inspect: () => void }) {
  const c1 = row.c1AggTps;
  const scales = [
    { c: 1, val: c1, ratio: c1 && c1 > 0 ? 1 : null },
    { c: 4, val: row.c4AggTps, ratio: row.c4ScalingX },
    { c: 8, val: row.c8AggTps, ratio: row.c8ScalingX },
  ];
  const max = Math.max((c1 ?? 0) * 8, ...scales.map((s) => s.val ?? 0)) || 1;
  return (
    <article className="panel scales">
      <div className="panelHead">
        <h2>
          <Icon name="layers" size={20} />
          Multi-Thread scaling
        </h2>
      </div>
      <div className="scaleBody">
        <button className="proofLink" onClick={inspect}>
          {row.engine} <Icon name="arrow" size={16} />
        </button>
        {scales.map(({ c, val, ratio }) => (
          <div key={c}>
            <div className="scaleLabel">
              {c === 1 && "Solo "}C={c}
              <span>
                {fmt(val)}
                {val !== null && " tok/s"}
              </span>
              <b>
                {fmt(ratio, 2)}
                {ratio !== null && "×"}
              </b>
            </div>
            <div className="track">
              {c1 !== null && c1 > 0 && (
                <div className="ideal" style={{ width: ((c1 * c) / max) * 100 + "%" }} />
              )}
              {val !== null && val > 0 && (
                <div className="actual" style={{ width: (val / max) * 100 + "%" }} />
              )}
            </div>
          </div>
        ))}
        <div className="legend">
          <span>Measured</span>
          <span>Ideal linear</span>
        </div>
      </div>
    </article>
  );
}
