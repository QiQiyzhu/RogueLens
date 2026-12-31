/* Optional switch-out search for the second Crown bar. Only valid
 * support withdrawals may create a slot or put DP back in the wallet.
 * All external times here are relative to the first targetable frame. */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const Q=node?require('./crown'):root.LensCrown;
const L=node?require('./lotus'):root.LensLotus;
const C=node?require('./combat'):root.LensCombat;
const V=node?require('./crown-truth'):root.LensCrownTruth;
const {FPS,targetFrames}=Q;
const EPS=1e-7,step=.8,offset=targetFrames/FPS;
const tick=s=>Math.ceil(s*FPS-EPS)/FPS;
const endOf=path=>Math.max(0,...path.hooks.map(h=>(h.t+h.path.length)/FPS));
function settings(ctx,opts){
  if(!opts.tactics||opts.angel===false||!ctx.angel||!(ctx.seconds||ctx.passive))return opts;
  return {...opts,hookSpeed:L.talents(ctx.angel).one.attack_speed||0};
}
function breaks(path,opts){
  if(!opts.tactics||opts.charged!==false||!path.loc||!opts.swap)return [];
  const order=[...path.order.team].sort((a,b)=>Number(b===path.loc.u)-Number(a===path.loc.u));
  const start=Math.max(endOf(path),path.order.hit,opts.retreatAfter||0);
  return order.filter(u=>opts.swap.includes(u.name)).map((u,i)=>({
    u,name:u.name,at:tick(start+(1+i)*step),
    refund:Math.floor(Math.min(u.baseValues?.dp??u.v.dp,u.v.dp*.5))
  }));
}

// Deployment and withdrawal commands share the same operation gap. C.pay
// applies each scheduled credit in time order and clips at the DP limit.
function schedule(set,picks){
  const {ctx,path,opts,changes}=set;
  const team=path.order.team;
  const hasCore=picks.some(V.medic);
  if(!changes.length&&!hasCore||opts.charged!==false)
    return Q.spend(ctx,[...team,...picks],opts);
  let wallet=C.budget(ctx.scene.view,ctx.crew,{dp:opts.dp??40,rate:opts.rate});
  wallet.credits=changes.map(r=>({name:r.name,at:r.at+offset,amount:r.refund}));
  const list=[];
  const free=ctx.scene.view.cap-set.reserve;
  function purchase(u,wait){
    let pay=Number.isFinite(wait)?C.pay(wallet,{u},wait,step):null;
    for(const change of changes){
      if(!pay)break;
      const at=change.at+offset;
      if(Math.abs(pay.at-at)<step-EPS)pay=C.pay(wallet,{u},at+step,step);
    }
    if(pay)wallet=pay;
    return pay;
  }
  let i=0,core=null;
  for(const u of [...team,...picks]){
    const needed=i-free;
    const wait=needed<0?0:(changes[needed]?.at??Infinity)+offset+step;
    const pay=purchase(u,wait);
    if(!pay){list.push({u,at:Infinity,ready:Infinity,bank:null});continue;}
    const at=pay.at-offset;
    const ends=changes.find(r=>r.name===u.name);
    list.push({u,at,bank:pay.dp,ready:at+Math.max(u.freeze||0,u.skill?.delay??0),
      retreat:ends?.at,refund:ends?.refund});
    i++;
    if(V.medic(u)){
      const drop=purchase({v:{dp:V.cost}},at+offset+step);
      core=drop?{at:drop.at-offset,bank:drop.dp}:{at:Infinity,bank:null};
    }
  }
  return {list,dp:wallet.dp,at:wallet.at,rate:wallet.rate,core,wallet:hasCore?wallet:null};
}

