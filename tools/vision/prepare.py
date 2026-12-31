"""Validate an existing reference set and create deterministic local indexes.

The data developer supplies the files. No network access, image writing, or
access to any path outside the declared cache is needed to index the cache.
"""
from pathlib import Path
import argparse
import hashlib
import json


def prepare(root, spec):
    root = root.resolve(strict=True)
    data = json.loads(spec.read_text("utf-8"))
    known = {}
    failures = []
    for group, entries in data.items():
        for row in entries:
            name, digest = row[-2:]
            path = (root / name).resolve()
            if (not path.is_relative_to(root) or path.suffix != ".png"
                    or path.parent.name not in {"icons", "faces", "rejects"}):
                raise ValueError(f"invalid cache path {name}")
            if name in known:
                raise ValueError(f"duplicate cache entry {name}")
            known[name] = group
            if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                failures.append(name)
    if failures:
        raise SystemExit(f"{len(failures)} missing or changed references. First five: {failures[:5]}")
    neg = [p for p, _ in data["train_negative"]]
    holdout = [p for p, _ in data["eval_negative"]]
    excluded = neg + [p for p, _ in data["near_duplicate"]]
    for name, rows in {
        "index3": [row[:3] for row in data["references"]],
        "train-neg": neg, "eval-neg": holdout, "excluded": excluded,
    }.items():
        output = root / (name + ".json")
        if output.is_symlink():
            raise ValueError(f"refusing to write through {name}.json symlink")
        output.write_bytes((json.dumps(rows, ensure_ascii=False, indent=1) + "\n").encode())
    print("Verified", len(known), "references and negatives")
    print("Known", len(data["references"]), "rejection training", len(neg),
          "other-theme test", len(holdout), "excluded similar", len(excluded)-len(neg))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--cache", type=Path, default=Path("cache"))
    prepare(p.parse_args().cache, Path(__file__).with_name("inputs.json"))
