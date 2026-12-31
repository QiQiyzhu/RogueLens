"""Cache the public inputs for route/skill regression tests outside docs/."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]


def catalog():
    lock = json.loads((ROOT / 'data/inputs.json').read_bytes())
    atlas = json.loads((ROOT / 'data/atlas_sources.json').read_bytes())
    prefix = f"https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/{lock['game']}/zh_CN/gamedata/levels/"
    for name, path, digest in atlas['levels']:
        yield name+'.json', prefix+path, digest
    yield from lock['files']


def fetch(folder, check_only=False):
    if not check_only:
        folder.mkdir(exist_ok=True, parents=True)
    count = 0
    for name, url, expected in catalog():
        if not re.fullmatch(r'[a-zA-Z0-9_-]+\.(json|js)', name) or not url.startswith('https://raw.githubusercontent.com/'):
            raise ValueError('Check source path')
        target = folder / name
        if target.is_file() or check_only:
            body = target.read_bytes()
        else:
            with urlopen(Request(url, headers={'User-Agent': 'RogueLens offline research'}), timeout=60) as response:
                body = response.read(128*1024*1024)
        if hashlib.sha256(body).hexdigest() != expected:
            raise ValueError(f'Hash mismatch for {name}. No replacement written.')
        if not check_only and not target.exists():
            with target.open('xb') as f:
                f.write(body)
        count += 1
    print(count, 'verified inputs')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path, help='Private build cache, not a web directory')
    parser.add_argument('--check-only', action='store_true', help='Check local files without network access')
    args = parser.parse_args()
    fetch(args.folder, args.check_only)
