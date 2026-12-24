"""Run bench.py over the settings grid for the given models, one process per setting.

Settings run in order of expected memory. Once a setting peaks above the limit or
fails, the larger settings of that model are skipped, so the machine never swaps.

Usage (from the repo root):
    uv run --project train python -I experiments/lora-bench/run_all.py MODEL_ID [MODEL_ID ...]
"""

import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS_DIR = Path.home() / "data" / "nemere" / "models"
PEAK_LIMIT_GB = 48.0
# Without checkpointing activations grow several times; skip those settings when the
# checkpointed 2048-token run already needs this much.
NO_CHECKPOINT_GATE_GB = 40.0

GRID = [
    {"seq": 1024, "batch": 1, "checkpoint": True},
    {"seq": 2048, "batch": 1, "checkpoint": True},
    {"seq": 1024, "batch": 4, "checkpoint": True},
    {"seq": 1024, "batch": 1, "checkpoint": False},
    {"seq": 2048, "batch": 1, "checkpoint": False},
]


def label(setting: dict) -> str:
    return f"seq{setting['seq']}-b{setting['batch']}-{'ckpt' if setting['checkpoint'] else 'nockpt'}"


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__, file=sys.stderr)
        return 2
    for model_id in sys.argv[1:]:
        out = HERE / "results" / f"{datetime.now():%Y-%m-%d-%H%M%S}-{model_id}"
        stop = None
        checkpointed_2048_peak = 0.0
        for setting in GRID:
            if not setting["checkpoint"] and not stop and checkpointed_2048_peak > NO_CHECKPOINT_GATE_GB:
                stop = f"checkpointed 2048-token run peaked at {checkpointed_2048_peak} GB"
            result = out / f"{label(setting)}.json"
            if stop:
                result.parent.mkdir(parents=True, exist_ok=True)
                result.write_text(json.dumps({**setting, "skipped": stop}, indent=2) + "\n", encoding="utf-8")
                print(f"{model_id} {label(setting)}: skipped ({stop})", flush=True)
                continue
            command = [
                sys.executable, "-I", str(HERE / "bench.py"), str(MODELS_DIR / model_id),
                "--seq", str(setting["seq"]), "--batch", str(setting["batch"]), "--out", str(result),
            ]
            if setting["checkpoint"]:
                command.append("--checkpoint")
            subprocess.run(command, check=False)
            record = json.loads(result.read_text(encoding="utf-8")) if result.exists() else {"error": "no result"}
            peak = record.get("peak_memory_gb") or 0
            print(f"{model_id} {label(setting)}: peak {peak} GB, {record.get('tokens_per_second')} tok/s"
                  f"{', error: ' + record['error'] if 'error' in record else ''}", flush=True)
            if setting["checkpoint"] and setting["seq"] == 2048 and setting["batch"] == 1:
                checkpointed_2048_peak = peak
            if "error" in record:
                stop = f"{label(setting)} failed"
            elif peak > PEAK_LIMIT_GB:
                stop = f"{label(setting)} peaked at {peak} GB"
    return 0


if __name__ == "__main__":
    sys.exit(main())
