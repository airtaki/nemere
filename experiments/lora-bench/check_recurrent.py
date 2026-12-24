"""Check that mlx-lm-lora's recurrent patch computes the same loss and gradients.

Runs one forward and backward pass of a LoRA-wrapped recurrent model (Qwen3.5) on
a fixed random batch, either through plain mlx-lm (token-by-token loop) or with
the patch, and saves loss and LoRA gradients. The patch is process-wide, so each
path runs in its own process; --compare then reports the differences.

Usage (from the repo root):
    uv run --project train python -I experiments/lora-bench/check_recurrent.py run MODEL_DIR --patch on  --out A.npz
    uv run --project train python -I experiments/lora-bench/check_recurrent.py run MODEL_DIR --patch off --out B.npz
    uv run --project train python -I experiments/lora-bench/check_recurrent.py compare A.npz B.npz
"""

import argparse
import json
import sys
from pathlib import Path

import mlx.core as mx
import mlx.nn as nn
from mlx.utils import tree_flatten
from mlx_lm import load
from mlx_lm.tuner.utils import linear_to_lora_layers
from mlx_lm_lora.recurrent_patch import enable_memory_safe_recurrences

SEQ = 256
LORA = {"rank": 16, "scale": 20.0, "dropout": 0.0}


def loss_fn(model, batch):
    logits = model(batch[:, :-1])
    return nn.losses.cross_entropy(logits, batch[:, 1:]).astype(mx.float32).mean()


def run(model_dir: Path, patch: bool, out: Path) -> None:
    model, _ = load(str(model_dir))
    if patch:
        enable_memory_safe_recurrences(chunk_size=64)
    model.freeze()
    mx.random.seed(0)
    linear_to_lora_layers(model, len(model.layers), LORA)
    # LoRA starts with B = 0, so only B gets gradients; give B small values so that
    # A's gradients are non-zero too and both take part in the comparison.
    mx.random.seed(1)
    lora_b = {k: mx.random.normal(v.shape, dtype=v.dtype) * 1e-3
              for k, v in tree_flatten(model.trainable_parameters()) if k.endswith("lora_b")}
    model.update(_unflatten(lora_b))
    model.train()

    config = json.loads((model_dir / "config.json").read_text(encoding="utf-8"))
    vocab = config.get("text_config", config)["vocab_size"]
    mx.random.seed(2)
    batch = mx.random.randint(0, vocab, (1, SEQ + 1))
    loss, grads = nn.value_and_grad(model, loss_fn)(model, batch)
    flat = {k: v.astype(mx.float32) for k, v in tree_flatten(grads)}
    mx.eval(loss, flat)
    mx.savez(str(out), loss=loss, **{k.replace(".", "/"): v for k, v in flat.items()})
    print(f"loss {loss.item():.6f}, {len(flat)} gradient arrays -> {out}")


def _unflatten(flat: dict):
    from mlx.utils import tree_unflatten
    return tree_unflatten(list(flat.items()))


def compare(a_path: Path, b_path: Path) -> None:
    a, b = mx.load(str(a_path)), mx.load(str(b_path))
    assert a.keys() == b.keys(), "different gradient sets"
    print(f"loss {a['loss'].item():.6f} vs {b['loss'].item():.6f}")
    worst = []
    for key in a:
        if key == "loss":
            continue
        x, y = a[key], b[key]
        scale = mx.maximum(mx.abs(x).max(), mx.abs(y).max()).item()
        diff = mx.abs(x - y).max().item()
        cosine = (mx.sum(x * y) / (mx.linalg.norm(x) * mx.linalg.norm(y) + 1e-30)).item()
        worst.append((diff / (scale + 1e-30), cosine, key))
    worst.sort(reverse=True)
    cosines = sorted(c for _, c, _ in worst)
    print(f"{len(worst)} arrays; lowest cosine {cosines[0]:.6f}, median {cosines[len(cosines) // 2]:.6f}")
    for rel, cosine, key in worst[:5]:
        print(f"  max |diff| / max |grad| {rel:.2e}, cosine {cosine:.6f}  {key}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    r = sub.add_parser("run")
    r.add_argument("model_dir", type=Path)
    r.add_argument("--patch", choices=("on", "off"), required=True)
    r.add_argument("--out", type=Path, required=True)
    c = sub.add_parser("compare")
    c.add_argument("a", type=Path)
    c.add_argument("b", type=Path)
    args = parser.parse_args()
    if args.command == "run":
        run(args.model_dir.expanduser().resolve(), args.patch == "on", args.out)
    else:
        compare(args.a, args.b)
    return 0


if __name__ == "__main__":
    sys.exit(main())
