"""Stamp scripts and styles so a new Pages entry point requests its own assets."""
from pathlib import Path
import argparse
import hashlib
import re

DOCS = Path(__file__).resolve().parents[1] / 'docs'
LOCAL = re.compile(r'((?:src|href)=")([\w.-]+\.(?:css|js))(?:\?v=[a-f0-9]+)?"')


def version(m):
    data = (DOCS / m[2]).read_bytes().replace(b'\r\n', b'\n')
    return m[1] + m[2] + '?v=' + hashlib.sha256(data).hexdigest()[:12] + '"'


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    opts = parser.parse_args()
    path = DOCS / 'index.html'
    old = path.read_text('utf8')
    new, n = LOCAL.subn(version, old)
    if old != new:
        if opts.check:
            raise SystemExit('Run python tools/cache_keys.py after editing linked assets')
        path.write_bytes(new.encode('utf8'))
    print('checked local references', n)
