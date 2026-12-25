"""Take one contestant through the adapter path: train, check in MLX, serve, fuse, Ollama.

Stages, each writing results/<model>/<stage>.json and skipped when that file exists:

  train   a path-test LoRA adapter with mlx-lm-lora's SFT trainer, which memorises
          the throwaway samples from make_data.py
  mlx     base, base + adapter and fused model in MLX: does the adapter change the
          continuation of a trained sample, and does fusing keep the logits
  server  mlx_lm.server --adapter-path: memorised continuation on /v1/completions,
          and a tool call on /v1/chat/completions
  fuse    mlx_lm.fuse (for a quantised base also a dequantised bf16 copy for Ollama)
  ollama  ollama create from the fused safetensors, int8; the same two checks

Usage (from the repo root):
    uv run --project train python -I experiments/adapter-path/run_model.py MODEL_ID [--stages a,b,...]
"""

import argparse
import gc
import json
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA_HOME = Path.home() / "data" / "nemere"
MODELS = DATA_HOME / "models"
WORK = DATA_HOME / "work" / "adapter-path"
DATA = WORK / "data"
STAGES = ("train", "mlx", "server", "fuse", "ollama")

PREFIX, CONTINUATION, SAMPLES = 24, 24, 4
SERVER_PORT = 8765
OLLAMA = "http://localhost:11434"
OLLAMA_QUANT = "int8"  # Ollama 0.40 offers int4, int8, nvfp4, mxfp4, mxfp8; int8 is closest to MLX's 8-bit affine

TRAIN_CONFIG = {
    "train": True,
    "train_mode": "sft",
    "train_type": "lora",
    "num_layers": -1,
    "batch_size": 1,
    "iters": 192,
    "learning_rate": 2e-5,
    "steps_per_report": 8,
    "steps_per_eval": 64,
    "val_batches": 4,
    "save_every": 192,
    "max_seq_length": 512,
    "grad_checkpoint": True,
    "lora_parameters": {"rank": 16, "scale": 20.0, "dropout": 0.0},
    "seed": 0,
    "fuse": False,
}

SYSTEM = (
    "Segítőkész asszisztens vagy. Mindig magyarul válaszolsz, rövid, beszédre alkalmas mondatokban, "
    "lista és formázás nélkül."
)
TOOL_PROMPT = "Milyen idő lesz holnap Szegeden?"
WEATHER_TOOL = {
    "type": "function",
    "function": {
        "name": "weather",
        "description": "Időjárás és előrejelzés egy településre.",
        "parameters": {
            "type": "object",
            "properties": {
                "city": {"type": "string", "description": "A település neve."},
                "day": {"type": "string", "enum": ["today", "tomorrow"], "description": "Melyik nap."},
            },
            "required": ["city"],
        },
    },
}


# ---------------------------------------------------------------- helpers


