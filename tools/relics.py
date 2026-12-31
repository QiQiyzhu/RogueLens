"""Derive a compact fact index, excluding story, artwork and item descriptions."""
import re
import json
import sys
from urllib.request import urlopen
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
url = "https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/master/zh_CN/gamedata/excel/roguelike_topic_table.json"
raw = Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urlopen(url, timeout=60).read()
data = json.loads(raw)["details"]["rogue_4"]
facts = []
for item in data["items"].values():
    if item["type"] != "RELIC":
        continue
    text, name = item["usage"], item["name"]
    modifiers = {}
    for key,pattern in [
        ("cap",r"(?:^|，)可同时部署人数\+(\d+)"),
        ("dp",r"^初始部署费用\+(\d+)$"),
        ("atk",r"^所有敌方单位的攻击力-(\d+)%$"),
        ("def",r"^所有敌方单位的防御力-(\d+)%$"),
        ("hp",r"^所有敌方单位的生命-(\d+)%(?:，移动速度-15%)?$"),
        ("phys",r"^所有敌方单位受到的物理伤害\+(\d+)%$"),
        ("arts",r"^所有敌方单位受到的法术伤害\+(\d+)%"),
        ("speed",r"^每有5源石锭，所有我方单位的攻击速度\+(\d+)$"),
        ("true",r"^所有敌方单位受到的真实伤害\+(\d+)%$")]:
        m=re.search(pattern,text)
        if m and '仅在' not in text:
            modifiers[key]=int(m[1])
    if name in ("终结的骨架","终结的躯体","终结的实相"):
        modifiers.update(cost=2,cut=20)
        if name!="终结的骨架":
            modifiers.update(atk=-20)
    if name=="巴别塔誓言":modifiers.update(cost=3)
    if name=="死仇时代的恨意":modifiers.update(atk=-20)
    if name=="戈渎不语":modifiers.update(armorStart=3000)
    if name=="阿纳萨羯磨":modifiers.update(elite=50)
    if name=="霸迩萨狂言":modifiers.update(strong=20)
    if name=="滚动先祖":modifiers.update(hp=-30,faster=30)
    for buff in data['relics'][item['id']]['buffs']:
        bb = {row['key']:row['valueStr'] or row['value'] for row in buff['blackboard']}
        if buff['key']=='global_buff_normal' and bb.get('key')=='enemy_move_speed_down' and bb['move_speed']<0:
            assert bb.get('selector.tag') in (None, 'sarkaz')
            key='slowSarkaz' if bb.get('selector.tag') else 'slow'
            modifiers[key]=round(-100*bb['move_speed'])
        if buff['key']=='global_buff_normal':
            if bb.get('key')=='enemy_attack_speed_down' and bb['attack_speed']>0:
                # 滚动先祖 also uses this key with a positive delta. Its
                # movement and ASPD increases are already paired by faster.
                assert name=='滚动先祖' and bb['attack_speed']==modifiers['faster']
            elif bb.get('key')=='enemy_attack_speed_down' and bb['attack_speed']<0:
                assert name=='眼熟的雕像'
                modifiers['enemyHasteDown']=round(-bb['attack_speed'])
            elif bb.get('key')=='rogue_4_damage_scale[tag]':
                assert bb['tag']=='sarkaz' and name=='文学的开端'
                modifiers['sarkazPct']=round(100*(bb['damage_scale']-1))
        if name=='雕词錾刀' and buff['key'] in ('enemy_attribute_mul','char_attribute_mul'):
            assert bb.get('selector.enemy')=='enemy_2073_skzrck' or bb.get('selector.char')=='trap_760_skztzs'
            key='spineDef' if 'selector.char' in bb else 'tearDef'
            modifiers[key]=round(-100*bb['def'])
    labels = [k for k in ["希望","源石锭","部署","技力","生命","防御","攻击","伤害","护盾","诡谲断章","招募","阻挡","目标生命","灵感","构想","思绪","负荷","眩晕","治疗","先锋","近卫","狙击","术师","特种","重装","医疗","辅助"] if k in text]
    facts.append(dict(name=name,t=labels[:4],m=modifiers))
assert len(set(v['name'] for v in facts))==len(facts)
(ROOT/'data/relics.json').write_text(json.dumps(facts,ensure_ascii=False,indent=1)+'\n','utf8')
print(len(facts),'relics,',sum(bool(x['m']) for x in facts),'with quantitative effects')
