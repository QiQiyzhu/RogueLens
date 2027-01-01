"""Stress one-shot and in-session matching with local avatar references.

Run prepare.py once. This reuses training art, not held-out player data.
Each template is queried twice. Same-job impostors include every *other*
name, even those which would not occur together in a twelve-person team.
Only tensors are sent to a local Node process. No images are written.
"""
import argparse
import json
from pathlib import Path
import struct
import subprocess

import cv2
import numpy as np


HERE = Path(__file__).resolve().parent
NODE = r"""
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[1];
global.window=globalThis;
const load=name=>require(path.join(dir,name+'.js'));
const R=load('redeploy'),V=load('vision');
load('profiles');load('models');
const runNet=process.argv[2]==='network';
const net=runNet?V.load(Buffer.from(RLRedeploy,'base64')):null;
function read(n){
  const buf=Buffer.alloc(n);
  for(let i=0;i<n;){
    const got=fs.readSync(0,buf,i,n-i);
    if(!got)throw Error('incomplete input');
    i+=got;
  }
  return buf;
}
const names=JSON.parse(read(read(4).readUInt32LE(0)));
function tile(cooldown,job){
  const width=read(4).readUInt32LE(0),data=read(4*width*width);
  return {image:{width,height:width,data},box:[0,0,width,width],job,cooldown,fee:1};
}
const cards=names.map(name=>{
  const job=RLProfiles.units[name]?.job;
  if(!job)throw Error('missing job for '+name);
  const shown=tile(false,job),bits=R.signature(shown.image,shown);
  return {job,name,fee:1,bits,dark:[tile(true,job),tile(true,job)]};
});
let failed=false;
for(const kind of [0,1]){
  const out={count:0,noReference:0,paired:0,other:0,impostor:0};
  if(net){out.single=0;out.otherSingle=0;}
  for(const c of cards){
    const d=c.dark[kind],others=cards.filter(r=>r.job===c.job&&r.name!==c.name&&r.bits);
    out.count++;
    if(!c.bits)out.noReference++;
    // Hold the true skin out of the entire negative pool. Look for
    // matches without allowing the true name as a runner-up.
    const wrong=R.compare(d.image,d,1,others);
    if(wrong?.accepted)out.impostor++;
    const pick=R.compare(d.image,d,1,[c,...others]);
    if(pick?.accepted)out[pick.items[0].name===c.name?'paired':'other']++;
    if(net){
      const pred=R.identify(V,d.image,d,1,net,RLProfiles);
      if(pred.accepted)out[pred.items[0].name===c.name?'single':'otherSingle']++;
    }
  }
  console.log(kind?'JPEG':'clear',JSON.stringify(out));
  if(out.other||out.otherSingle||out.impostor)failed=true;
}
if(failed)process.exitCode=1;
"""


def jpeg(im, quality):
    return cv2.imdecode(cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, quality])[1], 1)


def emit(stream, im):
    height, width = im.shape[:2]
    assert width == height
    stream.write(struct.pack('<I', width))
    stream.write(cv2.cvtColor(im, cv2.COLOR_BGR2RGBA).tobytes())


def images(stream, path, rng):
    rgba = cv2.resize(cv2.imread(str(path), -1), (64, 64),
                      interpolation=cv2.INTER_AREA).astype('f')
    alpha = rgba[:, :, 3:] / 255
    rgb = rgba[:, :, :3]*alpha + 60*(1-alpha)
    size = 90
    card = cv2.resize(np.uint8(rgb+.5), (size, size), interpolation=cv2.INTER_CUBIC)
    emit(stream, jpeg(card, 95))
    for compress in [False, True]:
        scale = size * (1 + rng.uniform(-.027, .027))
        x, y = rng.uniform(-.012, .012, 2)*size + (size-scale)/2
        affine = np.float32([[scale/size, 0, x], [0, scale/size, y]])
        view = cv2.warpAffine(card, affine, (size, size))
        tint = view*rng.uniform(.138, .157) + np.array([1., 1., 60.])
        red = np.uint8(np.clip(tint, 0, 255)+.5)
        cv2.circle(red, (45, 49), 25, (74, 74, 115), 3)
        cv2.rectangle(red, (20, 0), (70, 21), (50, 50, 65), -1)
        cv2.putText(red, '66.4', (27, 54), cv2.FONT_HERSHEY_SIMPLEX, .47,
                    (250, 250, 250), 1, cv2.LINE_AA)
        if compress:
            red = jpeg(cv2.resize(red, (78, 78), interpolation=cv2.INTER_AREA),
                       int(rng.integers(61, 95)))
        emit(stream, red)


def run(opts):
    cv2.setNumThreads(1)
    rng = np.random.default_rng(opts.seed)
    entries = json.loads((opts.cache / 'index3.json').read_text('utf8'))
    rows = [(name, file) for kind, name, file in entries if kind == 'operator']
    if not rows:
        raise ValueError('empty index')
    labels = json.dumps([name for name, _ in rows]).encode('ascii')
    with subprocess.Popen(['node', '-e', NODE, str(HERE.parents[1] / 'docs'),
                           'network' if opts.network else 'matching'], stdin=subprocess.PIPE) as p:
        p.stdin.write(struct.pack('<I', len(labels)))
        p.stdin.write(labels)
        for _, file in rows:
            images(p.stdin, opts.cache / file, rng)
        p.stdin.close()
        if p.wait():
            raise SystemExit('check the disagreements above')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, default=Path('cache'))
    parser.add_argument('--seed', type=int, default=132008)
    parser.add_argument('--network', action='store_true')
    run(parser.parse_args())
