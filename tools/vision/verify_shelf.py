"""Replay the original public shelf cases with the same reader as the stress suite."""
import argparse
from pathlib import Path

from verify_shelf_stress import DOCS, report


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    parser.add_argument('--require-all', action='store_true')
    opts = parser.parse_args()
    report(opts.folder, DOCS, opts.require_all, stress=False)
