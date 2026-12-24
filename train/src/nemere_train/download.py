"""Download the contestants' original weights at pinned revisions and verify them.

Each model lands in ~/data/nemere/models/<id>/. After the download every file is
checked against the Hub's metadata (sha256 for LFS files, git blob sha1 for the
rest), and a source.json records the repo, revision, licence and file hashes.
A model whose source.json matches the pinned revision is skipped, so the run can
be restarted at any time; huggingface_hub resumes partial files on its own.

Usage:
    uv run python -I -m nemere_train.download [--only ID ...]
"""

import argparse
import hashlib
import json
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

from huggingface_hub import HfApi, snapshot_download

MANIFEST = Path(__file__).resolve().parents[2] / "models.json"
MODELS_DIR = Path.home() / "data" / "nemere" / "models"
PROGRESS = MODELS_DIR / "download.jsonl"
CHUNK = 16 * 1024 * 1024


def log(event: str, **fields: object) -> None:
    record = {"time": datetime.now(UTC).isoformat(timespec="seconds"), "event": event, **fields}
    with PROGRESS.open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
    print(json.dumps(record, ensure_ascii=False), flush=True)


def file_hash(path: Path, algorithm: str, git_blob: bool = False) -> str:
    h = hashlib.new(algorithm)
    if git_blob:
        h.update(f"blob {path.stat().st_size}\0".encode())
    with path.open("rb") as f:
        while chunk := f.read(CHUNK):
            h.update(chunk)
    return h.hexdigest()


def already_done(target: Path, revision: str) -> bool:
    source = target / "source.json"
    if not source.exists():
        return False
    return json.loads(source.read_text(encoding="utf-8")).get("revision") == revision


def fetch(api: HfApi, model: dict) -> None:
    target = MODELS_DIR / model["id"]
    if already_done(target, model["revision"]):
        log("skip", id=model["id"], reason="already verified")
        return

    info = api.model_info(model["repo"], revision=model["revision"], files_metadata=True)
    if info.sha != model["revision"]:
        raise RuntimeError(f"{model['repo']}: Hub returned {info.sha}, expected {model['revision']}")
    hub_license = (info.card_data or {}).get("license")
    if hub_license != model["license"]:
        raise RuntimeError(f"{model['repo']}: licence on the Hub is {hub_license}, expected {model['license']}")

    total = sum(s.size or 0 for s in info.siblings)
    log("start", id=model["id"], repo=model["repo"], revision=model["revision"], bytes=total)
    started = time.monotonic()
    snapshot_download(model["repo"], revision=model["revision"], local_dir=target)
    log("downloaded", id=model["id"], seconds=round(time.monotonic() - started))

    files = []
    for sibling in info.siblings:
        path = target / sibling.rfilename
        if not path.exists():
            raise RuntimeError(f"{model['id']}: missing {sibling.rfilename}")
        if sibling.lfs:
            actual = file_hash(path, "sha256")
            expected = sibling.lfs.sha256
            kind = "sha256"
        else:
            actual = file_hash(path, "sha1", git_blob=True)
            expected = sibling.blob_id
            kind = "git-sha1"
        if actual != expected:
            raise RuntimeError(f"{model['id']}: {sibling.rfilename} {kind} mismatch")
        files.append({"path": sibling.rfilename, "bytes": path.stat().st_size, kind: actual})

    source = {
        "id": model["id"],
        "repo": model["repo"],
        "revision": model["revision"],
        "license": model["license"],
        "downloaded": datetime.now(UTC).isoformat(timespec="seconds"),
        "files": files,
    }
    (target / "source.json").write_text(json.dumps(source, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    log("verified", id=model["id"], files=len(files), bytes=sum(f["bytes"] for f in files))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--only", nargs="+", metavar="ID", help="download only these model ids")
    args = parser.parse_args()

    models = json.loads(MANIFEST.read_text(encoding="utf-8"))["models"]
    if args.only:
        unknown = set(args.only) - {m["id"] for m in models}
        if unknown:
            parser.error(f"unknown model ids: {', '.join(sorted(unknown))}")
        models = [m for m in models if m["id"] in args.only]

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    api = HfApi()
    failed = []
    for model in models:
        try:
            fetch(api, model)
        except Exception as error:  # keep going so one failure does not block the others
            log("error", id=model["id"], error=str(error))
            failed.append(model["id"])
    log("finished", failed=failed)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
