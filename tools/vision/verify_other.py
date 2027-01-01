"""Additional reference test, independent of original negative samples.

This checks the shipped models on 179 other-theme icons (two crops per icon),
97 same-theme non-collectibles and six support devices. The reference pairs
also informed the look-alike flags. This is a regression set, not a blind
test of unfamiliar icons. No real screenshots or network requests.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import re
import subprocess

from verify_model import crop, rgba

HERE = Path(__file__).resolve().parent


def sources(cache, include_ui=False):
    base = json.loads((HERE / 'inputs.json').read_bytes())
    prev = {r[-1] for group in base.values() for r in group}
    for name, rel, digest in json.loads((HERE / 'support_inputs.json').read_bytes()):
        if not re.fullmatch(r'icons/rogue_4_active_tool_[1-6]\.png', rel):
            raise ValueError('bad support reference')
        path = cache / rel
        if digest in prev or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f'changed or repeated input {rel}')
        prev.add(digest)
        yield name, path
    for rel, digest in json.loads((HERE / 'other_icons.json').read_bytes()):
        if not re.fullmatch(r'new_neg21/rogue_[12356]_relic_[a-z0-9_]+\.png', rel):
            raise ValueError('unexpected evaluation path')
        path = cache / rel
        if digest in prev or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f'changed or repeated input {rel}')
        prev.add(digest)
        yield '', path
    if include_ui:
        for rel, digest in json.loads((HERE / 'other_ui.json').read_bytes()):
            if not re.fullmatch(r'nonitems21/rogue_4_[A-Za-z0-9_]+\.png', rel):
                raise ValueError('unexpected UI reference path')
            path = cache / rel
            if digest in prev or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                raise ValueError(f'changed or repeated input {rel}')
            prev.add(digest)
            yield '', path


def samples(files, seed):
    rng = random.Random(seed)
    for label, path in files:
        if not label:
            for mode in ('straight', 'small'):
                kind = 'nonitem-' if path.parent.name == 'nonitems21' else 'other-'
                yield kind+mode, '', crop(rgba(path), mode, rng)
            continue
        icon = rgba(path)
        for mode in ('straight','small','stress','tall'):
            for _ in range(15):
                yield 'tool-'+mode, label, crop(icon, mode, rng)


def main(args):
    files = list(sources(args.cache, True))
    if Counter(bool(label) for label, _ in files) != {True: 6, False: 276}:
        raise ValueError('unexpected case count')
    models = ['relic48.rlv', 'noise32.rlv', '', 'book48.rlv']
    if not args.baseline:
        models += ['anchor48.rlv', 'support32.rlv', args.contour, 'corner32.rlv', 'detail32.rlv']
    cmd = ['node', str(HERE / 'measure.cjs'), str(HERE.parents[1] / 'docs' / 'vision.js'),
           'v3.rlv', str(args.log), *models]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as proc:
        for mode, label, px in samples(files, args.seed):
            record = [mode, 'relic', label, px.shape[1], px.shape[0]]
            header = json.dumps(record, separators=(',', ':')).encode()
            proc.stdin.write(len(header).to_bytes(4, 'little')+header+px.tobytes())
        proc.stdin.close()
        if proc.wait():
            raise SystemExit(proc.returncode)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, default=Path('cache'))
    parser.add_argument('--log', type=Path, default=Path('other-icons.ndjson'))
    parser.add_argument('--seed', type=int, default=7430271)
    parser.add_argument('--contour', default='contour.bin')
    parser.add_argument('--baseline', action='store_true')
    main(parser.parse_args())
