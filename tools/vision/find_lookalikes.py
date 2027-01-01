"""Reproduce the extreme look-alike check for the collectible catalog.

This is a reference dictionary comparison. These pairs are known ambiguities,
not a blind test. No user images, raw feature vectors or image data are saved.
"""
from pathlib import Path
import argparse
import hashlib
import json

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent


def fingerprint(cache, rel, digest):
    file = (cache / rel).resolve(strict=True)
    if not file.is_relative_to(cache.resolve()) or file.suffix != '.png':
        raise ValueError('unexpected reference path')
    if hashlib.sha256(file.read_bytes()).hexdigest() != digest:
        raise ValueError('reference changed')
    a = cv2.imread(str(file), -1)
    if a.ndim < 3 or a.shape[2] != 4:
        raise ValueError(rel)
    a = a.astype(np.float32) / 255
    h, w = a.shape[:2]
    side = max(h, w)
    r, c = (side-h)//2, (side-w)//2
    result = np.zeros((side, side, 4), dtype=np.float32)
    a[:, :, :3] *= a[:, :, 3:]
    result[r:r+h, c:c+w] = a
    x = cv2.resize(result, (32, 32), interpolation=cv2.INTER_AREA)
    return x.flatten() / np.linalg.norm(x)


def detect(cache, threshold=.99):
    src = json.loads((HERE / 'inputs.json').read_bytes())
    other = json.loads((HERE / 'other_icons.json').read_bytes())
    refs = [(name, fingerprint(cache, path, digest))
            for kind, name, path, digest in src['references'] if kind == 'relic']
    known = np.stack([x for name, x in refs])
    entries = src['near_duplicate'] + other
    indices = np.stack([fingerprint(cache, p, h) for p, h in entries])
    scores = indices @ known.T
    hits = []
    for row, (path, _) in zip(scores, entries):
        i = row.argmax()
        if row[i] > threshold:
            hits.append([refs[i][0], path])
    return sorted(hits)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, default=Path('cache'))
    parser.add_argument('--out', type=Path, default=HERE / 'lookalikes.json')
    parser.add_argument('--caution', type=Path, default=HERE / 'similar_shapes.json')
    args = parser.parse_args()
    pairs = detect(args.cache)
    # Silhouettes overlap more widely than exact look-alikes. Keep the
    # weaker set separate, so close shapes do not veto a clear full image.
    exact = {name for name, _ in pairs}
    related = [p for p in detect(args.cache, .90) if p[0] not in exact]
    args.caution.write_bytes((json.dumps(related, ensure_ascii=False, indent=1)+'\n').encode())
    print('Weak matches', len(related), 'pairs for', len({k for k, _ in related}), 'names')
    args.out.write_bytes((json.dumps(pairs, ensure_ascii=False, indent=1)+'\n').encode())
    print('Ambiguous', len(pairs), 'pairs for', len({k for k, _ in pairs}), 'names')
