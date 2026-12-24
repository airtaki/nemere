"""Measure peak memory and throughput of LoRA training for one model and one setting.

LoRA goes on every linear projection in every layer (mlx-lm's default when no key
list is given), rank 16. The data is random tokens: memory and speed depend on
the number of tokens, not on what they mean. One fixed batch is repeated, so a
falling loss shows that gradients reach the adapters.

For recurrent layers (Qwen3.5's gated delta) mlx-lm trains through a token-by-token
Python loop. By default the script installs mlx-lm-lora's patch, as its trainers do,
which routes them through MLX's fast gated-delta op with a backward pass;
--recurrent-patch off measures the plain mlx-lm path.

Usage (from the repo root):
    uv run --project train python -I experiments/lora-bench/bench.py MODEL_DIR \
        --seq 2048 --batch 1 --checkpoint --out RESULT.json
"""

import argparse
import json
import platform
import sys
import time
from datetime import datetime
from importlib.metadata import version
from pathlib import Path

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
from mlx.utils import tree_flatten
from mlx_lm import load
from mlx_lm.tuner.trainer import grad_checkpoint
from mlx_lm.tuner.utils import linear_to_lora_layers
from mlx_lm_lora.recurrent_patch import enable_memory_safe_recurrences, model_uses_recurrence

STEPS = 25
WARMUP = 5
LORA = {"rank": 16, "scale": 20.0, "dropout": 0.0}
LEARNING_RATE = 1e-4
RECURRENCE_CHUNK = 64  # mlx-lm-lora's default


def vocab_size(model_dir: Path) -> int:
    config = json.loads((model_dir / "config.json").read_text(encoding="utf-8"))
    return config.get("text_config", config)["vocab_size"]


def loss_fn(model, batch):
    logits = model(batch[:, :-1])
    return nn.losses.cross_entropy(logits, batch[:, 1:]).astype(mx.float32).mean()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("model_dir", type=Path)
    parser.add_argument("--seq", type=int, required=True)
    parser.add_argument("--batch", type=int, required=True)
    parser.add_argument("--checkpoint", action="store_true", help="use gradient checkpointing")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--recurrent-patch", choices=("auto", "off"), default="auto")
    args = parser.parse_args()

    model_dir = args.model_dir.expanduser().resolve()
    record = {
        "model_dir": str(model_dir),
        "seq": args.seq,
        "batch": args.batch,
        "checkpoint": args.checkpoint,
        "lora": LORA,
        "learning_rate": LEARNING_RATE,
        "steps": STEPS,
        "warmup": WARMUP,
        "versions": {p: version(p) for p in ("mlx", "mlx-lm")},
        "python": platform.python_version(),
        "started": datetime.now().isoformat(timespec="seconds"),
    }

    def write() -> None:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    try:
        model, _ = load(str(model_dir))
        record["recurrent_patch"] = args.recurrent_patch == "auto" and model_uses_recurrence(model)
        if record["recurrent_patch"]:
            enable_memory_safe_recurrences(chunk_size=RECURRENCE_CHUNK)
            record["recurrence_chunk"] = RECURRENCE_CHUNK
        model.freeze()
        linear_to_lora_layers(model, len(model.layers), LORA)
        model.train()
        if args.checkpoint:
            for layer_type in {type(layer): layer for layer in model.layers}.values():
                grad_checkpoint(layer_type)

        record["trainable_parameters"] = sum(v.size for _, v in tree_flatten(model.trainable_parameters()))
        record["total_parameters"] = sum(v.size for _, v in tree_flatten(model.parameters()))
        mx.eval(model.parameters())
        record["memory_after_load_gb"] = round(mx.get_active_memory() / 1e9, 2)

        mx.random.seed(0)
        batch = mx.random.randint(0, vocab_size(model_dir), (args.batch, args.seq + 1))
        optimizer = optim.AdamW(learning_rate=LEARNING_RATE)
        step = nn.value_and_grad(model, loss_fn)

        mx.reset_peak_memory()
        losses, seconds = [], []
        for _ in range(STEPS):
            started = time.perf_counter()
            loss, grads = step(model, batch)
            optimizer.update(model, grads)
            mx.eval(model.state, optimizer.state, loss)
            seconds.append(time.perf_counter() - started)
            losses.append(round(loss.item(), 4))
    except Exception as error:
        record["error"] = f"{type(error).__name__}: {error}"
        record["peak_memory_gb"] = round(mx.get_peak_memory() / 1e9, 2)
        write()
        print(record["error"], file=sys.stderr)
        return 1

    measured = seconds[WARMUP:]
    tokens = args.batch * args.seq
    record.update(
        {
            "peak_memory_gb": round(mx.get_peak_memory() / 1e9, 2),
            "seconds_per_step": round(sum(measured) / len(measured), 3),
            "tokens_per_second": round(tokens * len(measured) / sum(measured), 1),
            "first_step_seconds": round(seconds[0], 2),
            "losses": losses,
            "finished": datetime.now().isoformat(timespec="seconds"),
        }
    )
    write()
    print(json.dumps({k: record[k] for k in ("seq", "batch", "checkpoint", "recurrent_patch", "peak_memory_gb", "tokens_per_second")}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
