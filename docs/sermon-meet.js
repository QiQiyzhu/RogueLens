(function(root){
'use strict';
// A real-time transition from the first dog to the first boat. Stay on
// this board until the 75% trigger or the next summon, whichever is first.
const node=typeof module==='object'&&module.exports;
const U=node?require('./sermon'):root.LensSermon;
const E=node?require('./sermon-early'):root.LensSermonEarly;
const A=node?require('./sermon-bind'):root.LensSermonBind;
const B=node?require('./sermon-block'):root.LensSermonBlock;
const R=node?require('./sermon-shades'):root.LensSermonShades;
const F=node?require('./ferry'):root.LensFerry;
const {D,fr,FPS}=F;
const sec=t=>t/FPS;
const eps=1e-7;
function desk(input){
  const {ctx,z}=input;
  const opts={...input.opts,first:D.phases[1].interval};
  const k=U.gates(ctx,z.plan,opts);
  const call={...z,k,need:U.limits(ctx,k)};
  const model=E.desk({ctx,z:call,opts});
  // The precomputed fire file is only used to plan a normal battle.
  // W.trial recomputes fire healing every frame from the current deployment.
  return {...model,end:k.first,engage:encounter};
}
function duel(model,cfg){
  const {ctx,z}=model.set;
  const {enemy}=ctx,{k}=z;
  const pattern=B.scenarios[cfg.pattern]||B.scenarios[1];
  const cost=enemy.minBlock??1;
  const info={hits:[],catches:[],pattern:pattern.key,power:enemy.power,
    count:0,first:null,stopped:0,cancelled:0,flashes:0};
  let rush=[],swing=k.open,special=k.open+fr(D.flurry.first),host=null;
  function free(t,b){
    if(!b.bound)return;
    host.end=t;
    info.cancelled+=rush.length;
    rush.length=0;
    b.bound=null;
  }
  const able=p=>!!p&&p.up&&!p.dead&&!p.withdrew;
  function carry(t,b,used,capacity){
    const p=b.bound;
    if(!p)return;
    if(!b.pos||!able(p)||capacity(p)<cost){free(t,b);return;}
    used.set(p,cost);
  }
  function catchBoss(t,b,active,used,capacity){
    if(!b.pos||b.bound||!(cost>0))return;
    for(const p of active){
      if(capacity(p)-(used.get(p)||0)<cost)continue;
      const {key,pos}=p.m;
      if((b.pos.x-pos[0])**2+(b.pos.y-pos[1])**2>.7071**2+eps)continue;
      used.set(p,(used.get(p)||0)+cost);
      b.bound=p;
      host={t,key,name:p.u.name,from:b.pos.key,x:b.pos.x,y:b.pos.y,end:null};
      info.catches.push(host);
      info.first??=t;
      break;
    }
  }
  function fight(t,b,all,direct,ward,reflect){
    const p=b.bound;
    if(!p)return;
    if(!able(p)){free(t,b);return;}
    if(!rush.length&&t>=Math.min(swing,special)){
      const start=t+pattern.wind;
      const fast=t>=special;
      if(fast)special=t+fr(D.flurry.cooldown);
      rush=(fast?pattern.offsets:[0]).map((offset,i)=>({t:start+offset,aim:t,n:fast?i+1:0}));
      swing=Math.max(t+fr(enemy.interval),rush.at(-1).t+1);
    }
    if(rush[0]?.t===t){
      const shot=rush.shift();
      const source=shot.n?'惩五戒 '+shot.n:'奎隆普攻';
      const hit=ward.single(t,p,direct,enemy.power,false,source);
      const event={...shot,...hit,source,name:p.u.name,key:p.m.key,from:b.pos.key,raw:enemy.power};
      reflect(b,p,event);
      // Even the blow which kills the blocker triggers the live fires.
      event.flashes=ward.anger(t,all,direct);
      info.flashes+=event.flashes;info.count++;
      if(cfg.trace)info.hits.push(event);
      if(!able(p)){free(t,b);return;}
    }
    info.stopped++;
  }
  return {info,carry,catch:catchBoss,fight};
}
function encounter(model,build,settings){
  settings.last=0;
  settings.duel=duel(model,settings);
  settings.spirits=R.setup(model,build.moves.find(m=>m.name==='维什戴尔'),settings);
  const path=A.route(model.set,build,{...settings,frames:settings.trace,offset:0,bindSeed:((settings.bindSeed??817)^0x7a3f4d31)>>>0});
  return {path,duel:settings.duel.info};
}

function point(model,p,t){
  const {ctx,z}=model.set;
  if(t<z.k.open)return {pos:U.position(ctx,z.k,t),kind:'入定',age:0};
  const sample=A.point(p,t);
  const spot=U.walk(ctx,sample.age);
  return {...sample,pos:spot&&!spot.hidden?spot.pos:null};
}
function progress(p,t){
  if(!p?.ok||!p.path)return null;
  const v=p.r.rows[0];
  let lo=0,hi=p.r.strikes.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(p.r.strikes[mid].t<=t)lo=mid+1;
    else hi=mid;
  }
  while(lo>0&&p.r.strikes[lo-1].credit<=eps)lo--;
  const hit=p.r.strikes[lo-1],paid=hit?.total||0;
  return {paid,need:v.target-paid,share:paid/v.target,hit};
}
// A conditional warning only. Further selections, retreats and damage
// after this first trigger are intentionally outside the encounter.
function boarding(model,p){
  if(!p?.ok||p.r.rows[0].met==null)return null;
  const {ctx,z}=model.set;
  const lane=ctx.boats[0],gate=p.r.rows[0].met+1;
  const live=new Map(p.build.rows.filter(q=>q.at<gate&&!p.deaths.some(r=>r.name===q.name))
    .map(q=>[q.key,q.name]));
  const sites=lane.sites.filter(s=>live.has(s.key));
  const boat=F.sail(lane,sites.map(s=>s.name),{stacks:z.plan.cfg.stacks,shadow:z.plan.cfg.shadow[0]||[]});
  const spawn=gate+lane.spawn;
  const rows=boat.sites.filter(q=>live.has(q.key)).map(q=>({
    key:q.key,name:live.get(q.key),label:q.name,selected:q.selected,
    t:spawn+q.contact,depart:q.selected?spawn+q.leave:null}));
  return {gate,spawn,finish:gate+boat.finish,rows,count:boat.count};
}
function summary(p){
  const base=E.metric(p);
  if(!p?.ok)return base;
  const a=p.r.rows[0],boss=a.met!=null,leak=p.path.leak;
  const ok=base.ok&&boss&&leak==null;
  return {...base,ok,met:a.met,paid:a.paid,gap:a.left,share:a.share,
    lapse:leak,until:p.e.until,clear:ok&&p.left===0,
    cups:p.r.shield.group.filter(q=>q.slot.at<=p.e.until&&q.death!=null).length,
    stop:p.duel.stopped};
}
function check(model,plan,options,seed){
  const batch=E.draw(model,seed,options);
  const p=E.simulate(model,plan,{...batch,trace:false});
  return {seed,...summary(p)};
}
function report(data,progress=()=>{}){
  const {plan,options,seeds}=data;
  const model=desk(data),rows=[];
  for(const seed of seeds){
    rows.push(check(model,plan,options,seed));
    if(rows.length%4===0)progress({at:rows.length,total:seeds.length});
  }
  return {rows};
}


const skill=name=>name==='煌'||name==='伊内丝'?2:E.skill(name);
function plans(){
  const row=(name,label,at=0,press=0,again=0)=>({name,label,at,press,again});
  const y=row('伊桑','F6→',49,65),l=row('逻各斯','D9↓',86);
  const m=row('玛恩纳','F8↑',0,32),n=row('夜莺','D7↓',29,47),x=row('能天使','E8←',17);
  return [
    {name:'沿用开局',rows:E.plans()[0].rows},
    {name:'五人留一位',rows:[m,x,n,y,l]},
    {name:'右路重炮',rows:[row('玛恩纳','F8↑',0,32.5),row('能天使','E8←',14),
      row('夜莺','D7↓',0,43),row('伊桑','F6→',0,63),row('维什戴尔','D9↓',0,112.5),row('煌','C8←')]},
    {name:'双狙接力',rows:[row('玛恩纳','F8←',5,21),row('逻各斯','D9←',13,46),
      row('夜莺','D7↓',0,46),row('伊桑','F6→',0,69),row('蕾缪安','E8↑',0,104),
      row('维什戴尔','E6↑',76,106.5)]},
    {name:'六件试守',rows:[row('玛恩纳','F8↑',0,18,93),row('夜莺','E8←',0,47),row('逻各斯','D7↓',37,35),
      row('伊桑','F9←',0,72),row('维什戴尔','D9↓',85,108)]}
  ];
}
function select(model,i){
  const base=plans()[i]||plans()[0];
  const missing=[];
  const rows=base.rows.filter(r=>{
    const c=model.cards.get(r.name);
    if(c?.u.c.skill===skill(r.name)&&c.places.has(r.label))return true;
    missing.push(r.name);return false;
  });
  return {name:base.name,rows,missing};
}
function snapshot(p,t){
  const ground=p.e.group.filter(q=>q.slot.at<=t);
  const down=ground.filter(q=>q.death!=null&&q.death<=t);
  const leaks=ground.filter(q=>q.arrival!=null&&q.arrival<=t);
  const active=ground.filter(q=>!down.includes(q)&&!leaks.includes(q));
  const hurt=p.deaths.filter(x=>x.t<=t);
  return {t,ground:ground.length,down:down.length,lost:leaks.length,active,hurt:hurt.length};
}

const api={desk,duel,encounter,point,progress,boarding,summary,check,report,plans,select,skill,snapshot};
if(node)module.exports=api;
else root.LensSermonMeet=api;
})(globalThis);
