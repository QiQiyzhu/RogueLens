"""Derive the local operator reference from three public numeric tables.

Pass paths to character_table.json, skill_table.json, and range_table.json.
Does not fetch data. Outputs neither character art nor game descriptions.
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ATTR = ('maxHp', 'atk', 'def')
EXTRA = ('cost', 'blockCnt', 'magicResistance', 'baseAttackTime', 'respawnTime')
PLUS = {'MAX_HP':'hp', 'ATK':'atk', 'DEF':'def', 'COST':'dp',
        'RESPAWN_TIME':'redeploy', 'MAGIC_RESISTANCE':'res', 'ATTACK_SPEED':'speed'}
CHARGE = {'INCREASE_WITH_TIME':'time', 'INCREASE_WHEN_ATTACK':'hit',
          'INCREASE_WHEN_TAKEN_DAMAGE':'hurt', 8:'passive'}
JOBS = dict(PIONEER='先锋', WARRIOR='近卫', TANK='重装', SNIPER='狙击', CASTER='术师',
            MEDIC='医疗', SUPPORT='辅助', SPECIAL='特种')


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def stats(data, attrs):
    return [int(data[k]) if data[k] == int(data[k]) else data[k] for k in attrs]


def phase_table(phase):
    lo, hi = phase['attributesKeyFrames']
    assert lo['level'] == 1 and hi['level'] == phase['maxLevel']
    assert stats(lo['data'], EXTRA) == stats(hi['data'], EXTRA)
    assert all(t['data']['attackSpeed'] == 100 and t['data']['spRecoveryPerSec'] == 1 for t in (lo, hi))
    return [phase['maxLevel'], phase['rangeId'], *stats(lo['data'], ATTR),
            *stats(hi['data'], ATTR), *stats(lo['data'], EXTRA)]


def pot_table(potential):
    out = {}
    for item in (potential.get('buff') or {}).get('attributes', {}).get('attributeModifiers', []):
        assert item['formulaItem'] == 'ADDITION'
        key = PLUS[item['attributeType']]
        out[key] = out.get(key, 0) + int(item['value'])
    return out


def skill_table(ref, skills):
    ranks = skills[ref['skillId']]['levels']
    assert ref['unlockCond']['level'] == 1
    bank = []
    for level in ranks:
        sp = level['spData']
        bank.append([sp['initSp'], sp['spCost'], round(level['duration'], 3),
                     level['rangeId'] or '', sp['increment'], sp['maxChargeTime']])
    first = ranks[0]
    assert len({level['spData']['spType'] for level in ranks}) == 1
    return dict(name=first['name'], phase=int(ref['unlockCond']['phase'][-1]),
                type=first['skillType'].lower(), ammo=first['durationType']=='AMMO',
                source=CHARGE[first['spData']['spType']], ranks=bank)


def generate(chars, skills, ranges):
    units = {}
    used = set()
    for key, unit in chars.items():
        if not key.startswith('char_') or (unit['isNotObtainable'] and not key.startswith('char_5')):
            continue
        # The old temporary duplicate of Shalem has the same display name.
        if key == 'char_512_aprot':
            continue
        name = unit['name']
        assert name not in units, name
        phases = [phase_table(p) for p in unit['phases']]
        abilities = [skill_table(a, skills) for a in unit['skills']]
        used.update(p[1] for p in phases)
        used.update(r[3] for a in abilities for r in a['ranks'] if r[3])
        affinity = unit['favorKeyFrames']
        assert [f['level'] for f in affinity] == [0, 50]
        units[name] = dict(job=JOBS[unit['profession']], branch=unit['subProfessionId'],
                           high=unit['position']=='RANGED', stars=int(unit['rarity'][-1]),
                           phases=phases, skills=abilities,
                           trust=stats(affinity[-1]['data'], ATTR),
                           potential=[pot_table(p) for p in unit['potentialRanks']])
    cells = {}
    for rid in sorted(used):
        assert ranges[rid]['direction'] == 1
        cells[rid] = [[pt['col'], -pt['row']] for pt in ranges[rid]['grids']]
    return dict(units=units, ranges=cells)


def main():
    p = argparse.ArgumentParser()
    for f in ('characters', 'skills', 'ranges'):
        p.add_argument(f, type=Path)
    p.add_argument('--out', type=Path, default=ROOT/'docs'/'profiles.js')
    args = p.parse_args()
    doc = generate(*map(read, (args.characters, args.skills, args.ranges)))
    js = json.dumps(doc, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    args.out.write_bytes(('window.RLProfiles='+js+';\n').encode('utf-8'))
    print('Units', len(doc['units']), 'skills', sum(len(v['skills']) for v in doc['units'].values()),
          'ranges', len(doc['ranges']), 'bytes', args.out.stat().st_size)


if __name__ == '__main__':
    main()
