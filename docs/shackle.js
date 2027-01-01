/* Exposure to the one-use bind. Range checks use the caster's moving
 * centre, not its regular 2.5-tile auto-attack radius. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const T=common?require('./transit'):root.LensTransit;
const radius=3,ticks=20,coefficient=.35;
const enabled=scene=>scene?.board?.id==='ro4_n_2_2'&&!scene.clock.branch;
const isMage=r=>r.event.unit.id==='1022_dmage';
const lists=new WeakMap(),rows=new WeakMap();
function casters(scene){
  if(!enabled(scene))return [];
  if(!lists.has(scene))lists.set(scene,scene.routes.filter(isMage).sort((a,b)=>a.enter-b.enter));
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

const api={enabled,isMage,casters,intervals,danger,damage,field,radius,coefficient,ticks};
if(common)module.exports=api;
else root.LensShackle=api;
})(globalThis);
