"""Reduce public rogue_4 structured parameters to supported operator modifiers.

Only known attribute selectors pass through. No flavor text, art, player data or
original script is copied. See DATA.md for how the numbers are combined.
"""
from pathlib import Path
import json
import argparse

ROOT = Path(__file__).resolve().parents[1]
JOBS = dict(pioneer='先锋', warrior='近卫', tank='重装', sniper='狙击',
            caster='术师', medic='医疗', special='特种', support='辅助')
FIELDS = dict(atk='atk', max_hp='hp', attack_speed='speed', def_penetrate='pen',
              cost='dp', magic_resistance='res', respawn_time='redeploy',
              hp_recovery_per_sec='regen', hp_recovery_per_sec_by_max_hp_ratio='regenPct')
FIELDS['def'] = 'def'
LIMITS = {'圆石祭坛':10, 'Friston.P':15, '米诺斯颂诗':15, '“知识之桥”':10, '咒仪溯兽':10}


def modifier(name, category, args):
    result = {}
    if name.endswith('之谜'):
        result['episode'] = True
    group = args.pop('selector.profession', None)
    if group:
        jobs = group.split('|')
        if any(k not in JOBS for k in jobs):
            return
        if len(jobs) < len(JOBS):
            result['jobs'] = ''.join(JOBS[k] for k in jobs)
    if 'selector.buildable' in args:
        result['tile'] = {'melee':'地面', 'ranged':'高台'}[args.pop('selector.buildable')]
    if 'selector.sub_profession' in args:
        result['branches'] = args.pop('selector.sub_profession').split('|')
    if args.pop('condition_key', None) == 'FULLSTOMACH':
        result['inspiration'] = 'yes' if args.pop('condition_value') == 'true' else 'no'
    if 'validator.roguelike_event_type' in args:
        result['event'] = {'DUEL':'狭路相逢', 'BATTLE_BOSS':'险路恶敌'}[args.pop('validator.roguelike_event_type')]
    if category == 'char_skill_cost_mul':
        result['spRatio'] = args['scale']
    elif category in ('char_attribute_add', 'char_attribute_mul', 'char_squad_attribute_add',
                      'char_squad_attribute_mul', 'layer_char_attribute_add', 'layer_char_attribute_mul'):
        if category.startswith('char_squad_'):
            result['stack'] = 'team'
        if category.startswith('layer_char_'):
            key = args.pop('stack_by_res', None)
            args.pop('stack_by_res_cnt', None)
            if key == 'rogue_4_gold':
                result['stack'] = 'gold'
            elif key == 'rogue_4_fragment':
                result['stack'] = 'thought'
            elif name in LIMITS:
                result['stack'] = 'count'
                result['max'] = LIMITS[name]
            elif name.startswith('论断：'):
                result['stack'] = 'mysteries'
            else:
                return
        if set(args) - FIELDS.keys():
            raise ValueError((name, category, args))
        for key, v in args.items():
            field = FIELDS[key]
            if category.endswith('_mul'):
                field += 'Pct'
            result[field] = v
    elif category == 'char_squad_attribute_mul_ex' and name == '老蒲扇':
        # The normal squad modifier counts bodies. This one counts distinct jobs.
        result.update(stack='jobs', atkPct=args['atk'])
    elif category == 'char_ability_new':
        key = args.get('key')
        if key == 'rogue_2_attack_speed_up[life_point]' and args['life_point'] == 1:
            result.update(when='one', speed=args['attack_speed'])
        elif key == 'rogue_2_atk_up[life_point][king_suit]':
            result.update(when='one', suit='king', atkPct=args['rogue_2_atk_up[king_suit].atk'],
                          boost=args['rogue_2_atk_up[king_suit][bonus].atk'])
        elif key == 'rogue_2_block_cnt[life_point]' and args['block_cnt'] == 0 and args['sp'] == 1:
            result.update(when='one', everySP=args['interval'])
        elif key == 'rogue_4_recover_hp[life_point]':
            result.update(when='one', everyHP=args['interval'], hpTick=args['hp_ratio'])
        elif key == 'rogue_4_def_up[life_point]':
            result.update(when='full', defPct=args['def'])
        elif key == 'rogue_4_magic_resistance_up[life_point]':
            result.update(when='full', res=args['magic_resistance'])
        elif key == 'rogue_4_attack_speed_up[life_point]':
            result.update(when='full', speed=args['attack_speed'])
        elif key == 'rogue_4_maxhp_up[life_point][LordOfFiends_suit]':
            result.update(when='full', suit='fiend',
                          hpPct=args['rogue_4_maxhp_up[lordoffiends_suit].max_hp'],
                          boost=args['rogue_4_maxhp_up[lordoffiends_suit][bonus].max_hp'])
        else:
            return
    elif category.startswith('global_buff'):
        what = args.get('key')
        if what == 'rogue_4_finalDefense[end_tile]' and args.get('tile') == 'tile_end':
            # Apply only after choosing a tile. This percentage shares
            # the pool with normal run bonuses, not a second multiplier.
            result.update(endTile=True, hpPct=args['max_hp'], block=int(args['block_cnt']))
        elif what in ('modify_sp[born]', 'modify_sp[pioneer]'):
            result['initial'] = args['sp']
        elif what in ('modify_sp_recover[normal]', 'modify_sp_recover[medic]', 'modify_sp_recover[caster]'):
            if what.endswith('[caster]'):
                result['jobs'] = '术师'
            if what.endswith('[medic]'):
                result['jobs'] = '医疗'
            result['charge'] = args['sp_recovery_per_sec']
        elif what == 'modify_sp[attack_or_damage]':
            result['pulse'] = args['interval']
        elif what == 'rogue_4_modify_sp_recover[final_scale]':
            result['chargePct'] = args['sp_recovery_per_sec']
        elif what == 'rogue_2_attr_up[limited]' and args['attack_speed']:
            result.update(duration=args['duration'], haste=args['attack_speed'])
        elif what == 'charge_sp_when_first_skill_end':
            result.update(firstSP=args['sp'])
        elif what == 'atk_up_on_skill_start':
            if args['duration'] != 1:
                raise ValueError((name, args))
            result.update(startAtkPct=args['atk'])
        elif what == 'modify_sp[warrior]':
            result.update(jobs='近卫', spHit=args['sp'])
        elif what == 'modify_sp[tank]':
            result.update(jobs='重装', spHurt=args['sp'])
        elif what == 'rogue_3_increaseMaxHPWhenHavingShield':
            result.update(when='shield', hpPct=args['max_hp'])
        elif what == 'heal_scale':
            result['healPct'] = round(args['heal_scale']-1, 3)
        else:
            return
    else:
        return
    return result