def post(url: str, body: dict, timeout: float = 900) -> dict:
    request = urllib.request.Request(
        url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def wait_for(url: str, seconds: float) -> bool:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            urllib.request.urlopen(url, timeout=5)
            return True
        except (urllib.error.URLError, ConnectionError, TimeoutError):
            time.sleep(2)
    return False


def samples() -> list[str]:
    lines = (DATA / "train.jsonl").read_text(encoding="utf-8").splitlines()
    return [json.loads(line)["text"] for line in lines[:SAMPLES]]


def probes(tokenizer) -> list[dict]:
    """Prefix and expected continuation of the first trained samples, in this model's tokens."""
    out = []
    bos = getattr(tokenizer, "bos_token_id", None)
    for text in samples():
        tokens = tokenizer.encode(text)
        body = tokens[1:] if bos is not None and tokens and tokens[0] == bos else tokens
        out.append(
            {
                "tokens": tokens,
                "prefix_ids": tokens[: len(tokens) - len(body) + PREFIX],
                "prefix_text": tokenizer.decode(body[:PREFIX]),
                "expected_ids": body[PREFIX : PREFIX + CONTINUATION],
                "expected_text": tokenizer.decode(body[PREFIX : PREFIX + CONTINUATION]),
            }
        )
    return out


def text_match(expected: str, got: str) -> float:
    """Share of the expected continuation reproduced from its start, by characters."""
    n = 0
    for a, b in zip(expected, got):
        if a != b:
            break
        n += 1
    return round(n / max(len(expected), 1), 3)


def tool_message_summary(message: dict) -> dict:
    calls = message.get("tool_calls") or []
    return {
        "content": message.get("content"),
        "reasoning": message.get("reasoning") or message.get("thinking"),
        "tool_calls": [
            {"name": c.get("function", {}).get("name"), "arguments": c.get("function", {}).get("arguments")}
            for c in calls
        ],
        "structured_weather_call": any(c.get("function", {}).get("name") == "weather" for c in calls),
    }


# ---------------------------------------------------------------- stages


def stage_train(ctx: dict) -> dict:
    ctx["adapter"].mkdir(parents=True, exist_ok=True)
    config = {**TRAIN_CONFIG, "model": str(ctx["base"]), "data": str(DATA), "adapter_path": str(ctx["adapter"])}
    config_file = ctx["out"] / "train-config.json"
    config_file.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    yaml_file = ctx["adapter"] / "train-config.yaml"
    # JSON is valid YAML, so the trainer can read the same file.
    yaml_file.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    started = time.monotonic()
    with (ctx["out"] / "train.log").open("w", encoding="utf-8") as log:
        result = subprocess.run(
            [sys.executable, "-m", "mlx_lm_lora.train", "-c", str(yaml_file)],
            stdout=log, stderr=subprocess.STDOUT, check=False,
        )
    files = sorted(p.name for p in ctx["adapter"].iterdir())
    return {
        "returncode": result.returncode,
        "seconds": round(time.monotonic() - started),
        "adapter_files": files,
        "ok": result.returncode == 0 and "adapters.safetensors" in files,
    }


def stage_mlx(ctx: dict) -> dict:
    import mlx.core as mx
    import numpy as np
    from mlx_lm import load, stream_generate
    from mlx_lm.sample_utils import make_sampler

    variants = {"base": (ctx["base"], None), "adapter": (ctx["base"], ctx["adapter"]), "fused": (ctx["fused"], None)}
    result, reference = {}, None
    for name, (path, adapter) in variants.items():
        if not path.exists():
            result[name] = {"skipped": f"{path} missing"}
            continue
        model, tokenizer = load(str(path), adapter_path=str(adapter) if adapter else None)
        rows = []
        for i, probe in enumerate(probes(tokenizer)):
            ids = probe["prefix_ids"] + probe["expected_ids"]
            logits = model(mx.array([ids]))[0].astype(mx.float32)
            logprobs = logits - mx.logsumexp(logits, axis=-1, keepdims=True)
            start = len(probe["prefix_ids"]) - 1
            positions = mx.arange(start, start + len(probe["expected_ids"]))
            targets = mx.array(probe["expected_ids"])
            mean_lp = mx.mean(logprobs[positions, targets]).item()
            if i == 0:
                window = np.array(logits[start : start + len(probe["expected_ids"])])
                if name == "adapter":
                    reference = window
                elif name == "fused" and reference is not None:
                    result["fused_vs_adapter"] = {
                        "max_abs_logit_diff": float(np.abs(window - reference).max()),
                        "logit_scale": float(np.abs(reference).max()),
                        "argmax_agreement": float((window.argmax(-1) == reference.argmax(-1)).mean()),
                    }
            generated = [
                r.token
                for r in stream_generate(
                    model, tokenizer, probe["prefix_ids"], max_tokens=CONTINUATION, sampler=make_sampler(temp=0.0)
                )
            ]
            same = 0
            for a, b in zip(generated, probe["expected_ids"]):
                if a != b:
                    break
                same += 1
            rows.append({"mean_logprob": round(mean_lp, 3), "greedy_matching_tokens": same})
        result[name] = {
            "samples": rows,
            "mean_logprob": round(sum(r["mean_logprob"] for r in rows) / len(rows), 3),
            "greedy_matching_tokens": [r["greedy_matching_tokens"] for r in rows],
        }
        del model
        gc.collect()
        mx.clear_cache()
    return result


def serve_once(ctx: dict, probe_list: list[dict], with_adapter: bool) -> dict:
    """Start mlx_lm.server with or without the adapter, run the checks, stop it."""
    command = [sys.executable, "-m", "mlx_lm.server", "--model", str(ctx["base"]),
               "--port", str(SERVER_PORT), "--log-level", "WARNING"]
    if with_adapter:
        command += ["--adapter-path", str(ctx["adapter"])]
    label = "adapter" if with_adapter else "base"
    log = (ctx["out"] / f"server-{label}.log").open("w", encoding="utf-8")
    server = subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT)
    base_url = f"http://127.0.0.1:{SERVER_PORT}"
    try:
        if not wait_for(f"{base_url}/v1/models", 600):
            return {"ok": False, "error": "server did not start"}
        completions = []
        for probe in probe_list:
            response = post(f"{base_url}/v1/completions",
                            {"prompt": probe["prefix_text"], "max_tokens": CONTINUATION, "temperature": 0.0})
            got = response["choices"][0]["text"]
            completions.append({"match": text_match(probe["expected_text"], got), "got": got[:120],
                                "expected": probe["expected_text"][:120]})
        chats = {}
        for thinking in (False, True):
            chat = post(f"{base_url}/v1/chat/completions", {
                "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": TOOL_PROMPT}],
                "tools": [WEATHER_TOOL], "temperature": 0.0, "max_tokens": 512,
                "chat_template_kwargs": {"enable_thinking": thinking},
            })
            choice = chat["choices"][0]
            chats[f"thinking_{'on' if thinking else 'off'}"] = {
                "finish_reason": choice.get("finish_reason"), **tool_message_summary(choice["message"])}
        return {"ok": True, "completions": completions,
                "memorised_share": [c["match"] for c in completions], "tool_chat": chats}
    finally:
        server.terminate()
        try:
            server.wait(timeout=60)
        except subprocess.TimeoutExpired:
            server.kill()
        log.close()


