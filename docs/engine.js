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
const LABELS={cap:'部署位 +',dp:'初始费 +',hp:'敌生命 -',atk:'敌攻击 -',def:'敌防御 -',phys:'物理易伤 +',arts:'法术易伤 +',true:'真实易伤 +',speed:'每 5 锭攻速 +',elite:'精英及领袖生命 +',strong:'精英及领袖三围 +',cost:'单人费用 +',cut:'物法减伤 +',faster:'敌移速与攻速 +'};
const modLabel=m=>Object.entries(m).map(([k,v])=>(v<0?LABELS[k].replace('-','+'):LABELS[k])+Math.abs(v)+(['dp','cap','cost','speed'].includes(k)?'':'%')).join('，');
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
  const m={hp:1,atk:1,def:1,phys:1,arts:1,true:1,elite:1,strong:1,cap:0,dp:0,cost:0,cut:1,speed:0,faster:0};
  for(const item of relics)for(const [k,v] of Object.entries(item.m)){
    if(['hp','atk','def','cut'].includes(k))m[k]*=1-v/100;
    else if(['elite','strong','phys','arts','true'].includes(k))m[k]*=1+v/100;
    else if(k==='speed')m.speed+=Math.floor(ore/5)*v;
    else m[k]+=v;
  }
  return m;
}
function advise(s,card,state,db,log){
  const d=clamp(state.d,0,18),hard=!!(state.hard&&s.hasEmergency), mode=hard?s.emergency:s;
  const depth=state.depth||parseInt(s.floor,10)||0;
  const g=Math.pow(1+GROWTH[d]/100,depth);
  const relics=db.relics.filter(x=>state.relics.includes(x.name));
  const m=mods(relics,clamp(state.ore,0,999));
  const mult=key=>hard?(mode[key+'Pct']??100)/100:1;
  const units=s.enemies.slice();
  if(['思维矫正','紧急授课'].includes(s.name)&&!units.some(e=>e.name.includes('放逐的黑棺')))
    units.push({name:'“放逐的黑棺”',rank:'普通',hp:8000,attack:0,defense:500,resistance:50,lifeCost:0,optional:true,variant:'shared'});
  const levelMod=s.name==='不容拒绝'?1.2:1;
  const enemies=units.filter(e=>e.variant!==(hard?'normal':'emergency')).map(e=>{
    const elite=['领袖','精英'].includes(e.rank);
    const layerMod=['诗画卷轴','红木瑞印','红木镇纸','黄铜镜','铁矛头','铁灯盘'].includes(e.name)?1:g;
    const pair=s.name+' / '+e.name;
    const attackMod=hard&&['争议频发 / 爆破攻坚手组长','遮天蔽日 / 枯朽之种'].includes(pair)?1.5:1;
    const hpMod=!hard?1:pair==='“外道” / 竞赛级沙滩车'?1.5:['安全检查 / 萨卡兹迷宫归乡者','信号灯 / 鸭爵'].includes(pair)?1.3:pair==='幽灵城 / “汲营枯枝”'?2:1;
    const defMod=!hard?1:pair==='“外道” / 竞赛级沙滩车'?1.5:pair==='信号灯 / 鸭爵'?1.4:1;
    const flatDef=hard&&pair==='谋求共识 / 魂灵涡流'?400:0;
    const special=(d>=14 && ['朝谒','魂灵朝谒'].includes(s.name) && e.name==='特雷西斯，黑冠尊主')?1.5:(d>=15&&e.name.includes('放逐的黑棺'))?2:1;
    return {...e,
      health:e.hp==null?null:Math.round(e.hp*layerMod*levelMod*hpMod*(d===0?0.8:1)*mult('hp')*m.hp*special*(elite?m.elite*m.strong*(d>=4?1.2:1):1)),
      power:e.attack==null?null:Math.round(e.attack*layerMod*levelMod*attackMod*mult('attack')*m.atk*(elite?m.strong*(d>=7?1.1:1):1)),
      armor:e.defense==null?null:Math.round((e.defense+flatDef)*defMod*levelMod*mult('defense')*m.def*(elite?m.strong:1)),
      mitigation:(d>=10&&elite ? .9 : 1)*m.cut*(pair==='不容拒绝 / 特雷西斯，黑冠尊主'?0.5:1),
      minor:e.optional||e.lifeCost===0
    };
  });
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
  const cap=mode.deployLimit==null?null:Math.max(0,mode.deployLimit+m.cap-(d>=10?1:0));
  const dp=mode.initialDP==null?null:Math.min(s.name==='年代断层'?30:Infinity,mode.initialDP+m.dp);
  const cost=state.cost>0?+state.cost+m.cost:0;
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
  if(d>=14&&parseInt(mode.thorns,10)>0)alerts.push('N14 起，印痕内敌人受物法伤害减半。先拆刺或把输出区移出印痕。');
  if(d>=10&&core.some(e=>e.rank!=='普通'))alerts.push('精英和领袖受物法伤害降低 10%。把主力技能留给它们。');
  if(heavy)alerts.push('高防目标 · '+heavy.name+'，优先考虑法伤、真伤或破甲。');
  if(m.faster)alerts.push('滚动先祖加快敌方进攻，提前安排拦截与爆发。');
  if(state.relics.includes('阿纳萨羯磨')&&s.karmaPrts)alerts.unshift('阿纳萨羯磨改变本关分支。请打开变体资料，面板只按原关估算。');
  if(['卫士不语功','奉献'].includes(s.name))alerts.unshift('指挥终端启动后可增加部署位。守住终端，别把潜在增量当起手位。');
  if(['紧急授课','思维矫正'].includes(s.name))alerts.unshift('再部署时间减半。'+(d>=15?'黑棺血量翻倍，可在下方其他单位中估算击破时间。':'留好第二轮回转。'));
  if(s.name==='年代断层')alerts.unshift('起手费用上限 30。处理街头应急储备后再安排高费干员。');
  if(!depth)alerts.push('这个节点的层数不固定。选择实际层数后才会叠加逐层增幅。');
  const rows=log.filter(x=>x.name===s.name&&x.d===d&&x.hard===hard&&x.depth===depth);
  return {s,card,level,label,blockers,tags,roles,requiredBlock:shield?.minBlock||0,missing,confirmed,unknown,alerts,cap,dp,cost,gap,mode,hard,d,depth,g,m,enemies,priority,history:history(rows),relics};
}
function trial(e,a,o){
  const physical=o.kind==='phys',arts=o.kind==='arts',raw=o.kind==='true';
  if(!e||!e.health||(!raw&&((physical&&e.armor==null)||(arts&&e.resistance==null))))return null;
  const atk=clamp(o.atk,1,1000000),interval=clamp(o.interval,.01,120),count=clamp(o.count,1,100);
  const pre=raw?atk:physical?Math.max(.05*atk,atk-e.armor):atk*Math.max(.05,1-e.resistance/100);
  const unit=pre*(raw?1:e.mitigation*(o.brand&&a.d>=14 ? .5 : 1))*a.m[o.kind];
  const rate=interval/(1+a.m.speed/100),cycles=Math.ceil(e.health/(unit*count));
  return {hit:Math.round(unit),cycles,sec:(cycles-1)*rate,dps:unit*count/rate};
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

const api={pressure,ROLES,GUIDE,GROWTH,modLabel,clamp,normalize,detect,history,mods,advise,trial};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.Engine=api;
})(globalThis);
