"""Numerical rules for the two boards of The Dharma Sermon.

Use the same pinned CN inputs as atlas.py and crown.py. Only values and
tile offsets are emitted. Keep skill timing from player observations in
sermon.js separately from configuration values.
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def bb(items):
    return {r['key']: r.get('valueStr') or r['value'] for r in (items or [])}


def extract(cache):
    def read(name):
        return json.loads((cache / (name + '.json')).read_bytes())

    level = read('ro4_b_7')
    height = len(level['mapData']['map'])
    enemies = {v['Key']: v['Value'][0]['enemyData']
               for v in read('enemy_database')['enemies']}
    enemy = enemies['enemy_2089_skzjkl']
    envy = enemies['enemy_1128_spmage_2']
    blade_id = '1207_sfji_2'
    blade = bb(enemies['enemy_' + blade_id]['talentBlackboard'])
    shard = enemies[blade['DeadSpawn.enemy_key']]
    shard_stats = shard['attributes']
    props = bb(enemy['talentBlackboard'])
    skills = {v['prefabKey']: v for v in enemy['skills']}
    carrier = bb(enemies['enemy_2090_skzjbc']['talentBlackboard'])
    chars = read('character_table')
    fire = chars['trap_779_skzth']
    phase = fire['phases'][0]
    stats = {key: val for item in fire['talents']
             for key, val in bb(item['candidates'][0]['blackboard']).items()}
    offsets = read('range_table')[phase['rangeId']]['grids']
    locations = {o['alias']: [o['position']['col'], height - 1 - o['position']['row']]
                 for o in level['predefines']['tokenInsts'] if o['inst']['characterKey'] == 'trap_779_skzth'}

    def cadence(i):
        branch = props[f'M{i}_T1.branch_id']
        groups = [[locations[v['key']] for v in row['actions'] if v['actionType'] == 'ACTIVATE_PREDEFINED']
                  for row in level['branches'][branch]['phases']]
        adds = props[f'M{i}_T2.branch_id']
        assert all(groups) and adds in level['branches']
        return dict(flame=props[f'M{i}_T1.interval'], groups=groups, branch=adds,
                    interval=props[f'M{i}_T2.interval'])

    def clock(name):
        s = skills[name]
        return dict(first=s['initCooldown'], cooldown=s['cooldown'])

    env = bb(next(v['blackboard'] for v in level['runes'] if v['key'] == 'env_system_new'))
    thresholds = sorted([v for k, v in props.items() if k.endswith('.hp_ratio')], reverse=True)
    assert thresholds == [.75, .5, .25] and len(locations) == 20
    items = read('roguelike_topic_table')['details']['rogue_4']['relics']
    book = bb(items['rogue_4_relic_book_4']['buffs'][0]['blackboard'])
    ines = bb(chars['char_4087_ines']['talents'][1]['candidates'][0]['blackboard'])
    beam = 'swallowOperators.'
    return dict(
        phases=[cadence(i) for i in [0, 1, 3]], trigger=thresholds,
        initial=skills['M0SwitchMode']['initCooldown'], charge=clock('M0TriggerSkzth'),
        flurry=clock('M1MultiAttack'), lastFlurry=clock('M3MultiAttack'),
        rise=props['M1Reborn.duration'] + props['M2Passive.m2_revive_duration'],
        final=props['M2ReviveEnd.branch_id'],
        boat=dict(branch=bb(skills['M1SummonSkzjbc']['blackboard'])['branch_id'],
                  seats=int(carrier[beam + 'max_passenger_count']),
                  radius=carrier[beam + 'range_radius'], loaded=carrier[beam + 'move_speed'],
                  per=book['move_speed'], stacks=book['max_valid_stack_cnt'], shadow=ines['move_speed']),
        fire=dict(hp=phase['attributesKeyFrames'][0]['data']['maxHp'],
                  res=phase['attributesKeyFrames'][0]['data']['magicResistance'],
                  time=stats['live_duration'], shield=stats['born_duration'], resistance=stats['damage_scale'],
                  expiry=stats['value'], debuff=stats['atk'], duration=stats['atk_down_duration'],
                  reach=[[v['col'], -v['row']] for v in offsets]),
        escort=dict(envyRadius=envy['rangeRadius']['m_value'], anger='1129_spklr_2', envy='1128_spmage_2',
                    blade=blade_id, blades=int(blade['DeadSpawn.cnt']), boost=blade['AtkUp.atk'],
                    shard=dict(name=shard['name']['m_value'], hp=shard_stats['maxHp']['m_value'],
                               cost=shard['lifePointReduce']['m_value'], speed=shard_stats['moveSpeed']['m_value'])),
        storm={k: env[k] for k in ['interval', 'delay', 'cnt', 'value']}
    )


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    parser.add_argument('--out', type=Path, default=ROOT / 'docs' / 'sermon-data.js')
    args = parser.parse_args()
    data = extract(args.cache)
    code = ("(function(x){if(typeof module==='object'&&module.exports)module.exports=x;"
            "else globalThis.RLSermonData=x;})(" +
            json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + ");\n")
    args.out.write_bytes(code.encode('utf-8'))
    print('Sermon thresholds', data['trigger'], 'fire patterns', [len(q['groups']) for q in data['phases']])
