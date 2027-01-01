(function(root){
'use strict';
// Opening routes before the first summon. These two enemy types make
// ordinary attacks. There is no marked operator to trigger ChargeAttack.
const node=typeof module==='object'&&module.exports;
const {FPS,fr}=node?require('./ferry'):root.LensFerry;
const N=node?require('./sermon-run'):root.LensSermonRun;
const T=node?require('./transit'):root.LensTransit;
const EPS=1e-7;
const mage='1128_spmage_2',dog='1123_spsbr_2';
const opening=r=>r.phase===0&&[mage,dog].includes(r.r.event.unit.id);
const tile=p=>p.m?.key??p.key;
const point=p=>p.m?.pos??T.cell(p.key);
const up=p=>p.up&&!p.dead&&!p.withdrew;
const weight=p=>p.kind==='liberator'?1:p.u.name==='伊桑'?-1:0;
const delay=(n,def,cap)=>Number.isFinite(n)?Math.max(0,Math.min(cap,Math.round(n))):def;
const state=p=>p.dead?'倒下':!p.up?'已离场':'存活';
function target(candidates){
  let best=null;
  for(const p of candidates)if(!best||weight(p)>weight(best)||weight(p)===weight(best)&&p.at>best.at)best=p;
  return best;
}
function block(p){
  if(!p.m||p.u.op.high||p.m.guard||p.kind==='liberator'&&!p.using)return 0;
  return p.form?.block??p.u.block??p.u.v.block??0;
}
function rules(options={}){
  return {wind:delay(options.wind,12,60),flight:delay(options.flight,9,60),
    radius:2.5,threat:options.threat!==false,rest:delay(options.rest,0,60)};
}
const record=(z,i)=>{
  const e=z.r.enemy;
  return {slot:z,code:'g'+z.id,order:i+1,kind:z.r.event.unit.id===mage?'妒':'阿咬',
    initial:e.health,life:e.health,arrival:null,death:null,direct:0,absorbed:0,excess:0,
    count:0,casts:0,landed:0,locked:0,clocks:[],from:z.r.start,route:z.r.segments};
};
function street(field,set,cfg,tools,ward){
  const {course,walk,spot,distance,key,split}=tools;
  const options=rules(cfg.street),duel=cfg.duel;
  const trace=!!cfg.trace,entries=set.z.k.spawns.filter(opening).sort((a,b)=>a.at-b.at||a.id-b.id);
  const group=entries.map(record);
  const data=field.summary.street={group,options,hits:[],spells:[],log:[],cost:0,
    down:0,until:0,casts:0,paid:0,arrivals:0,first:null,firstKO:null,lost:0,
    source:[],touched:0,reflected:0};
  const bolts=cfg.bolts?.length?N.thunder(cfg.bolts,trace,ward.applyHit):null;
  data.bolts=bolts?.records||[];
  const units=[],live=[],queue=[],used=new Map(),parts=new Map();
  let next=0,ethan=null;
  let bindSeed=(cfg.street.bindSeed??cfg.bindSeed??817)>>>0;
  const roll=()=>{bindSeed=(Math.imul(bindSeed,1664525)+1013904223)>>>0;return bindSeed/4294967296;};
  let retaliate,reflecting=false;
  function attach(foe,settle){
    retaliate=settle;
    for(const q of group){
      const z=q.slot;
      const f=foe({r:{...z.r,eta:z.eta/FPS}},z.id+1);
      f.mob=q;
      f.route=course(z.r);f.age=(z.at-z.shift)/FPS;f.next=z.at;f.wait=-1;
      f.ranged=q.kind==='妒';f.bound=null;f.focus=null;
      units.push(f);
    }
  }
  function addClock(f,t,rate){
    if(trace&&rate!==f.speed)f.mob.clocks.push({t:t-1,age:f.age,rate});
    f.speed=rate;
  }
  function move(f,t){
    const q=f.mob,z=q.slot;
    const key0=f.pos?.key;
    f.pos=null;
    if(t>=z.stop||f.life<=EPS)return false;
    if(t>z.at){
      const slow=ethan?.up&&ethan.cover.has(key0)?ethan.kit.gear.move_speed||0:0;
      const rate=f.bound||t<=f.wait||t<=f.holdUntil||t<=f.stun?0:(f.slowUntil>=t?.2:1)*(1+slow);
      addClock(f,t,rate);
      if(rate>0)f.age=walk(f.route,f.age,1/FPS,rate);
      else q.locked++;
    }
    if(f.age>=z.r.eta-EPS){
      f.arrival=t/FPS;q.arrival=t;
      data.arrivals++;data.cost+=z.r.enemy.lifeCost;
      if(!data.first)data.first={t,code:q.code,kind:q.kind};
      return false;
    }
    const loc=spot(z,f.age);
    if(!loc)return true;
    f.left=distance(f.route,f.age,loc[0],loc[1]);
    f.pos={x:loc[0],y:loc[1],key:key(loc),taken:1};f.lastPos=f.pos;
    return true;
  }
  const near=(f,p,r)=>{
    const loc=point(p);
    return (f.pos.x-loc[0])**2+(f.pos.y-loc[1])**2<=r*r+EPS;
  };
  function capture(f,team){
    // Carry existing blocks first. Never consume block on a second unit.
    if(f.bound)return;
    const spot=team.find(p=>(used.get(p)||0)<block(p)&&near(f,p,.70710));
    if(!spot)return;
    f.bound=spot;used.set(spot,(used.get(spot)||0)+1);
    if(trace)data.log.push({t:data.until,code:f.mob.code,name:spot.u.name,key:tile(spot),kind:'阻挡'});
  }
  function aim(f,t,team){
    if(f.focus||t<f.next||t<f.stun||!options.threat)return;
    const p=f.bound||(f.ranged?target(team.filter(p=>!p.camouflage&&near(f,p,options.radius)&&
      !(cfg.street.cloak&&p.u.name==='维什戴尔'))) :null);
    if(!p)return;
    const release=t+options.wind,land=release+(f.ranged?options.flight:0);
    const meta={t,release,land,code:f.mob.code,kind:f.mob.kind,name:p.u.name,key:tile(p),
      from:f.pos.key,origin:[f.pos.x,f.pos.y],power:f.r.enemy.power,arts:f.ranged,state:'蓄力中'};
    data.casts++;f.mob.casts++;
    if(trace)data.spells.push(meta);
    f.wait=release+options.rest;
    f.next=t+fr(f.r.enemy.interval);
    f.focus={f,p,meta};
    queue.push(f.focus);
  }
  function knightReady(team,foes){
    const p=team.find(p=>p.kind==='liberator');
    if(!p)return null;
    const centre=tile(p),x=centre%64,y=Math.floor(centre/64);
    const kit=p.kit.one;
    let count=0;
    for(const a of foes)if(a.pos&&a.life>EPS){
      const k=a.pos.key;
      if(k!==centre&&Math.abs(k%64-x)<=1&&Math.abs(Math.floor(k/64)-y)<=1)count++;
    }
    p.ranger=count>=kit.cnt;
    return p;
  }
  function reflect(t,source,recipient,knight,m){
    const factor=knight?.kit.two.atk_scale;
    if(!factor||source.life<=EPS||source.arrival!=null||!source.pos||m.avoid||
      recipient.kit?.nation!=='kazimierz'||cfg.street.reflect===false)return;
    const raw=ward.power(knight,t)*factor*set.ctx.view.m.true;
    const before=source.life;
    reflecting=true;
    retaliate(knight,source,raw,t);
    reflecting=false;
    m.returned=before-source.life;
    data.reflected+=m.returned;
  }
  function resolve(t,direct,knight){
    let n=0;
    for(const h of queue){
      const {f,p,meta:m}=h;
      if(!h.sent){
        if(!up(p)||f.life<=EPS||f.arrival!=null||t<f.stun||!f.ranged&&p!==f.bound){
          m.state=!up(p)?'目标离场':'出手前打断';m.end=t;
          f.focus=null;f.wait=Math.min(t,f.wait);continue;
        }
        if(t<m.release){queue[n++]=h;continue;}
        h.sent=true;f.focus=null;m.state='飞行中';
      }
      if(t<m.land){queue[n++]=h;continue;}
      m.end=t;
      if(!up(p)){m.state='目标离场';continue;}
      const v=ward.single(t,p,direct,m.power,m.arts,f.r.enemy.name);
      Object.assign(m,v,{state:v.avoid?'闪避':state(p)});
      f.mob.landed++;
      reflect(t,f,p,knight,m);
      if(p.dead){
        data.lost++;
        data.firstKO??=m;
      }
    }
    queue.length=n;
  }
  function advance(t,foes,team,direct,air){
    if(!t)ethan=team.find(p=>p.u.name==='伊桑');
    data.until=t;
    while(next<units.length&&units[next].mob.slot.at<=t)live.push(units[next++]);
    if(!live.length&&!queue.length&&!bolts&&!duel){
      for(const p of team)if(p.ranger)p.ranger=false;
      return;
    }
    const active=team.filter(p=>up(p)&&t>=p.at);
    used.clear();
    if(duel)duel.carry(t,foes[0],used,block);
    for(const f of live)if(f.bound){
      const p=f.bound,k=used.get(p)||0;
      if(!up(p)||f.life<=EPS||t>=f.mob.slot.stop||k>=block(p))f.bound=null;
      else used.set(p,k+1);
    }
    // Existing catches consume capacity before new arrivals. The boss
    // precedes an ordinary enemy on an exact same-frame tie.
    if(duel)duel.catch(t,foes[0],active,used,block);
    let n=0;
    for(const f of live){
      if(!move(f,t))continue;
      live[n++]=f;
      if(!f.pos)continue;
      foes.push(f);capture(f,active);aim(f,t,active);
      f.owners=null;
      for(const a of air)if(a.pos&&a.life>EPS){
        const d=Math.hypot(a.pos.x-f.pos.x,a.pos.y-f.pos.y);
        if(d>tools.radius+EPS)continue;
        (f.owners??=[]).push({unit:a.cup,spot:[a.pos.x,a.pos.y],distance:d});
      }
      if(!f.owners?.some(o=>o.unit===f.owner))f.owner=null;
    }
    live.length=n;
    if(bolts)bolts.tick(t,team,direct,foes,retaliate);
    const knight=knightReady(active,foes);
    resolve(t,direct,knight);
    if(duel)duel.fight(t,foes[0],team,direct,ward,(source,p,m)=>{
      if(knight&&up(knight))reflect(t,source,p,knight,m);
    });
  }
  function absorb(t,p,type,amount,f){
    const q=f.mob;
    if(!q||!f.owners||amount<=EPS)return amount;
    const before=field.summary.events.length;
    // Damage is assigned *before* the ground enemy's remaining HP caps it.
    const rest=split(t,f.pos,amount,p.u.name,type,f.owners,f);
    if(field.summary.events.length>before){
      const m=field.summary.events.at(-1);
      q.absorbed+=m.paid;q.excess+=m.moved-m.paid;
      data.paid+=m.paid;
    }
    return rest;
  }
  function hit(t,p,type,n,f){
    const q=f.mob;
    q.direct+=n;q.count++;q.life=Math.max(0,q.life-n);
    if(!q.first){q.first={t,name:p.u.name};data.touched++;}
    if(q.life<=EPS){q.life=0;q.death=t;q.killer=p.u.name;data.down++;}
    let r=parts.get(p);
    if(!r){
      r={name:p.u.name,key:tile(p),hits:0,sum:0,kills:0,first:t,last:t};
      parts.set(p,r);data.source.push(r);
    }
    r.hits++;r.sum+=n;r.last=t;
    if(q.death!=null)r.kills++;
    let hold=0;
    if(p===ethan&&type==='phys'&&cfg.street.control!==false){
      const {one,ability}=p.kit;
      const chance=Math.min(1,(one.prob||0)*(p.using?ability.talent_scale||1:1));
      if(roll()<chance&&q.life>EPS){
        const end=t+fr(one.frozen_duration||0);
        hold=f.holdUntil=Math.max(f.holdUntil||0,end);
        q.binds=(q.binds||0)+1;
      }
    }
    if(trace)data.hits.push({t,name:p.u.name,source:tile(p),type,amount:n,key:f.pos.key,hold,
      left:q.life,code:q.code,active:p.using,reflecting});
  }
  return {advance,attach,hit,absorb,live};
}
const api={target,opening,street,rules,block};
if(node)module.exports=api;
else root.LensSermonStreet=api;
})(globalThis);
