"""Make synthetic RRA-compatible files in memory, never open a player's account."""
import argparse
import json
import sqlite3
import sys


def fixture(page_size=4096, count=42, padding=0, profiles=1):
    c = sqlite3.connect(':memory:')
    try:
        c.execute(f'PRAGMA page_size={int(page_size)}')
        c.execute('VACUUM')
        c.execute('CREATE TABLE IF NOT EXISTS rogue_runs (id TEXT PRIMARY KEY, uid TEXT NOT NULL, theme TEXT NOT NULL, start_ts INTEGER, record_data TEXT)')
        c.execute('CREATE TABLE unused (payload TEXT)')
        c.execute('INSERT INTO unused VALUES (?)', ('UNRELATED_TEST_SENTINEL',))
        for i in range(count):
            start = 1750000000 + i * 10000
            key = f'fixture-{i}'
            row = {
                'modeGrade': 18, 'id': key, 'startTs': str(start), 'endTs': str(start + 1190),
                'success': int(i % 3 == 0), 'score': 50 if i % 3 else 1280,
                'lastStage': '授法' if i % 3 == 0 else '魂灵朝谒',
                'band': {'id': 'rogue_4_band_7'},
                'gainRelicList': ['rogue_4_relic_final_6'],
                'initChars': [{'id': 'char_1035_wisdel'}],
                'text': 'PRIVATE_TEXT_SENTINEL' + '砾' * (i % 70 + padding),
            }
            c.execute('INSERT INTO rogue_runs VALUES (?, ?, ?, ?, ?)', (key,
                      f'PRIVATE_UID_{i % profiles}', '萨卡兹的无终奇语', start,
                      json.dumps(row, ensure_ascii=False)))
        c.commit()
        return c.serialize()
    finally:
        c.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('page_size', type=int)
    parser.add_argument('count', type=int)
    parser.add_argument('padding', type=int)
    parser.add_argument('profiles', type=int)
    args = parser.parse_args()
    sys.stdout.buffer.write(fixture(**vars(args)))
