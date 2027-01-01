(function(root){
'use strict';
// This sheet tracks flying chalices, their control clock and outgoing
// attacks competing with the boss. It shares each aura's actual HP pool.
const node=typeof module==='object'&&module.exports;
const Cup=node?require('./sermon-cup'):root.LensSermonCup;
const U=node?require('./sermon'):root.LensSermon;
const {FPS,fr}=node?require('./ferry'):root.LensFerry;
const EPS=1e-7;
function course(route){
  const parts=route.segments.map(s=>({...s})).concat(route.waits.map(w=>({...w})))
    .sort((a,b)=>a.start-b.start);
  let left=0;
  for(let j=parts.length-1;j>=0;j--){
    const s=parts[j];
    s.tail=left;
    if(!s.a)continue;
    const x=s.b[0]-s.a[0],y=s.b[1]-s.a[1];
    const span=Math.hypot(x,y);
    s.dx=span?x/span:0;s.dy=span?y/span:0;
    left+=Math.abs(x)+Math.abs(y);
  }
  return parts;
}
// Path priority excludes time spent waiting or crossing portals. Project
// the offset from the centre of the current tile on the travel direction.
function distance(parts,time,x,y){
  for(const s of parts){
    if(time>=s.end-EPS)continue;
    if(!s.a)return s.tail;
    const a=Math.floor(x+.5+EPS),b=Math.floor(y+.5+EPS);
    return s.tail+Math.abs(s.b[0]-a)+Math.abs(s.b[1]-b)+(a-x)*s.dx+(b-y)*s.dy;
  }
  return 0;
}
// Advance by real seconds. Slow motion only affects walking. Crossing
// a turn or the beginning/end of a wait may split a single frame.
function walk(parts,age,dt,rate){
  if(rate===1)return age+dt;
  for(const s of parts){
    if(age>=s.end-EPS)continue;
    const speed=s.a?rate:1;
    const part=Math.min(dt,(s.end-age)/speed);
    age+=speed*part;
    dt-=part;
    if(dt<EPS)return age;
  }
  return age+dt;
}
function spot(slot,age){
  // Use the continuous route end for mobile units. A delayed flight
  // may still be alive after the nominal (unslowed) arrival frame.
  const r=slot.r;
  if(age>=r.eta-EPS)return null;
  for(const w of r.waits)if(age>=w.start-EPS&&age<w.end-EPS)return w.hidden?null:w.pos;
  for(const s of r.segments){
    if(age<s.start-EPS||age>=s.end-EPS)continue;
    const x=(age-s.start)/(s.end-s.start);
    return [s.a[0]+x*(s.b[0]-s.a[0]),s.a[1]+x*(s.b[1]-s.a[1])];
  }
  return age<r.enter?r.start:null;
}
function position(q,t){
  if(t<q.slot.at||t>=q.slot.stop||q.arrival!=null&&t>=q.arrival||q.death!=null&&t>q.death||q.initial<=0)return null;
  const m=q.clocks;
  if(!m?.length)return U.where(q.slot,t);
  let j=m.length-1;
  while(j>0&&m[j].t>t)j--;
  const {t:start,age,rate}=m[j];
  return spot(q.slot,walk(course(q.slot.r),age,(t-start)/FPS,rate));
}
function sort(p,list){
  return list.sort((a,b)=>{
    if((a.bound===p)!==(b.bound===p))return a.bound===p?-1:1;
    if(p.u.op.branch==='fastshot'&&!!a.cup!==!!b.cup)return a.cup?-1:1;
    if(p.kind==='salute'&&a.armor!==b.armor)return a.armor-b.armor;
    return a.left-b.left||a.index-b.index;
  });
}

function flight(field,set,path,cfg,ward){
  const {ctx,z:{k}}=set;
  const {group,events}=field.summary;
  const data=field.summary.air={damage:0,hits:0,rows:[],leaks:0,cost:0,slow:0,fire:[],until:0};
  const catalog=new Map(),seen=[],units=[],ground=course(ctx.boss);
  const allow=new Set(cfg.sky.spend||[]);
  let main=null,live=[],next=0;
  const trace=!!cfg.trace;
  const street=cfg.street?(node?require('./sermon-street'):root.LensSermonStreet).street(field,set,cfg,
    {course,walk,spot,distance,key:Cup.tile,split,radius:Cup.RADIUS},ward):null;
  function attach(foe,settle){
    street?.attach(foe,settle);
    for(const q of group){
      const z=q.slot;
      q.initial=q.life;q.clocks=[];q.arrival=null;q.direct=0;q.count=0;
      q.contacts=[];q.slow=0;
      if(q.life<=EPS)continue;
      const body=foe({airborne:true,r:{...z.r,eta:z.eta/FPS}},z.id+1);
      body.cup=q;
      body.life=q.life;
      body.route=course(z.r);
      body.age=(z.at-z.shift)/FPS;
      catalog.set(q.code,body);
      units.push(body);
    }
  }
  function step(body,t){
    const q=body.cup,z=q.slot;
    body.pos=null;
    if(t>=z.stop||body.life<=EPS)return false;
    if(t>z.at){
      const rate=body.slowUntil>=t?.2:1;
      if(rate!==1)q.slow++;
      if(trace&&rate!==body.speed)q.clocks.push({t:t-1,age:body.age,rate});
      body.speed=rate;
      body.age=walk(body.route,body.age,1/FPS,rate);
    }
    if(body.age>=z.r.eta-EPS){
      body.arrival=t/FPS;q.arrival=t;
      data.leaks++;data.cost+=z.r.enemy.lifeCost;
      return false;
    }
    const p=spot(z,body.age);
    if(!p)return true;
    const key=Cup.tile(p);
    body.left=distance(body.route,body.age,p[0],p[1]);
    body.pos={x:p[0],y:p[1],key,taken:1};
    body.lastPos=body.pos;
    return true;
  }
  function advance(t,foes,team,direct){
    main=foes[0];
    foes.length=1;
    data.until=t;
    if(main.pos){
      const age=(fr(ctx.boss.enter)+(path?path.age:U.advance(k,t)))/FPS;
      main.left=distance(ground,age,main.pos.x,main.pos.y);
    }
    while(next<units.length&&units[next].cup.slot.at<=t)live.push(units[next++]);
    seen.length=0;
    let count=0;
    for(let i=0;i<live.length;i++){
      const enemy=live[i];
      if(!step(enemy,t))continue;
      live[count++]=enemy;
      if(!enemy.pos)continue;
      foes.push(enemy);
      if(!main.pos)continue;
      const pos=enemy.pos;
      const d=Math.hypot(main.pos.x-pos.x,main.pos.y-pos.y);
      if(d>Cup.RADIUS+EPS)continue;
      const q=enemy.cup;
      seen.push({unit:q,spot:[pos.x,pos.y],distance:d});
      if(!trace)continue;
      const last=q.contacts.at(-1);
      if(last&&last.end===t&&last.i===main.pos.i)last.end++;
      else q.contacts.push({t,end:t+1,i:main.pos.i,from:pos.key,key:main.pos.key});
    }
    live.length=count;
    if(street)street.advance(t,foes,team,direct,live);
  }
  function sluggish(f,seconds,t){
    if(!seconds||cfg.sky.slow===false||f.life<=EPS)return;
    const end=t+fr(seconds);
    if(f.cup||f.mob)f.slowUntil=Math.max(end,f.slowUntil??0);
    else if(path){
      path.slowUntil=Math.max(end,path.slowUntil??0);
      data.slow++;
    }
  }
  function command(p){
    if(!p.m.spec.manual||p.special||allow.has(p.u.name))return true;
    return !!main?.pos&&(p.m.active.has(main.pos.key)||p.kind==='salute'&&main.wanted);
  }
  function targets(p,f){
    const list=f.pos&&p.cover.has(f.pos.key)?[f]:[];
    // The special rules handle three true-damage operators. Only Amiya
    // can target flights, including on her ordinary SP-building attacks.
    if(p.kind==='chimera')for(const a of live){
      if(a.life>EPS&&a.pos&&p.cover.has(a.pos.key))list.push(a);
    }
    if(street){
      for(const a of street.live)if(a.life>EPS&&a.pos&&(a.bound===p||p.cover.has(a.pos.key)))list.push(a);
    }
    const count=!p.using||!street?1:p.kind==='melt'?p.kit.ability.block_cnt+p.u.v.block:
      p.kind==='oath'?p.kit.ability.max_target:1;
    return sort(p,list).slice(0,count);
  }
  function hit(t,p,type,n,f){
    if(f.mob)return street.hit(t,p,type,n,f);
    const q=f.cup;
    q.life=Math.max(0,q.life-n);
    if(q.life<=EPS){q.life=0;q.death=t;q.killer=p.u.name;}
    q.direct+=n;q.count++;
    data.damage+=n;data.hits++;
    if(trace)data.rows.push({t,code:q.code,name:p.u.name,type,amount:n,left:q.life,
      key:f.pos.key,source:p.m?.key??null,active:p.using});
  }
  function split(t,pos,n,name,type,owners=seen,client=null){
    const before=events.length;
    const result=field.split(t,pos,n,name,type,owners,client);
    if(events.length>before){
      const h=events.at(-1),f=catalog.get(h.code);
      f.life=h.left;
      if(f.life<=EPS)f.death=t/FPS;
    }
    return result;
  }
  return {attach,advance,sluggish,command,sort,targets,hit,split,spirits:cfg.spirits,absorb:street?.absorb,inRange:()=>false,lowest:true};
}
const api={course,distance,walk,position,flight};
if(node)module.exports=api;
else root.LensSermonSky=api;
})(globalThis);
