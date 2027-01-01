"""Check the screen projection on local byte-matched public HUD cases.

python tools/vision/verify_projection.py path/to/images --require-all
Use --sets original fixed random offset for the existing deterministic stress suite.
Synthetic changes do not constitute new independent examples. No downloads.
"""
import argparse
import collections
import json
from pathlib import Path
import random
import subprocess

import cv2
import numpy as np

from verify_meter import HERE, sources, variants

# Geometry equivalence sets. No evidence here distinguishes normal and
# emergency variants, nor the two bosses with the same gates and counter.
EXPECTED = {
    '9737-0': ['ro4_n_2_2'],
    '9972-0': ['ro4_n_1_4'],
    '11894-0': ['ro4_n_1_4'],
    '15330-2': ['ro4_b_3', 'ro4_b_3_b'],
    '17267-2': ['ro4_n_1_3'],
}

# Manually inspected cyan allied bars on available tiles, irrespective of
# unit identity. Ambiguous gate variants below share the same positions.
OCCUPIED = {'17267-2': {'C8', 'E9'}, '9972-0': {'C2'}}

NODE = r"""
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[1];
const load=name=>require(path.join(dir,name));
load('digits.js');globalThis.LensDigits=load('digit-reader.js');
const H=load('hud.js'),G=load('projection.js'),W=load('watch.js');
global.window={};load('facts.js');
const T=load('transit.js'),A=load('atlas.js');
const O=load('occupancy.js'),S=load('schedule.js');
const targets=Object.values(A).filter(b=>!b.karma).map(b=>{
  const stage=window.FACTS.stages.find(s=>s.name===b.title);
  return {b,refs:[false,true].map(hard=>W.catalog(stage,hard,b).text)};
});
function receive(size){
  let cursor=0;
  const bytes=Buffer.alloc(size);
  while(cursor<size){
    const n=fs.readSync(0,bytes,cursor,size-cursor);
    if(n===0){if(!cursor)return null;throw Error('Short read');}
    cursor+=n;
  }
  return bytes;
}
function run(photo){
  const panel=H.read(photo),m=panel?.meter;
  const hits=[];
  for(const {b,refs} of targets){
    if(!m?.total||!refs.some(ref=>W.matches(ref,m.total)))continue;
    const r=G.fit(photo,b,{dim:m.paused});
    if(!r?.quality)continue;
    const geo=r.geo;
    const points=[],spaces=[];
    for(const [y,row] of b.grid.entries())for(const [x,t] of [...row].entries()){
      if(!T.surface(t))continue;
      points.push(geo.tile([x,y]));
      spaces.push({key:T.tileKey([x,y]),pos:[x,y]});
    }
    const bars=O.inspect(photo,geo,spaces,m.paused).map(v=>[S.coord(v.pos),v.strength>=.55]);
    hits.push({id:b.id,points,bars});
  }
  return {hits,n:m?.defeated,total:m?.total};
}
for(;;){
  const h=receive(8);if(!h)break;
  const width=h.readUInt32LE(0),height=h.readUInt32LE(4);
  const data=receive(width*height*4);
  fs.writeSync(1,JSON.stringify(run({width,height,data}))+'\n');
}
"""


def views(i, bgr, kind):
    if kind != 'offset':
        yield from variants(i, bgr, kind, geometry=True)
        return
    # Vary all four margins independently. Keep the known affine mapping
    # out of the Node reader and apply it only to score its predictions.
    rng = random.Random(39171529 + i)
    h, w = bgr.shape[:2]
    for _ in range(20):
        height = rng.randint(410, 1024)
        width = round(height*w/h)
        left, top, right, bottom = (rng.randint(0, 50) for _ in range(4))
        gray = rng.randint(9, 64)
        color = tuple(gray+rng.randint(-7, 7) for _ in range(3))
        signal = cv2.resize(bgr, (width, height), interpolation=cv2.INTER_AREA)
        signal = cv2.convertScaleAbs(signal, alpha=rng.uniform(.78, 1.05), beta=2)
        signal = cv2.copyMakeBorder(signal, top, bottom, left, right, cv2.BORDER_CONSTANT, value=color)
        buf = cv2.imencode('.jpg', signal, [cv2.IMWRITE_JPEG_QUALITY, rng.randint(62, 95)])[1]
        yield cv2.imdecode(buf, cv2.IMREAD_COLOR), (left, top, width, height)


