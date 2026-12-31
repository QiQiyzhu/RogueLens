"""Extract numerical rules for the Crown pair from the pinned offline inputs."""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BOSS = 'enemy_2081_skztxs'
SAGE = 'trap_762_skztxy'
IMAGE = 'trap_761_skzthx'
BASE = 'ro4_b_5'


def bb(items):
    return {p['key']: p.get('valueStr') or p['value'] for p in items}


def summon(level, name):
    branch = level['branches']['branch_skztxy_' + name]
    return sum(a['count'] for p in branch['phases'] for a in p['actions'] if a['actionType'] == 'SPAWN')


def board(level, defaults):
    height = len(level['mapData']['map'])
    tokens = level['predefines']['tokenInsts']
    boss, = (entry for entry in level['enemyDbRefs'] if entry['id'] == BOSS)
    props = defaults | bb((boss.get('overwrittenData') or {}).get('talentBlackboard') or [])
    row, col = map(int, re.fullmatch(r'\((\d+),\s*(\d+)\)', props['Blink.location']).groups())
    blink = [col, height - row - 1]
    ghosts, sage = [], None
    for token in tokens:
        pos = token['position']
        xy = [pos['col'], height - pos['row'] - 1]
        if token['inst']['characterKey'] == IMAGE:
            angle = ['RIGHT', 'DOWN', 'LEFT', 'UP'].index(token['direction'])
            ghosts.append([*xy, angle, int(token['hidden'])])
        elif token['inst']['characterKey'] == SAGE:
            sage = xy
    assert sage and blink == [sage[0] + 1, sage[1]]
    marked = [e['id'].removeprefix('enemy_') for e in level['enemyDbRefs']
              if bb((e.get('overwrittenData') or {}).get('talentBlackboard') or []).get('parasitic') == 'true']
    assert marked
    return dict(sage=sage, blink=blink, ghosts=ghosts, marked=marked,
                waveLimit=level['waves'][0]['maxTimeWaitingForNextWave'],
                adds={n: summon(level, n) for n in ['normal', 'final', 'final_hard']})


def add_rules(db):
    # The helper called by a marked unit is not a wave entry. Its own
    # enemy table determines its initial strike, not its host's attack.
    def foe(short):
        return next(v['Value'][0]['enemyData'] for v in db if v['Key'] == 'enemy_' + short)

    def buffs(short):
        return bb(foe(short)['talentBlackboard'])

    def ability(short, name):
        return bb(next(s['blackboard'] for s in foe(short)['skills'] if s['prefabKey'] == name))

    vessel = buffs('1430_lrrook_2')
    maw = buffs('1271_nhkodo_2')
    touch = buffs('1220_dzoms_2')
    death = buffs('1419_mmcike')
    blink = ability('1419_mmcike', 'Blink')
    dread = foe('2065_skzjs')
    mark = bb(dread['talentBlackboard'])
    return dict(radius=vessel['takeDmg.range_radius'], through=vessel['takeDmg.damage_scale'],
                dodge=death['Evade.prob'], blink=blink['dist'], threshold=blink['max_hp_ratio'],
                armor=maw['Stronger.def'], change=maw['Stronger.move_speed'],
                touch=touch['dmg_res.damage_resistance'], cap=touch['buff_to_blocker.max_valid_stack_cnt'],
                dread=dict(attack=dread['attributes']['atk']['m_value'],
                           sarkaz='sarkaz' in dread['enemyTags']['m_value'],
                           scale=mark['1.damage_scale'], duration=mark['1.exist_duration'],
                           elemental=buffs('2086_skzdwx')['Apoptosis.element_damage']))


def compile_data(cache):
    def read(file):
        return json.loads((cache / (file + '.json')).read_bytes())

    db = read('enemy_database')['enemies']
    enemy = next(v['Value'][0]['enemyData'] for v in db if v['Key'] == BOSS)
    rules = bb(enemy['talentBlackboard'])
    abilities = {a['prefabKey']: a for a in enemy['skills']}
    hack, orb = abilities['Hack'], abilities['PingPong']
    sword, guard = (bb(s['blackboard']) for s in [hack, orb])
    chars, skills = read('character_table'), read('skill_table')
    sage, image = chars[SAGE], chars[IMAGE]
    pulse = skills[sage['skills'][0]['skillId']]['levels'][0]
    atk = bb(pulse['blackboard'])

    def talent(unit):
        return {k: v for t in unit['talents'] for k, v in bb(t['candidates'][0]['blackboard']).items()}

    def base(unit):
        return unit['phases'][0]['attributesKeyFrames'][0]['data']['atk']

    a, b = talent(sage), talent(image)
    maps = {BASE + suffix: board(read(BASE + suffix), rules) for suffix in ['', '_b', '_c', '_d']}
    pull = {}
    for unit in chars.values():
        if unit['name'] not in ('歌蕾蒂娅', '杏仁', '暗索', '崖心', '雪雉'):
            continue
        for k, item in enumerate(unit['skills'][:2], 1):
            levels = [bb(p['blackboard']) for p in skills[item['skillId']]['levels']]
            name = unit['name'] + str(k)
            data = dict(force=[int(p.get('force', p.get('attack@force'))) for p in levels])
            for key in ['base_attack_time', 'hit_interval', 'hit_duration']:
                if key in levels[0]:
                    assert len({p[key] for p in levels}) == 1
                    data[key] = levels[0][key]
            pull[name] = data
    assert len(pull) == 10
    return dict(boards=maps, cleanup=add_rules(db), skills=pull, weight=enemy['attributes']['massLevel']['m_value'],
                rebirth=rules['Reborn.duration'], limit=rules['TimeUp.duration'], penalty=rules['TimeUp.value'],
                sword=dict(ready=hack['initCooldown'], cooldown=hack['cooldown'], charge=sword['duration'],
                           scale=sword['atk_scale'], shadow=base(image), shadowScale=b['atk_scale'],
                           shadowCharge=b['duration'], lifetime=b['live_duration'], replace=a['cd_duration']),
                guard=dict(ready=orb['initCooldown'], cooldown=orb['cooldown'],
                           scale=guard['atk_scale'], sp=guard['sp']),
                pulse=dict(atk=base(sage), sp=pulse['spData']['spCost'], gain=a['sp'],
                           initial=atk['atk_scale_now'], step=atk['atk_scale_add'],
                           cap=atk['atk_scale_max'], final=a['atk_scale']),
                distance=[rules['Line.dist_' + str(i)] for i in range(1, 5)],
                dealt=[rules['Line.damage_scale_' + str(i)] for i in range(1, 6)],
                taken=[round(1 - rules['Line.damage_resistance_' + str(i)], 5) for i in range(1, 6)],
                rates=[rules['Line.sp_recover_per_sec_' + str(i)] for i in range(1, 6)])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    parser.add_argument('--out', type=Path, default=ROOT / 'docs' / 'crown-data.js')
    args = parser.parse_args()
    raw = compile_data(args.cache)
    payload = json.dumps(raw, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    script = ("(function(d){if(typeof module==='object'&&module.exports)module.exports=d;"
              "else globalThis.RLCrownData=d;})(" + payload + ");\n")
    args.out.write_bytes(script.encode('utf-8'))
    print(len(raw['boards']), 'boards,', len(raw['skills']), 'pull skills')
