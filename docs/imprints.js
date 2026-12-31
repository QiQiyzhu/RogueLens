/* Isolated one- and two-operator shots at one spike. All shooters share
 * an opening DP account, separate from the general placement plan. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const E=common?require('./engine'):root.Engine;
const T=common?require('./transit'):root.LensTransit;
const P=common?require('./planner'):root.LensPlanner;
const L=common?require('./lotus'):root.LensLotus;
const C=common?require('./combat'):root.LensCombat;
const FPS=30,EPS=1e-7;
const frame=t=>Math.ceil(t*FPS-EPS);
function stats(view,q){
  if(q.kind==='tear')return q.enemy;
  // trap_760_skztzs L1 is a device. No elite, floor, enemy DEF,
  // Sarkaz, or enemy attack-speed multiplier is copied from the enemy list.
  const hp=12000*(view.d>=3?1.2:1)*(1+(view.fx.thornBonus??0)/100);
  return {name:'年代之刺',rank:'装置',health:Math.round(hp),armor:E.spineArmor(view.m),
    resistance:50,armorStart:0,mitigation:1,lifeCost:0,sarkaz:false};
}
function crossing(r,zone=r.zone){
  const times=[];
  let seconds=0;
  for(const v of r.visits){
    const spans=zone?.intervals.get(v.key);
    if(!spans)continue;
    for(const p of spans){
      const start=Math.max(p.begin,v.start),end=Math.min(p.end,v.end);
      if(end<=start+EPS)continue;
      const prev=times.at(-1);
      if(prev&&Math.abs(start-prev.end)<EPS){
        prev.end=end;prev.exit=v.pos;
      }else times.push({start,end,startCell:v.pos,exit:v.pos});
      seconds+=end-start;
    }
  }
  return {times,seconds,first:times[0]?.start,last:times.at(-1)?.end};
}
function timeline(scene){
  return scene.targets.map(r=>({r,index:scene.routes.indexOf(r),...crossing(r,scene.zone)}))
    .filter(v=>v.seconds>EPS).sort((a,b)=>a.first-b.first||a.r.eta-b.r.eta||a.index-b.index);
}
function shape(scene,q,key,dir,u){
  const p=scene.spaces.find(t=>t.key===key);
  if(!p||p.key===q.key||(p.type==='high')!==u.op.high)return null;
  const s=L.describe(u),m=P.shape(scene,s,p,dir);
  if(!m.idle.has(q.key)&&!m.active.has(q.key))return null;
  return m;
}
// Estimate time to 1000 necrosis without cleansing or healing. A coverage
// hole pauses accumulation. The game can differ by one tick phase.
function danger(zone,key,begin,now){
  return T.burstTimes(zone.intervals.get(key),begin,now)[0]??null;
}
function simulate(scene,q,locs,opts={}){
  const {view}=scene;
  if(!q||q.off||q.carry||scene.part==='final'||!(locs.length>0)||locs.length>Math.min(T.slots(view),opts.slots??Infinity)||
      (opts.dp??view.dp)==null||new Set(locs.map(l=>l.key)).size!==locs.length||
      new Set(locs.map(l=>l.spec.u.name)).size!==locs.length)return null;
  const target=stats(view,q);
  if(!(target?.health>0))return null;
  const offset=Math.max(q.begin+(q.kind==='tear'?(scene.board.units[q.enemy.index]?.early||0)/30000:0),0);
  const [x,y]=q.pos,position={x,y,key:q.key,taken:1};
  // Use the same absolute deadline for all deployment orders. Expensive
  // units receive no extra firing time. A manual cutoff is also binding.
  const limit=Math.min(q.end,offset+Math.min(120,Math.max(1,opts.window||60)));
  if(limit<=offset)return null;
  let wallet=C.budget(view,locs.map(l=>l.spec.u),opts);
  const moves=[];
  for(const loc of locs){
    const s=loc.spec,u=s.u;
    if(loc.key===q.key||opts.busy?.includes(loc.key)||!scene.spaces.some(p=>p.key===loc.key))return null;
    // No skill credits: a holder may be silenced or lack a target.
    wallet=C.pay(wallet,{...s,grant:0},Math.max(0,opts.after||0),.8);
    if(!wallet||!Number.isFinite(wallet.at)||wallet.at>=limit)return null;
    const at=wallet.at,start=at+Math.max(.33,u.freeze||0);
    const cast=s.canPress&&s.active.attack&&loc.active.has(q.key)?Math.max(start,at+s.ready):null;
    if(cast==null&&(!s.idle.attack||!loc.idle.has(q.key)))return null;
    moves.push({...loc,at,start,cast,chargeAt:cast});
  }
  const first=frame(offset),positions=Array(first).fill(null);
  positions.push(position);
  const mod=target.rank==='装置'?{phys:1,arts:1,true:1}:view.m;
  const result=L.focus(moves,target,positions,[],{steps:Math.floor(limit*FPS+EPS),mod,cold:true,tactics:true,
    zone:scene.zone,prelude:0,necrosis:true,output:opts.output??1,record:false});
  const fall=result.fall,stop=fall??limit;
  const details=result.party.map((p,i)=>{
    const m=moves[i],u=p.u;
    return {move:m,name:u.name,key:m.key,pos:m.pos,dir:m.dir,at:m.at,price:u.v.dp,damage:p.damage,
      shot:p.first,skill:p.casts[0]?.at??null,casts:p.casts.map(c=>c.at),end:p.end,loss:p.lost,
      count:p.attacks,lock:p.injury?.bursts[0]??null,bursts:p.injury?.bursts||[],
      landing:T.pickupWindow(m.danger,m.at,stop),known:u.c.known,coverage:m.spec.supports,
      seconds:T.coveredFor(scene.zone,m.key,m.at,Math.min(p.end??stop,stop))};
  });
  const lost=details.some(d=>d.end!=null||d.landing!=null);
  const lock=details.filter(d=>d.lock!=null).map(d=>d.lock);
  const ok=fall!=null&&!lost&&details.every(d=>d.damage>0);
  return {...details[0],moves,details,target,fall,remaining:result.remaining,limit,lost,ok,lock:lock.length?Math.min(...lock):null,
    known:details.every(d=>d.known),price:details.reduce((n,d)=>n+d.price,0),seconds:details.reduce((n,d)=>n+d.seconds,0)};
}
function drill(scene,q,loc,opts={}){
  return simulate(scene,q,[loc],opts);
}
function rank(a,b){
  return +b.ok-+a.ok|| +a.lost-+b.lost||a.remaining-b.remaining||
    (a.fall??Infinity)-(b.fall??Infinity)||+(a.lock!=null)-+(b.lock!=null)||
    a.seconds-b.seconds||a.price-b.price||a.key-b.key||a.dir-b.dir;
}
// Retain two distinct locations (where available) per attacker so two
// candidates do not both rely on the same desirable tile. Include
// alternative safe tiles, and always try both orders on a shared wallet.
function compare(scene,q,crew,opts={}){
  const report={best:[],pairs:[],tried:0,joint:0};
  if(!q||q.off||q.carry||scene.part==='final')return report;
  const shortlist=[];
  for(const u of crew){
    if(u.trait.healer||u.op.branch==='bard')continue;
    const options=new Map(),s=L.describe(u);
    for(const place of scene.spaces){
      if((place.type==='high')!==u.op.high||place.key===q.key||opts.busy?.includes(place.key))continue;
      for(let dir=0;dir<4;dir++){
        const m=P.shape(scene,s,place,dir);
        const one=+m.idle.has(q.key),two=+m.active.has(q.key);
        if(!one&&!two)continue;
        const dx=q.pos[0]-place.pos[0],dy=q.pos[1]-place.pos[1];
        const id=[one,two,dx*dx+dy*dy,+(!dx||!dy),scene.zone.intervals.has(place.key)||m.danger?m.key:'',+!!m.spec.placed].join('/');
        const score=(opts.route?.visits||[]).reduce((n,v)=>n+(m.idle.has(v.key)?Math.max(0,v.end-v.start):0),0);
        if(!options.has(id))options.set(id,[]);
        const g=options.get(id),i=g.findIndex(p=>p.m.key===m.key);
        if(i<0)g.push({m,score});
        else if(score>g[i].score)g[i]={m,score};
      }
    }
    const samples=[];
    for(const group of options.values()){
      group.sort((a,b)=>b.score-a.score);
      const v=drill(scene,q,group[0].m,opts);
      report.tried++;
      if(!v)continue;
      for(const {m,score} of group.slice(0,2))samples.push({m,v,score});
    }
    samples.sort((a,b)=>rank({...a.v,key:0,dir:0},{...b.v,key:0,dir:0})||b.score-a.score||rank(a.v,b.v));
    if(!samples.length)continue;
    const best=samples[0];
    report.best.push(best.v);
    const other=samples.find(d=>d.m.key!==best.m.key);
    shortlist.push({best:best.v,moves:other?[best.m,other.m]:[best.m]});
  }
  report.best.sort(rank);
  if(opts.duo&&(opts.slots??scene.view.cap)>=2){
    const set=shortlist.sort((a,b)=>rank(a.best,b.best)).slice(0,6);
    for(const a of set)for(const b of set)if(a!==b){
      let winner;
      for(const m of a.moves)for(const n of b.moves)if(m.key!==n.key){
        report.joint++;
        const v=simulate(scene,q,[m,n],opts);
        if(v&&v.details.every(d=>d.damage>0)&&(!winner||rank(v,winner)<0))winner=v;
      }
      if(winner)report.pairs.push(winner);
    }
    report.pairs.sort(rank);
  }
  return report;
}
function stress(scene,q,test,opts={}){
  return [.85,1,1.15].map(output=>({output,trial:simulate(scene,q,test.moves,{...opts,output})}));
}
// Count time that becomes unprotected, removing only this single
// spike at the projected kill tick. Leave overlapping sources intact.
function relieved(r,zone,q,at){
  if(!zone?.halve||!Number.isFinite(at)||q.off)return 0;
  const others=zone.list.filter(a=>a.key!==q.key&&!a.off).sort((a,b)=>a.begin-b.begin);
  let saved=0;
  for(const v of r.visits){
    if(!q.cells.includes(v.key))continue;
    let start=Math.max(at,v.start,q.begin);
    const end=Math.min(v.end,q.end);
    if(end<=start)continue;
    for(const a of others){
      if(a.begin>=end)break;
      if(a.end<=start||!a.cells.includes(v.key))continue;
      if(a.begin>start)saved+=a.begin-start;
      start=Math.max(start,a.end);
    }
    saved+=Math.max(0,end-start);
  }
  return saved;
}
const api={relieved,stats,crossing,timeline,shape,danger,simulate,drill,compare,stress};
if(common)module.exports=api;
else root.LensImprints=api;
})(globalThis);
