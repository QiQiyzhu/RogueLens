"""Check 20 ordinary-tier families against a local pinned topic table."""
import argparse
import json
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[2]


def verify(cache):
    db = json.loads((cache / 'roguelike_topic_table.json').read_bytes())['details']['rogue_4']
    groups = [row['relicData'] for row in db['difficultyUpgradeRelicGroups'].values()]
    grades = {v['grade']: v['equivalentGrade'] for v in db['difficulties'] if v['modeDifficulty'] == 'NORMAL'}
    assert len(groups) == 20 and set(grades) == set(range(19))
    trials = []
    for group in groups:
        assert len(group) == 4
        for grade, effective in grades.items():
            choice = max((row for row in group if row['equivalentGrade'] <= effective),
                         key=lambda row: row['equivalentGrade'])
            for row in group:
                trials.append([db['items'][row['relicId']]['name'], grade,
                               db['items'][choice['relicId']]['name']])
    script = """
const assert=require('node:assert/strict');
global.window=global;
require('./docs/facts');
const T=require('./docs/relic-tiers').create(FACTS.relics.map(v=>v.name));
assert.equal(T.count,20);
const trials=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
for(const [n,d,target] of trials)assert.equal(T.expected(n,d),target);
console.log('standard mode',T.count,'families',trials.length,'assignments OK');
"""
    subprocess.run(['node', '-e', script], cwd=ROOT, input=json.dumps(trials).encode(), check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path)
    verify(parser.parse_args().cache)