def convert(db):
    out = {}
    sets = {'king': [], 'fiend': []}
    marks = {'rogue_2_relic_mark[king_suit]': 'king',
             'rogue_4_relic_mark[LordOfFiends_suit]': 'fiend'}
    for key, item in db['items'].items():
        if item['type'] != 'RELIC':
            continue
        name = item['name']
        for buff in db['relics'][key]['buffs']:
            args = {a['key']: a['value'] if a['valueStr'] is None else a['valueStr'] for a in buff['blackboard']}
            if buff['key'] == 'global_buff_normal' and args.get('key') in marks:
                sets[marks[args['key']]].append(name)
            effect = modifier(name, buff['key'], args)
            if effect:
                out.setdefault(name, []).append(effect)
    for name, rules in out.items():
        for rule in rules:
            if 'suit' in rule:
                members = sets[rule['suit']]
                assert name in members and len(set(members)) == 4
                rule['members'] = members
    return out



def check_development(data):
    """Fail on changes to the explicit run modifiers in docs/field.js."""
    growth = data["customizeData"]["rogue_4"]["commonDevelopment"]["developments"]
    fields = ("display_bat_attack", "display_bat_def", "display_bat_max_hp")
    sums = {field: sum(entry["displayNum"] for node in growth.values()
                       for entry in node["buffDisplayInfo"] or []
                       if entry["displayType"] == field) for field in fields}
    assert all(n == 30 for n in sums.values()), sums
    relics = data["details"]["rogue_4"]["relics"]

    def args(band, selector):
        buffs = relics["rogue_4_band_"+str(band)]["buffs"]
        item, = (b for b in buffs if b["key"] == selector)
        return {p["key"]: p["valueStr"] or p["value"] for p in item["blackboard"]}

    for band, scale in ((6, .15), (7, .20)):
        assert args(band, "char_attribute_mul") == {"atk": scale, "max_hp": scale}
    escort = args(24, "char_attribute_add")
    assert escort["condition_key"] == "FULLSTOMACH" and escort["condition_value"] == "true"
    assert escort["respawn_time"] == -12
    print("verified", sums, "and squad modifiers")


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('roguelike_topic_table', type=Path)
    p.add_argument('--out', type=Path, default=ROOT/'docs'/'unit-effects.js')
    args = p.parse_args()
    source = json.loads(args.roguelike_topic_table.read_text('utf8'))
    check_development(source)
    data = convert(source['details']['rogue_4'])
    js = json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    args.out.write_bytes(('window.RLEffects='+js+';\n').encode('utf8'))
    print(len(data), 'relics,', sum(map(len, data.values())), 'operator modifiers')
