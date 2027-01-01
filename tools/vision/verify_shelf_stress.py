"""Recheck full-screen shelf detection and suggestions on scaled public cases.

Only byte-matched local inputs are decoded. A screen and its variants count
as ONE source. No screenshots, crops or UI text are written to disk.
"""
from pathlib import Path
from collections import Counter, defaultdict
import argparse
import hashlib
import json
import struct
import subprocess

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
DOCS = HERE.parents[1]/'docs'


def variants(src):
    yield 'original', src
    for target, quality in [(720, 78), (540, 55), (480, 44), (360, 38)]:
        h, w = src.shape[:2]
        w2 = max(1, round(w * target/h))
        resized = cv2.resize(src, (w2, target), interpolation=cv2.INTER_AREA if h>target else cv2.INTER_LINEAR)
        success, data = cv2.imencode('.jpg', resized, [cv2.IMWRITE_JPEG_QUALITY, quality])
        if not success:
            raise ValueError('JPEG encoding')
        yield f'{target}p-q{quality}', cv2.imdecode(data, cv2.IMREAD_COLOR)


def pictures(folder, cases):
    for p in sorted(folder.iterdir()):
        if (p.suffix.lower() not in {'.png','.jpg','.jpeg','.webp'} or not p.is_file()
                or p.is_symlink() or p.stat().st_size>8*1024*1024):
            continue
        raw = p.read_bytes()
        sample = cases.pop(hashlib.sha256(raw).hexdigest(), None)
        if sample is None:
            continue
        image = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError('Cannot decode shelf input')
        yield sample, image


def report(folder, docs, strict, log=None, *, stress=True, extra=False, previous=False):
    source = 'shelf_extra.json' if extra else 'shelf_cases.json'
    manifest = json.loads((HERE/source).read_bytes())
    cases = {h: (n, i, truth) for n, i, h, truth in manifest}
    if len(cases) != len(manifest):
        raise ValueError('Repeated shelf case')
    if stress and not extra:
        battles = json.loads((HERE/'hand_cases.json').read_bytes())['frames']
        for number, row in enumerate(battles):
            if row['sha256'] in cases:
                raise ValueError('Duplicate test input')
            cases[row['sha256']] = ('battle', number, [])
    screens = defaultdict(Counter)
    cells = defaultdict(lambda: defaultdict(Counter))
    fail = []
    seen = 0
    with subprocess.Popen(['node', str(HERE/'measure_shelf.cjs'), str(docs.resolve()),
                           'previous' if previous else 'current'],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as child:
        try:
            for (issue, index, truth), src in pictures(folder, cases):
                seen += 1
                series = variants(src) if stress else [('original', src)]
                for mode, rgb in series:
                    im = cv2.cvtColor(rgb, cv2.COLOR_BGR2RGBA)
                    h, w = im.shape[:2]
                    child.stdin.write(struct.pack('<II',w,h))
                    child.stdin.write(memoryview(im).cast('B'))
                    child.stdin.flush()
                    result = json.loads(child.stdout.readline())
                    if log:
                        log.write(json.dumps([issue,index,mode,truth,result],ensure_ascii=False)+'\n')
                    if not truth:
                        screens[mode]['battle'] += 1
                        screens[mode]['false_detection'] += int(bool(result))
                        if result:
                            fail.append(('battle', index, mode))
                        continue
                    screens[mode]['total'] += 1
                    screens[mode]['located'] += int(len(result)==len(truth))
                    for j, label in enumerate(truth):
                        pred, high = result[j][:2] if j<len(result) else ('',False)
                        if label=='!':
                            label=''
                            kind='other_theme'
                        elif label=='?':
                            kind='unverified'
                        elif not label:
                            kind='empty'
                        elif j==3:
                            kind='partial'
                        else:
                            kind='support' if label.startswith('支援') else 'full'
                        s=cells[mode][kind]
                        s['n']+=1
                        s['listed']+=int(bool(pred))
                        s['high']+=int(high)
                        if label!='?':
                            s['correct']+=int(j<len(result) and pred==label)
                            s['wrong']+=int(bool(pred) and pred!=label)
                        if high and (label=='?' or not label or label!=pred or j==3):
                            fail.append((issue,index,mode,j,pred))
        finally:
            child.stdin.close()
        if child.wait():
            raise RuntimeError('reader stopped')
    print('Unique source images',seen)
    for mode, counts in screens.items():
        print(mode,dict(counts))
        for kind, record in sorted(cells[mode].items()):
            print(kind,dict(record))
    if fail:
        raise SystemExit(f'Inspect detections and high scores: {fail}')
    missed = any(r['located'] != r['total'] for r in screens.values())
    if not seen or (strict and (cases or missed)):
        raise SystemExit(f'Incomplete shelf test, {len(cases)} inputs missing')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('--docs',type=Path,default=DOCS)
    parser.add_argument('--require-all',action='store_true')
    parser.add_argument('--extra',action='store_true',help='Use 38 extra counter screens, incl. other themes')
    parser.add_argument('--previous',action='store_true',help='Read v0.40 from --docs for comparison')
    parser.add_argument('--log',type=argparse.FileType('w',encoding='utf8'))
    opts=parser.parse_args()
    report(opts.folder,opts.docs,opts.require_all,opts.log,extra=opts.extra,previous=opts.previous)
