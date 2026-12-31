"""Build a factual index from public HTML tables. No media or player data."""
import argparse
import json
import re
import time
import sys
from datetime import date
from collections import defaultdict
from sarkaz_modifiers import MODIFIERS
from pathlib import Path
from urllib.parse import quote, unquote, urljoin
import requests
from bs4 import BeautifulSoup

OUT = Path(__file__).resolve().parents[1] / 'data'
THEME = '萨卡兹的无终奇语'
TOM = 'https://tomimi.dev/zh/sarkaz'
WIKI = 'https://prts.wiki/w/'
ROOT = 'https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/master/zh_CN/gamedata/'
ROGUE = ROOT+'excel/roguelike_topic_table.json'
HANDBOOK = ROOT+'excel/enemy_handbook_table.json'
DB = ROOT+'levels/enemydata/enemy_database.json'
http = requests.Session()
http.headers.update({'User-Agent': 'LocalStageIndex/1.0 (single-user; public stage facts only)'})

def load(url):
    for i in range(3):
        try:
            res = http.get(url,timeout=25)
            if res.status_code in (403,404,429): res.raise_for_status()
            if res.status_code not in (502,503,504): break
        except (requests.ConnectionError,requests.Timeout):
            if i == 2: raise
        time.sleep(2**(i+1))
    res.raise_for_status()
    return res

def html(url):
    time.sleep(0.9)
    return BeautifulSoup(load(url).content,'html.parser',from_encoding='utf-8')

def dump(fname,obj):
    (OUT/fname).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

def txt(el):
    return el.get_text('',strip=True)

def number(s):
    s=s.replace(',','').strip()
    return int(s) if s.isdigit() else None

def overview():
    st=load(ROGUE).json()['details']['rogue_4']['stages']
    wikiMain=html(WIKI+THEME)
    wikiPaths = {unquote(a['href'][3:]):a['href'] for a in wikiMain.select('a[href^="/w/"]')}
    counts={}
    for a in html(WIKI+THEME+'/关卡敌人数量速查').select('td a[title^="ISW-NO "]'):
        raw=txt(a.find_parent('td'))
        if '：' not in raw: continue
        val=raw.split('：')[-1].split('/')
        counts[a['title'].split(' ',1)[1]]=val
    spikes={}
    for a in html(WIKI+THEME+'/年代之刺速查').select('td a[title^="ISW-"]'):
        raw=txt(a.find_parent('td'))
        if '：' not in raw: continue
        val=raw.split('：')[-1].split('/')
        if len(val)!=2:continue
        key=a['title'].split(' ',1)[1]
        spikes[key]=[re.match(r'[0-9或]+',t)[0] for t in val]
    index=[]
    for a in html(TOM).select('a[href*="/zh/stages/"]'):
        n=txt(a)
        tableName = ' ' if n=='「」' else n
        stage=next(v for v in st.values() if v['name']==tableName)
        sid=stage['id']
        ids=[k for k,v in st.items() if v['name']==tableName]
        elite=any(st[i]['isElite'] for i in ids)
        code=stage['code'].strip() or '—'
        f='?'
        if sid.startswith('ro4_n_'):
            f=str(min(6,int(sid.split('_')[2])))
            cat='一般作战'
        elif sid.startswith('ro4_duel_'):
            cat='狭路相逢'
        elif code=='ISW-SP':
            cat='鸭爵与雇员' if n in ['失败的试胆','信号灯','劫虚济实','鸭速公路','玩具的报复'] else '特殊挑战'
        else:
            cat='险路恶敌'
            if sid.startswith('ro4_b_'):
                f={'1':'3','2':'3','3':'3','4':'5','5':'5','6':'6','7':'6','8':'6/7','9':'?'}[sid.split('_')[2]]
        slug = '(ISW-DF_???)' if n=='「」' else code+'_'+n
        assert slug in wikiPaths, slug
        url=WIKI+quote(slug,safe='()') if '?' in slug else WIKI+slug
        count=counts.get(n,[])
        thorns=spikes.get(n,[None,None])
        alt=[str(int(x)+1) for x in thorns] if n in ('拆东补西','劫虚济实') else thorns
        row=dict(name=n,code=code,floor=f,category=cat,hasEmergency=elite,stageIds=ids,
            initialDP=None,deployLimit=None,enemyCount=count[0] if count else None,
            targetRange=None,thorns=thorns[0],disasterThorns=thorns[1],
            emergency=(dict(initialDP=None,deployLimit=None,enemyCount=count[-1] if count else None,
                       thorns=alt[0],disasterThorns=alt[1]) if elite else None),
            enemies=[],tomimi=unquote(urljoin(TOM,a['href'])),prts=url)
        if slug+'(阿纳萨羯磨)' in wikiPaths:
            row['karmaPrts']=url+'(阿纳萨羯磨)'
        index.append(row)
    assert len(index)==74 and len(set(r['name'] for r in index))==74
    return index

