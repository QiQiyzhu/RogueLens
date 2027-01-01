"""Extract numerical camera poses only. Files are supplied separately.

Input: the ro4_*.json subset of resource/Arknights-Tile-Pos at REF.
Only poses and their provenance are retained. Reject coordinate-system or
height mismatches rather than silently displacing the recommendation.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
REF = "88e654690eace45535588fba9efd904277d7384a"
BASE = "https://github.com/MaaAssistantArknights/MaaAssistantArknights/tree/" + REF + "/resource/Arknights-Tile-Pos"
MATCH = {"ro4_b_4_c": "ro4_b_4", "ro4_b_4_d": "ro4_b_4_b",
         "ro4_b_5_c": "ro4_b_5", "ro4_b_5_d": "ro4_b_5_b"}


def atlas():
    data = (ROOT / "docs/atlas.js").read_text(encoding="utf8")
    part = re.search(r'\}\)\((\{"ro4_.*\})\);\s*$', data)
    return json.loads(part.group(1))


def extract(folder, boards):
    poses, sources = {}, []
    for f in sorted(folder.glob("ro4_*.json")):
        raw = f.read_bytes()
        obj = json.loads(raw)
        stage = obj["stageId"]
        label = stage.replace("ro4_e_t_", "ro4_t_").replace("ro4_e_", "ro4_n_")
        if label not in boards:
            continue
        grid = boards[label]["grid"]
        assert len(grid) == obj["height"] and len(grid[0]) == obj["width"], stage
        for r, row in enumerate(grid):
            for c, tile in enumerate(row):
                if tile == "#":
                    continue
                cell = obj["tiles"][r][c]
                assert (tile in "^TMA") == bool(cell["heightType"]), (stage, r, c)
                if tile in "ASG":
                    assert cell["tileKey"] == {"S": "tile_start", "G": "tile_end", "A": "tile_flystart"}[tile]
        profile = obj["view"]
        assert len(profile) == 2
        assert all(len(v) == 3 and all(math.isfinite(x) for x in v) for v in profile)
        if label in poses:
            assert poses[label] == profile, stage
        poses[label] = profile
        sources.append([f.name, sha256(raw).hexdigest()])
    profiles, assignments, derived = [], {}, {}
    for key, b in boards.items():
        src = key if key in poses else MATCH[key]
        if src != key:
            assert boards[src]["grid"] == b["grid"] and b["karma"], key
            derived[key] = src
        p = poses[src]
        if p not in profiles:
            profiles.append(p)
        assignments[key] = profiles.index(p)
    return dict(poses=profiles, ids=assignments, derived=derived), dict(base=BASE, files=sources)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path)
    p.add_argument("--out", default=ROOT / "docs/cameras.js", type=Path)
    p.add_argument("--sources", default=ROOT / "data/camera_sources.json", type=Path)
    args = p.parse_args()
    data, sources = extract(args.folder, atlas())
    js = ("(function(data){if(typeof module==='object'&&module.exports)module.exports=data;"
          "if(typeof window!=='undefined')window.RLCameras=data;})(" +
          json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ");\n")
    args.out.write_bytes(js.encode('utf8'))
    args.sources.write_bytes((json.dumps(sources, ensure_ascii=False, indent=2) + "\n").encode('utf8'))
    print(len(sources["files"]), "records", len(data["poses"]), "poses", len(data["ids"]), "layouts")


if __name__ == "__main__":
    main()
