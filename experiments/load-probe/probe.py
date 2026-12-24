"""Load one contestant with mlx-lm and record what it can do before any training.

For the model it records the load time and peak memory, renders the chat template
for a fixed set of cases (system prompt, tool definition, tool call and result,
thinking on and off), answers a few short Hungarian prompts greedily with thinking
off, and checks whether the model calls a tool on its own.

One model per process, so peak memory belongs to that model alone.

Usage (from the repo root):
    uv run --project train python -I experiments/load-probe/probe.py MODEL_DIR [--name NAME]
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
from mlx_lm import load, stream_generate
from mlx_lm.sample_utils import make_sampler

HERE = Path(__file__).resolve().parent
MAX_TOKENS = 300

SYSTEM = (
    "Segítőkész asszisztens vagy. Mindig magyarul válaszolsz, rövid, beszédre alkalmas mondatokban, "
    "lista és formázás nélkül."
)

PROMPTS = [
    "Mutatkozz be két-három mondatban!",
    "Mit csinálnál egy esős vasárnap délután Budapesten?",
    "Magyarázd el egy tizenkét évesnek, miért kék az ég!",
    "Írj rövid levelet a szomszédnak, akinek a kutyája éjszakánként ugat!",
    "Mennyi tizenhét meg huszonnyolc, és hogyan számoltad ki?",
]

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

TOOL_PROMPT = "Milyen idő lesz holnap Szegeden?"

TOOL_CALL_ARGS = {"city": "Szeged", "day": "tomorrow"}
TOOL_RESULT = json.dumps(
    {"city": "Szeged", "day": "tomorrow", "min_c": -2, "max_c": 4, "sky": "felhős", "precip_mm": 0},
    ensure_ascii=False,
)


def template_cases() -> dict[str, dict]:
    system = {"role": "system", "content": SYSTEM}
    user = {"role": "user", "content": TOOL_PROMPT}
    call = {
        "role": "assistant",
        "content": "",
        "tool_calls": [{"type": "function", "function": {"name": "weather", "arguments": TOOL_CALL_ARGS}}],
    }
    result = {"role": "tool", "name": "weather", "content": TOOL_RESULT}
    return {
        "chat": {"messages": [system, {"role": "user", "content": PROMPTS[0]}], "tools": None},
        "tools": {"messages": [system, user], "tools": [WEATHER_TOOL]},
        "tool-roundtrip": {"messages": [system, user, call, result], "tools": [WEATHER_TOOL]},
    }


def render(tokenizer, messages, tools, thinking: bool) -> str:
    kwargs = {"add_generation_prompt": True, "tokenize": False, "enable_thinking": thinking}
    if tools:
        kwargs["tools"] = tools
    return tokenizer.apply_chat_template(messages, **kwargs)


def answer(model, tokenizer, prompt_text: str) -> dict:
    sampler = make_sampler(temp=0.0)
    tokens: list[int] = []
    last = None
    for response in stream_generate(model, tokenizer, prompt_text, max_tokens=MAX_TOKENS, sampler=sampler):
        tokens.append(response.token)
        last = response
    raw = tokenizer._tokenizer.decode(tokens, skip_special_tokens=False)
    content = tokens[:-1] if tokens and tokens[-1] in tokenizer.eos_token_ids else tokens
    text = tokenizer.decode(content)
    return {
        "text": text,
        "raw": raw,
        "tokens": len(tokens),
        "finish": last.finish_reason if last else None,
        "prompt_tps": round(last.prompt_tps, 1) if last else None,
        "generation_tps": round(last.generation_tps, 1) if last else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("model_dir", type=Path)
    parser.add_argument("--name", help="run name; defaults to the model folder name")
    args = parser.parse_args()

    model_dir = args.model_dir.expanduser().resolve()
    name = args.name or model_dir.name
    out = HERE / "results" / f"{datetime.now():%Y-%m-%d-%H%M%S}-{name}"
    (out / "templates").mkdir(parents=True)

    config = json.loads((model_dir / "config.json").read_text(encoding="utf-8"))
    source_file = model_dir / "source.json"
    source = json.loads(source_file.read_text(encoding="utf-8")) if source_file.exists() else None

    run = {
        "name": name,
        "model_dir": str(model_dir),
        "model_type": config.get("model_type"),
        "architectures": config.get("architectures"),
        "quantization": config.get("quantization"),
        "source": {k: source[k] for k in ("repo", "revision", "license") if k in source} if source else None,
        "derived_from": source.get("derived_from") if source else None,
        "versions": {p: version(p) for p in ("mlx", "mlx-lm", "transformers")},
        "python": platform.python_version(),
        "started": datetime.now().isoformat(timespec="seconds"),
        "max_tokens": MAX_TOKENS,
        "sampler": {"temp": 0.0},
    }

    mx.reset_peak_memory()
    started = time.monotonic()
    try:
        model, tokenizer = load(str(model_dir))
    except Exception as error:
        run["load_error"] = f"{type(error).__name__}: {error}"
        (out / "run.json").write_text(json.dumps(run, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(run["load_error"], file=sys.stderr)
        return 1
    run["load_seconds"] = round(time.monotonic() - started, 1)
    run["peak_memory_after_load_gb"] = round(mx.get_peak_memory() / 1e9, 2)
    run["has_thinking"] = getattr(tokenizer, "has_thinking", None)
    run["has_tool_calling"] = getattr(tokenizer, "has_tool_calling", None)

    templates = {}
    for case, spec in template_cases().items():
        for thinking in (False, True):
            label = f"{case}-thinking-{'on' if thinking else 'off'}"
            try:
                text = render(tokenizer, spec["messages"], spec["tools"], thinking)
                (out / "templates" / f"{label}.txt").write_text(text, encoding="utf-8")
                templates[label] = {"chars": len(text), "mentions_tool": "weather" in text}
            except Exception as error:
                templates[label] = {"error": f"{type(error).__name__}: {error}"}
    run["templates"] = templates

    outputs = []
    for prompt in PROMPTS:
        messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}]
        result = answer(model, tokenizer, render(tokenizer, messages, None, thinking=False))
        outputs.append({"case": "chat", "prompt": prompt, **result})
        print(json.dumps({"prompt": prompt, "text": result["text"]}, ensure_ascii=False), flush=True)

    messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": TOOL_PROMPT}]
    result = answer(model, tokenizer, render(tokenizer, messages, [WEATHER_TOOL], thinking=False))
    outputs.append({"case": "tool-call", "prompt": TOOL_PROMPT, **result})
    print(json.dumps({"prompt": TOOL_PROMPT, "raw": result["raw"]}, ensure_ascii=False), flush=True)

    with (out / "outputs.jsonl").open("w", encoding="utf-8") as f:
        for record in outputs:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")

    run["peak_memory_gb"] = round(mx.get_peak_memory() / 1e9, 2)
    run["generation_tps"] = [o["generation_tps"] for o in outputs]
    run["finished"] = datetime.now().isoformat(timespec="seconds")
    (out / "run.json").write_text(json.dumps(run, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