def observe(proc, frame):
    h, w = frame.shape[:2]
    proc.stdin.write(w.to_bytes(4, 'little') + h.to_bytes(4, 'little'))
    proc.stdin.write(cv2.cvtColor(frame, cv2.COLOR_BGR2RGBA).tobytes())
    proc.stdin.flush()
    return json.loads(proc.stdout.readline())


def check(opts):
    cases = json.loads((HERE / 'hand_cases.json').read_text('utf8'))['frames']
    stats = collections.defaultdict(collections.Counter)
    seen = set()
    cv2.setNumThreads(1)
    with subprocess.Popen(['node', '-e', NODE, str(HERE.parents[1] / 'docs')],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
        for i, row, src in sources(opts.images, cases):
            key = row['key']
            if key not in EXPECTED:
                continue
            seen.add(key)
            base = observe(proc, src)
            if sorted(r['id'] for r in base['hits']) != EXPECTED[key]:
                raise SystemExit('Original geometry mismatch for ' + key)
            reference = {r['id']: np.asarray(r['points']) for r in base['hits']}
            for kind in opts.sets:
                for j, (frame, box) in enumerate(views(i, src, kind)):
                    read = base if kind == 'original' else observe(proc, frame)
                    names = sorted(r['id'] for r in read['hits'])
                    tally = stats[kind]
                    tally['cases'] += 1
                    if not names:
                        tally['skipped'] += 1
                        if opts.verbose:
                            print(key, kind, j, 'no fit', read.get('n'), read.get('total'))
                        continue
                    if names != EXPECTED[key] or (read.get('n'), read.get('total')) != (
                            row['meter']['defeated'], row['meter']['total']):
                        tally['wrong'] += 1
                        print(key, kind, j, names, read.get('n'), read.get('total'))
                        continue
                    # Compare the accepted projection back in the coordinates
                    # of the original. Drift is normalized to 720 input rows.
                    left, top, w, h = box
                    worst = 0
                    for hit in read['hits']:
                        p = (np.asarray(hit['points']) - [left, top]) / [w, h]
                        d = p * [src.shape[1], src.shape[0]] - reference[hit['id']]
                        worst = max(worst, np.linalg.norm(d, axis=1).max()*720/src.shape[0])
                    tally['max_drift_720p'] = max(tally['max_drift_720p'], round(float(worst), 2))
                    if worst > 8:
                        tally['misaligned'] += 1
                        print(key, kind, j, 'drift', round(worst, 2))
                    else:
                        tally['agreed'] += 1
                        wanted = OCCUPIED.get(key, set())
                        bars = [pair for hit in read['hits'] for pair in hit['bars']]
                        cues = {name for name, _ in bars}
                        strong = {name for name, solid in bars if solid}
                        tally['labels'] += len(wanted)
                        tally['cue'] += len(wanted & cues)
                        tally['strong'] += len(wanted & strong)
                        tally['extra'] += len(cues - wanted)
                        if cues - wanted or opts.verbose and wanted - strong:
                            print(key, kind, j, 'extra', sorted(cues - wanted),
                                  'not strong', sorted(wanted - strong))
        proc.stdin.close()
        if proc.wait():
            raise SystemExit('Node failed')
    print('matched', len(seen), 'missing', sorted(EXPECTED.keys() - seen))
    for kind, tally in stats.items():
        print(kind, dict(tally))
    if opts.require_all and seen != EXPECTED.keys():
        raise SystemExit('Missing originals')
    if not seen or any(t['wrong'] or t['misaligned'] for t in stats.values()) or stats['original']['skipped']:
        raise SystemExit('Review projection diagnostics')
    if any(t['extra'] for t in stats.values()) or stats['original']['strong'] != stats['original']['labels']:
        raise SystemExit('Review occupied-tile diagnostics')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('images', type=Path)
    parser.add_argument('--require-all', action='store_true')
    parser.add_argument('--verbose', action='store_true')
    parser.add_argument('--sets', nargs='+', default=['original'], choices=['original', 'fixed', 'random', 'offset'])
    check(parser.parse_args())
