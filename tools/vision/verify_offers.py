"""Replay the two event layouts. Inputs are matched by the shelf SHA-256 list.

The three source frames were used for development. Derived presentations are
sensitivity checks only. This script writes no images and performs no requests.
"""
import argparse
import collections
import hashlib
import json
import struct
import subprocess
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
DOCS = HERE.parents[1] / 'docs'
CASES = {
    (13510, 0): ('choice', ['老近卫军之锋', '原始痕迹']),
    (14133, 0): ('exchange', [
        '古怪的长笛', '微缩舞台模型', '无主的回忆', '红色蝴蝶结', '魔王的祭器',
        '“小格兰法洛”', '药枚', '羽兽肝酱', '美愿时代的留恋', '热水壶']),
    (14133, 1): ('exchange', ['制式防暴用具', '微缩舞台模型', '湖中神盾', '死仇时代的恨意']),
}
NODE = """
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[1];
global.window=global;
const V=require(path.join(dir,'vision.js')),B=require(path.join(dir,'belt.js'));
const C=require(path.join(dir,'relic-shape.js')),O=require(path.join(dir,'offer-detect.js'));
const bytes=fs.readFileSync(0);
const image={width:bytes.readUInt32LE(),height:bytes.readUInt32LE(4),data:bytes.subarray(8)};
const event=O.find(image,B.find(image));
if(!event)process.stdout.write('null');
else{
  require(path.join(dir,'models.js'));
  const unpack=s=>Buffer.from(s,'base64'),net=s=>V.load(unpack(s));
  const model=net(RLWeights),expert=net(RLRelics),noisy=net(RLNoisy),books=net(RLBooks);
  const anchor=net(RLAnchor),support=net(RLSupport),corner=net(RLCorner);
  const labels=expert.names.slice(1).concat(support.names.slice(1)).map(row=>row[1]);
  const map=C.decode(unpack(RLContour),labels);
  const items=event.boxes.map(rect=>{
    const r=V.identifyRelic(model,expert,image,rect,noisy,books,anchor,{support,corner,map});
    const a=r.items[0];
    return [a&&a.score>=.15?a.name:null,r.accepted];
  });
  process.stdout.write(JSON.stringify([event.kind,items]));
}
"""


def samples(src, vary):
    if not vary:
        yield 'source', src
        return
    for w in (1280, 1920, 960, 720, 1600, 2560, 640):
        h = round(w * src.shape[0] / src.shape[1])
        method = cv2.INTER_AREA if w < 1280 else cv2.INTER_LINEAR
        image = cv2.resize(src, (w, h), interpolation=method)
        yield f'{w}-raw', image
        enc = cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, 83])[1]
        yield f'{w}-jpeg', cv2.imdecode(enc, cv2.IMREAD_COLOR)
        yield f'{w}-pad', cv2.copyMakeBorder(
            image, 34, 10, 47, 47, cv2.BORDER_CONSTANT, value=(10, 10, 10))


def read(frame):
    h, w = frame.shape[:2]
    data = struct.pack('<II', w, h) + cv2.cvtColor(frame, cv2.COLOR_BGR2RGBA).tobytes()
    return json.loads(subprocess.check_output(['node', '-e', NODE, str(DOCS)], input=data))


def verify(folder, sweep, vary):
    raw = json.loads((HERE / 'shelf_cases.json').read_bytes())
    inputs = {digest: (issue, i) for issue, i, digest, _ in raw if (issue, i) in CASES or sweep}
    stats = collections.Counter()
    failed = []
    for path in sorted(folder.iterdir()):
        if path.suffix.lower() not in {'.png', '.jpg', '.jpeg', '.webp'}:
            continue
        if not path.is_file() or path.is_symlink() or path.stat().st_size > 8*1024*1024:
            continue
        data = path.read_bytes()
        source = inputs.pop(hashlib.sha256(data).hexdigest(), None)
        if not source:
            continue
        im = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        truth = CASES.get(source)
        if not truth:
            if read(im):
                failed.append((source, 'additional detection'))
            stats['backgrounds'] += 1
            continue
        scene, labels = truth
        stats['sources'] += 1
        for name, sample in samples(im, vary):
            result = read(sample)
            stats['presentations'] += 1
            if not result or result[0] != scene or len(result[1]) != len(labels):
                failed.append((source, name, 'layout'))
                continue
            stats['located'] += 1
            for i, ((pred, high), gold) in enumerate(zip(result[1], labels, strict=True)):
                stats['boxes'] += 1
                stats[scene + '_high'] += int(high)
                stats['top'] += int(pred == gold)
                if pred != gold:
                    failed.append((source, name, i, pred))
    print(dict(stats), 'missing', len(inputs), 'mismatches', len(failed))
    if inputs or failed:
        raise SystemExit(f'Incomplete or changed comparison {failed[:5]}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    parser.add_argument('--sweep', action='store_true', help='also check the rest of shelf_cases')
    parser.add_argument('--vary', action='store_true', help='21 presentations per event screenshot')
    args = parser.parse_args()
    verify(args.folder, args.sweep, args.vary)
