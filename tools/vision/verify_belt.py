"""Synthetic in-memory shelf test of full cells, clipping and abstention.
No player images. This is a crop benchmark, not a run simulation.
"""
from pathlib import Path
import argparse
import json
import random
import subprocess

import cv2
import numpy as np

from verify_model import rgba


def crops(folder, manifest, seed, full=False):
    rng = random.Random(seed)
    items = [(n, p) for k, n, p in json.loads(manifest.read_text("utf8")) if k=="relic"]
    held = json.loads((folder/"eval-neg.json").read_text("utf8"))
    if set(held).intersection(p for _,p in items):
        raise ValueError("negative leakage")
    groups = ("clear","window","phone","novel")
    if full:
        groups += ("dim","controls")
        from verify_other import sources
        controls = [("", p.relative_to(folder)) for label, p in sources(folder, True) if not label]
    for mode in groups:
        source = items if mode!="novel" else [("",p) for p in held]
        if mode=="controls":
            source = controls
        for name,path in source:
            size,quality,dim = {
                "clear":(62,0,1.),
                "window":(rng.choice([65,80,93,109]),rng.randint(76,95),rng.uniform(.29,1.)),
                "phone":(rng.choice([34,40,47,49]),rng.randint(43,73),rng.uniform(.55,1.)),
                "novel":(62,0,1.)
            }.get(mode,(62,0,1.))
            if mode in ("dim","controls"):
                size = rng.choice([27, 31, 36, 41, 47])
                quality = rng.randint(28, 62)
                dim = rng.uniform(.15, .43)
            src = rgba(folder/path).astype(np.float32)
            h,w = src.shape[:2]
            src[:,:,:3] *= src[:,:,3:]/255
            z = size*rng.uniform(.978,1.035)/max(180,w,h)
            a = (size-1)*.5
            dx,dy = rng.uniform(-2.5,1.4),rng.uniform(-.5,5.2)
            matrix = np.float32([[z,0,a+size*dx/62-(w-1)*z*.5],[0,z,a+size*dy/62-(h-1)*z*.5]])
            icon = cv2.warpAffine(src,matrix,(size,size),flags=cv2.INTER_LINEAR)
            y,x = np.ogrid[:size,:size]
            rim = np.abs(np.hypot(x-a,y-a)*62/size-25)<1.65
            back = (21+rim*rng.uniform(25,57))[:,:,None]
            rgb = icon[:,:,:3]+back*(1-icon[:,:,3:]/255)
            # Dark right edge with a small error in the location of the cutoff.
            mask = ((rng.uniform(6.6,11.1)-(x-a)*62/size)/rng.uniform(27,33)).clip(0,1)
            if full:
                mask = np.ones_like(mask)
            rgb = ((21+(rgb-21)*mask[:,:,None])*dim).round().clip(0,255).astype(np.uint8)
            if quality:
                ok,data = cv2.imencode('.jpg',cv2.cvtColor(rgb,cv2.COLOR_RGB2BGR),
                                        [cv2.IMWRITE_JPEG_QUALITY,quality])
                if not ok:
                    raise ValueError('encoder error')
                rgb = cv2.cvtColor(cv2.imdecode(data,cv2.IMREAD_COLOR),cv2.COLOR_BGR2RGB)
            yield mode,name,size,dim,cv2.cvtColor(rgb,cv2.COLOR_RGB2RGBA)


if __name__=='__main__':
    p = argparse.ArgumentParser()
    p.add_argument("--cache",type=Path,default=Path("cache"))
    p.add_argument("--manifest",type=Path,default=Path("cache/index3.json"))
    p.add_argument("--runtime",type=Path,default=Path(__file__).resolve().parents[2]/"docs"/"belt.js")
    p.add_argument("--expert",default="relic48.rlv")
    p.add_argument("--signatures",default="left.bin")
    p.add_argument("--clipped",default="clipped32.rlv")
    p.add_argument("--anchor",default="anchor48.rlv")
    p.add_argument("--full", action="store_true")
    p.add_argument("--seed",type=int,nargs='+',default=[7246])
    p.add_argument("--log",default="belt.ndjson")
    opts = p.parse_args()
    args = ['node',str(Path(__file__).with_name("measure_belt.cjs")),str(opts.runtime.resolve()),
            opts.expert,opts.signatures,opts.log,opts.clipped,opts.anchor,'full' if opts.full else 'clipped']
    if len(set(opts.seed)) != len(opts.seed):
        p.error("duplicate seed")
    with subprocess.Popen(args,stdin=subprocess.PIPE) as proc:
        for seed in opts.seed:
            for mode,name,size,dim,px in crops(opts.cache,opts.manifest,seed,opts.full):
                head = json.dumps([mode,name,size,dim,seed]).encode()
                proc.stdin.write(len(head).to_bytes(4,'little')+head+px.tobytes())
        proc.stdin.close()
        if proc.wait():
            raise SystemExit(proc.returncode)
