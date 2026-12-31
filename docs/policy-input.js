(function(root){
'use strict';
// Local numerical features only. No map identifiers, operator identities,
// exact coordinates, date, run logs or player-specific data.
const clip=(v,max=1)=>Math.max(0,Math.min(max,v));
const safe=v=>Number.isFinite(v)?v:0;
function extract(m,state,req){
  const u=m.spec.placed||m.spec.u,base=m.spec.idle,special=m.form;
  const {at,cast,first}=m,ready=cast??Infinity,total=req.total||1;
  const n=Math.max(1,req.rows.length),k=Math.max(1,m.indexes.length);
  const duration=req.until;
  let remaining=0,life=0,firstLive=duration,early=0,delayed=0,high=0,flying=0;
  let covered=0,firstHalf=0,lastHalf=0,blocked=0,impact=0,kill=0,critical=0;
  for(const r of req.rows){
    const need=state.rem[r.index]*r.weight;
    remaining+=need;
    if(need>.05&&r.eta<firstLive)firstLive=r.eta;
    if(r.air)flying+=r.weight;
    if(r.enemy.rank==='领袖'||r.objective)high+=r.weight;
  }
  for(let i=0;i<m.indexes.length;i++){
    const id=m.indexes[i],r=req.rows[id],e=r.enemy,part=r.weight*state.rem[id];
    covered+=part;
    if(id<3)early+=part;
    if(r.eta>duration)delayed+=part;
    if(r.enemy.rank==='领袖'||r.objective)critical+=part;
    if(m.chunks[i]>.8*state.rem[id])kill+=part;
    life+=safe(e.health);
    impact+=Math.max(safe(e.power)*.05,safe(e.power)-base.def);
    if(r.eta<firstLive+12)firstHalf+=m.chunks[i]*part;
    else lastHalf+=m.chunks[i]*part;
  }
  for(const i of m.chokes)blocked+=state.rem[i]*req.rows[i].weight;
  const cost=u.v.dp;
  const grant=m.spec.grant&&m.grantAt<duration?m.spec.grant:0;
  const peak=ready<duration;
  const power=s=>s.attack?s.atk*s.scale*s.hits/Math.max(.1,s.interval):0;
  const active=peak?special:base;
  const hp=u.start??u.v.hp;
  const margin=firstLive-at;
  const basePower=power(base),activePower=power(active);
  const occupied=state.moves.length;
  const fired=Number.isFinite(first);
  const left=remaining||1;
  return [
    m.score/total,m.pressure/total,Math.log1p(m.score)/4,m.pressure/Math.max(.01,m.score),
    n/50,Math.log1p(total)/4,remaining/total,occupied/6,m.indexes.length/n,
    early/total,covered/total,covered/left,delayed/total,high/total,critical/total,
    flying/total,firstHalf/total,lastHalf/total,kill/total,blocked/total,
    firstLive/duration,clip(margin/30),clip(-margin/20),clip(at/duration),
    fired?clip((first-at)/30):1, fired?clip((firstLive-first)/15):0,
    peak?clip((ready-at)/45):1,peak?clip((firstLive-ready)/20):0,
    cost/30,grant/20,clip((cost-grant)/30),clip(state.leftCost/100),
    m.links/3,clip(m.held/10),m.chokes.length/n,Number(!!m.aoe?.length||m.pickup!=null),
    Number(u.op.high),Number(active.heal),Number(active.arts),Number(active.air),
    base.block/3,active.block/3,Number(!!u.trait?.splash),clip(active.targets/5),
    clip(basePower/1500,2),clip(activePower/2500,2),clip(base.def/1000,2),
    hp/5000,clip(impact/k/Math.max(1,hp),2),clip(life/k/60000,3),
    clip((u.field?.regen||0)/100+(active.regen||0)*20),clip(m.wallet.dp/30)
  ];
}
const api={extract};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.LensPolicyInput=api;
})(globalThis);