function effects(set,support){
  const {path,changes}=set;
  for(const p of support){
    const {u}=p,pass=L.talents(u);
    const exit=changes.find(r=>r.name===u.name);
    if(exit)p.leave=exit.at;
    if(u.name==='安洁莉娜'){
      p.speed=pass.one.attack_speed||0;
      p.regen=pass.two.hp_recovery_per_sec||0;
      p.begin=path.order.angelAt;
      p.until=p.begin+set.ctx.seconds;
    }else if(u.name==='歌蕾蒂娅'){
      p.self=pass.one.hp_recovery_per_sec_by_max_hp_ratio||0;
      if(u.gear?.code==='HOK-X'&&u.c.module?.endsWith('/1')===false)
        p.shield=pass.one.damage_resistance||0;
    }
  }
  return support;
}


// A first-contact lower bound is only for pruning. Team replays use the
// ordered seat clocks and can delay a second contact by carrying someone.
function arrival(rides){
  const eta=new Map();
  for(const ride of rides)for(const w of ride.intervals){
    if(w.uncertain)continue;
    eta.set(w.key,Math.min(eta.get(w.key)??Infinity,w.start));
  }
  return eta;
}
function diversions(set,ordered,keep){
  if(!set.opts.tactics||!set.rides.length)return keep;
  const seen=new Set(keep.map(m=>m.key));
  const byRisk=[...ordered].sort((a,b)=>
    (set.risk.get(b.key)??Infinity)-(set.risk.get(a.key)??Infinity)||b.coverage-a.coverage);
  const added=[];
  for(const m of byRisk){
    if(seen.has(m.key))continue;
    added.push(m);seen.add(m.key);
    if(added.length>=3)break;
  }
  return keep.concat(added);
}
function angle(set,moves){
  const options=set.places.filter(p=>p.type==='high'&&!moves.some(m=>V.conflict(m,p)));
  if(set.risk?.size)options.sort((a,b)=>
    (set.risk.get(b.key)??Infinity)-(set.risk.get(a.key)??Infinity)||a.key-b.key);
  return options[0];
}
function free(set,moves){
  return !set.angel||!!angle(set,moves);
}
const unitOf=m=>m.spec.u.name;
const keyOf=m=>unitOf(m)+':'+m.key+'/'+(m.core?.key??'-')+'/'+m.dir+'/'+(m.hold||0)+'/'+(m.gates||[]).join(',');
const byWarm=(a,b)=>Q.priority(a.spec.u,b.spec.u);
function lineUp(set,items){
  const moves=[];
  for(const m of items){
    if(moves.length>=set.count)break;
    if(moves.some(o=>unitOf(o)===unitOf(m)||V.conflict(o,m)))continue;
    if(free(set,[...moves,m]))moves.push(m);
  }
  return moves;
}
function swaps(set){
  const {path,opts}=set;
  if(opts.charged!==false||!path.loc||opts.allowExit===false)return [[]];
  const names=path.order.team.map(u=>u.name);
  if(names.length===2)return [[],[path.loc.u.name],[set.ctx.angel.name],names];
  return [[],names];
}
function shorter(a,b){
  return b.quality-a.quality||a.set.changes.length-b.set.changes.length;
}
// Include the old priority order, then vary who starts charging first,
// and which of two units gets a desirable tile. Never spend the same slot
// twice or project a return before the operator finishes their last hook.
// Test holds around observed high-tile crossings. If two successive
// crossings fit inside one cast, cover both with the same ground visit.
// The greedy schedule remains available, and every altered cast must
// still earn SP, pay for a token and be within reach when pressed.
function windows(set,moves,shot){
  const p=shot.party.find(p=>p.kind==='melt');
  if(!p||p.carrier==null||!p.casts.length||!set.rides.length)return [];
  const m=p.m,span=p.u.skill.duration,key=m.key;
  const windows=set.rides.flatMap(r=>r.intervals.filter(w=>!w.uncertain&&w.key===key));
  if(!windows.length)return [];
  const times=new Set();
  const add=t=>{if(t>0)times.add(Math.floor(t*FPS+EPS)/FPS);};
  add(p.touchedAt-1.5);add(p.touchedAt-span+3.1);
  for(const w of windows){
    if(Math.abs(w.start-p.touchedAt)>span+2)continue;
    add(w.start-1.5);
    add(w.end-span+1.5);
  }
  const last=p.casts.length-1;
  const result=[];
  for(const k of [last,last-1]){
    if(k<0)continue;
    const start=p.casts[k].at;
    const ordered=[...times].filter(t=>t>start+.1&&t<=p.touchedAt-.5);
    ordered.sort((a,b)=>a-b);
    for(const t of ordered){
      if(t-start>span*1.2)continue;
      const gates=[...(m.gates||[])];gates[k]=t;
      result.push(moves.map(v=>unitOf(v)===p.u.name?{...v,gates}:v));
    }
  }
  return result.slice(0,8);
}
function improve(J,seed,pool){
  const {ctx,path,opts}=seed.set;
  const candidates=pool.map(q=>q.event),first=seed.solo.map(q=>q.event);
  let runs=0;
  const explore=(set,full)=>{
    const orders=new Map();
    function test(moves){
      if(!moves.length||!free(set,moves))return null;
      const key=moves.map(keyOf).join('|');
      if(orders.has(key))return orders.get(key);
      const shot=J.scoreShot(set,moves);
      runs++;
      const entry={moves,set,shot,quality:J.merit(shot,set)};
      orders.set(key,entry);
      return entry;
    }
    const best=()=>[...orders.values()].sort(shorter)[0];
    if(!set.changes.length)test(seed.moves.slice().sort(byWarm));
    const main=lineUp(set,candidates);
    test(main.slice().sort(byWarm));
    if(full){
      test(main);
      for(const x of first.slice(0,6)){
        const a=lineUp(set,[x,...candidates]);
        test([a[0],...a.slice(1).sort(byWarm)].filter(Boolean));
      }
      // First-order and pair exchanges use a fixed shot budget. This
      // keeps the same search responsive on long (up to 500 s) clocks.
      const base=best()?.moves||[];
      for(let i=0;i<base.length&&i<5;i++){
        const a=base.slice();
        const j=(i+1)%base.length;
        [a[i],a[j]]=[a[j],a[i]];
        test(a);
      }
      const start=best()?.moves||[];
      for(const item of start.slice(0,6)){
        const current=best().moves,k=current.indexOf(item);
        if(k<0)continue;
        const swaps=candidates.filter(m=>!current.some(p=>V.conflict(m,p))&&unitOf(m)===unitOf(item));
        if(set.risk?.size){
          const safest=swaps.slice().sort((a,b)=>(set.risk.get(b.key)??Infinity)-(set.risk.get(a.key)??Infinity))[0];
          if(safest&&swaps[0]!==safest)swaps.splice(1,0,safest);
        }
        const outsider=candidates.find(m=>!current.some(p=>V.conflict(m,p)||unitOf(m)===unitOf(p)));
        for(const alt of [...swaps.slice(0,set.risk?.size?2:1),outsider]){
          if(!alt)continue;
          const a=current.slice();a[k]=alt;test(a);
        }
      }
    }
    const q=best();
    if(q&&set.opts.evade){
      for(const moves of windows(set,q.moves,q.shot))test(moves);
    }
    return best();
  };
  const variants=[];
  for(const swap of swaps(seed.set)){
    const set=J.setup(ctx,path,{...opts,swap,order:true,retreatAfter:endOf(path)});
    if(!set.count)continue;
    const trial=explore(set,opts.charged===false);
    if(!trial)continue;
    const moves=trial.moves;
    const score=J.assess(set,moves,true);
    const q={set,moves,...score,units:seed.units};
    variants.push({...q,quality:J.grade(q)});
  }
  if(!variants.length)return {...seed,runs,variants:[]};
  const hold=variants.findIndex(q=>!q.set.changes.length);
  if(hold>=0&&J.grade(seed)>variants[hold].quality+EPS)
    variants[hold]={...seed,quality:J.grade(seed)};
  const best=variants.sort(shorter)[0];
  const summary=variants.map(row=>({swap:row.set.changes.map(p=>p.name),fall:row.shot.fall,
    remaining:row.shot.remaining,cut:row.shot.cut,count:row.moves.length,
    worst:Math.max(...row.samples.map(q=>q.shot.cut?ctx.enemy.health:q.shot.remaining)),
    active:best===row,row:opts.showChoices?row:null}));
  return {...best,solo:seed.solo,runs,variants:summary};
}


