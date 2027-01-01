"""Replay the battle counter on public byte-matched inputs and local variants.

Usage: python tools/vision/verify_meter.py <images> --require-all
Optional --sets fixed random (the default) and --sets original.
No network, saved screenshots or game process. Requires Python 3.10+, Node,
NumPy and OpenCV. Transformations reuse sources and do not add new examples.
"""
import argparse
import collections
import hashlib
import json
from pathlib import Path
import random
import subprocess

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
NODE = r"""
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[1];
require(path.join(dir,'digits.js'));
globalThis.LensDigits=require(path.join(dir,'digit-reader.js'));
const H=require(path.join(dir,'hud.js'));
const inspect=process.argv[2]==='cards';
function read(size){
  const buf=Buffer.alloc(size);
  let p=0;
  while(p<size){
    const n=fs.readSync(0,buf,p,size-p);
    if(!n){if(p===0)return null;throw Error('Incomplete image');}
    p+=n;
  }
  return buf;
}
for(;;){
  const h=read(8);if(!h)break;
  const width=h.readUInt32LE(0),height=h.readUInt32LE(4);
  if(!width||!height||width*height>30000000)throw Error('Invalid size');
  const data=read(4*width*height);
  const panel=H.read({width,height,data});
  const value=inspect?(panel?.cards.map(c=>[c.cooldown,c.coolTicks])??[]):(panel?.meter??null);
  fs.writeSync(1,JSON.stringify(value)+'\n');
}
"""


def sources(folder, cases):
    by_hash = {r['sha256']: (i, r) for i, r in enumerate(cases)}
    for path in sorted(folder.iterdir()):
        if not path.is_file() or path.stat().st_size > 8 * 1024**2:
            continue
        if path.suffix.lower() not in {'.png', '.jpg', '.jpeg', '.webp'}:
            continue
        data = path.read_bytes()
        ref = by_hash.pop(hashlib.sha256(data).hexdigest(), None)
        if ref is None:
            continue
        yield ref[0], ref[1], cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)


def variants(i, bgr, kind, *, geometry=False):
    if kind == 'original':
        yield (bgr, (0, 0, bgr.shape[1], bgr.shape[0])) if geometry else bgr
        return
    params = [(810, 91, 1, 0), (600, 77, .92, 13), (540, 66, .84, 16),
              (432, 80, .94, 0), (720, 85, .75, 4)]
    if kind == 'random':
        rng = random.Random(20270101 + i)
        params = [(rng.randint(400, 930), rng.randint(58, 94),
                   rng.uniform(.72, 1.05), rng.randint(0, 45)) for _ in range(12)]
    h, w = bgr.shape[:2]
    for height, q, light, pad in params:
        a = cv2.resize(bgr, (round(height*w/h), height), interpolation=cv2.INTER_AREA)
        a = cv2.convertScaleAbs(a, alpha=light, beta=3)
        if pad:
            a = cv2.copyMakeBorder(a, pad+11, pad, pad*2, pad,
                                   cv2.BORDER_CONSTANT, value=(22, 27, 35))
        buf = cv2.imencode('.jpg', a, [cv2.IMWRITE_JPEG_QUALITY, q])[1]
        image = cv2.imdecode(buf, cv2.IMREAD_COLOR)
        box = (2*pad, pad+11 if pad else 0, round(height*w/h), height)
        yield (image, box) if geometry else image


def score(want, got, tally):
    tally['frames'] += 1
    if want is None:
        tally['negative'] += 1
        return got is not None
    tally['regular'] += 1
    got = got or {}
    bad = False
    for name, fields in [('progress', ('defeated', 'total')), ('life', ('life',)),
                         ('paused', ('paused',)), ('speed', ('speed',))]:
        source = tuple(want[x] for x in fields)
        read = tuple(got.get(x) for x in fields)
        if None not in source:
            tally[name + '_visible'] += 1
        if read == source and None not in source:
            tally[name + '_correct'] += 1
        elif read != source and any(v is not None for v in read):
            bad = True
    return bad


def check(opts):
    cases = json.loads((HERE / 'hand_cases.json').read_text('utf8'))['frames']
    stats = collections.defaultdict(collections.Counter)
    cv2.setNumThreads(1)
    seen = 0
    with subprocess.Popen(['node', '-e', NODE, str(HERE.parents[1] / 'docs')],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as p:
        for i, r, src in sources(opts.images, cases):
            seen += 1
            for kind in opts.sets:
                for n, a in enumerate(variants(i, src, kind)):
                    h, w = a.shape[:2]
                    p.stdin.write(w.to_bytes(4, 'little') + h.to_bytes(4, 'little'))
                    p.stdin.write(cv2.cvtColor(a, cv2.COLOR_BGR2RGBA).tobytes())
                    p.stdin.flush()
                    result = json.loads(p.stdout.readline())
                    values = stats[kind]
                    if score(r['meter'], result, values):
                        print(r['key'], kind, n, result, 'expected', r['meter'])
                        values['wrong'] += 1
        p.stdin.close()
        if p.wait():
            raise SystemExit('Node failed')
    print('matched', seen, 'missing', len(cases)-seen)
    for kind, values in stats.items():
        print(kind, json.dumps(values, sort_keys=True))
    if not seen or (opts.require_all and seen != len(cases)):
        raise SystemExit('incomplete input')
    if any(v['wrong'] for v in stats.values()):
        raise SystemExit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('images', type=Path)
    parser.add_argument('--sets', nargs='+', choices=['original', 'fixed', 'random'],
                        default=['fixed', 'random'])
    parser.add_argument('--require-all', action='store_true')
    check(parser.parse_args())
