// Keep the original JSON for copying and hashing. Vite's parsed modules lose
// the distinction between Python integers and floats such as 1 and 1.0.
const sources = import.meta.glob<string>("../../receipts/**/*.json", {
  query: "?raw",
  import: "default",
});

export function original(file: string) {
  return sources["../../" + file]();
}

export const validDigest = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);

export async function sha256(text: string) {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

class NumericToken {
  constructor(readonly source: string) {}
}

// Match truetok.receipt.canonical_json on the JSON emitted by the CLI.
function canonical(value: unknown): string {
  if (value instanceof NumericToken) return value.source;
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return (
      "{" +
      Object.keys(record)
        .sort()
        .map((key) => JSON.stringify(key) + ":" + canonical(record[key]))
        .join(",") +
      "}"
    );
  }
  return JSON.stringify(value);
}

export async function verify(text: string) {
  const receipt = JSON.parse(text, (_key: string, value: unknown, context?: { source: string }) => {
    if (typeof value !== "number") return value;
    if (!context?.source) {
      throw new Error("This browser cannot preserve numeric precision. Run truetok verify locally.");
    }
    return new NumericToken(context.source);
  });
  if (
    receipt?.schema !== "truetok.receipt.v1" ||
    !validDigest(receipt.receipt_sha256) ||
    !["protocol_version", "dataset_sha256", "hardware", "engine", "model", "tracks"].every(
      (key) => key in receipt,
    )
  ) {
    throw new Error("Choose a complete truetok.receipt.v1 JSON file.");
  }
  const { receipt_sha256, ...body } = receipt;
  const computed = await sha256(canonical(body));
  return { digest: receipt_sha256 as string, matches: computed === receipt_sha256 };
}
