"""Audit masked redeploy portraits with the shipped networks.

There are no confirmed hero labels in these public reports. These are
diagnostic comparisons, *not* ground truth for an accuracy percentage.
The still pairs exercise matching in isolation, never the continuity gate.
"""
import argparse
import collections
import json
from pathlib import Path
import subprocess

import cv2

from verify_meter import HERE, sources, variants


REFERENCE = {
    '11526-2': {1: '风笛', 3: '闪灵', 5: '星熊', 6: '塞雷娅'},
    '15851-3': {2: '灰喉'},
    '9737-0': {2: '香草', 5: '焰影苇草'},
}
# No corroborating view for the second card in 15147-0. List its results
# separately. 10412-0 shows a deployable item, not an operator.
VISIBLE = '11526-0'
NODE = r"""
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[1];
global.window=globalThis;
const load=file=>require(path.join(dir,file+'.js'));
load('digits');load('models');load('profiles');
globalThis.LensDigits=load('digit-reader');
const V=load('vision'),H=load('hud'),R=load('redeploy');
const net=name=>V.load(Buffer.from(globalThis['RL'+name],'base64'));
const options={V,book:RLProfiles,redeploy:net('Redeploy')};
const refs=new Map();
function read(n){
  const data=Buffer.alloc(n);
  for(let i=0;i<n;){
    const got=fs.readSync(0,data,i,n-i);
    if(!got){if(i===0)return null;throw Error('short read');}
    i+=got;
  }
  return data;
}
for(;;){
  const header=read(9);
  if(!header)break;
  const mode=header[8],width=header.readUInt32LE(0),height=header.readUInt32LE(4);
  if(!width||!height||width*height>30000000)throw Error('bad dimensions');
  const image={width,height,data:read(width*height*4)};
  const source=mode===1;
  const panel=H.read(image,source?{...options,model:net('Weights'),expert:net('Portrait'),
    deployment:net('Deploy')}:options);
  const rows=(panel?.cards||[]).map(c=>{
    const name=c.hit?.accepted?c.hit.items[0].name:null;
    if(source&&name&&!c.cooldown)refs.set(name,{name,fee:c.fee,job:c.job,
      bits:R.signature(image,c,panel.fade)});
    const pair=mode===2&&c.cooldown&&R.compare(image,c,panel.fade,refs);
    return [name,pair?.accepted?pair.items[0].name:null];
  });
  fs.writeSync(1,JSON.stringify(rows)+'\n');
}
"""


def check(opts):
    hand = json.loads((HERE / 'hand_cases.json').read_text('utf8'))['frames']
    data = json.loads((HERE / 'cooldown_cases.json').read_text('utf8'))
    needed = {VISIBLE, *data['tick']}
    for c in hand:
        c['count'] = len(c.get('fees') or [])
    cases = [c for c in hand + data['extra'] if c['key'] in needed]
    inputs = sorted(sources(opts.images, cases), key=lambda row: row[1]['key'] != VISIBLE)
    stats = collections.defaultdict(collections.Counter)
    cv2.setNumThreads(1)
    with subprocess.Popen(['node', '-e', NODE, str(HERE.parents[1] / 'docs')],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as p:
        for _, r, src in inputs:
            key = r['key']
            i = next(j for j, q in enumerate(hand + data['extra']) if q['key'] == key)
            mode = 1 if key == VISIBLE else 2 if key == '11526-2' else 0
            for kind in ['original'] if mode == 1 else opts.sets:
                for n, frame in enumerate(variants(i, src, kind)):
                    h, w = frame.shape[:2]
                    p.stdin.write(w.to_bytes(4, 'little') + h.to_bytes(4, 'little') + bytes([mode]))
                    p.stdin.write(cv2.cvtColor(frame, cv2.COLOR_BGR2RGBA).tobytes())
                    p.stdin.flush()
                    rows = json.loads(p.stdout.readline())
                    if kind == 'original':
                        print(key, [(j, a, b) for j, (a, b) in enumerate(rows, 1) if a or b])
                    if len(rows) != r['count']:
                        stats[kind]['count_mismatch'] += 1
                        continue
                    if mode == 1:
                        continue
                    for pos in map(int, data['tick'][key]):
                        name, pair = rows[pos-1]
                        ref = REFERENCE.get(key, {}).get(pos)
                        if ref:
                            for tag, value in [('single', name), ('paired', pair if mode == 2 else None)]:
                                if tag == 'paired' and mode != 2:
                                    continue
                                verdict = 'same' if value == ref else 'other' if value else 'absent'
                                stats[kind][tag+'_'+verdict] += 1
                                if verdict == 'other':
                                    print('review', key, pos, kind, n, tag, value, ref)
                        elif key == '10412-0':
                            stats[kind]['named_device'] += int(bool(name))
                        else:
                            stats[kind]['unverified_name'] += int(bool(name))
        p.stdin.close()
        if p.wait():
            raise SystemExit('Node failed')
    for k, group in stats.items():
        print(k, json.dumps(group, sort_keys=True))
    if len(inputs) != len(needed):
        raise SystemExit('missing byte-matched input')
    if any(g['named_device'] or g['single_other'] or g['paired_other'] for g in stats.values()):
        raise SystemExit('please review the mismatches above')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('images', type=Path)
    parser.add_argument('--sets', nargs='+', choices=['original', 'fixed', 'random'],
                        default=['original'])
    check(parser.parse_args())
