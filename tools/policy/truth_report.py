"""Check matched Crown true damage trials and summarize grouped outcomes."""
import argparse
import itertools
import json
import math
from pathlib import Path

KEYS = ['original', 'immediate', 'timed']
NAMES = ('朝谒', '魂灵朝谒')


def inspect(records):
    rows = [json.loads(line) for line in records.read_text('utf-8-sig').splitlines() if line.strip()]
    axes = list(itertools.product(NAMES, (12, 30), range(3), range(4), (12, 45)))
    if len(rows) != len(axes):
        raise ValueError('expected 96 distinct team/resource settings')
    n = len(rows[0]['rows']['original']['draws'])
    for i, (row, key) in enumerate(zip(rows, axes)):
        cols = tuple(row[k] for k in ['name', 'growth', 'tier', 'kit', 'dp'])
        if key != cols or row['i'] != i:
            raise ValueError('unexpected condition or unpaired repeats')
        for k in KEYS:
            part = row['rows'][k]
            if len(part['draws']) != n or (k != 'timed' and part['shifted']):
                raise ValueError('wrong number of draws or policy mismatch')
            for s in [part['main'], *part['draws']]:
                if s['clear'] != (not s['cut'] and s['at'] is not None):
                    raise ValueError('false clear')
                if s['clear'] and (s['left'] or s['fraction'] or not 0 <= s['at'] <= 160):
                    raise ValueError('inconsistent remaining health')
                if not math.isfinite(s['fraction']) or not 0 <= s['fraction'] <= 1:
                    raise ValueError('invalid remaining fraction')
                if k == 'original' and s['damage']:
                    raise ValueError('unexpected new skill on comparison roster')
    return rows


def describe(rows, draws=False):
    values = {}
    for k in KEYS:
        parts = [q['rows'][k] for q in rows]
        values[k] = [s for v in parts for s in (v['draws'] if draws else [v['main']])]
    if not values['timed']:
        return None
    results = {}
    for k, shots in values.items():
        results[k] = dict(n=len(shots), clears=sum(q['clear'] for q in shots),
                          fraction=round(sum(q['fraction'] for q in shots) / len(shots), 5),
                          carried=sum(q['carried'] for q in shots),
                          cut=sum(q['cut'] for q in shots))
        if k != 'timed':
            pairs = [(a['clear'], b['clear']) for a, b in zip(shots, values['timed'])]
            results[k].update(gain=pairs.count((False, True)), loss=pairs.count((True, False)))
    return results


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('records', type=Path)
    rows = inspect(p.parse_args().records)
    print('delayed activations in selected plans', sum(q['rows']['timed']['shifted'] for q in rows))
    for axis, vals in (('all', ['all']), ('name', NAMES), ('tier', range(3)), ('growth', [12, 30]), ('kit', range(4))):
        for val in vals:
            group = [q for q in rows if axis == 'all' or q[axis] == val]
            for draws in (False, True):
                print(axis, val, 'draws' if draws else 'base', json.dumps(describe(group, draws)))
