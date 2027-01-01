"""Paired collectible and rejection tests on deterministic reference transforms.

References repeat across seeds. This is a transform test, not a new set of
players. Use a previous checkout's unpacked weights and runtime for comparison.
No downloads, player images or persistent input tensors.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import random
import subprocess
import tempfile

from verify_model import crop, generate, rgba
from verify_other import samples, sources

HERE = Path(__file__).resolve().parent
SEEDS = (17630777, 91255307, 31988303, 14723179, 7802486)


def cases(cache, seed, hard=False):
    files = list(sources(cache, True))
    if hard:
        rng = random.Random(seed)
        for name, path in files:
            if not name:
                yield 'other-stress', '', crop(rgba(path), 'stress', rng)
        for rel in sorted(json.loads((cache/'eval-neg.json').read_bytes())):
            yield 'novel-stress', '', crop(rgba(cache/rel), 'stress', rng)
        return
    opts = argparse.Namespace(cache=cache, manifest=cache/'index3.json', seed=seed, limit=0,
                              negatives=True, modes='straight,small,stress,tall',
                              exclude=cache/'excluded.json', ui=None)
    for mode, kind, name, px in generate(opts):
        if kind=='relic' and mode!='wrongType':
            yield mode, name, px
    yield from samples(files, seed)


def tally(rows):
    counts = defaultdict(Counter)
    for r in rows:
        s = counts[r['mode']]
        y = r['label']
        top = r['items'][0] if r['items'] else {}
        visible = top.get('score', 0) >= .15
        correct = bool(y) and top.get('name')==y
        s['n'] += 1
        s['first'] += int(correct)
        s['listed'] += int(visible)
        s['visible_correct'] += int(visible and correct)
        s['top3'] += int(bool(y) and any(t['name']==y for t in r['items']))
        s['high'] += int(r['accepted'])
        s['error'] += int(r['accepted'] and not correct)
    return counts


def evaluate(opts, root):
    files = ['relic48.rlv', 'noise32.rlv', '', 'book48.rlv', 'anchor48.rlv',
             'support32.rlv', 'contour.bin', 'corner32.rlv']
    if not opts.previous:
        files.append('detail32.rlv')
    paths = [str(opts.weights/f) if f else '' for f in files]
    log = root/'results.ndjson'
    args = ['node', str(HERE/'measure.cjs'), str(opts.runtime.resolve()),
            str(opts.weights/'v3.rlv'), str(log), *paths]
    seeds = []
    with subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL) as proc:
        try:
            for seed in opts.seeds:
                for mode, name, px in cases(opts.cache, seed, opts.hard):
                    seed_row = [mode, 'relic', name, px.shape[1], px.shape[0]]
                    header = json.dumps(seed_row, separators=(',', ':')).encode()
                    proc.stdin.write(len(header).to_bytes(4, 'little')+header+px.tobytes())
                    seeds.append(seed)
        finally:
            proc.stdin.close()
        if proc.wait():
            raise SystemExit('Reader failed')
    rows = [json.loads(r) for r in log.read_text('utf8').splitlines()]
    n = 384 if opts.hard else 2408
    if len(rows) != n*len(opts.seeds) or len(rows)!=len(seeds):
        raise SystemExit('Unexpected input or result count')
    for seed, r in zip(seeds, rows):
        r['seed'] = seed
    if opts.log:
        with opts.log.open('w', encoding='utf8') as fp:
            for r in rows:
                print(json.dumps(r, ensure_ascii=False), file=fp)
    return tally(rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, default=Path('cache'))
    parser.add_argument('--weights', type=Path, default=Path('.'))
    parser.add_argument('--runtime', type=Path, default=HERE.parents[1]/'docs'/'vision.js')
    parser.add_argument('--seeds', nargs='+', type=int, default=SEEDS)
    parser.add_argument('--previous', action='store_true', help='Use v0.40 weights and runtime')
    parser.add_argument('--hard', action='store_true', help='Severe crops of 384 non-targets per seed')
    parser.add_argument('--log', type=Path)
    parser.add_argument('--strict', action='store_true', help='Fail on any incorrect high score')
    opts = parser.parse_args()
    if len(set(opts.seeds)) != len(opts.seeds):
        parser.error('Repeated seed')
    with tempfile.TemporaryDirectory() as root:
        table = evaluate(opts, Path(root))
    for mode, stats in table.items():
        print(mode, dict(stats))
    if opts.strict and any(r['error'] for r in table.values()):
        raise SystemExit('Incorrect high score')


if __name__=='__main__':
    main()
