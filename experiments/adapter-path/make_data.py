"""Make the throwaway data for the path-test adapters: unconditional Qwen3.5 4B samples.

The model writes from the start of a document, with no prompt, so nothing in the
data was written by anyone but a local Apache 2.0 model. The samples go to
~/data/nemere/work/adapter-path/data/ with a manifest. This is test data for
checking the adapter path; it never becomes training data.

Usage (from the repo root):
    uv run --project train python -I experiments/adapter-path/make_data.py
"""

import json
import sys
from datetime import datetime
from importlib.metadata import version
from pathlib import Path

import mlx.core as mx
from mlx_lm import load, stream_generate
from mlx_lm.sample_utils import make_sampler

MODEL = Path.home() / "data" / "nemere" / "models" / "qwen3.5-4b"
OUT = Path.home() / "data" / "nemere" / "work" / "adapter-path" / "data"
TRAIN, VALID = 16, 4
TOKENS = 192
SAMPLER = {"temp": 0.9, "min_p": 0.05}
MIN_TOKENS = 160
MIN_DISTINCT = 0.5  # distinct tokens / tokens; repetitive text is too easy to predict without the adapter
REJECT_MARKERS = ("<|im_", "<think>", "</think>", "user\n", "system_prompt", "assistant\n")


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    model, tokenizer = load(str(MODEL))
    start = [tokenizer.eos_token_id]  # Qwen's document separator <|endoftext|>
    samples, seeds, rejected = [], [], 0
    seed = 0
    while len(samples) < TRAIN + VALID:
        mx.random.seed(seed)
        sampler = make_sampler(**SAMPLER)
        tokens = [r.token for r in stream_generate(model, tokenizer, start, max_tokens=TOKENS, sampler=sampler)]
        text = tokenizer.decode([t for t in tokens if t not in tokenizer.eos_token_ids])
        # Keep only full-length samples without chat-format debris, so every sample
        # has a long enough continuation for the memorisation check.
        distinct = len(set(tokens)) / max(len(tokens), 1)
        if (
            len(tokens) >= MIN_TOKENS
            and distinct >= MIN_DISTINCT
            and not any(marker in text for marker in REJECT_MARKERS)
        ):
            samples.append({"text": text})
            seeds.append(seed)
            print(seed, repr(text[:80]), flush=True)
        else:
            rejected += 1
        seed += 1

    for name, part in (("train", samples[:TRAIN]), ("valid", samples[TRAIN:])):
        with (OUT / f"{name}.jsonl").open("w", encoding="utf-8") as f:
            for record in part:
                f.write(json.dumps(record, ensure_ascii=False) + "\n")

    source = json.loads((MODEL / "source.json").read_text(encoding="utf-8"))
    manifest = {
        "purpose": "throwaway data for path-test adapters; never training data",
        "generator": {k: source[k] for k in ("repo", "revision", "license")},
        "prompt": "none (generation starts from <|endoftext|>)",
        "sampler": SAMPLER,
        "max_tokens": TOKENS,
        "kept_seeds": seeds,
        "rejected_samples": rejected,
        "filter": {"min_tokens": MIN_TOKENS, "min_distinct": MIN_DISTINCT, "reject_markers": list(REJECT_MARKERS)},
        "counts": {"train": TRAIN, "valid": VALID},
        "shares": {"hand_written": 0.0, "generated": 1.0, "corrected": 0.0},
        "versions": {p: version(p) for p in ("mlx", "mlx-lm")},
        "created": datetime.now().isoformat(timespec="seconds"),
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
