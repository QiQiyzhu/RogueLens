(function(root){
'use strict';
// Resolve the first board's fire, allied hits, and Sanctuary in battle frames.
const node=typeof module==='object'&&module.exports;
const S=node?require('./schedule'):root.LensSchedule;
const T=node?require('./transit'):root.LensTransit;
const P=node?require('./planner'):root.LensPlanner;
const U=node?require('./sermon'):root.LensSermon;
const L=node?require('./lotus'):root.LensLotus;
const C=node?require('./combat'):root.LensCombat;
const {D,fr,FPS}=node?require('./ferry'):root.LensFerry;

const eps=1e-8;
const sec=t=>t/FPS;
const pos=p=>p.anchor||p.m?.pos||T.cell(p.key);
const key=p=>p.onTile??p.m?.key??p.key;
const high=p=>p.maxLife??p.u.v.hp;
const usable=p=>p.up&&!p.dead&&!p.withdrew;
const forbidden=new Set(['juggernaut','reaper','musha','geek','revenant']);
const valid=n=>Number.isFinite(n)&&n>=0;
const order=(a,b)=>a.hp/high(a)-b.hp/high(b)||b.at-a.at;
function sanctuary(set,opts={}){
  const {road,z,ctx}=set;
  const med=road.file.medic;
  if(!med||med.u.name!=='夜莺')return null;
  const {u}=med,{one,ability,gear}=L.talents(u),s=u.skill;
  const aura=one.magic_resistance||0;
  const ready=u.c.skill===3&&s?.delay!=null&&ability.magic_resistance?
    road.file.start+Math.max(10,fr(s.delay)):Infinity;
  const risk=set.guard?.first??z.k.trips[0].stop;
  const desired=opts.prayer===false?Infinity:valid(opts.prayer)?Math.round(opts.prayer):risk-fr(7);
  const at=Math.max(ready,desired);
  const end=at+fr(s?.duration||0);
  const wide=P.keys(ctx.board,u.active,med.pos,med.dir);
  return {aura,ready,at,end,ability,wide,scale:one.heal_scale||1,
    targets:gear['attack@max_target']||3,more:gear['skill@max_target']||3};
}
function eventList(k,guard,options){
  const impact=k.checks.slice();
  if(guard)impact.push(...guard.strikes);
  else{
    const every=fr(options.every||0);
    if(every>0)for(const {a,b} of k.portions){
      for(let t=a+every;t<b;t+=every)impact.push(t);
    }
  }
  const map=new Map();
  for(const t of impact)map.set(t,(map.get(t)||0)+1);
  return map;
}

function wards(set,opts,trace){
  const {ctx,z,road}=set,{k}=z;
  const def=D.fire,med=road.file.medic,prayer=sanctuary(set,opts);
  const actions=eventList(k,set.guard,opts);
  const hearth=k.flames.filter(q=>q.i!==2);
  const extra=[],harm=[],debuffs=[],cures=[],switches=[];
  const patients=hearth.map((q,id)=>({...q,id,hp:1,heals:0,healed:0,hits:0,up:false,
    anchor:q.pos,onTile:q.key,isFire:true,fraction:Math.max(0,Math.min(1,opts.uptime??1)),
    u:{op:{branch:'trap'},v:{hp:def.hp,atk:0,res:def.res}},born:q.t,at:q.t,
    saved:false,splash:false,expiry:q.t+fr(def.time),stop:q.until}));
  let caregiver,wide=false,shape=null,next=road.file.start,ptr=0,previous=0;
  let boostAt=Infinity,boostEnd=Infinity,heals=0,cleared=0,expired=0,peak=0;
  const log=[];
  const rng=opts.dodgeSeed==null?null:random(opts.dodgeSeed);
  function random(seed){
    let s=seed>>>0;
    return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
  }
  function clear(t,afterDirect=false){
    for(let i=extra.length-1;i>=0;i--){
      const q=extra[i];
      if(q.hp<def.hp-eps)continue;
      q.stop=t;q.saved=true;q.up=false;q.afterDirect=afterDirect;
      extra.splice(i,1);cleared++;
    }
  }
  function visible(p){
    return !!caregiver&&usable(caregiver)&&!!shape?.has(key(p));
  }
  function medicine(p){
    if(!prayer||!visible(p))return p.u.v.res;
    return (p.u.v.res+prayer.aura)*(wide?1+prayer.ability.magic_resistance:1);
  }
  function power(p,t){
    if(p===caregiver)return p.u.v.atk*(1+(wide?prayer.ability.atk:0)+(p.weaken||0))+
      (wide?C.castBonus(p.u,sec(t),sec(boostAt)):0);
    if(!p.m)return p.u.v.atk;
    if(p.kind==='liberator'&&!p.using){
      const stacks=(p.casts.length?0:p.kit.gear.init_atk||0)+Math.floor(sec(t)-p.placed+eps)*.05;
      return p.u.v.atk*(1+Math.min(2,Math.max(0,stacks))+(p.weaken||0));
    }
    return L.strength(p,t,{fps:FPS})+p.u.v.atk*(p.weaken||0);
  }
  function expire(q,all,t){
    q.up=false;q.splash=true;
    expired++;
    const group=all.filter(p=>usable(p)&&!p.shade&&!(p.weakenUntil>t));
    group.sort((a,b)=>power(b,t)-power(a,t)||b.at-a.at);
    const p=group[0];
    if(p&&!opts.noDebuff){
      const before=power(p,t);
      p.weakenUntil=t+fr(def.duration);
      p.weaken=def.debuff;
      debuffs.push({at:t,source:q.id,name:p.u.name,end:p.weakenUntil,before,after:power(p,t)});
    }
  }
  function burst(t,source,kind,power,all,direct){
    const inside=point=>U.touches(source,point);
    const amount=res=>Math.ceil(power*Math.max(.05,1-res/100)-eps);
    for(const p of extra)if(inside(p.pos)){
      p.hits++;
      p.hp=Math.max(1,p.hp-amount(medicine(p)));
    }
    // Simultaneous targets share the aura at the start of this hit.
    const hits=[];
    for(const p of all)if(usable(p)&&inside(pos(p))&&!p.m?.guard){
      const res=medicine(p);
      const dodge=wide&&visible(p)?prayer.ability.prob:0;
      const avoid=dodge&&rng&&rng()<dodge;
      const damage=avoid?0:amount(res);
      hits.push({p,res,dodge,damage});
    }
    for(const {p,res,dodge,damage} of hits){
      applyHit(p,t,direct,damage,kind);
      harm.push({t,source:source.id,kind,name:p.u.name,damage,res,dodge,
        hp:Math.max(0,p.hp),died:p.dead});
    }
    direct?.shock(t,power,inside,kind);
    direct?.stop(t);
  }
  function healAll(t,all){
    if(!caregiver||!usable(caregiver)||t<next||!med.amount)return;
    const team=all.filter(p=>usable(p)&&!forbidden.has(p.u.op.branch)&&!p.m?.guard);
    const pool=extra.concat(team);
    const candidates=pool.filter(q=>q.hp<high(q)-eps&&visible(q)).sort(order);
    if(!candidates.length)return;
    const count=prayer?(wide?prayer.more:prayer.targets):med.count;
    let amount=med.amount*power(caregiver,t)/med.u.v.atk;
    const take=q=>{
      const value=Math.min(high(q)-q.hp,amount*(prayer?.scale||1));
      q.hp+=value;
      q.healed=(q.healed||0)+value;q.heals=(q.heals||0)+1;
      if(trace)cures.push({t,amount:value,who:q.isFire?S.coord(q.pos):q.u.name,source:q.isFire?q.id:null,
        hp:q.hp,wide});
    };
    if(med.links){
      const used=new Set();
      let p=candidates[0];
      while(p&&used.size<med.links){
        take(p);used.add(p);
        const old=pos(p);
        amount*=med.decay;
        p=pool.filter(q=>!used.has(q)&&pos(q).every((x,i)=>Math.abs(x-old[i])<=1)).sort(order)[0];
      }
    }else for(const p of candidates.slice(0,count))take(p);
    next=t+med.period;
    heals++;clear(t);
  }
  // Every landed strike of a live boss may set off the same fires as a
  // precomputed event. Use the fires still present on this frame.
  function anger(t,all,direct,count=1){
    const sources=extra.filter(q=>q.t+fr(def.shield)<=t);
    if(sources.length)log.push({t,sources:sources.map(q=>q.id),times:count});
    for(let i=0;i<count;i++)for(const a of sources)burst(t,a,'怒目',ctx.enemy.power,all,direct);
    return sources.length;
  }
  function tick(t,all,direct,foe){
    if(t===0&&med)caregiver=all.find(p=>!p.m&&p.u.name===med.u.name);
    if(prayer&&t===prayer.at&&caregiver&&usable(caregiver)){
      boostAt=t;boostEnd=prayer.end;
    }
    wide=t>=boostAt&&t<boostEnd;
    shape=wide?prayer.wide:med?.shape;
    for(const p of all)if(p.weakenUntil===t)p.weaken=0;
    while(ptr<patients.length&&patients[ptr].t<=t){
      const a=patients[ptr++];
      if(!opts.clean){a.up=true;extra.push(a);}
    }
    const ending=[];
    for(let j=extra.length-1;j>=0;j--){
      const a=extra[j];
      if(a.expiry!==t)continue;
      ending.push(a);extra.splice(j,1);expire(a,all,t);
    }
    for(const a of ending)burst(t,a,'熄灭',def.expiry,all,direct);
    const count=actions.get(t)||0;
    if(count)anger(t,all,direct,count);
    peak=Math.max(peak,extra.length);
    healAll(t,all);
    if(foe.pos){foe.pos.taken=def.resistance**extra.length;foe.pos.layers=extra.length;}
  }
  function update(t,foe){
    if(extra.length)clear(t,true);
    if(foe.pos){
      foe.pos.taken=def.resistance**extra.length;
      foe.pos.layers=extra.length;
    }
    if(previous!==extra.length){
      switches.push({t,n:extra.length});
      previous=extra.length;
    }
  }
  function report(){
    const cast=Number.isFinite(boostAt)?boostAt:null;
    return {patients,harm,log,debuffs,cures,switches,heals,peak,expired,cleared,cast,
      end:cast==null?null:Math.min(boostEnd,fr(caregiver.end??Infinity)),res:prayer?.aura||0,
      death:caregiver?.dead?fr(caregiver.end):null,cause:caregiver?.fallsTo};
  }
  function applyHit(p,t,direct,damage,kind){
    p.hp-=damage;p.lost+=damage;
    if(opts.street&&p.u.name==='煌'&&p.kit?.one?.hp_ratio){
      const a=p.kit.one,life=high(p);
      if(p.surviveTo==null&&p.hp<=a.hp_ratio*life+eps){
        p.surviveTo=t+fr(a['huang_t_1[lock].duration']);
        p.hp=Math.max(1,p.hp)+life*a['huang_t_1[heal].hp_ratio'];
      }
      if(t<p.surviveTo)p.hp=Math.max(p.hp,life*a['huang_t_1[lock].min_hp_ratio']);
    }
    if(p.special)direct.hitThreshold(p,t,kind);
    else if(p.hp<=eps){
      p.dead=true;p.up=false;p.end=sec(t);p.fallsTo=kind;
      if(p.using)p.casts.at(-1).interrupted=true;
    }
  }
  function single(t,p,direct,power,arts,kind){
    const resistance=arts?medicine(p):p.u.v.def*(1+(p.using?p.m?.spec.a?.def||0:0));
    const mitigate=p.ranger?p.kit.one.damage_resistance||0:0;
    const sanctuaryDodge=arts&&wide&&visible(p)?prayer.ability.prob:0;
    const dodge=p.u.op.branch==='stalker'?.5+.5*sanctuaryDodge:sanctuaryDodge;
    const avoid=!!(dodge&&rng&&rng()<dodge);
    const before=p.hp;
    const amount=arts?power*(1-resistance/100):power-resistance;
    const damage=avoid?0:Math.ceil(Math.max(power*.05,amount)*(1-mitigate)-eps);
    applyHit(p,t,direct,damage,kind);
    direct?.stop(t);
    return {damage,resistance,dodge,avoid,before,mitigate,until:p.surviveTo,hp:Math.max(0,p.hp),died:p.dead};
  }
  return {extra,tick,update,single,power,applyHit,report,anger};
}

const api={wards,eventList,sanctuary};
if(node)module.exports=api;
else root.LensSermonField=api;
})(globalThis);
