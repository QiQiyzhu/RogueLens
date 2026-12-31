"""Summarise a public, precomputed schedule as a small non-playable histogram.

Run after build_sarkaz.py. This never executes project JavaScript and does
not write any source payload, coordinates, route, map or individual event.
"""
from base64 import b64decode
from collections import Counter
from datetime import date
import gzip
import json
from pathlib import Path
import re
import requests

OUT = Path(__file__).resolve().parents[1] / 'data'
SOURCE = 'https://raw.githubusercontent.com/SusieGlitter/arknights-timeline/main/spawn-data.js'
README = 'https://github.com/SusieGlitter/arknights-timeline'

def get_data():
    res = requests.get(SOURCE, timeout=45)
    res.raise_for_status()
    assert res.content.startswith(b'window.__SPAWN_DATA_GZ="')
    data = json.loads(gzip.decompress(b64decode(res.content.split(b'"',2)[1],validate=True)))
    return data

def aggregate(data, stages):
    indices = {}
    for level in data['levels']:
        if level['code'] not in ('萨卡兹的无终奇语','rogue4_b-9') or not level['id'].startswith('rogue4_'):
            continue
        if level['base'] in {'rogue4_b-4-c','rogue4_b-4-d','rogue4_b-5-c','rogue4_b-5-d'}: continue
        name = level['name'].strip() or '「」'
        if name not in indices or indices[name]['variant'] < level['variant']:
            indices[name]=level
    assert set(indices)=={r['name'] for r in stages}
    stats={}
    for row in stages:
        name=row['name']
        key=indices[name]['id']
        plan=data['payloads'][key+'###0']
        if row['category']=='狭路相逢': continue
        # Discard all alternative group events in the default, hidden-groups-off table.
        excluded=set(plan['rg'][::3]) | set(plan['hg'][::2])
        entries=[(evt[9],data['names'][evt[2]],evt[3]) for i,evt in enumerate(plan['w'])
                 if i not in excluded and evt[0]=='SPAWN' and evt[1]]
        # Exclude enemy names absent from the reference or exceeding PRTS's variant range.
        upper=Counter()
        for enemy in row['enemies']:
            if enemy['variant']=='emergency' or enemy['optional']: continue
            upper[enemy['name']]+=int(enemy['count'].split('~')[-1])
        counts=Counter(n for frame,n,wave in entries)
        retained=sorted((frame,wave,n) for frame,n,wave in entries if counts[n]<=upper[n])
        target=[int(n) for n in re.findall(r'\d+',row['enemyCount'])]
        if not retained or not (.7*min(target)<=len(retained)<=max(target)): continue
        first=retained[0][0]
        # When even the first known event is very late, the opening is likely missing.
        if first>30*30: continue
        bins=[0]*18
        groups=[Counter() for _ in bins]
        for frame,wave,n in retained:
            if 0<=frame<90*30:
                bins[frame//150]+=1
                groups[frame//150][n]+=1
        stats[name]=dict(bins=bins,groups=groups,firstSec=round(first/30,1),
            firstCount=sum(0<=f-first<30 for f,_,_ in retained),
            total=len(retained),opening=sum(bins),sourceId=key,
            uncertain=(len(retained)!=min(target) or min(target)!=max(target) or
                       any(wave>0 and f<90*30 for f,wave,_ in retained)),
            partial=(len(retained)<min(target) or ('或' in row['enemyCount'] and len(retained) not in target)))
    return stats

def write(data):
    stages=json.loads((OUT/'sarkaz.json').read_text('utf8'))
    result=aggregate(data,stages)
    assert all(len(r['bins'])==18 and 0<r['opening']<=r['total'] and r['firstCount']>=1 for r in result.values())
    meta=dict(date=date.today().isoformat(),source=README,
        publishedData=SOURCE,viewer='https://susieglitter.github.io/arknights-timeline/',
        version=data['version'],matched=len(result),availableStages=len(stages),refresh='python tools/build_waves.py',
        usage='仅含独立统计的基础出怪节奏，未附上游工程、原始时间线、地图或素材。仅发布分桶计数和筛选结果。原项目权利归其权利人。',
        notes=[
          '参考社区时间表的默认分支，同名关卡优先取现有最高 r 编号的常规版本。按 30 个逻辑帧/秒，筛选普通 SPAWN 记录，排除随机组、隐藏组、附加分支、仅紧急版和可选敌人。',
          '同名敌人统计超过 PRTS 可能数量上限时剔除该类。保留数少于 PRTS 基础总量下界 70%、高于上界、首条晚于 30 秒或狭路相逢的关卡不画图。选择阈值是展示层质量筛选，非游戏规则。',
          'groups 是每格的敌种计数。bins 为 18 个连续 5 秒桶，左闭右开覆盖 0 到 90 秒。firstSec 是首条保留事件秒数，firstCount 为从该事件开始一秒内的保留数。opening 为前 90 秒合计，total 为全时段保留数，均不等于实战总出敌。',
          'partial 表示保留事件数少于表列基础总量下界或与列出的离散结果不符。uncertain 标记数量未对齐、基准有不同数量或 90 秒内涉及后续波次。未标记仍非实测值。',
          '预置和额外单位、枝节事件、DLC 版本、前一波清场、敌人选择和紧急作战均可能改变结果。首条保留事件不保证为实际首敌。图表仅作普通版开场节奏参考。'
        ],excluded=[row['name'] for row in stages if row['name'] not in result])
    for filename, obj in [('waves.json',result),('waves_sources.json',meta)]:
        (OUT/filename).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n','utf8')
    print('Included',len(result),'of',len(stages),'partial',sum(rec['partial'] for rec in result.values()))
    print('Omitted',meta['excluded'])
    print('Sample',result['遮天蔽日'])
if __name__=='__main__':
    write(get_data())
