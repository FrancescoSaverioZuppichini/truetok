import { useState } from "react";
import { Copy, Icon, repo } from "./UI";

const targets = ["RTX 3090 24 GB", "RTX 4090 24 GB", "RTX 5090 32 GB", "Apple Silicon"];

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

export function KernelSubmission() {
  const [url, setUrl] = useState("");
  const [comment, setComment] = useState("");
  const [gpu, setGpu] = useState("");
  const title = "Kernel submission: " + (githubProject(url) ?? "");
  const body = [
    "### GitHub URL\n" + url.trim(),
    gpu && "### Target GPU\n" + gpu,
    "### Quick comment\n" + comment.trim(),
  ]
    .filter(Boolean)
    .join("\n\n");
  const params = new URLSearchParams({ title, labels: "kernel-submission", body });

  return (
    <section id="submit" className="panel submission" aria-labelledby="submission-title">
      <div className="submissionIntro">
        <div className="eyebrow">
          <Icon name="github" size={17} /> Submit a kernel
        </div>
        <h2 id="submission-title">Think your kernel is faster without losing quality?</h2>
        <p>
          See where your optimization lands. Drop your GitHub repo (or PR/branch) and a quick note — we
          benchmark submitted kernels on our controlled reference GPUs and publish the full verified receipt.
        </p>
        <p className="editorial">
          <Icon name="shield" size={17} />
          Official board entries are run on standardized reference rigs — no unverified self-reported
          screenshots or cherry-picked prompts.
        </p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          window.open(repo + "/issues/new?" + params, "_blank", "noopener,noreferrer");
        }}
      >
        <label>
          GitHub URL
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
          Quick comment
          <textarea
            placeholder="Describe the optimization, launch flags and quantization format to test."
            required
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
            Target GPU <span>Optional</span>
          </legend>
          <div className="gpuOptions">
            {targets.map((target) => (
              <button
                key={target}
                type="button"
                aria-pressed={target === gpu}
                onClick={() => setGpu(target === gpu ? "" : target)}
              >
                {target}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="actions">
          <button className="btn primary" type="submit">
            Open Kernel Submission on GitHub <Icon name="external" size={16} />
          </button>
          <Copy value={"# " + title + "\n\n" + body} label="Copy formatted request" />
        </div>
        <p>Review the issue on GitHub before posting. Omit secrets from launch flags.</p>
      </form>
    </section>
  );
}
