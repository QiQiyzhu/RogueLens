"""Extract shipped binary weights without evaluating JS or dumping images."""
from pathlib import Path
import argparse
import base64
import hashlib
import re


def unpack(bundle, dest):
    source = bundle.read_text("ascii")
    jobs = []
    for key, name in (("RLWeights", "v3.rlv"), ("RLRelics", "relic48.rlv"),
                      ("RLNoisy", "noise32.rlv"), ("RLPartial", "left.bin"),
                      ("RLPortrait", "portrait32.rlv"), ("RLBooks", "book48.rlv"),
                      ("RLDeploy", "deploy32.rlv"), ("RLRedeploy", "redeploy32.rlv"),
                      ("RLAnchor", "anchor48.rlv"), ("RLDetail", "detail32.rlv"),
                      ("RLClipped", "clipped32.rlv"), ("RLTray", "tray32.rlv"),
                      ("RLSupport", "support32.rlv"), ("RLContour", "contour.bin"),
                      ("RLCorner", "corner32.rlv")):
        target = dest / name
        if target.exists():
            raise FileExistsError(f"choose a new --out directory: {target}")
        match = re.search(r'window\.' + key + r'="([a-zA-Z0-9+/=]+)";', source)
        if not match:
            raise ValueError(f"missing {key}")
        data = base64.b64decode(match.group(1), validate=True)
        if key=="RLPartial":
            if len(data)!=64*290:
                raise ValueError("bad partial signature length")
        elif key=="RLContour":
            if len(data)!=124*296:
                raise ValueError("bad contour signature length")
        elif not data.startswith(b"RLV1"):
            raise ValueError(f"bad header: {key}")
        jobs.append((target, data))
    dest.mkdir(parents=True, exist_ok=True)
    for target, data in jobs:
        with target.open("xb") as f:
            f.write(data)
        print(hashlib.sha256(data).hexdigest(), target)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--bundle", type=Path, default=Path(__file__).resolve().parents[2]/"docs"/"models.js")
    p.add_argument("--out", type=Path, default=Path("."))
    args = p.parse_args()
    unpack(args.bundle, args.out)
