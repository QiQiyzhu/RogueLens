(function(root){
'use strict';
const clamp=(v,lo,hi)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):lo;
const round=v=>Math.round(v*1000)/1000;
const names={block:'阻挡',atkPct:'攻击',defPct:'防御',hpPct:'生命',redeployPct:'再部署',dp:'部署费',def:'防御',res:'法抗',speed:'攻速',regen:'每秒生命',regenPct:'每秒生命',healPct:'治疗倍率',initial:'初始技力',spRatio:'技力消耗',charge:'自然回技 / 秒',chargePct:'自然回技',spHit:'每次攻击回技',spHurt:'每次受击回技',pulse:'攻回与受回被动补技',haste:'限时攻速',pen:'忽略防御',
  startAtkPct:'开技首秒攻击',firstSP:'首次技能结束 0.1 秒后技力'};
const sign=x=>(x>0?'+':'')+round(x);
// Current objective life and maximum life are different counters. The
// shield condition is sampled at battle start and is independent of both.
function life(values){
  const amount=x=>Number.isInteger(x)&&x>=1&&x<=999?x:null;
  const current=amount(values?.current),max=amount(values?.max);
  const shield=['yes','no'].includes(values?.shield)?values.shield:'';
  return {current,max,shield};
}
function stateOfLife(raw){
  const v=life(raw),{current,max,shield}=v;
  const error=current!=null&&max!=null&&current>max;
  const one=error||current==null?null:current===1;
  const full=error||current==null||max==null?null:current===max;
  return {error,one,full,shield:shield?shield==='yes':null};
}
const gates={one:'目标生命为 1',full:'目标生命到达上限',shield:'开战有护盾'};
function condition(raw,db,bag){
  const check=stateOfLife(raw);
  const active=[],unknown=[],off=[],sections=new Set();
  for(const n of new Set(bag)){
    const rules=db[n]||[];
    const rule=rules.find(x=>x.when);
    if(!rule)continue;
    const mark=check[rule.when];
    const count=rule.members?.filter(x=>bag.includes(x)).length;
    const name=n+(count>=3?'（三件套）':'');
    sections.add(rule.when);
    if(mark==null)unknown.push(name);
    else (mark?active:off).push(name);
  }
  return {active,unknown,off,needs:[...sections],error:check.error};
}
function label(rule){
  const parts=[];
  if(rule.when)parts.push(gates[rule.when]);
  if(rule.everySP)parts.push('每 '+rule.everySP+' 秒额外回复 1 技力');
  if(rule.everyHP)parts.push('每 '+rule.everyHP+' 秒回复 '+round(rule.hpTick*100)+'% 生命');
  if(rule.jobs)parts.push(rule.jobs);
  if(rule.branches)parts.push('收割者 / 武者 / 斗士');
  if(rule.tile)parts.push(rule.tile);
  if(rule.endTile)parts.push('仅蓝门周围八格');
  if(rule.episode)parts.push('仅诡谲断章');
  if(rule.event)parts.push(rule.event);
  if(rule.inspiration)parts.push(rule.inspiration==='yes'?'用过灵感':'未用灵感');
  if(rule.stack)parts.push(({team:'编队内每名对应职业',jobs:'编队内每种不同职业',gold:'每 5 锭',thought:'每缕思绪',mysteries:'每件断章限定藏品',count:'每层'})[rule.stack]);
  if(rule.duration)parts.push('落地 '+rule.duration+' 秒内');
  for(const [k,z] of Object.entries(rule)){
    if(!names[k])continue;
    const pct=k.endsWith('Pct')||k==='pen'||k==='spRatio';
    const val=k==='spRatio'?z-1:z;
    parts.push(k==='pulse'?'攻回 / 受回每 '+z+' 秒补 1 技力':names[k]+(pct?sign(100*val)+'%':sign(val)));
  }
  if(rule.suit)parts.push('含本件共三件时改为 +'+round(100*rule.boost)+'%');
  return parts.join(' ');
}

function growth(source){
  const config={};
  for(const k of ['atk','def','hp'])config[k]=Math.trunc(clamp(source?.[k],0,30));
  return config;
}
function squadMode(cfg,d,cluster){
  // +20% requires the enhanced spearhead squad at N9+. The +15% rule
  // may also occur as one of the combined squad effects.
  const chosen=cfg?.band;
  if(chosen==='spear20')return d>=9&&!cluster?chosen:cluster?'':'spear15';
  return ['spear15','escort'].includes(chosen)?chosen:'';
}
function persistent(field,db){
  return config({growth:growth(field?.growth)},db);
}
function extras(cfg,d,cluster){
  const g=growth(cfg.growth);
  const band=squadMode(cfg,d,cluster);
  const buff=band==='spear20'?20:band==='spear15'?15:0;
  const stats={},used=[],ignored=[];
  for(const k of ['atk','def','hp']){
    const percent=g[k]+(k==='def'?0:buff);
    if(percent)stats[k+'Pct']=percent/100;
  }
  if(g.atk||g.def||g.hp)used.push('历史重构 攻 +'+g.atk+'% 防 +'+g.def+'% 生命 +'+g.hp+'%');
  if(buff)used.push('分队 攻击和生命 +'+buff+'%');
  if(band==='escort'){
    if(cfg.inspiration==='yes'){
      stats.redeploy=-12;used.push('魂灵护送 II 再部署 −12 秒');
    }else ignored.push('魂灵护送 II · '+(cfg.inspiration==='no'?'未使用灵感':'待确认灵感'));
  }
  return {used,ignored,stats};
}

function config(cfg,db){
  const counts={};
  for(const name of Object.keys(db)){
    const rule=db[name].find(x=>x.stack==='count');
    if(rule&&Number.isFinite(cfg?.counts?.[name]))counts[name]=Math.trunc(clamp(cfg.counts[name],0,rule.max));
  }
  return {counts,life:life(cfg?.life),growth:growth(cfg?.growth),band:['spear15','spear20','escort'].includes(cfg?.band)?cfg.band:'',episode:cfg?.episode===true,inspiration:['yes','no'].includes(cfg?.inspiration)?cfg.inspiration:'',
    thought:Math.trunc(clamp(cfg?.thought,0,99))};
}
// A new node can change inspiration and chapter effects. Do not apply a
// condition silently after its last dependent collectible leaves the run.
function battle(cfg,db,relics,changed=false){
  const settings=config(cfg,db),rules=relics.flatMap(n=>db[n]||[]);
  if(changed||!rules.some(r=>r.when==='one'||r.when==='full')){
    settings.life.current=null;settings.life.max=null;
  }
  if(changed||!rules.some(r=>r.when==='shield'))settings.life.shield='';
  if(changed||!relics.some(n=>n.endsWith('之谜')))settings.episode=false;
  if(changed||settings.band!=='escort'&&!rules.some(r=>r.inspiration))settings.inspiration='';
  if(!rules.some(r=>r.stack==='thought'))settings.thought=0;
  for(const key of Object.keys(settings.counts)){
    if(!relics.includes(key))delete settings.counts[key];
  }
  return settings;
}
function roster(M,book,db,state,a){
  const {squad,details}=M.clean(book,state.squad,state.details);
  const list=squad.map(n=>M.profile(book,n,details[n]));
  const cfg=config(state.field,db);
  return list.map(u=>effective(M,db,u,list,cfg,state,a));
}
function effective(M,db,u,list,cfg,state,a){
  const v={...u.v},s=u.skill?{...u.skill}:null;
  const {used,ignored,stats:m}=extras(cfg,state.d,state.cluster);
  const protocols=[],check=stateOfLife(cfg.life),distinct=new Set(list.map(p=>p.op.job)).size;
  const countMystery=state.relics.filter(r=>r.endsWith('之谜')).length;
  const sameJob=jobs=>list.filter(p=>jobs.includes(p.op.job)).length;
  for(const name of new Set(state.relics)){
    for(const rule of db[name]||[]){
      if(rule.jobs&&!rule.jobs.includes(u.op.job))continue;
      if(rule.branches&&!rule.branches.includes(u.op.branch))continue;
      if(rule.tile&&(rule.tile==='高台')!==u.op.high)continue;
      if(rule.event&&rule.event!==a.s.category)continue;
      if(rule.episode&&!cfg.episode){ignored.push(name+' · 仅诡谲断章');continue;}
      if(rule.inspiration&&rule.inspiration!==cfg.inspiration){
        if(!cfg.inspiration)ignored.push(name+' · 待确认灵感');
        continue;
      }
      if(rule.when&&check[rule.when]!==true){
        const reason=check[rule.when]==null?'待核对':'不满足';
        ignored.push(name+' · '+reason+gates[rule.when]);
        continue;
      }
      if((rule.firstSP||rule.startAtkPct)&&(!s||s.type==='passive'))continue;
      if(rule.endTile){
        m.endTile={name,hpPct:rule.hpPct,block:rule.block};
        continue;
      }
      if(rule.charge&&s?.source!=='time'||rule.pulse&&!['hit','hurt'].includes(s?.source))continue;
      const stack=rule.stack?({gold:Math.floor(clamp(state.ore,0,999)/5),team:rule.jobs?sameJob(rule.jobs):0,jobs:distinct,
        count:cfg.counts[name]||0,thought:cfg.thought,mysteries:countMystery})[rule.stack]:1;
      if(!stack){ignored.push(name+' · 层数为 0');continue;}
      if(rule.stack==='team'||rule.stack==='jobs')protocols.push({name,rule,count:stack});
      const trio=rule.suit&&rule.members.filter(n=>state.relics.includes(n)).length>=3;
      used.push(name+(trio?' · 三件套':rule.stack==='jobs'?' · '+distinct+' 职业':stack>1?' ×'+stack:''));
      if(rule.everySP)m.everySP=rule.everySP;
      if(rule.everyHP){m.everyHP=rule.everyHP;m.hpTick=rule.hpTick;}
      for(const [k,raw] of Object.entries(rule)){
        if(!names[k])continue;
        const z=trio?rule.boost:raw;
        if(k==='spRatio')m[k]=(m[k]??1)*z;
        else if(k==='pulse')m.pulses=[...(m.pulses||[]),z];
        else m[k]=(m[k]||0)+z*stack;
      }
    }
  }
  const collapse=state.d>=18&&state.confusion;
  if(collapse)used.push('N18 混乱 · 攻击和自然回技 −20%');
  if(a.fx.age==='繁荣'){
    const amp=[.2,.3,.5][a.d<6?0:a.d<12?1:2];
    m.hpPct=(m.hpPct||0)+amp;used.push('繁荣年代');
  }
  for(const k of ['hp','atk','def','redeploy']){
    const factor=1+(m[k+'Pct']||0);
    v[k]=Math.max(k==='hp'?1:0,Math.round(((v[k]+(m[k]||0))*factor)*(collapse&&k==='atk'?.8:1)));
  }
  v.res=clamp(v.res+(m.res||0),0,100);
  v.speed=clamp(v.speed+(m.speed||0),10,600);
  v.dp=Math.max(0,v.dp+(m.dp||0)+a.fx.cost);
  if(a.fx.cost)used.push('局内费用 +'+a.fx.cost);
  if(s&&s.type!=='passive'){
    s.initial=Math.max(0,s.initial+(m.initial||0));
    s.sp=Math.max(1,Math.round(s.sp*(m.spRatio||1)));
    s.need=Math.max(0,s.sp-s.initial);
    if(m.firstSP)s.firstSP=m.firstSP;
    if(s.source==='time'&&s.rate>0){
      s.rate=round((s.rate+(m.charge||0))*(1+(m.chargePct||0))*(collapse?.8:1));
      s.delay=M.recharge(s.need,s.rate,m.everySP);
      if(m.everySP)s.everySP=m.everySP;
    }else s.delay=s.need?null:0;
  }
  const freeze=cfg.episode&&!u.op.high&&state.relics.includes('结晶之谜')?15:0;
  const fraction=a.fx.age==='苦难'?[.75,.5,.3][a.d<6?0:a.d<12?1:2]:1;
  const start=Math.max(1,Math.round(v.hp*fraction));
  if(m.endTile){
    const hp=Math.max(1,Math.round((u.v.hp+(m.hp||0))*(1+((m.hpPct||0)+m.endTile.hpPct))));
    Object.assign(m.endTile,{hp,start:Math.max(1,Math.round(hp*fraction))});
  }
  const max=a.s.name==='年代断层'?30:99;
  const dpRate=cfg.episode&&state.relics.includes('惧傲之谜')?.5:1;
  const entry=v.dp>max||a.dp==null?null:Math.max(0,(v.dp-a.dp)/dpRate);
  const ready=entry==null||s?.delay==null?null:entry+Math.max(freeze,s.delay);
  return {...u,v,skill:s,interval:v.seconds*100/v.speed,baseValues:u.v,field:m,protocols,collapse,entry,ready,dpRate,freeze,start,
    used:[...new Set(used)],ignored:[...new Set(ignored)],capCost:max,trait:M.trait(u)};
}
const api={life,stateOfLife,condition,config,battle,label,roster,effective,growth,persistent,squadMode,extras};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensField=api;
})(globalThis);
