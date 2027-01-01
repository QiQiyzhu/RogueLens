(function(root){
'use strict';
// Only ground enemies under a single chalice aura are affected. Damage
// arrives here after armour, resistance, fire layers and field multipliers.
const node=typeof module==='object'&&module.exports;
const U=node?require('./sermon'):root.LensSermon;
const S=node?require('./schedule'):root.LensSchedule;
const T=node?require('./transit'):root.LensTransit;
const RADIUS=1.7,SHARE=.95,EPS=1e-7;
const unit='1430_lrrook';
const tile=p=>T.tileKey(p.map(n=>Math.floor(n+.5+EPS)));
function members(k){
  const counts=new Map(),list=[];
  for(const slot of k.spawns){
    if(slot.phase>=2||slot.r.event.unit.id!==unit)continue;
    // Raw array indices can change across shifted gates. The spawn group,
    // entrance and ordinal within that entrance remain stable.
    const entrance=S.coord(slot.r.start);
    const group=slot.key+' '+entrance;
    const n=1+(counts.get(group)||0);
    counts.set(group,n);
    const code=group+' '+n;
    const max=slot.r.enemy.health;
    list.push({code,group,entrance,n,slot,max,life:max,death:null,assigned:0,absorbed:0});
  }
  return list;
}
function near(rows,t,p){
  const items=[];
  for(const unit of rows){
    if(unit.life<=EPS)continue;
    const spot=U.where(unit.slot,t);
    if(!spot)continue;
    const distance=Math.hypot(spot[0]-p.x,spot[1]-p.y);
    if(distance<=RADIUS+EPS)items.push({unit,spot,distance});
  }
  return items;
}
function field(k,options={}){
  const removed=new Set(options.cleared||[]);
  const group=members(k);
  const fraction=Number.isFinite(options.fraction)?Math.max(0,Math.min(1,options.fraction)):1;
  for(const q of group)q.life=removed.has(q.code)?0:q.max*fraction;
  let last=null;
  const events=[];
  const summary={group,events,total:0,due:0,excess:0};
  function split(t,p,amount,name,type,live=null,client=null){
    if(amount<=0||type==='execute')return amount;
    const active=live?live.filter(a=>a.unit.life>EPS):near(group,t,p);
    if(!active.length){
      if(client)client.owner=null;
      else last=null;
      return amount;
    }
    const prior=client?client.owner:last;
    const target=active.find(q=>q.unit===prior)||
      (options.newest?active.at(-1):active[0]);
    const {unit,spot}=target;
    const moved=amount*SHARE;
    const paid=Math.min(unit.life,moved);
    unit.life-=paid;unit.assigned+=moved;unit.absorbed+=paid;
    if(unit.life<=EPS)unit.death=t;
    if(client)client.owner=unit;
    else last=unit;
    summary.total+=paid;
    summary.due+=moved;
    summary.excess+=moved-paid;
    events.push({t,i:p.i,name,type,code:unit.code,key:tile(spot),source:p.key,before:amount,
      moved,paid,left:unit.life,owners:active.length});
    if(client)events.at(-1).mob=client.mob.code;
    // One damage packet has one owner. Lethal overflow is not passed on
    // again to a second chalice or to the boss.
    return amount-moved;
  }
  return {split,summary};
}
// Enumerate every independent overlap on the reference clock. A row in this
// list is a potential overlap, not an additional damage reduction.
function inspect(view,point){
  const {set,result}=view;
  const group=members(set.z.k);
  const hits=[];
  for(const q of group)q.touches=[];
  let amount=0;
  for(const h of result.strikes){
    if(!(h.amount>0))continue;
    const state=point(view,h.t);
    if(!state)continue;
    const at=U.walk(set.ctx,state.age);
    if(!at||at.hidden)continue;
    const active=near(group,h.t,{x:at.pos[0],y:at.pos[1]});
    if(!active.length)continue;
    hits.push({t:h.t,i:h.i,n:active.length,amount:h.amount});
    amount+=h.amount;
    for(const {unit,spot} of active)unit.touches.push({t:h.t,i:h.i,key:tile(spot),p:spot,
      source:h.key,amount:h.amount,shared:active.length>1});
  }
  const danger=group.filter(q=>q.touches.length).sort((a,b)=>
    a.touches[0].t-b.touches[0].t||a.slot.at-b.slot.at||a.slot.id-b.slot.id);
  return {hits,group,danger,amount};
}

// Re-run the original opening, its second life threshold and both later
// windows. Never claim a late phase if an earlier threshold is missed.
function examine(half,chosen,options={},over={}){
  const A=node?require('./sermon-bind'):root.LensSermonBind;
  const C=node?require('./sermon-chain'):root.LensSermonChain;
  const {scene,seat,pair}=half.input;
  const rules={...half.rules,...options,trace:true,frames:true,cups:over};
  if(chosen?.one?.choice)rules.firstSite=chosen.one.choice.label;
  if(chosen?.two?.choice)rules.lastSite=chosen.two.choice.label;
  const next=A.finish(scene,seat,pair,rules);
  let v=next;
  if(next.ok){
    const following=C.close(C.prepare(next,rules));
    if(!following.result)return {ok:false,reason:following.reason,view:next};
    v=following;
  }
  const {result:r,path}=v;
  const through=v.last===3&&v.ok&&r.ok;
  const i=through?3:Math.min(r.first??v.last??1,v.last??1);
  const row=r.rows[i];
  const reason=through?'':r.build.faults[0]?.why||v.reason||path.failed||'重新核对出手顺序';
  const stop=Math.max(0,(path.stop??row.b)-1);
  return {ok:true,view:v,through,i,reason,stop,left:Math.max(0,Math.ceil(row.left-EPS)),shield:r.shield};
}

const api={RADIUS,SHARE,tile,members,near,field,inspect,examine};
if(node)module.exports=api;
else root.LensSermonCup=api;
})(globalThis);
