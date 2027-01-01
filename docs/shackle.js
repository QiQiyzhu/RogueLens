/* Exposure to the one-use bind. Range checks use the caster's moving
 * centre, not its regular 2.5-tile auto-attack radius. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const T=common?require('./transit'):root.LensTransit;
const radius=3,ticks=20,coefficient=.35;
const enabled=scene=>!scene?.clock?.branch&&(scene?.board?.id==='ro4_n_2_2'||
  scene?.board?.id==='ro4_t_6'&&scene.routes.some(isMage));
const isMage=r=>r.event?.unit?.id==='1022_dmage';
const compare=(a,b)=>a.enter-b.enter||String(a.event.key).localeCompare(String(b.event.key),'en');
const lists=new WeakMap(),rows=new WeakMap();
function casters(scene){
  if(!enabled(scene))return [];
  if(!lists.has(scene))lists.set(scene,scene.routes.filter(isMage).sort(compare));
  return lists.get(scene);
}
function intervals(r,pos,reach=radius){
  if(!rows.has(r))rows.set(r,new Map());
  const store=rows.get(r),id=T.tileKey(pos)+'/'+reach;
  if(store.has(id))return store.get(id);
  const emp=r.emp&&!r.emp.immune?r.emp:null;
  const list=[];
  for(const q of T.contacts(r,pos,reach)){
    const pieces=!emp?[[q.start,q.end]]:[
      [q.start,Math.min(emp.impact,q.end)],[Math.max(q.start,emp.release),q.end]];
    for(const [start,end] of pieces){
      if(end<=start+1e-7)continue;
      const prev=list.at(-1);
      if(prev&&start<=prev.end+1e-7)prev.end=Math.max(end,prev.end);
      else list.push({start,end});
    }
  }
  store.set(id,list);
  return list;
}
function damage(r,v){
  const hit=r.enemy.power*coefficient*Math.max(.05,1-(v.res||0)/100);
  return {hit,total:hit*ticks,fatal:hit>0&&v.hp>0?Math.ceil(v.hp/hit):Infinity};
}
function danger(scene,pos,from,until,spent,buffer=0){
  if(!enabled(scene)||from>=until)return null;
  let best=null;
  for(const [i,r] of casters(scene).entries()){
    if(spent?.has(r.event.key)||r.enter>until||r.eta<=from)continue;
    const span=intervals(r,pos,radius+buffer).find(s=>s.end>from&&s.start<until);
    if(!span)continue;
    const at=Math.max(from,span.start);
    if(!best||best.at>at)best={order:i+1,at,end:Math.min(span.end,until),r,buffer};
  }
  return best;
}

// The preview and the single-target ranking must use the same contact
// intervals. Mark the first possible exposure, not a prediction of who
// gets targeted. Ignore the rear wave on its separate clearance clock.
function field(scene,t){
  if(!enabled(scene)||!Number.isFinite(t?.at)||t.part!==0)return null;
  const device=scene.board.barriers?.find(d=>d.name==='震撼装置'&&scene.blocked.has(T.tileKey(d.pos)));
  const until=Number.isFinite(t.door?.eta)?Math.max(t.at,Math.min(t.at+24,t.door.eta)):t.at+24;
  const tiles=new Map();
  for(const space of scene.spaces){
    const risk=danger(scene,space.pos,t.at,until,t.spent);
    if(!risk)continue;
    const delay=risk.at-t.at;
    tiles.set(space.key,{order:risk.order,delay,now:delay<1e-7});
  }
  const delays=new Set([...tiles.values()].filter(r=>!r.now).map(r=>Math.ceil(r.delay)));
  return {device,tiles,until,countdown:delays.size===1?[...delays][0]:null};
}


// Resolve a channel independently of the quick, unblocked exposure map.
// A hidden blocker can be chosen *after* a visible ally trips the cast.
// A hidden ally alone must not trigger the channel.
const EPS=1e-6;
const visible=p=>!(p.using&&p.u.name==='伊内丝'&&p.u.c?.skill===2);
const taunt=p=>+(p.u.name==='玛恩纳'&&p.u.c?.phase>=2);
const present=p=>p?.up&&!p.dead;
function centre(r,t){
  for(const w of r.waits)if(t+EPS>=w.start&&t<w.end-EPS)return w.hidden?null:w.pos;
  for(const m of r.segments)if(t+EPS>=m.start&&t<m.end-EPS){
    const s=Math.max(0,Math.min(1,(t-m.start)/(m.end-m.start)));
    return [m.a[0]+s*(m.b[0]-m.a[0]),m.a[1]+s*(m.b[1]-m.a[1])];
  }
  return null;
}
function choose(team,point,reach,now,skill=true){
  let winner=null;
  for(const p of team){
    if(!present(p)||!visible(p)||now+EPS<p.m.at+.33||skill&&p.locked)continue;
    const [x,y]=p.m.pos;
    if((x-point[0])**2+(y-point[1])**2>reach**2+EPS)continue;
    if(!winner||taunt(p)>taunt(winner)||taunt(p)===taunt(winner)&&
      (p.m.at>winner.m.at||p.m.at===winner.m.at&&p.order>winner.order))winner=p;
  }
  return winner;
}
// Blocking only postpones the moving part of the next time step.
function delay(f,dt){
  const w=f.r.waits.find(w=>w.start<=f.walk+EPS&&w.end>f.walk+EPS);
  return w?Math.max(0,dt-(w.end-f.walk)):dt;
}
// All state belongs to one capacity replay. A worker can clone the result.
function replay(list,team,options,hurt,dt){
  const casters=list.filter(f=>isMage(f.r)).sort((a,b)=>compare(a.r,b.r));
  if(!casters.length)return null;
  for(const f of list)if(f.r.event?.unit?.ranged&&f.r.segments&&f.r.waits)f.aim=true;
  const events=[];
  const first=options.bindFirst===1?1:0;
  for(const [i,f] of casters.entries())f.caster=i+1;
  function finish(f,now,why){
    const b=f.channel;
    if(!b||b.end!=null)return;
    b.end=now;b.reason=why;
    team[b.slot].locked=false;
  }
  function pay(f,now){
    const b=f.channel,p=team[b.slot];
    if(b.ticks>=ticks||now+EPS<b.start+b.ticks+first)return;
    b.ticks++;
    const weaken=now+EPS<f.weakUntil?1+f.weak:1;
    const shield=p.ranger?1-(p.knight.kit.one.damage_resistance||0):1;
    const value=damage(f.r,p.u.v).hit*(options.attack??1)*weaken*shield;
    b.hit=value;b.damage+=Math.min(p.life,value);
    hurt(p,value,now,'萨卡兹术师 · 枷锁');
    if(p.dead)finish(f,now,'target');
  }
  function settle(now){
    for(const f of casters){
      const b=f.channel;
      if(!b||b.end!=null)continue;
      if(f.death!=null||f.life<=0)finish(f,now,'defeat');
      else if(f.stunnedUntil>now+EPS)finish(f,now,'stun');
      else if(!present(team[b.slot]))finish(f,now,'target');
      else if(f.arrival!=null)finish(f,now,'exit');
      else if(now+EPS>=b.start+ticks){
        pay(f,now);
        finish(f,now,'timeout');
      }
    }
  }
  function fire(now){
    if(options.bind===false)return false;
    let change=false;
    for(const f of casters){
      if(!f.pos||f.death!=null||f.arrival!=null||now+EPS<f.stunnedUntil)continue;
      if(!f.channel){
        if(f.lastAttack!=null&&f.ready>now+EPS)continue;
        const point=centre(f.r,f.walk);
        if(!point)continue;
        const trigger=choose(team,point,radius,now);
        if(!trigger)continue;
        const holder=present(f.holder)&&!f.holder.locked?f.holder:null;
        const p=holder||trigger;
        const b={order:f.caster,key:f.r.event.key,start:now,end:null,reason:null,
          from:point.slice(),slot:p.order,trigger:trigger.order,block:!!holder,
          hidden:!visible(p),taunt:taunt(p),ticks:0,hit:0,damage:0};
        f.channel=b;events.push(b);
        f.ready=Math.max(f.ready,now+(f.r.enemy.interval||0));
        p.locked=true;
        p.held=0;change=true;
      }
      if(f.channel.end==null)pay(f,now);
    }
    return change;
  }
  // A channel suspends walking only. A checkpoint that is already waiting
  // continues to age. Neither stun nor an existing block stacks another dt.
  function pause(){
    for(const f of casters){
      const b=f.channel;
      if(!b||b.end!=null||f.holder||f.death!=null)continue;
      f.lag+=delay(f,dt);
    }
  }
  return {events,settle,fire,pause};
}

const api={enabled,isMage,casters,intervals,danger,damage,field,radius,coefficient,ticks,centre,choose,delay,replay};
if(common)module.exports=api;
else root.LensShackle=api;
})(globalThis);
