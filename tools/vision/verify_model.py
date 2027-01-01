"""Generate deterministic in-memory crop batches for the JS runtime.

This is a synthetic transformation benchmark on known references. No run
screenshots or user data. Stdin transfer uses RGBA pixel tensors, never files.
"""
from pathlib import Path
import json
import subprocess
import argparse
import random
import numpy as np
import cv2


def rgba(file):
    a=cv2.imread(str(file),cv2.IMREAD_UNCHANGED)
    if a is None:
        raise ValueError(file)
    return cv2.cvtColor(a,cv2.COLOR_BGRA2RGBA if a.shape[2]==4 else cv2.COLOR_BGR2RGBA)


def crop(image, mode, rng):
    # This sampler is deliberately independent of training / Torch.
    if mode=='straight':
        size, ratio, dx, dy, quality=80, .94, 0, 0, 95
    elif mode=='small':
        size, ratio, dx, dy, quality=(rng.randint(27,46), rng.uniform(.76,1.06),
          rng.uniform(-.064,.064),rng.uniform(-.064,.064),rng.randint(40,75))
    elif mode=='stress':
        size, ratio, dx, dy, quality=(rng.randint(18,36), rng.uniform(.56,1.24),
          rng.uniform(-.16,.16),rng.uniform(-.14,.14),rng.randint(20,52))
    elif mode=='tall':
        size, ratio, dx, dy, quality=(64,1.33,rng.uniform(-.07,.07),.13,69)
    h,w=image.shape[:2]
    a=image.astype(np.float32)
    a[:,:,:3]*=a[:,:,3:]/255
    stretch=1 if mode=='straight' else rng.uniform(.91,1.09)
    sx=ratio*size/max(h,w)*stretch
    sy=ratio*size/max(h,w)/stretch
    matrix=np.float32([[sx,0,size*(.5+dx)-sx*w*.5],[0,sy,size*(.5+dy)-sy*h*.5]])
    raw=cv2.warpAffine(a,matrix,(size,size),flags=cv2.INTER_LINEAR)
    y,x=np.ogrid[:size,:size]
    shade=rng.choice([21,37,54,136,178,223])
    bg=shade+(x-y)*(rng.uniform(-45,45)/size)
    rgb=raw[:,:,:3]+bg[:,:,None]*(1-raw[:,:,3:]/255)
    if mode in ('stress','small','tall'):
        if rng.random()<.63:
            rgb[:,0:1,:]=rng.choice([213,35])
        if mode!='small' or rng.random()<.38:
            rgb[int(size*.84):,:,:]*=.28
            rgb[int(size*.89):int(size*.94),size//5:4*size//5:2,:]=215
        if mode=='stress':
            rgb[:size//5,:size//4,:]=rng.choice([12,231])
            rgb=rgb* rng.uniform(.6,1.1)
    ok,data=cv2.imencode('.jpg',cv2.cvtColor(rgb.clip(0,255).astype(np.uint8),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,quality])
    assert ok
    return cv2.cvtColor(cv2.imdecode(data,cv2.IMREAD_COLOR),cv2.COLOR_BGR2RGBA)


def generate(opts):
    root=Path(opts.cache)
    labels=json.loads(Path(opts.manifest).read_text('utf-8'))
    rng=random.Random(opts.seed)
    if opts.limit>0:labels=rng.sample(labels,min(opts.limit,len(labels)))
    for mode in opts.modes.split(','):
        for kind,name,path in labels:
            px=crop(rgba(root/path),mode,rng)
            yield mode,kind,name,px
            if mode=='straight' and opts.negatives:
                yield 'wrongType','relic' if kind=='operator' else 'operator','',px
    if not opts.negatives:
        return
    for kind in ['operator','relic']:
        for i in range(120):
            if i<30:
                arr=np.full((64,64,4),i*8,np.uint8)
            elif i<75:
                arr=np.zeros((64,64,4),np.uint8)
                arr[:,:,:3]=rng.randint(0,240)
                arr[:,:,3]=255
                arr[1:63,1:63,:3]=rng.randint(0,220)
                if i%2:arr[5:12,4:26,:3]=235
            else:
                arr=np.random.default_rng(i).integers(0,256,(32,32,4),dtype=np.uint8)
                arr[:,:,3]=255
            yield 'empty',kind,'',arr
        if opts.ui:
            ui=rgba(opts.ui)
            for i in range(260):
                size=rng.randint(22,min(ui.shape[:2])//4)
                x,y=rng.randint(0,ui.shape[1]-size),rng.randint(0,ui.shape[0]-size)
                yield 'ui',kind,'',ui[y:y+size,x:x+size]
    # Always use exactly the held-out files, independent of other local PNGs.
    heldout=json.loads((root/'eval-neg.json').read_text('utf-8'))
    seen={Path(p).name for kind,n,p in labels}
    if opts.exclude:
        seen.update(Path(p).name for p in json.loads(Path(opts.exclude).read_text('utf8')))
    for f in sorted(root/p for p in heldout):
        if f.name in seen:
            raise ValueError('overlap in rejection test: '+f.name)
        for v in ('straight','small'):
            yield 'novel','relic','',crop(rgba(f),v,rng)


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--cache',default='cache')
    p.add_argument('--manifest',default='cache/index3.json')
    p.add_argument('--model',default='v3.rlv')
    p.add_argument('--expert',default='')
    p.add_argument('--noisy',default='')
    p.add_argument('--portrait',default='')
    p.add_argument('--books',default='')
    p.add_argument('--anchor',default='')
    p.add_argument('--support',default='')
    p.add_argument('--contour',default='')
    p.add_argument('--corner',default='')
    p.add_argument('--detail',default='')
    p.add_argument('--kind',choices=['operator','relic'])
    p.add_argument('--runtime',default=Path(__file__).resolve().parents[2]/'docs'/'vision.js')
    p.add_argument('--limit',type=int,default=0)
    p.add_argument('--seed',type=int,default=483851)
    p.add_argument('--ui')
    p.add_argument('--negatives',action='store_true')
    p.add_argument('--modes',default='straight,small,stress,tall')
    p.add_argument('--exclude')
    p.add_argument('--log',default='measure.ndjson')
    opts=p.parse_args()
    with subprocess.Popen(['node',str(Path(__file__).with_name('measure.cjs')),str(Path(opts.runtime).resolve()),opts.model,opts.log,opts.expert,opts.noisy,opts.portrait,opts.books,opts.anchor,opts.support,opts.contour,opts.corner,opts.detail],stdin=subprocess.PIPE) as proc:
        for mode,kind,name,px in generate(opts):
            if opts.kind and opts.kind!=kind:continue
            header=json.dumps([mode,kind,name,px.shape[1],px.shape[0]],separators=(',',':')).encode('utf8')
            proc.stdin.write(len(header).to_bytes(4,'little')+header+px.tobytes())
        proc.stdin.close()
        if proc.wait():raise SystemExit(proc.returncode)