def stage_server(ctx: dict) -> dict:
    from mlx_lm.utils import load_tokenizer

    probe_list = probes(load_tokenizer(ctx["base"]))
    result = {"base": serve_once(ctx, probe_list, with_adapter=False),
              "adapter": serve_once(ctx, probe_list, with_adapter=True)}
    result["ok"] = result["base"].get("ok", False) and result["adapter"].get("ok", False)
    return result


def stage_fuse(ctx: dict) -> dict:
    result = {}
    jobs = [("fused", ctx["fused"], [])]
    if ctx["quantized"]:
        jobs.append(("fused_bf16", ctx["fused_bf16"], ["--dequantize"]))
    for name, path, extra in jobs:
        if path.exists():
            shutil.rmtree(path)
        started = time.monotonic()
        with (ctx["out"] / f"{name}.log").open("w", encoding="utf-8") as log:
            done = subprocess.run(
                [sys.executable, "-m", "mlx_lm.fuse", "--model", str(ctx["base"]), "--adapter-path",
                 str(ctx["adapter"]), "--save-path", str(path), *extra],
                stdout=log, stderr=subprocess.STDOUT, check=False,
            )
        size = sum(p.stat().st_size for p in path.rglob("*") if p.is_file()) if path.exists() else 0
        result[name] = {"returncode": done.returncode, "seconds": round(time.monotonic() - started),
                        "bytes": size, "path": str(path)}
    result["ok"] = all(v["returncode"] == 0 for v in result.values() if isinstance(v, dict))
    return result


def ollama_source(fused: Path, target: Path) -> tuple[Path, list[str]]:
    """Point Ollama at the fused model, without multimodal configs whose weights are gone.

    mlx-lm keeps only the language model, but the fused config.json may still declare
    an audio or vision tower (Gemma 4 12B keeps audio_config). Ollama then looks for
    those weights and fails. In that case the configs are set to null in a copy of
    config.json, next to links to the unchanged weight files.
    """
    config = json.loads((fused / "config.json").read_text(encoding="utf-8"))
    weights = json.loads((fused / "model.safetensors.index.json").read_text(encoding="utf-8"))["weight_map"]
    changes = []
    for key, marker in (("audio_config", "audio"), ("vision_config", "vision")):
        if config.get(key) and not any(marker in name for name in weights):
            config[key] = None
            changes.append(f"{key} set to null: no {marker} weights in the fused model")
    if not changes:
        return fused, changes
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    for item in fused.iterdir():
        if item.name != "config.json":
            (target / item.name).symlink_to(item)
    (target / "config.json").write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    return target, changes


