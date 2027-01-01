"""Read the deployment countdown on byte-matched screenshots.

Only the published file hashes and manually labelled values are in this repo.
Shared inputs and stress transforms are described in verify_meter.py.
"""
import argparse
import collections
import json
from pathlib import Path
import subprocess

import cv2

from verify_meter import HERE, NODE, sources, variants



def score(count, want, got, stats):
    stats['frames'] += 1
    stats['visible'] += len(want)
    stats['negative'] += count - len(want)
    alerts = []
    if len(got) != count:
        stats['count_mismatch'] += 1
        # No correspondence can be established. Count the entire frame as
        # missing, and flag any emitted numbers separately for inspection.
        stats['unpaired'] += sum(t is not None for _, t in got)
        return alerts
    stats['paired'] += count
    for i, (red, ticks) in enumerate(got, 1):
        ref = want.get(str(i))
        if ref is None:
            stats['other_paired'] += 1
            stats['false_red'] += int(red)
        else:
            stats['red'] += int(red)
            stats['correct'] += int(ticks == ref)
        if (red and ref is None) or (ticks is not None and ticks != ref):
            alerts.append([i, ticks, ref])
            stats['wrong_value'] += int(ticks is not None)
    return alerts


def check(opts):
    data = json.loads((HERE / 'cooldown_cases.json').read_text('utf8'))
    cases = json.loads((HERE / 'hand_cases.json').read_text('utf8'))['frames']
    for c in cases:
        c['count'] = len(c.get('fees') or [])
    cases += data['extra']
    assert len({c['sha256'] for c in cases}) == len(cases)
    for key, labels in data['tick'].items():
        count = next(c['count'] for c in cases if c['key'] == key)
        assert all(1 <= int(k) <= count and 0 <= v <= 999 for k, v in labels.items())
    stats = collections.defaultdict(collections.Counter)
    cv2.setNumThreads(1)
    seen = 0
    with subprocess.Popen(['node', '-e', NODE, str(HERE.parents[1] / 'docs'), 'cards'],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as p:
        for i, r, src in sources(opts.images, cases):
            seen += 1
            for kind in opts.sets:
                for n, a in enumerate(variants(i, src, kind)):
                    h, w = a.shape[:2]
                    p.stdin.write(w.to_bytes(4, 'little') + h.to_bytes(4, 'little'))
                    p.stdin.write(cv2.cvtColor(a, cv2.COLOR_BGR2RGBA).tobytes())
                    p.stdin.flush()
                    results = json.loads(p.stdout.readline())
                    expected = data['tick'].get(r['key'], {})
                    alerts = score(r['count'], expected, results, stats[kind])
                    if alerts:
                        print(r['key'], kind, n, alerts)
        p.stdin.close()
        if p.wait():
            raise SystemExit('Node failed')
    print('matched', seen, 'missing', len(cases)-seen)
    for kind, values in stats.items():
        print(kind, json.dumps(values, sort_keys=True))
    if not seen or (opts.require_all and seen != len(cases)):
        raise SystemExit('incomplete input')
    if any(v['wrong_value'] or v['false_red'] for v in stats.values()):
        raise SystemExit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('images', type=Path)
    parser.add_argument('--sets', nargs='+', choices=['original', 'fixed', 'random'],
                        default=['original'])
    parser.add_argument('--require-all', action='store_true')
    check(parser.parse_args())
