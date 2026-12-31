"""Build a fixed-size partial-visibility signature from each reference.

Run in the same directory as prepare.py. The output contains 512 bits per
collectible, in classifier order. No captures, raw icon data or paths in it.
"""
import argparse
import json
from pathlib import Path
import subprocess

import cv2
import numpy as np


NODE = r"""
const {digest}=require(process.argv[1]);
const size=62*62*4;
const input=require('node:fs').readFileSync(0);
if(input.length%size)throw Error('incomplete pixels');
for(let i=0;i<input.length;i+=size){
  const key=digest({width:62,height:62,data:input.subarray(i,i+size)});
  const dst=Buffer.alloc(key.length*4);
  key.forEach((value,j)=>dst.writeUInt32LE(value,4*j));
  process.stdout.write(dst);
}
"""


def build(args):
    items = [(name,args.cache/file) for kind,name,file in json.loads(
        args.manifest.read_text('utf-8')) if kind=='relic']
    meta = args.expert.read_bytes()
    if meta[:4]!=b'RLV1':
        raise ValueError('expected reference classifier')
    names = json.loads(meta[8:8+int.from_bytes(meta[4:8],'little')])['names']
    if names[1:]!=[['relic',n] for n,_ in items]:
        raise ValueError('manifest and classifier order differ')
    inputs = []
    for _,path in items:
        rgba = cv2.cvtColor(cv2.imread(str(path), -1), cv2.COLOR_BGRA2RGBA)
        h,w = rgba.shape[:2]
        side = max(180,h,w)
        x,y = (side-w)//2,(side-h)//2
        canvas = np.full((side,side,3),21,dtype=np.float32)
        canvas[y:y+h,x:x+w] += (rgba[:,:,:3].astype(np.float32)-21)*(rgba[:,:,3:]/255.)
        data = cv2.resize(canvas, (62,62), interpolation=cv2.INTER_AREA)
        inputs.append(cv2.cvtColor(data.round().astype(np.uint8),cv2.COLOR_RGB2RGBA).tobytes())
    result = subprocess.check_output(['node','-e',NODE,str(args.runtime.resolve())],
                                     input=b''.join(inputs))
    if len(result)!=len(items)*64:
        raise ValueError('unexpected descriptor size')
    args.out.write_bytes(result)
    print(len(items),'reference signatures, bytes',len(result))


if __name__=='__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--cache',type=Path,default=Path('cache'))
    p.add_argument('--manifest',type=Path,default=Path('cache/index3.json'))
    p.add_argument('--expert',type=Path,default=Path('relic48.rlv'))
    p.add_argument('--runtime',type=Path,default=Path(__file__).resolve().parents[2]/'docs'/'belt.js')
    p.add_argument('--out',type=Path,default=Path('left.bin'))
    build(p.parse_args())
