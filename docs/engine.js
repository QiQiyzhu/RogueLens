/* RogueLens · deterministic, inspectable, offline stage checks. */
(function (root) {
'use strict';
const ROLES=['阻挡','清杂','对空','爆发','生存','控场','法伤','快活','回费'];
const GUIDE={
  阻挡:'先放能站住的地面位，再补输出。多路来敌时给侧路留一个人。',
  清杂:'让首轮输出覆盖交汇处，避免单体主力被杂兵拖住。',
  对空:'先确认技能能打空中单位，优先覆盖飞行路线进蓝点前的最后一段。',
  爆发:'至少留一轮技能处理精英，不要把所有大招同时用在首波。',
  生存:'检查主力是否在治疗范围内。承伤位后下，避免脆皮最后落地吃远程伤害。',
  控场:'在输出区前缘减速或停顿，确认目标是否免疫对应的控制。',
  法伤:'把能打高防的法伤、真伤或破甲手段留给重甲，不要只看面板攻击。',
  快活:'给快速复活或临时拦截留一格部署位，用来接漏、吃技能或切后排。',
  回费:'先上低费位，保证下一位能在漏怪前落地。检查本关是否限制自然回费。'
};
const GROWTH=[0,0,0,0,0,1,2,3,5,6,7,8,10,13,16,20,21,22,22];
const LABELS={cap:'部署位 +',dp:'初始费 +',hp:'敌生命 -',atk:'敌攻击 -',def:'敌防御 -',phys:'物理易伤 +',arts:'法术易伤 +',true:'真实易伤 +',speed:'每 5 锭攻速 +',elite:'精英及领袖生命 +',strong:'精英及领袖三围 +',cost:'单人费用 +',cut:'物法减伤 +',armorStart:'初始敌防 +',faster:'敌移速 +',slow:'敌移速 -',slowSarkaz:'萨卡兹移速 -',enemyHasteDown:'敌攻速 -',sarkazPct:'对萨卡兹物法伤害 +',spineDef:'年代之刺防御 -',tearDef:'饮泣之刺防御 -'};
const modLabel=m=>Object.entries(m).map(([k,v])=>(v<0?LABELS[k].replace('-','+'):LABELS[k])+Math.abs(v)+(['dp','cap','cost','speed','armorStart','enemyHasteDown'].includes(k)?'':k==='faster'?'%，敌攻速 +'+v:'%')).join('，');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(+v)?+v:a));
const normalize=s=>String(s).normalize('NFKC').toLowerCase().replace(/[\s·\-=：:「」『』"'“”‘’《》()，。,.!?【】]/gu,'');
function detect(text,db){
  const lines=String(text).split(/\n/).map(normalize).filter(Boolean)
    .map(l=>l.replace(/[昔晋]通作战/g,'普通作战')
      .replace(/[氵冫]昆氵屯/g,'混沌').replace(/凈土/g,'净土').replace(/紧急擾课/g,'紧急授课'));
  const full=lines.join('|');
  // Match common OCR separators only at the exact boundaries of indexed item names.
  for(const item of db.relics)if(item.name.includes('-')){
    const [base,rest]=item.name.split('-').map(normalize);
    const sep=new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[一、—~_](?='+rest.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','g');
    for(let i=0;i<lines.length;i++)lines[i]=lines[i].replace(sep,base);
  }
  // Match whole names only. Resolve substrings conservatively, require user choice on ties.
  function ranked(items, stage){
    const choices=items.map(x=>({name:x.name,n:normalize(x.name)})).filter(a=>a.n.length>=2&&lines.some(l=>l.includes(a.n)&&
      (!stage||a.n.length>2||l===a.n||l.replace(/(紧急作战|紧急战斗|一般作战|常规作战|普通作战|作战|险路恶敌|不期而遇|iswno|iswdf|iswsp)/g,'')===a.n)));
    return choices.filter(a=>!choices.some(b=>a.n!==b.n&&b.n.includes(a.n)&&!lines.some(l=>l===a.n))).map(x=>x.name);
  }
  let stages=ranked(db.stages,true);
  if(stages.length>1)stages=stages.filter(a=>!stages.some(b=>a!==b&&normalize(b).includes(normalize(a))));
  return {stages,relics:ranked(db.relics,false),operators:ranked(db.roster||[],true),hard:/紧急作战|紧急战斗/.test(full),normal:/普通作战|常规作战|一般作战/.test(full)};
}
function history(rows){
  const n=rows.length,win=rows.filter(x=>x.win).length;
  let ci=null;
  if(n){
    const p=win/n,z=1.96,den=1+z*z/n;
    const center=(p+z*z/(2*n))/den;
    const delta=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/den;
    ci=[Math.max(0,center-delta),Math.min(1,center+delta)];
  }
  let failed={};
  for(const x of rows)if(!x.win&&x.reason)failed[x.reason]=(failed[x.reason]||0)+1;
  return {n,win,ci,failures:Object.entries(failed).sort((a,b)=>b[1]-a[1])};
}
function mods(relics,ore){
  const m={hp:1,atk:1,def:1,phys:1,arts:1,true:1,elite:1,strong:1,cap:0,dp:0,cost:0,cut:1,speed:0,faster:0,slow:0,slowSarkaz:0,armorStart:0,enemyHasteDown:0,sarkazPct:0,spineDef:0,tearDef:0};
  for(const item of relics)for(const [k,v] of Object.entries(item.m)){
    if(['hp','atk','def','cut'].includes(k))m[k]*=1-v/100;
    else if(['elite','strong','phys','arts','true'].includes(k))m[k]*=1+v/100;
    else if(k==='speed')m.speed+=Math.floor(ore/5)*v;
    else m[k]+=v;
  }
  return m;
}
const ERAS=['','天灾','魔王','苦难','金融','奇观','拥挤','哲学','繁荣','悖论'];
function modifiers(d,state,mode){
  const i=d<6?0:d<12?1:2,age=ERAS.includes(state.age)?state.age:'';
  const confusion=state.confusion===true;
  const burden=confusion?(d>=11?3:d>=5?2:0):0;
  const extraCap=(state.tech===true?1:0)+(state.cluster===true?2:0);
  const cost=burden+(age==='金融'?[2,3,5][i]:0);
  const cap=extraCap-(age==='拥挤'?i+1:0);
  const amp=[20,30,50][i],race=[20,35,50][i];
  const hp=age==='奇观'?1+amp/100:1;
  const power=age==='魔王'?1+race/100:1;
  const thorns=age==='天灾'?mode.disasterThorns:mode.thorns;
  const thornBonus=age==='天灾'?[100,150,200][i]:0;
  const note={
    天灾:'场上可能增加年代之刺，两种刺生命 +'+thornBonus+'%。额外的刺可能改变可用格。',
    魔王:'带萨卡兹标签的敌人攻击 +'+race+'%。我方在印痕内无法主动撤退。仅计算已核实标签。',
    苦难:'每次部署时损失当前生命的 '+[25,50,70][i]+'%。先检查落地治疗和远程火力。',
    金融:'每位干员部署费 +'+[2,3,5][i]+'。商店价格也上浮 '+[50,50,100][i]+'%。',
    奇观:'敌人生命 +'+amp+'%，构想负荷 +'+[1,1,2][i]+'。留好爆发和思绪空间。',
    拥挤:'同时部署人数 −'+(i+1)+'。先给地面位、治疗和输出各留位置。',
    哲学:'去伪存真有概率无法解读，别把下个节点当作稳定清理思绪的机会。',
    繁荣:'我方生命上限 +'+amp+'%，留意宝箱，不要为开箱放空主路。',
    悖论:'我方干员外观不易辨认，部署前记下站位和技能顺序。'
  }[age]||'';
  const details=[];
  if(note)details.push(age+(age==='悖论'?'':'年代')+' · '+note);
  if(confusion)details.push('思维混乱 · 每步扣 1 点目标生命，最低留 1。'+(burden?'部署费用 +'+burden+'。':'')+
    (d>=18?'我方攻击和技力自然回复均降低 20%。试伤请填实际攻击。':'')+'第五层及之后的险路恶敌还有特殊机制。');
  if(extraCap)details.push('重构与分队共增加 '+extraCap+' 个同时部署位。');
  return {age,phase:['成型期','扩张期','鼎盛期'][i],cost,cap,burden,hp,power,thorns,thornBonus,details};
}
const CommonJS=typeof module==='object'&&module.exports;
const Schedule=CommonJS?require('./schedule.js'):root.LensSchedule;
const Atlas=CommonJS?require('./atlas.js'):root.RLAtlas;
const RANKS=['普通','精英','领袖'];
function localStat(ctx,id,key,initial){
  if(initial==null)return null;
  const {board,hard}=ctx;
  let add=0,scale=1;
  for(const [op,target,delta] of board?.modes[+hard].factors||[]){
    if((target!==-1&&target!==id)||!(key in delta))continue;
    if(op==='+')add+=delta[key];
    else scale*=delta[key];
  }
  // A few references (e.g. a summoned branch) aren't in the level's queues.
  if(hard&&ctx.s.name==='幽灵城'&&id==null&&ctx.name==='“汲营枯枝”'&&key==='hp')scale*=2;
  return (initial+add)*scale;
}
function scaleEnemy(e,ctx){
  const {s,d,g,m,fx,board}=ctx;
  const elite=e.rank==='领袖'||e.rank==='精英';
  const layer=['诗画卷轴','红木瑞印','红木镇纸','黄铜镜','铁矛头','铁灯盘'].includes(e.name)?1:g;
  const special=d>=14&&['朝谒','魂灵朝谒'].includes(s.name)&&e.name==='特雷西斯，黑冠尊主'?1.5:
    d>=15&&e.name.includes('放逐的黑棺')?2:1;
  const thorns=['饮泣之刺','年代之刺'].includes(e.name)?(1+(d>=3 ? .2:0))*(1+fx.thornBonus/100):1;
  const raw=board?.units[e.index];
  const read=(key,v)=>localStat({...ctx,name:e.name},e.index,key,v);
  const hp=read('hp',e.hp),atk=read('atk',e.attack),def=read('def',e.defense);
  const aspd=read('aspd',raw?.aspd);
  const speed=read('speed',raw?.speed);
  const attackSpeed=aspd>0?clamp(aspd+m.faster-m.enemyHasteDown,20,600):null;
  const tagScale=e.sarkaz?1+m.sarkazPct/100:1;
  const spine=(raw?.id==='2073_skzrck'||e.name==='饮泣之刺')?1-m.tearDef/100:1;
  // Apply permanent move modifiers to walking segments only. Stationary
  // entries stay stationary, and all positive speeds have a 0.1 stat floor.
  const movement=(1+m.faster/100)*(1-m.slow/100)*(e.sarkaz?1-m.slowSarkaz/100:1);
  return {...e,
    health:hp==null?null:Math.round(hp*layer*fx.hp*thorns*([.8,.85,.9][d]??1)*m.hp*special*(elite?m.elite*m.strong*(d>=4?1.2:1):1)),
    power:atk==null?null:Math.round(atk*layer*(e.sarkaz?fx.power:1)*m.atk*(elite?m.strong*(d>=7?1.1:1):1)),
    armor:def==null?null:Math.round(def*m.def*spine*(elite?m.strong:1))+m.armorStart,
    resistance:read('res',e.resistance),
    armorStart:m.armorStart,rangeGuard:s.name==='圣城'&&e.name==='博卓卡斯替，圣卫铳骑',
    // 'mitigation' is always a net physical/arts multiplier. True
    // damage, elemental ticks and hit counters bypass this field.
    tagScale,attackSpeed,
    mitigation:tagScale*(d>=10&&elite ? .9:1)*m.cut*(s.name==='不容拒绝'&&e.name==='特雷西斯，黑冠尊主' ? .5:1),
    move:speed==null?null:speed<=0?0:Math.max(.1,speed*movement)*board.move,
    interval:attackSpeed&&raw?.interval>0?raw.interval*100/attackSpeed:null,
    minor:!!e.optional||e.lifeCost===0
  };
}
// Prefer the exact id/level and any per-stage overrides. Handbook facts such
// as conditional flight, minimum block and targeting complement these values.
function unitStats(ctx,index,reference){
  const u=ctx.board?.units[index];
  if(!u)return null;
  const ref=reference||ctx.s.enemies.find(e=>e.name===u.name&&e.level===u.level)||
    ctx.s.enemies.find(e=>e.name===u.name)||{};
  return scaleEnemy({...ref,index,name:u.name,level:u.level,rank:RANKS[u.rank],
    hp:u.hp??ref.hp,attack:u.atk??ref.attack,defense:u.defense??ref.defense,resistance:u.res??ref.resistance,
    lifeCost:u.cost,sarkaz:!!u.sarkaz,flying:!!(u.air||ref.flying),minBlock:Math.max(1,u.block??1,ref.minBlock||1)
  },ctx);
}
function roster(ctx,clock){
  const {s,hard,board}=ctx;
  const references=s.enemies.filter(e=>e.variant!==(hard?'normal':'emergency'));
  const actual=new Map(),out=[],added=new Set();
  for(const e of clock?.events||[]){
    if(e.friendly||e.pen)continue;
    let r=actual.get(e.id);
    if(!r){r={count:0,conditional:true};actual.set(e.id,r);}
    r.count++;if(!e.optional)r.conditional=false;
  }
  function append(index,ref){
    const row=unitStats(ctx,index,ref),found=actual.get(index);
    if(found){
      row.count=String(found.count);
      row.transport=row.name==='托生莲座'&&!!board?.karma;
      row.minor=found.conditional||row.lifeCost===0&&!row.transport;
    }
    added.add(index);
    out.push(row);
  }
  for(const ref of references){
    const ids=[];
    for(const [i,u] of (board?.units||[]).entries()){
      if(u.name===ref.name&&!added.has(i))ids.push(i);
    }
    const score=i=>Number(actual.has(i))*8+Number(board.units[i].level===ref.level)*4+
      Number(board.units[i].hp===ref.hp)*2+Number(RANKS[board.units[i].rank]===ref.rank);
    ids.sort((i,j)=>score(j)-score(i));
    if(ids.length)append(ids[0],ref);
    else out.push(scaleEnemy(ref,ctx));
  }
  for(const id of actual.keys())if(!added.has(id))append(id);
  if(['思维矫正','紧急授课'].includes(s.name)&&!out.some(e=>e.name.includes('放逐的黑棺')))
    out.push(scaleEnemy({name:'“放逐的黑棺”',rank:'普通',hp:8000,attack:0,defense:500,resistance:50,lifeCost:0,optional:true,variant:'shared'},ctx));
  return out;
}
function advise(s,card,state,db,log){
  const d=clamp(state.d,0,18),hard=!!(state.hard&&s.hasEmergency);
  let mode=hard?s.emergency:s;
  const depth=state.depth||parseInt(s.floor,10)||(s.category==='狭路相逢'?5:0);
  const fx=modifiers(d,state,mode);
  const g=Math.pow(1+GROWTH[d]/100,depth);
  const relics=db.relics.filter(x=>state.relics.includes(x.name));
  const m=mods(relics,clamp(state.ore,0,999));
  if(state.field?.episode){
    if(state.relics.includes('血税之谜'))m.hp*=.65;
    if(state.relics.includes('宁静之谜'))m.atk*=.75;
    if(state.relics.includes('惧傲之谜'))m.dp+=50;
  }
  const board=Schedule.pick(Atlas,s,state.relics);
  const clock=board?Schedule.follow(board,{hard,relics:state.relics,extra:fx.age==='天灾'?['calamity']:[]}):null;
  if(clock){
    // Alternatives in a linked device pack are mutually exclusive. Use
    // the selected pack for this preview and retain the published summary.
    fx.reportedThorns=fx.thorns;
    fx.thorns=String((clock.mode.spines?.length||0)+clock.devices.filter(v=>v.thorn).length+
      clock.events.filter(e=>e.unit.id==='2073_skzrck').length);
  }
  if(board?.karma)mode={...mode,enemyCount:String(clock.events.filter(x=>!x.friendly).length)};
  const ctx={d,g,fx,m,board,hard,s};
  const enemies=roster(ctx,clock);
  const core=enemies.filter(e=>!e.minor);
  const flying=core.filter(e=>e.flying||e.airPhase);
  const shield=core.filter(e=>e.minBlock>=3).sort((a,b)=>b.minBlock-a.minBlock)[0];
  const heavy=core.find(e=>e.armor>=1000&&e.resistance!=null&&e.resistance<50);
  const priority=core.filter(e=>e.rank==='领袖');
  const tags=card?[...card.tags]:[];
  const need=t=>{if(!tags.includes(t))tags.push(t)};
  if(flying.length)need('对空');
  if(priority.length)need('爆发');
  if(shield)need('阻挡');
  if(!card){
    if(heavy)need('法伤');
    if(core.some(e=>e.unblockable))need('控场');
    if(core.some(e=>e.power>=1250))need('生存');
    if(parseInt(mode.enemyCount)>=40)need('清杂');
    if(!tags.length)need('清杂');
  }
  const cap=mode.deployLimit==null?null:Math.max(0,mode.deployLimit+m.cap+fx.cap-(d>=10?1:0));
  const entrants=board?.duel?.size??null;
  const dp=mode.initialDP==null?null:Math.min(s.name==='年代断层'?30:99,mode.initialDP+m.dp);
  const cost=state.cost>0?+state.cost+m.cost+fx.cost:0;
  const gap=dp==null||!cost?null:Math.max(0,cost-dp);
  if(gap>0)need('回费');
  const roles={...state.roles};
  // A general blocking role does not imply a free three- or four-block slot.
  if(shield&&roles.阻挡!==-1)roles.阻挡=state.block?(state.block>=shield.minBlock?1:-1):0;
  const missing=tags.filter(t=>roles[t]===-1);
  const unknown=tags.filter(t=>!roles[t]);
  const confirmed=tags.filter(t=>roles[t]===1);
  const blockers=[];
  if(flying.length&&missing.includes('对空'))blockers.push('缺少对空');
  if(gap>0&&missing.includes('回费'))blockers.push('起手费用有缺口');
  if(shield&&missing.includes('阻挡'))blockers.push('需挡 '+shield.minBlock+'，当前阻挡不足');
  const risky=blockers.length||missing.length>=2;
  const level=risky?3:missing.length||gap>0?2:unknown.length?1:0;
  const label=s.name==='「」'?'剧情关 · 先读机制':s.category==='狭路相逢'?'先确认实际敌组':['核心能力已覆盖','待核对阵容','先补短板','优先考虑绕行'][level];
  const alerts=[];
  if(flying.length)alerts.push('留意空中目标 · '+flying.slice(0,3).map(e=>e.name).join('、')+'，检查技能能否对空。');
  if(shield)alerts.unshift(shield.name+' 需至少 '+shield.minBlock+' 阻挡。请核对接敌时单个干员的空余阻挡数，留意杂兵占位。');
  if(s.name==='不容拒绝')alerts.push('特雷西斯在本关受到的物理和法术伤害额外减半，已计入单体试算。');
  if(gap>0)alerts.push('开局还差 '+gap+' 费才能放下首选干员。换低费起手或提前安排回费。');
  if(cap!==null&&cap<=4)alerts.push('同时部署仅 '+cap+' 位，提前留出换人和临时阻挡的空间。');
  if(d>=14&&(parseInt(fx.thorns,10)>0||s.name==='建制'))alerts.push('N14 起，印痕内敌人受物法伤害减半。先拆刺或把输出区移出印痕。');
  if(d>=10&&core.some(e=>e.rank!=='普通'))alerts.push('精英和领袖受物法伤害降低 10%。把主力技能留给它们。');
  if(heavy)alerts.push('高防目标 · '+heavy.name+'，优先考虑法伤、真伤或破甲。');
  if(s.name==='圣城')alerts.unshift('圣卫铳骑与伤害来源距离超过 2 格时，物法伤害减少 80%。N'+d+' 的圣卫坚盾持续 '+(d>=13?80:120)+' 秒。');
  if(m.armorStart)alerts.unshift('戈渎不语使敌人开场额外增加 3000 防御。试算按每次受伤降 100，最多 30 次。');
  if(m.faster)alerts.push('滚动先祖加快敌方进攻，提前安排拦截与爆发。');
  if(board?.karma)alerts.unshift('阿纳萨羯磨变体 · 已计关卡生命、攻击、防御 ×'+localStat(ctx,-1,'hp',1)+' 和藏品对精英、领袖的生命加成。留意托生莲座。');
  if(s.name==='授法')alerts.unshift('已计关卡生命、攻击、防御 ×1.2。无忧觉决战仅可部署提前由托生莲座送达的干员。');
  if(['卫士不语功','奉献'].includes(s.name))alerts.unshift('指挥终端手动激活要 20 费，激活后部署位 +1。守住终端，别把增量当起手位。');
  if(['紧急授课','思维矫正'].includes(s.name))alerts.unshift('再部署时间减半。'+(d>=15?'黑棺血量翻倍，可在下方其他单位中估算击破时间。':'留好第二轮回转。'));
  if(s.name==='年代断层')alerts.unshift('起手费用上限 30。处理街头应急储备后再安排高费干员。');
  if(entrants)alerts.unshift('宣告上限 '+entrants+' 人，仅能使用本次宣告的干员。'+(state.depth?'已按第 '+depth+' 层估算。':'未指定楼层，暂按五层估算，请核对实际层数。'));
  if(!depth)alerts.push('这个节点的层数不固定。选择实际层数后才会叠加逐层增幅。');
  if(d>=16)alerts.push('纵向开路要额外消耗 1 个构想。选关前先核对余额。');
  if(d>=17&&depth===3&&!state.relics.some(n=>['戈渎不语','奎萨图什塔允诺','霸迩萨狂言','以勒什呓语','未叙魔王残片'].includes(n)))alerts.unshift('进入灰铸迷城时会随机获得遭诅古物，请在收藏品里选中实际拿到的那件。');
  if(state.confusion&&depth>=5&&s.category==='险路恶敌')alerts.unshift('思维混乱会触发首领额外机制，尽量先处理负荷。');
  const rows=log.filter(x=>x.name===s.name&&x.d===d&&x.hard===hard&&x.depth===depth);
  return {s,card,fx,board,clock,level,label,blockers,tags,roles,requiredBlock:shield?.minBlock||0,missing,confirmed,unknown,alerts,cap,dp,cost,gap,mode,hard,d,depth,g,m,enemies,priority,history:history(rows),relics,entrants};
}
function trial(e,a,o){
  const physical=o.kind==='phys',arts=o.kind==='arts',raw=o.kind==='true';
  if(!e||!e.health||(!raw&&((physical&&e.armor==null)||(arts&&e.resistance==null))))return null;
  const atk=clamp(o.atk,1,1000000),interval=clamp(o.interval,.01,120),count=clamp(o.count,1,100);
  const mag=(raw?1:e.mitigation*(o.brand&&a.d>=14 ? .5 : 1)*(o.far&&e.rangeGuard ? .2 : 1))*a.m[o.kind];
  const variable=physical&&e.armorStart>0;
  const damage=n=>mag*(raw?atk:physical?Math.max(.05*atk,atk-e.armor+(variable?Math.min(n*100,e.armorStart):0)):atk*Math.max(.05,1-e.resistance/100));
  const rate=interval/(1+a.m.speed/100);
  let left=e.health,hits=0;
  if(variable)while(left>0&&hits<30){left-=damage(hits);hits++;}
  if(left>0)hits+=Math.ceil(left/damage(hits));
  const cycles=Math.ceil(hits/count);
  const result={hit:Math.round(damage(0)),cycles,sec:(cycles-1)*rate,dps:damage(30)*count/rate};
  if(variable)result.lastHit=Math.round(damage(Math.max(0,hits-1)));
  return result;
}

// Stress-test the opening against an abstract service budget, in five-second buckets.
// A token represents a retained spawn event, never an inferred leak or a player's loss.
function pressure(bins,settings={}){
  if(!Array.isArray(bins)||bins.length!==18||bins.some(x=>!Number.isInteger(x)||x<0))throw TypeError('Expected 18 five-second buckets');
  const standard=clamp(settings.rate??2,0,100), extra=clamp(settings.extra??3,0,100);
  const ready=clamp(settings.ready??10,0,90),duration=Math.floor(clamp(settings.duration??15,5,90)/5);
  function run(start){
    let remain=0,peak=0,cumulative=0,peakAt=0;
    const curve=[];
    for(let i=0;i<18;i++){
      const uptime=Math.min(1,Math.max(0,((i+1)*5-ready)/5));
      const cap=(standard+(i>=start&&i<start+duration?extra:0))*uptime;
      remain=Math.max(0,remain+bins[i]-cap);
      cumulative+=remain;
      if(remain>peak){peak=remain;peakAt=i*5;}
      curve.push(remain);
    }
    return {peak,peakAt,curve,cumulative,start:start*5,end:remain};
  }
  const base=run(100);
  const choices=[];
  for(let k=Math.ceil(ready/5);k<=18-duration;k++)choices.push(run(k));
  choices.sort((x,y)=>x.peak-y.peak||x.cumulative-y.cumulative||x.end-y.end||x.start-y.start);
  const best=choices[0]||null;
  return {base,best,choices,improves:!!best&&best.cumulative<base.cumulative-1e-6};
}

function briefing(wave,advice){
  const byName=new Map(advice.enemies.filter(e=>!e.minor).map(e=>[e.name,e]));
  return wave.groups.map((group,i)=>{
    const cues=new Set(),names=Object.keys(group);
    for(const name of names){
      const e=byName.get(name);if(!e)continue;
      if(e.flying||e.airPhase)cues.add('准备对空');
      if(e.minBlock>=3)cues.add('空出 '+e.minBlock+' 阻挡');
      if(e.unblockable)cues.add('不能靠阻挡拦截');
      if(e.rank==='领袖')cues.add('留技能给领袖');
      else if(e.rank==='精英')cues.add('留意精英');
      if(e.armor>=1000&&e.resistance!=null&&e.resistance<50)cues.add('高防，检查法伤');
    }
    const count=wave.bins[i];
    if(count>=3&&count===Math.max(...wave.bins))cues.add('出场密集，准备清杂');
    return {sec:i*5,count,label:names.map(n=>n+' ×'+group[n]).join('、'),cues:[...cues]};
  });
}

const spineArmor=m=>Math.round(1200*(1-(m.spineDef??0)/100));
const api={spineArmor,unitStats,ERAS,modifiers,briefing,pressure,ROLES,GUIDE,GROWTH,modLabel,clamp,normalize,detect,history,mods,advise,trial};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.Engine=api;
})(globalThis);
