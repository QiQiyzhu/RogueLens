"""Replay the collectible shelf against local public examples only.

The manifest contains issue identifiers, file hashes and reference labels.
No image data is logged. Process only files that match known hashes.
"""
import argparse
import collections
import hashlib
import json
from pathlib import Path
import struct
import subprocess

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
DOCS = HERE.parents[1] / 'docs'
NODE = """
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[1];
global.window=global;
const V=require(path.join(dir,'vision.js')),B=require(path.join(dir,'belt.js'));
const C=require(path.join(dir,'relic-shape.js'));
require(path.join(dir,'models.js'));
const unpack=s=>Buffer.from(s,'base64'),net=s=>V.load(unpack(s));
const main=net(RLWeights),expert=net(RLRelics),noisy=net(RLNoisy),books=net(RLBooks);
const anchor=net(RLAnchor),support=net(RLSupport),corner=net(RLCorner);
const labels=expert.names.slice(1).map(row=>row[1]);
const index=B.decode(unpack(RLPartial),labels);
const map=C.decode(unpack(RLContour),labels.concat(support.names.slice(1).map(row=>row[1])));
const bytes=fs.readFileSync(0);
const image={width:bytes.readUInt32LE(),height:bytes.readUInt32LE(4),data:bytes.subarray(8)};
const bar=B.find(image);
const items=[];
if(bar)for(let i=0;i<4;i++){
  const cell=B.readPixels(image,bar,i);
  const q=i===3?B.review(B.partial(index,cell.image))
    :V.identifyRelic(main,expert,cell.image,cell.rect,noisy,books,anchor,{support,map,corner});
  const first=q.items[0];
  items.push([first?.score>=.15?first.name:'',q.accepted]);
}
process.stdout.write(JSON.stringify(items));
"""


def classify(file):
    src = cv2.imdecode(np.frombuffer(file, np.uint8), cv2.IMREAD_COLOR)
    image = cv2.cvtColor(src, cv2.COLOR_BGR2RGBA)
    h, w = image.shape[:2]
    stream = struct.pack('<II', w, h)+image.tobytes()
    result = subprocess.check_output(['node', '-e', NODE, str(DOCS)], input=stream)
    return json.loads(result)


def replay(folder, cases, require_all):
    counts = collections.defaultdict(collections.Counter)
    seen = matched = 0
    failures = []
    for file in sorted(folder.iterdir()):
        if file.suffix.lower() not in {'.png', '.jpeg', '.jpg', '.webp'}:
            continue
        if not file.is_file() or file.is_symlink() or file.stat().st_size > 8*1024*1024:
            continue
        data = file.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        sample = cases.pop(digest, None)
        if not sample:
            continue
        issue, i, truth = sample
        seen += 1
        result = classify(data)
        matched += int(len(result) == len(truth))
        for j, label in enumerate(truth):
            pred, high = result[j] if j < len(result) else ('', False)
            if label == '?':
                kind = 'unverified'
            elif not label:
                kind = 'empty'
            elif j == 3:
                kind = 'partial'
            else:
                kind = 'support' if label.startswith('支援') else 'full'
            count = counts[kind]
            count['cells'] += 1
            count['candidates'] += int(bool(pred))
            count['high'] += int(high)
            if label != '?':
                count['correct'] += int(pred == label)
            if high and (pred != label or not label or j == 3):
                failures.append((issue, i, j, pred))
    print('Screens located', matched, '/', seen, 'missing inputs', len(cases))
    for name, count in sorted(counts.items()):
        print(name, dict(count))
    if failures:
        raise SystemExit(f'Unsafe high scores: {failures}')
    if not seen or (require_all and (cases or matched != seen)):
        raise SystemExit('Incomplete shelf replay')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    parser.add_argument('--require-all', action='store_true')
    args = parser.parse_args()
    manifest = json.loads((HERE / 'shelf_cases.json').read_bytes())
    replay(args.folder, {h: (n, i, labels) for n, i, h, labels in manifest}, args.require_all)