def stage_ollama(ctx: dict) -> dict:
    from mlx_lm.utils import load_tokenizer

    source = ctx["fused_bf16"] if ctx["quantized"] else ctx["fused"]
    if not source.exists():
        return {"ok": False, "error": f"{source} missing"}
    probe_list = probes(load_tokenizer(ctx["base"]))
    name = f"nemere-pathtest-{ctx['id'].replace('.', '-')}"
    modelfile = WORK / "ollama" / ctx["id"] / "Modelfile"
    modelfile.parent.mkdir(parents=True, exist_ok=True)
    source, config_changes = ollama_source(source, WORK / "ollama" / ctx["id"] / "source")
    modelfile.write_text(f"FROM {source}\n", encoding="utf-8")
    started = time.monotonic()
    created = subprocess.run(["ollama", "create", name, "--quantize", OLLAMA_QUANT, "-f", str(modelfile)],
                             capture_output=True, text=True, check=False)
    result = {
        "name": name,
        "config_changes": config_changes,
        "create_returncode": created.returncode,
        "create_seconds": round(time.monotonic() - started),
        "create_output": (created.stdout + created.stderr)[-2000:],
    }
    if created.returncode != 0:
        result["ok"] = False
        return result
    show = subprocess.run(["ollama", "show", name], capture_output=True, text=True, check=False)
    result["show"] = show.stdout[-1500:]
    try:
        completions = []
        for probe in probe_list:
            response = post(f"{OLLAMA}/api/generate", {
                "model": name, "prompt": probe["prefix_text"], "raw": True, "stream": False,
                "options": {"temperature": 0, "num_predict": CONTINUATION}, "keep_alive": "10m",
            })
            got = response.get("response", "")
            completions.append({"match": text_match(probe["expected_text"], got), "got": got[:120]})
        result["completions"] = completions
        result["memorised_share"] = [c["match"] for c in completions]

        messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": TOOL_PROMPT}]
        result["tool_chat_native"] = {}
        for thinking in (False, True):
            try:
                native = post(f"{OLLAMA}/api/chat", {
                    "model": name, "messages": messages, "tools": [WEATHER_TOOL], "stream": False, "think": thinking,
                    "options": {"temperature": 0, "num_predict": 512}, "keep_alive": "10m",
                })
                summary = tool_message_summary(native.get("message", {}))
            except urllib.error.HTTPError as error:
                summary = {"error": f"HTTP {error.code}: {error.read().decode(errors='replace')[:300]}"}
            result["tool_chat_native"][f"thinking_{'on' if thinking else 'off'}"] = summary
        openai = post(f"{OLLAMA}/v1/chat/completions", {
            "model": name, "messages": messages, "tools": [WEATHER_TOOL], "temperature": 0, "max_tokens": 512,
        })
        result["tool_chat_openai_default"] = tool_message_summary(openai["choices"][0]["message"])
        result["ok"] = True
    except urllib.error.HTTPError as error:
        result["ok"] = False
        result["error"] = f"HTTP {error.code}: {error.read().decode(errors='replace')[:500]}"
    finally:
        try:
            post(f"{OLLAMA}/api/generate", {"model": name, "keep_alive": 0})
        except Exception:
            pass
    return result


# ---------------------------------------------------------------- main


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("model_id")
    parser.add_argument("--stages", default=",".join(STAGES))
    args = parser.parse_args()

    base = MODELS / args.model_id
    config = json.loads((base / "config.json").read_text(encoding="utf-8"))
    ctx = {
        "id": args.model_id,
        "base": base,
        "quantized": "quantization" in config,
        "adapter": WORK / "adapters" / args.model_id,
        "fused": WORK / "fused" / args.model_id,
        "fused_bf16": WORK / "fused" / f"{args.model_id}-bf16",
        "out": HERE / "results" / args.model_id,
    }
    ctx["out"].mkdir(parents=True, exist_ok=True)
    functions = {"train": stage_train, "mlx": stage_mlx, "server": stage_server, "fuse": stage_fuse,
                 "ollama": stage_ollama}
    # mlx compares against the fused model, so fusing runs first when both are asked for.
    order = [s for s in ("train", "fuse", "mlx", "server", "ollama") if s in args.stages.split(",")]
    for stage in order:
        target = ctx["out"] / f"{stage}.json"
        if target.exists():
            print(f"{args.model_id} {stage}: already done", flush=True)
            continue
        started = datetime.now().isoformat(timespec="seconds")
        try:
            record = functions[stage](ctx)
        except Exception as error:
            record = {"ok": False, "error": f"{type(error).__name__}: {error}"}
        record = {"stage": stage, "model": args.model_id, "started": started,
                  "finished": datetime.now().isoformat(timespec="seconds"), **record}
        if record.get("ok", True) is not False:
            target.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        else:
            (ctx["out"] / f"{stage}.failed.json").write_text(
                json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{args.model_id} {stage}: {'ok' if record.get('ok', True) else 'FAILED'}", flush=True)
        if record.get("ok", True) is False and stage in ("train", "fuse"):
            break
    return 0


if __name__ == "__main__":
    sys.exit(main())
