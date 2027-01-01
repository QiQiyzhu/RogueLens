"""Build offline reference descriptors without screenshots or external access."""
from pathlib import Path
import argparse
import hashlib
import json
import subprocess

import cv2
import numpy as np

NODE = """
const T=require(process.argv[1]);
const data=require('node:fs').readFileSync(0);
const size=120*120*4;
if(data.length%size)throw Error('incomplete pixels');
for(let i=0;i<data.length;i+=size){
  const bytes=T.train({data:data.subarray(i,i+size),width:120,height:120});
  process.stdout.write(bytes);
}
"""


def build(args):
    files = [(n, args.cache/path) for kind, n, path in json.loads(args.manifest.read_bytes())
             if kind == 'relic']
    net = args.expert.read_bytes()
    labels = json.loads(net[8:8+int.from_bytes(net[4:8], 'little')])['names']
    if labels[1:] != [['relic', n] for n, _ in files]:
        raise ValueError('class order does not match the manifest')
    extra = json.loads(Path(__file__).with_name('support_inputs.json').read_bytes())
    for n, rel, digest in extra:
        if hashlib.sha256((args.cache / rel).read_bytes()).hexdigest() != digest:
            raise ValueError('unexpected support reference')
        files.append((n, args.cache / rel))
    inputs = []
    for name, path in files:
        rgba = cv2.cvtColor(cv2.imread(str(path), -1), cv2.COLOR_BGRA2RGBA)
        h, w = rgba.shape[:2]
        length = max(h, w)
        origin = np.zeros((length, length, 4), np.uint8)
        x, y = (length-w)//2, (length-h)//2
        origin[y:y+h, x:x+w] = rgba
        inputs.append(cv2.resize(origin, (120, 120), interpolation=cv2.INTER_AREA).tobytes())
    result = subprocess.check_output(['node', '-e', NODE, str(args.runtime.resolve())],
                                     input=b''.join(inputs))
    if len(result) != 124*len(files):
        raise ValueError('unexpected descriptor count')
    # Reuse two reserved bytes in each descriptor for previously detected
    # reference collisions. No other-theme image is packaged or needed here.
    collisions = json.loads(Path(__file__).with_name('lookalikes.json').read_bytes())
    caution = {name for name, _ in collisions}
    related = json.loads(Path(__file__).with_name('similar_shapes.json').read_bytes())
    similar = {name for name, _ in related}
    if caution & similar or not (caution | similar) <= {name for name, path in files}:
        raise ValueError('look-alike entry does not exist')
    result = bytearray(result)
    for i, (name, _) in enumerate(files):
        result[124*i+25] = int(name in caution)
        result[124*i+26] = int(name in similar)
    args.out.write_bytes(result)
    print('Built', len(files), 'visual signatures')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, default=Path('cache'))
    parser.add_argument('--manifest', type=Path, default=Path('cache/index3.json'))
    parser.add_argument('--runtime', type=Path,
                        default=Path(__file__).resolve().parents[2]/'docs'/'relic-shape.js')
    parser.add_argument('--expert', type=Path, default=Path('relic48.rlv'))
    parser.add_argument('--out', type=Path, default=Path('contour.bin'))
    build(parser.parse_args())
