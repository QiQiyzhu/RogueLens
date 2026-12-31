"""Check deployment HUD predictions against local, byte-matched public examples.

No downloads. The input directory is read-only. Only data whose digest matches
hand_cases.json is decoded. Supply --require-all to reject a partial run.
"""
from pathlib import Path
import argparse
import collections
import hashlib
import json
import subprocess

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
DOCS = HERE.parents[1] / "docs"
NODE = """
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[1];
require(path.join(dir,'digits.js'));
globalThis.LensDigits=require(path.join(dir,'digit-reader.js'));
const H=require(path.join(dir,'hud.js'));
const buf=fs.readFileSync(0),width=buf.readUInt32LE(0),height=buf.readUInt32LE(4);
const panel=H.read({width,height,data:buf.subarray(8)},{debug:true});
process.stdout.write(JSON.stringify(panel));
"""


def identify(folder, cases):
    for path in sorted(folder.iterdir()):
        if path.suffix.lower() not in {'.jpg', '.jpeg', '.png', '.webp'}:
            continue
        if not path.is_file() or path.stat().st_size > 8 * 1024 * 1024:
            continue
        raw = path.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        label = cases.pop(digest, None)
        if label is None:
            continue
        bgr = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
        rgba = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGBA)
        height, width = rgba.shape[:2]
        header = width.to_bytes(4, "little") + height.to_bytes(4, "little")
        result = subprocess.check_output(["node", "-e", NODE, str(DOCS)],
                                         input=header + rgba.tobytes())
        yield label, json.loads(result) or {}


def grade(label, panel, legend, totals, features):
    key = label["key"]
    failures = []

    def record(test, got, want):
        totals[test + "_total"] += 1
        if got == want:
            totals[test + "_ok"] += 1
        elif test == "job" and not got:
            totals["job_skipped"] += 1
        else:
            failures.append([test, got, want])

    expected = label["meter"]
    if expected is None:
        record("absent_meter", panel.get("meter"), None)
    else:
        actual = panel.get("meter") or {}
        for field, value in expected.items():
            name = "hidden_speed" if field == "speed" and value is None else field
            record(name, actual.get(field), value)
    if label.get("ambiguous"):
        record("ambiguous", panel.get("ambiguous"), True)
    else:
        for field in ["dp", "slots"]:
            record(field, panel.get(field), label[field])
        cards = panel.get("cards", [])
        aligned = len(cards) == len(label["fees"])
        record("count", len(cards), len(label["fees"]))
        for i, (fee, code) in enumerate(zip(label["fees"], label["jobs"], strict=True)):
            card = cards[i] if aligned else {}
            if fee is not None:
                record("fee", card.get("fee"), fee)
            if code == '?':
                continue
            name = legend[code]
            record("job", card.get("job"), name)
            if label.get("training") and card.get("features"):
                features[name].append(card["features"])
    if failures:
        print(key, failures)
    return bool(failures)


def check(opts):
    data = json.loads((HERE / "hand_cases.json").read_text("utf-8"))
    cases = {row["sha256"]: row for row in data["frames"]}
    if len(cases) != len(data["frames"]):
        raise ValueError("duplicate reference")
    totals = collections.Counter()
    features = collections.defaultdict(list)
    mistakes = 0
    for label, panel in identify(opts.images, cases):
        mistakes += grade(label, panel, data["legend"], totals, features)
    seen = len(data["frames"]) - len(cases)
    print("matched", seen, "missing", len(cases), "frames with errors", mistakes)
    print(json.dumps(totals, sort_keys=True))
    if not seen or (opts.require_all and cases):
        raise SystemExit("incomplete input")
    if opts.fit_jobs:
        if any(v.get("training") for v in cases.values()) or mistakes:
            raise SystemExit("missing or misaligned training examples")
        centers = {name: np.floor(np.mean(rows, axis=0) * 255 + .5).astype(int).tolist()
                   for name, rows in features.items()}
        print(json.dumps(centers, ensure_ascii=False, separators=(',', ':')))
    if mistakes:
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("images", type=Path)
    parser.add_argument("--fit-jobs", action="store_true")
    parser.add_argument("--require-all", action="store_true")
    check(parser.parse_args())
