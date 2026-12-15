import { useState } from "react";
import { Copy, Icon, Modal, repo } from "./UI";

const targets = [
  "RTX 3090 24 GB",
  "RTX 4090 24 GB",
  "RTX 5090 32 GB",
  "Apple Silicon M-Series",
  "H100",
  "H200",
  "Other",
];

function githubProject(value: string) {
  try {
    const url = new URL(value);
    if (url.origin !== "https://github.com" || url.username || url.password) return;
    const match = url.pathname.match(
      /^\/([\w-]+\/[\w.-]+)(?:\/(?:pull\/\d+(?:\/.*)?|tree\/.+|releases(?:\/.+)?))?\/?$/,
    );
    return match?.[1];
  } catch {
    return;
  }
}

export function KernelSubmission({ close }: { close: () => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [comment, setComment] = useState("");
  const [gpus, setGpus] = useState<string[]>([]);
  function toggleGpu(target: string) {
    setGpus((current) =>
      current.includes(target) ? current.filter((gpu) => gpu !== target) : [...current, target],
    );
  }
  const title = "Kernel submission: " + (name.trim() || githubProject(url) || "");
  const body = [
    "### Engine name\n" + name.trim(),
    "### GitHub URL\n" + url.trim(),
    "### Target GPUs\n" + (gpus.join(", ") || "Any / Not specified"),
    "### Short note\n" + comment.trim(),
  ].join("\n\n");
  const params = new URLSearchParams({ title, labels: "kernel-submission", body });

  return (
    <Modal title="Submit a kernel or config" close={close}>
      <p>
        Share a kernel repo, branch, release, or faster launch flags for an existing engine to bench on our
        reference GPUs.
      </p>
      <form
        className="submission"
        onSubmit={(event) => {
          event.preventDefault();
          window.open(repo + "/issues/new?" + params, "_blank", "noopener,noreferrer");
        }}
      >
        <label>
          Engine name
          <input
            required
            pattern=".*\S.*"
            maxLength={80}
            value={name}
            placeholder="Engine or fork name"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          GitHub repository URL
          <input
            type="url"
            placeholder="https://github.com/org/engine"
            required
            value={url}
            onChange={({ currentTarget }) => {
              setUrl(currentTarget.value);
              currentTarget.setCustomValidity(
                !currentTarget.value || githubProject(currentTarget.value)
                  ? ""
                  : "Enter a GitHub repository, branch, release or pull request URL starting with https://github.com/.",
              );
            }}
          />
        </label>
        <label>
          Short note
          <textarea
            placeholder="Describe the optimization, launch flags and quantization format to test."
            required
            maxLength={600}
            rows={3}
            value={comment}
            onChange={({ currentTarget }) => {
              setComment(currentTarget.value);
              currentTarget.setCustomValidity(
                currentTarget.value.trim() ? "" : "Describe what you want us to test.",
              );
            }}
          />
        </label>
        <fieldset>
          <legend>
            Target GPUs <span>Optional · Select all that apply</span>
          </legend>
          <div className="gpuOptions">
            {targets.map((target) => (
              <button
                key={target}
                type="button"
                aria-pressed={gpus.includes(target)}
                onClick={() => toggleGpu(target)}
              >
                {target}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="actions">
          <button className="btn primary" type="submit">
            Prefill GitHub issue <Icon name="external" size={16} />
          </button>
          <Copy value={"# " + title + "\n\n" + body} label="Copy request" />
        </div>
        <p>Review the issue on GitHub before posting. Omit secrets from launch flags.</p>
      </form>
    </Modal>
  );
}