def stageStats(row):
    p=html(row['prts'])
    prev=[]
    enemies=[]
    isElite=False
    for tag in p.select('h2,h3,tr'):
        if tag.name!='tr':
            isElite='紧急作战' in txt(tag)
            prev=[]
            continue
        cells=tag.find_all(['td','th'],recursive=False)
        fields=[txt(c) for c in cells]
        if not fields:continue
        if '部署上限' in prev and '初始COST' in prev and len(fields)>=2:
            section=row['emergency'] if isElite else row
            if section is not None:
                section['deployLimit']=number(fields[prev.index('部署上限')])
                section['initialDP']=number(fields[prev.index('初始COST')])
        if len(prev)>1 and '待处理目标' in prev[1] and len(fields)>1:
            row['targetRange']=fields[1]
            if row['enemyCount'] is None: row['enemyCount']=fields[1]
        if len(fields)==16 and fields[3] in ['普通','精英','领袖'] and fields[2]!='0':
            enemies.append(dict(name=fields[1],count=fields[2],rank=fields[3],level=number(fields[4]),
                hp=number(fields[5]),attack=number(fields[6]),defense=number(fields[7]),resistance=number(fields[8]),
                lifeCost=number(fields[15])))
        prev=fields
    row['enemies']=enemies
    print('RESULT',row['name'],row['deployLimit'],row['initialDP'],row['enemyCount'],len(row['enemies']),flush=True)

def enrich(rows):
    motions=defaultdict(set)
    races=defaultdict(set)
    for rec in load(DB).json()['enemies']:
        first=rec['Value'][0]['enemyData']
        name=first['name']['m_value']
        races[name].add('sarkaz' in (first['enemyTags']['m_value'] or []))
        if first['motion']['m_defined']:
            motions[name].add(first['motion']['m_value'])
    flags=defaultdict(set)
    for rec in load(HANDBOOK).json()['enemyData'].values():
        name=rec['name']
        for ability in (rec.get('abilityList') or []):
            text=ability.get('text','')
            if text in ('无法被阻挡','不可被阻挡'): flags[name].add('unblockable')
            if '起飞' in text or '重生为空中单位' in text or '低空漂浮' in text:
                flags[name].add('airPhase')
            if '阻挡数大于等于' in text and (m:=re.search('阻挡数大于等于([2-5])',text)):
                flags[name].add(int(m[1]))
    assert set(MODIFIERS)=={r['name'] for r in rows if r['hasEmergency']}
    for row in rows:
        n=row['name']
        if row['hasEmergency']:
            hp,atk,defense,note=MODIFIERS[n]
            emergency=row['emergency']
            emergency.update(hpPct=hp,attackPct=atk,defensePct=defense,note=note)
            if n=='玩具的报复':
                emergency.update(initialDP=10,deployLimit=6)
            if n=='信号灯': emergency['enemyCount']='26'
            if n=='鸭速公路': emergency['enemyCount']='52'
        for i,e in enumerate(row['enemies']):
            name=e['name']
            air=motions.get(name,set())
            if races[name]=={True}:e['sarkaz']=True
            e['flying']=True if air=={'FLY'} else False if air=={'WALK'} else None
            e['airPhase']='airPhase' in flags[name] or name in ('深池飞行兵','深池飞行大队队长')
            e['unblockable']=True if 'unblockable' in flags[name] else None
            e['minBlock']=next((x for x in flags[name] if isinstance(x,int)),None)
            e['optional']=e['count'].startswith('0') or row['category']=='狭路相逢'
            e['variant']='shared'
            if n=='坏邻居' and name=='萨卡兹狙击手':e['variant']='normal'
            # One saxophonist is present on both modes. The emergency round adds a second.
            if n=='信号灯':e['variant']='normal' if i<7 else 'emergency'
        assert row['initialDP'] is not None and row['deployLimit'] is not None and row['enemies'] and row['enemyCount']
    dump('sarkaz.json',rows)
    dump('sarkaz_sources.json',dict(
        snapshot=date.today().isoformat(),
        gameData=load(ROOT+'excel/data_version.txt').text.strip().splitlines()[1:],
        sources={'theme':WIKI+THEME,'index':TOM,'counts':WIKI+THEME+'/关卡敌人数量速查',
            'thorns':WIKI+THEME+'/年代之刺速查','ids':ROGUE,'enemyFlags':HANDBOOK,'enemyMotion':DB,
            'stageDetails':'各条记录的 prts、tomimi、karmaPrts 网址'},
        scope=[
            '74 个页面按关卡名合并相同名称的变体，含无字隐藏关「」。带阿纳萨羯磨的 4 个同名分支不单独计数，数值以未持有该收藏品的常规关为准。',
            '楼层按 tomimi 目录，? 表示特殊节点或不固定。基础敌人数量优先取 PRTS 速查表，未列入速查表的取该关待处理目标数。实际有随机选项、额外单位和不同变体。',
            '普通属性未叠加难度、年代、收藏品。紧急百分数为相对基础的倍率，100 即不变，其他机制可继续改变数值。紧急数量缺信息时留空，玩具的报复紧急资料按 tomimi。',
            '敌方名单为 PRTS 各关卡数量非零的情报候选，可能含分支、随机、友方、特定版本或事件单位。数量不可求和。狭路相逢为候选池。variant=shared 表示未按版本区分。',
            'flying 按同名敌人基础行动方式，airPhase 补充部分阶段性空中状态。unblockable 和 minBlock 仅标出手册明示的持续不可阻挡和特殊最低阻挡要求，缺失表示未知。敌人可能另有临时切换机制。',
            'thorns 为常态年代之刺数量，disasterThorns 为天灾年代数量。并非实战胜率或出怪模拟。'
        ]))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--retry',action='store_true')
    args=parser.parse_args()
    cache=OUT/'sarkaz_stages.json'
    rows=json.loads(cache.read_text('utf-8')) if args.retry else overview()
    dump('sarkaz_stages.json',rows)
    for one in rows:
        if args.retry and one['enemies'] and one['initialDP'] is not None:continue
        try: stageStats(one)
        except requests.HTTPError as exc:
            print('HTTP',one['name'],exc,flush=True)
            if exc.response.status_code in (403,429): raise
        dump('sarkaz_stages.json',rows)
    enrich(rows)
