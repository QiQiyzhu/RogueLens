"""Validate and summarize matched Crown drills emitted by crown-check.cjs."""
import argparse
import itertools
import json
import math
from collections import Counter
from pathlib import Path

KEYS = ['idle', 'fixed', 'selected']


def inspect(path):
    rows = [json.loads(x) for x in path.read_text('utf-8-sig').splitlines() if x.strip()]
    axes = list(itertools.product(('朝谒', '魂灵朝谒'), (False, True), range(4), range(3), (10, 40, 75)))
    if len(rows) != len(axes):
        raise ValueError('expected a single complete sweep of 144 cases')
    draws = len(rows[0]['strategy']['selected']['draws'])
    for i, (r, cols) in enumerate(zip(rows, axes)):
        if (r['name'], r['karma'], r['mode'], r['kit'], r['dp']) != cols or r['i'] != i:
            raise ValueError('case out of sequence')
        for k in KEYS:
            data = r['strategy'][k]
            if len(data['draws']) != draws:
                raise ValueError('unpaired draws')
            for shot in [data['main'], *data['draws']]:
                rate = shot['fraction']
                if not math.isfinite(rate) or rate < 0 or rate > 1:
                    raise ValueError('invalid remaining fraction')
                if shot['success'] != (not shot['cut'] and shot['at'] is not None):
                    raise ValueError('invalid completion flag')
                if shot['success'] and (shot['left'] or rate or not 0 <= shot['at'] <= 160):
                    raise ValueError('invalid time or remaining HP')
    return rows


def compare(rows, group):
    results = {}
    pairs = {}
    for k in KEYS:
        r = [row['strategy'][k][group] for row in rows]
        units = r if group == 'main' else list(itertools.chain.from_iterable(r))
        if not units:
            return None
        pairs[k] = [v['success'] for v in units]
        results[k] = dict(n=len(units), breaks=sum(pairs[k]),
                          remaining=round(sum(v['fraction'] for v in units) / len(units), 5),
                          pickups=sum(v['taken'] for v in units), interrupted=sum(v['cut'] for v in units))
    for k in KEYS[:-1]:
        delta = Counter(int(b) - int(a) for a, b in zip(pairs[k], pairs['selected']))
        results[k]['gains'] = delta[1]
        results[k]['losses'] = delta[-1]
    return results


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('records', type=Path)
    data = inspect(parser.parse_args().records)
    for stage in ('all', '朝谒', '魂灵朝谒'):
        for karma in ([None] if stage == 'all' else [False, True]):
            subset = [row for row in data if stage == 'all' or row['name'] == stage and row['karma'] == karma]
            for key in ('main', 'draws'):
                print(stage, karma, key, json.dumps(compare(subset, key), ensure_ascii=False))