// Reserve some reaction time before a predicted lotus contact. Never
// budget the optional refund or recycle an evacuee's deployment slot.
function commands(set,deploy,moves){
  return deploy.list.map(p=>p.at).concat(deploy.core?[deploy.core.at]:[],set.changes.map(p=>p.at),
    moves.filter(m=>m.leave!=null).map(m=>m.leave));
}
function separated(set,deploy,moves){
  const times=commands(set,deploy,moves).sort((a,b)=>a-b);
  return times.every((t,i)=>!i||t>=times[i-1]+step-EPS||
    (set.opts.charged!==false&&t===-40));
}
function deadline(set,shot,moves,p){
  const contact=p.touchedAt??p.end-.1;
  let t=Math.floor((contact-1.5)*FPS+EPS)/FPS;
  const actions=commands(set,shot.deploy,moves.filter(m=>unitOf(m)!==p.u.name));
  for(const when of actions.sort((a,b)=>b-a)){
    if(Math.abs(t-when)<step-EPS)t=when-step;
  }
  if(t<Math.max(0,p.at/FPS)+step-EPS)return null;
  return tick(t);
}
const loaded=s=>s.party.filter(p=>p.carrier!=null).length;
const lost=s=>s.party.filter(p=>p.dead).length;
const clear=s=>s.fall!=null&&!s.cut;
const unique=moves=>moves.map(m=>m.leave??'-').join('/');
function shelter(J,row){
  const {set,shot}=row;
  if(!set.opts.tactics||!set.opts.protect||shot.cut||!loaded(shot))return row;
  const tested=new Set(),choices=[];
  const value=o=>J.merit(o.shot,set)-.06*loaded(o.shot)-.02*lost(o.shot);
  const budget=set.ctx.enemy.health*(set.opts.protect===6 ? .06 : .02);
  let beam=[row];
  for(let d=0;d<Math.min(row.moves.length+1,6)&&beam.length;d++){
    const pool=[];
    for(const item of beam){
      for(const p of item.shot.party){
        if(p.carrier==null)continue;
        const leave=deadline(set,item.shot,item.moves,p);
        if(leave==null)continue;
        const m=item.moves.map(m=>unitOf(m)===p.u.name?
          {...m,leave,contact:p.touchedAt??p.end-.1}:m);
        const id=unique(m);
        if(tested.has(id))continue;
        tested.add(id);
        const result=J.scoreShot(set,m);
        if(result.cut)continue;
        const next={moves:m,shot:result};
        pool.push(next);
        if(loaded(result)>=loaded(shot)||lost(result)>lost(shot))continue;
        if(clear(shot)&&!clear(result)||result.remaining>shot.remaining+budget+EPS)continue;
        choices.push(next);
      }
    }
    beam=pool.sort((a,b)=>value(b)-value(a)).slice(0,3);
  }
  const ranked=choices.sort((a,b)=>value(b)-value(a));
  for(const q of ranked.slice(0,5)){
    const comparison=J.assess(set,q.moves,true);
    // The action list must survive the same delay, missed pull and
    // lower damage checks. Keep all existing clear results in this set.
    const ok=comparison.samples.every(({shot:s},j)=>{
      const old=row.samples[j].shot;
      return !s.cut&&(!clear(old)||clear(s))&&loaded(s)<=loaded(old)&&
        s.remaining<=old.remaining+budget+EPS;
    });
    if(!ok)continue;
    const saved={...row,...comparison,moves:q.moves};
    saved.evac={old:loaded(shot),count:loaded(comparison.shot),
      before:shot.remaining,fall:shot.fall,tries:tested.size};
    if(set.opts.showChoices)saved.original=row;
    return saved;
  }
  return row;
}

const api={settings,breaks,schedule,effects,endOf,arrival,diversions,angle,improve,separated,shelter};
if(node)module.exports=api;
else root.LensCrownRelay=api;
})(globalThis);
