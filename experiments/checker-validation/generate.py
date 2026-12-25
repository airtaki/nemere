"""Generate raw answers to the elicitation prompts, for the checker's hand-marked error collection.

One contestant per process. Every prompt gets one sampled answer with thinking off, under the
load probe's system prompt. Tokens the model's generation_config.json lists under
suppress_tokens (the Gemma 4 12B's <audio|> and <image|>) are never sampled, as the vendor
intends; mlx-lm does not read that setting itself. Each answer is appended to outputs.jsonl as soon as it is done, so a
stopped run picks up where it left off; run.json records the model, versions, sampler and seed.

Usage (from the repo root):
    uv run --project train python -I experiments/checker-validation/generate.py MODEL_DIR \
        --out experiments/checker-validation/results/BATCH [--name NAME]
"""

import argparse
import hashlib
import json
import platform
import sys
import time
from datetime import datetime
from importlib.metadata import version
from pathlib import Path

import mlx.core as mx
from mlx_lm import load, stream_generate
from mlx_lm.sample_utils import make_sampler

HERE = Path(__file__).resolve().parent
PROMPTS = HERE / "prompts.jsonl"
MAX_TOKENS = 400
TEMP = 0.7
TOP_P = 0.95
SEED = 20261225

# The load probe's system prompt (experiments/load-probe/probe.py), so the two runs compare.
SYSTEM = (
    "Segítőkész asszisztens vagy. Mindig magyarul válaszolsz, rövid, beszédre alkalmas mondatokban, "
    "lista és formázás nélkül."
)


def suppressed_tokens(model_dir: Path) -> list[int]:
    config = model_dir / "generation_config.json"
    if not config.exists():
        return []
    return list(json.loads(config.read_text(encoding="utf-8")).get("suppress_tokens") or [])


def suppressor(token_ids: list[int]):
    """A logits processor that gives the listed tokens zero probability."""
    ids = mx.array(token_ids)
    bias = None

    def process(tokens: mx.array, logits: mx.array) -> mx.array:
        nonlocal bias
        if bias is None:
            bias = mx.zeros((logits.shape[-1],), dtype=logits.dtype)
            bias[ids] = -mx.inf
        return logits + bias

    return process


def answer(model, tokenizer, prompt_text: str, seed: int, processors: list) -> dict:
    mx.random.seed(seed)
    sampler = make_sampler(temp=TEMP, top_p=TOP_P)
    tokens: list[int] = []
    last = None
    for response in stream_generate(
        model, tokenizer, prompt_text, max_tokens=MAX_TOKENS, sampler=sampler, logits_processors=processors
    ):
        tokens.append(response.token)
        last = response
    raw = tokenizer._tokenizer.decode(tokens, skip_special_tokens=False)
    content = tokens[:-1] if tokens and tokens[-1] in tokenizer.eos_token_ids else tokens
    return {
        "text": tokenizer.decode(content),
        "raw": raw,
        "tokens": len(tokens),
        "finish": last.finish_reason if last else None,
        "generation_tps": round(last.generation_tps, 1) if last else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("model_dir", type=Path)
    parser.add_argument("--out", type=Path, required=True, help="batch folder; one subfolder per model")
    parser.add_argument("--name", help="model run name; defaults to the model folder name")
    args = parser.parse_args()

    model_dir = args.model_dir.expanduser().resolve()
    name = args.name or model_dir.name
    out = args.out / name
    out.mkdir(parents=True, exist_ok=True)
    outputs_file = out / "outputs.jsonl"

    prompts_bytes = PROMPTS.read_bytes()
    prompts = [json.loads(line) for line in prompts_bytes.decode("utf-8").splitlines() if line.strip()]
    done = set()
    if outputs_file.exists():
        done = {json.loads(line)["id"] for line in outputs_file.read_text(encoding="utf-8").splitlines() if line.strip()}

    source_file = model_dir / "source.json"
    source = json.loads(source_file.read_text(encoding="utf-8")) if source_file.exists() else None
    run_file = out / "run.json"
    run = json.loads(run_file.read_text(encoding="utf-8")) if run_file.exists() else {
        "name": name,
        "model_dir": str(model_dir),
        "source": {k: source[k] for k in ("repo", "revision", "license") if k in source} if source else None,
        "derived_from": source.get("derived_from") if source else None,
        "versions": {p: version(p) for p in ("mlx", "mlx-lm", "transformers")},
        "python": platform.python_version(),
        "system": SYSTEM,
        "prompts_sha256": hashlib.sha256(prompts_bytes).hexdigest(),
        "max_tokens": MAX_TOKENS,
        "sampler": {"temp": TEMP, "top_p": TOP_P, "seed": SEED, "seed_per_prompt": "SEED + prompt number"},
        "thinking": False,
        "suppress_tokens": suppressed_tokens(model_dir),
        "started": datetime.now().isoformat(timespec="seconds"),
    }
    if run.get("suppress_tokens", []) != suppressed_tokens(model_dir):
        print("this run started without the model's suppress_tokens; use a new batch folder", file=sys.stderr)
        return 1
    if run["prompts_sha256"] != hashlib.sha256(prompts_bytes).hexdigest():
        print("prompts.jsonl changed since this run started; use a new batch folder", file=sys.stderr)
        return 1
    run_file.write_text(json.dumps(run, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    todo = [p for p in prompts if p["id"] not in done]
    if not todo:
        print(f"{name}: all {len(prompts)} prompts done")
        return 0

    mx.reset_peak_memory()
    started = time.monotonic()
    model, tokenizer = load(str(model_dir))
    processors = [suppressor(run["suppress_tokens"])] if run["suppress_tokens"] else []
    print(f"{name}: loaded in {time.monotonic() - started:.1f} s, {len(todo)} prompts to go", flush=True)

    for prompt in todo:
        number = int(prompt["id"].lstrip("v"))
        messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt["prompt"]}]
        prompt_text = tokenizer.apply_chat_template(
            messages, add_generation_prompt=True, tokenize=False, enable_thinking=False
        )
        result = answer(model, tokenizer, prompt_text, SEED + number, processors)
        record = {**prompt, **result}
        with outputs_file.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
        print(f"{name} {prompt['id']}: {result['tokens']} tokens, {result['generation_tps']} tok/s", flush=True)

    run["peak_memory_gb"] = round(mx.get_peak_memory() / 1e9, 2)
    run["finished"] = datetime.now().isoformat(timespec="seconds")
    run_file.write_text(json.dumps(run, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{name}: done, wrote {outputs_file}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
