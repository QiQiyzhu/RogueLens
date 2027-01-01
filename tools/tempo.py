"""Compile selected first-skill-window facts. Never infer an effect only
from a similarly named blackboard key in a different skill."""
import argparse
import json
from pathlib import Path

# The income schedule intentionally omits bonuses for hits, kills and summons.
NOW = set('冲锋号令·α型 冲锋号令·β型 冲锋号令·γ型 冲锋号令·攻击 冲锋号令·援军 剑雨 光辉旗帜 迅敏直觉 “红松林” 除恶 火焰剥离'.split())
DURING = set('支援号令·β型 支援号令·γ型 治愈之翼 聆听 伞下乘荫 应东风 信仰传承 乌萨斯战吼 领袖的尊严 怒目 焰心 醉刃乱舞'.split())
# Modes specify direct hits, not full skill or talent simulations.
MODES = {
    '维什戴尔3': 'ammo', '逻各斯3': 'multi', '玛恩纳3': 'liberator',
    '能天使3': 'volley', '锏3': 'slash', '伊内丝2': 'agent', '山2': 'stance',
    '提丰2': 'arrows', '银灰3': 'multi', '艾雅法拉3': 'multi',
    '缄默德克萨斯3': 'rain', '阿斯卡纶2': 'boost', '乌尔比安2': 'permanent',
    '煌2': 'permanent', '阿米娅1': 'boost', '红豆2': 'boost',
    '蛇屠箱2': 'guard', '斑点1': 'aid', '黍3': 'aid', '拉普兰德2': 'wolf',
    '鸿雪3': 'line', '杰西卡2': 'boost', '风笛3': 'lance', '棘刺3': 'boost',
    '寒芒克洛丝2': 'salvo', '史尔特尔3': 'twilight', '安赛尔1': 'medic'
}
FIELDS = {
    'atk': 'atk', 'def': 'def', 'block_cnt': 'block', 'max_hp': 'hp',
    'attack_speed': 'speed', 'base_attack_time': 'interval',
    'attack@max_target': 'targets', 'max_target': 'targets',
    'hp_recovery_per_sec_by_max_hp_ratio': 'regen'
}
EXTRA = {
    'ammo': {'attack@atk_scale_3': 'scale'},
    'medic': {'ability_range_forward_extend': 'extend'},
    'liberator': {'attack@atk_scale': 'scale', 'trait_up': 'ramp'},
    'volley': {'attack@atk_scale': 'scale', 'attack@times': 'hits'},
    'line': {'atk_scale': 'scale', 'bgsnow_s_3[atk_up].atk_scale': 'front'},
    'slash': {'d_atk_scale': 'scale', 'd_hit_interval': 'step', 'e_atk_scale_end': 'last'},
    'rain': {'atk_scale': 'scale', 'appear.atk_scale': 'first'},
    'agent': {'cost': 'perHit'}, 'twilight': {'ability_range_forward_extend': 'extend'}
}


def compile_skills(chars, skills, units):
    info, gain = {}, {}
    for code, char in sorted(chars.items()):
        if not code.startswith('char_') or char['name'] not in units:
            continue
        name = char['name']
        for i, ref in enumerate(char['skills']):
            levels = skills[ref['skillId']]['levels']
            label = levels[0]['name']
            key = name+str(i+1)
            mode = MODES.get(key)
            income = None
            if char['profession'] == 'PIONEER':
                if label in NOW:
                    income = 'cost'
                elif label in DURING:
                    income = 'value'
            if not (mode or income):
                continue
            current = units[name]['skills'][i]
            assert current['name'] == label and len(current['ranks']) == len(levels), key
            values = [{a['key']: a['value'] for a in row['blackboard']} for row in levels]
            if income:
                gain[key] = dict(timed=income == 'value', amounts=[int(v[income]) for v in values])
            if mode:
                attrs = {**FIELDS, **EXTRA.get(mode, {})}
                records = [{out: round(v[src], 5) for src, out in attrs.items() if src in v} for v in values]
                if key == '能天使3':
                    # Overloading Mode applies the shared interval change twice.
                    # PRTS gives -0.10, -0.16 and -0.22 for the three tiers.
                    for row in records:
                        row['interval'] = round(2 * row['interval'], 5)
                info[key] = dict(mode=mode, ranks=records)
    assert set(info) == set(MODES), set(MODES)-set(info)
    return dict(info=info, gain=gain)


def main():
    root = Path(__file__).resolve().parents[1]
    p = argparse.ArgumentParser()
    p.add_argument('characters', type=Path)
    p.add_argument('skills', type=Path)
    p.add_argument('--out', type=Path, default=root/'docs'/'tempo.js')
    args = p.parse_args()
    profiles = (root/'docs'/'profiles.js').read_text('utf-8').strip()
    units = json.loads(profiles.split('=', 1)[1].rstrip(';'))['units']
    data = compile_skills(json.loads(args.characters.read_bytes()), json.loads(args.skills.read_bytes()), units)
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    script = ("(function(data){if(typeof module==='object'&&module.exports)module.exports=data;"
              "if(typeof window!=='undefined')window.RLTempo=data;})("+payload+");\n")
    args.out.write_bytes(script.encode("utf-8"))
    print(len(data['info']), 'direct skill models and', len(data['gain']), 'fixed DP sources')


if __name__ == '__main__':
    main()
