(function(root){
'use strict';
// Carry the same units from the opening to the next threshold. The path
// advances only while a target can move. Each bind is a fresh roll on a
// landed attack, independent of the damage and dodge streams.
const node=typeof module==='object'&&module.exports;
const S=node?require('./schedule'):root.LensSchedule;
const P=node?require('./planner'):root.LensPlanner;
const T=node?require('./transit'):root.LensTransit;
const U=node?require('./sermon'):root.LensSermon;
const W=node?require('./sermon-front'):root.LensSermonFront;
const V=node?require('./crown-truth'):root.LensCrownTruth;
const {fr,FPS}=node?require('./ferry'):root.LensFerry;
const eps=1e-8,sec=t=>t/FPS;
const keyOf=pos=>T.tileKey(pos.map(x=>Math.floor(x+.5+eps)));
const nameOf=m=>m.spec.u.name;
const where=q=>S.coord(q.pos)+P.ARROW[q.dir];
const direct=k=>S.coord(T.cell(k));
const wait=Object.freeze({bindSeed:817,maxSecond:90});
const amount=(n,lo,hi,other)=>Number.isFinite(n)?Math.max(lo,Math.min(hi,n)):other;
function stats(spec){
  if(!spec||spec.u.name!=='伊桑')return null;
  const {one,ability,gear}=spec.kit;
  const base=one.prob??0;
  const skill=spec.u.c.skill===2?Math.min(1,base*(ability.talent_scale||1)):base;
  const duration=fr(one.frozen_duration||0);
  const slow=Math.min(1,Math.max(0,-(gear.move_speed||0)));
  return {base,skill,duration,slow,module:spec.u.c.module||'',known:!!spec.u.c.known};
}
function random(n){
  let s=n>>>0;
  return ()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296;};
}
function route(set,build,opts={}){
  const {ctx,z,road}=set,{k,need}=z;
  const last=opts.last??1,until=k.portions[last].b;
  const rules=stats(build.moves.find(m=>m.name==='伊桑')?.spec);
  const trace=!!opts.trace,rand=random(opts.bindSeed??wait.bindSeed);
  const units=100;
  const state={build,until,rules,position,advance,hit,leak:null,age:0,
    windows:k.portions.map(({a,b})=>({a,b,begin:null,end:null,attacks:0,active:0,
      locked:0,slowed:0,walk:0,hidden:0,first:null,hit:null,rolls:0,misses:0,furthest:0})),
    rolls:[],steps:[],changes:[],failed:null,stop:null};
  let age=0,hold=0,ethan=null,i=-1,prior='',seen=0,failures=0;
  function position(t,all,rows){
    if(t===0)ethan=all.find(p=>p.m&&p.u.name==='伊桑');
    i=road.ticks[t];
    if(i<0)return null;
    const w=state.windows[i];
    if(w.begin==null){
      w.begin=age/units;
      Object.assign(rows[i],{frames:0,missed:0,hidden:0,hold:0});
    }
    if(state.leak!=null||age>=need.raw*units){
      state.leak??=t;return null;
    }
    const at=U.walk(ctx,age/units);
    if(!at){state.leak=t;return null;}
    if(at.hidden)return null;
    const key=keyOf(at.pos);
    if(ethan?.up&&ethan.cover.has(key)&&w.enter==null){
      w.enter=t;
      // An ambusher may have just attacked a passing mob. Vary the
      // remaining interval without changing skill readiness.
      const cooldown=Math.round(amount(opts.offset,0,fr(8),0));
      if(cooldown)ethan.ready=Math.max(ethan.ready,t+cooldown);
    }
    rows[i].frames++;
    return {x:at.pos[0],y:at.pos[1],key,taken:1,layers:0,i};
  }
  function hit(t,p,type,foe){
    if(p!==ethan||type!=='phys'||!rules)return;
    const w=state.windows[i];
    const chance=p.using?rules.skill:rules.base;
    const roll=rand(),seq=seen++;
    const eligible=roll<chance&&rules.duration>0;
    const success=!!(opts.control!==false&&eligible&&seq>=(opts.misses||0));
    if(success){
      hold=Math.max(hold,t+rules.duration);w.rolls++;failures=0;
    }else{
      w.misses++;failures++;
      w.furthest=Math.max(w.furthest,failures);
    }
    w.first??=t;
    w.attacks++;w.active+=+p.using;
    if(trace)state.rolls.push({t,i,key:foe.pos.key,active:p.using,roll,chance,success,end:success?hold:null});
  }
  function advance(t,f,rows){
    if(i<0)return false;
    const w=state.windows[i],p=f.pos;
    if(state.leak!=null){
      state.failed='进门';state.stop=state.leak;return true;
    }
    const bound=!!p&&t<hold;
    const slow=p&&rules&&ethan?.up&&opts.control!==false&&ethan.cover.has(p.key)?rules.slow:0;
    const paused=p&&t<state.slowUntil;
    // A physical block and a successful bind overlap rather than adding
    // their durations. A defender killed on this frame cannot keep holding.
    const blocked=!!(p&&f.bound?.up&&!f.bound.dead&&!f.bound.withdrew);
    const step=bound||blocked?0:Math.round(units*(1-slow)*(paused?.2:1));
    const key=p?.key??null;
    const kind=!p?'传送':blocked?'阻挡':bound?'束缚':paused?'停顿':slow?'减速':'移动';
    if(!p){w.hidden++;rows[i].hidden++;}
    else if(blocked){
      w.blocked=(w.blocked||0)+1;
      if(bound)w.together=(w.together||0)+1;
      rows[i].hold++;
    }else if(bound){w.locked++;rows[i].hold++;}
    else if(slow||paused)w.slowed++;
    else w.walk++;
    if(trace){
      const id=[i,key,kind].join('/');
      if(id!==prior){
        prior=id;
        state.changes.push({t,i,key,kind,age:age/units});
      }
      if(opts.frames)state.steps.push({t,i,key,kind,age,step});
    }
    age+=step;state.age=w.end=age/units;w.stop=t+1;
    if(rows[i].met!=null){
      w.hit=t;
      if(i===last||t+1!==w.b){
        state.stop=t+1;
        if(i!==last)state.failed='前一段血线改变';
        return true;
      }
    }else if(t+1>=w.b){
      state.stop=t+1;state.failed=i===last?'观察期结束':'前一段伤害不足';return true;
    }
    if(age>=need.raw*units){
      state.leak=t+1;state.failed='进门';state.stop=t+1;return true;
    }
    return false;
  }
  return state;
}


// Retain the ship manifest and the time spent on each ship. Only the
// vulnerable interval before the next trigger changes. Later intervals
// are tentative, used here to validate the passengers' return budget.
function retime(set,index,gap){
  const {ctx,z,road,opts}=set,{plan,k}=z;
  const before=k.portions[index];
  const delta=gap-(before.b-before.a);
  const waves=plan.waves.map((w,i)=>{
    const d=i<index?0:delta;
    return {...w,start:w.start+d,shift:w.shift+d,next:w.next+(i+1>=index?delta:0),
      people:w.people.map(p=>({...p,at:p.at+d,carry:p.carry+d}))};
  });
  const sent=waves.flatMap(w=>w.people);
  const extra=plan.cfg.extra.slice();extra[index-1]=gap;
  const shifted={...plan,waves,sent,cfg:{...plan.cfg,extra},ko:plan.ko+delta};
  const cfg={...opts,first:sec(k.first-k.open)};
  const times=U.gates(ctx,shifted,cfg);
  const status={...z,plan:shifted,k:times,need:U.limits(ctx,times),files:[road.file,z.files[1]]};
  return W.prepare(ctx,status,null,cfg);
}
function labels(set,move){
  if(!move||move.spec.u.block!==0)return [];
  const spaces=set.ctx.base.spaces.filter(q=>q.type==='ground'&&!set.road.shut.has(q.key)&&
    !set.opts.busy?.includes(q.key)&&(!set.blocked.has(q.key)||set.blocked.get(q.key)==='会改变阻挡位置'));
  const results=[];
  for(const q of spaces){
    const choices=new Set();
    for(let d=0;d<4;d++){
      const shape=P.shape(set.ctx.base,move.spec,q,d);
      const bins=[...set.road.stations.keys()].filter(k=>shape.idle.has(k));
      if(!bins.length)continue;
      const tag=bins.join('/');
      if(choices.has(tag)&&!(q.key===move.key&&d===move.dir))continue;
      choices.add(tag);
      const m={...move,...shape};
      results.push({...m,label:where(m),bins});
    }
  }
  return results;
}
function stations(set,loan){
  if(!loan||loan.reason||!V.medic(loan.spec.u)||loan.slot.boat!==2)return [];
  const {ctx,road,opts}=set;
  const available=ctx.base.spaces.filter(q=>{
    if(opts.busy?.includes(q.key)||road.file.medic?.key===q.key)return false;
    // A second-ship tile is not safe if an action is very late.
    return !road.shut.get(q.key)?.waves.includes(1);
  });
  const ground=available.filter(q=>q.type==='ground'&&!set.blocked.has(q.key));
  const out=[];
  for(const q of available.filter(a=>a.type==='high')){
    const opened=new Set();
    for(let d=0;d<4;d++){
      const shape=P.shape(ctx.base,loan.spec,q,d);
      for(const low of ground){
        if(opened.has(low.key)||!shape.idle.has(low.key))continue;
        const active=P.keys(ctx.board,loan.spec.u.active,low.pos,0);
        const bins=[...road.stations.keys()].filter(k=>active.has(k)&&road.stations.get(k)[1]);
        if(!bins.length)continue;
        opened.add(low.key);
        out.push({...shape,active,core:low,bins,loan,name:loan.spec.u.name,label:where(shape)+' · '+direct(low.key)});
      }
    }
  }
  return out;
}
function opening(view,opts={}){
  const fail=reason=>({ok:false,reason});
  if(!view?.stable||!view.result?.build.ok)return fail('先解决开场的费用与校时');
  if(view.result.rows[0].met==null)return fail('第一段未到 75%，不能推算第二次出场');
  const {set}=view,{k,plan}=set.z;
  if(view.result.rows[0].met+1!==k.first)return fail('请按命中时刻校准首船');
  if(plan.receipt?.i>0)return fail('已观察到后续船次，保留当前记录');
  if(set.guard?.drop<k.trips[0].stop)return fail('先保留首船离场前的实战阻挡');
  const horizon=fr(amount(opts.maxSecond,10,180,wait.maxSecond));
  const trial=retime(set,1,horizon);
  const order=W.restore(trial,view.result.order.map(m=>({name:m.name,label:m.label,help:!!m.loan})));
  if(!order)return fail('开场站位与新路线冲突');
  const fixed=W.book(trial,order);
  if(!fixed.ok)return fail(fixed.faults[0].why);
  const ethan=order.find(m=>m.name==='伊桑');
  const seats=ethan&&!ethan.loan?labels(trial,ethan):[];
  const loan=W.relief(trial).find(v=>v.spec.u.name==='Mon3tr');
  const pairs=set.opts.skip?.includes('Mon3tr')||set.opts.helpers===0?[]:stations(trial,loan);
  const ready=fixed.exits.find(q=>q.name==='Mon3tr')?.ready;
  const ticket=trial.z.k.trips[0].stop;
  return {ok:true,set:trial,fixed,order,ethan,seats,pairs,ready,ticket,base:set,loan,
    rules:stats(ethan?.spec),horizon,kick:k.first,goal:k.portions[1].b};
}


function ledger(set,build){
  const {spacing,seats,dp,rate,cap}=set,{rows,exits,faults}=build;
  const {plan,k}=set.z,{receipt,cfg}=plan;
  const issue=(t,why,short=0)=>faults.push({t,why,short});
  rows.sort((a,b)=>a.at-b.at);
  let money=dp,at=0,peak=0;
  const roll=t=>{money=Math.min(cap,money+sec(t-at)*rate);at=t;};
  const times=rows.map(row=>({at:row.at,row,order:1}));
  for(const e of exits)times.push({at:e.t,exit:e,order:1});
  if(receipt){
    const start=k.trips[receipt.i];
    const t=start.start+receipt.now;
    const paid=rows.some(q=>q.at===t&&q.boat===receipt.i&&
      start.people.slice(0,receipt.length).some(p=>p.u.name===q.name));
    times.push({at:t,mark:true,order:paid?2:0});
  }
  let next=-Infinity;
  times.sort((a,b)=>a.at-b.at||a.order-b.order);
  for(const {at:t,row,exit,mark} of times){
    roll(t);
    if(mark){
      build.seen=money;money=Math.min(money,receipt.money);continue;
    }
    if(t<next)issue(t,(row||exit).name+' 与上一步太近');
    next=t+spacing;
    if(exit){
      if(exit.ready>exit.slot)issue(t,exit.name+' 没有冷却完');
      continue;
    }
    money-=row.price;
    if(Math.abs(money)<eps)money=0;
    row.bank=money;
    const needed=t>=k.first?cfg.reserve:0;
    if(money<needed-eps)issue(t,row.name+' 费用不足',Math.ceil(needed-money-eps));
    const present=rows.filter(q=>q.at<=t&&q.off>t);
    row.used=present.filter(q=>q.kind!=='core').length;
    peak=Math.max(peak,row.used);
    if(row.used>seats)issue(t,row.name+' 没有部署位');
    if(present.some(q=>q!==row&&(q.key===row.key||q.name===row.name)))issue(t,row.name+' 站位重叠');
  }
  roll(k.ko);
  faults.sort((a,b)=>a.t-b.t);
  Object.assign(build,{ok:!faults.length,peak,finish:money});
  return build;
}
// Read the local fire clock, without peeking at future healing success.
// The safer trigger is the expiry of an imminent cross, observed from the
// sidelines. Cured fires make the extra wait optional.
function danger(scene,pair){
  if(!pair)return null;
  const possible=Math.max(scene.ready??0,scene.ticket+scene.set.spacing);
  const k=scene.set.z.k;
  let latest=null;
  for(const q of k.flames){
    if(q.i===2||q.until<possible||q.until>possible+fr(12)||!U.touches(q,pair.pos))continue;
    if(!latest||latest.t<q.until)latest={t:q.until,key:q.key,id:q.id};
  }
  return latest;
}
function allocate(scene,seat,pair,opts={}){
  const {set,fixed,ticket,ready,loan}=scene,{k}=set.z;
  const moves=fixed.moves.slice();
  const rows=fixed.rows.map(q=>({...q}));
  const exits=fixed.exits.map(q=>({...q})),faults=[];
  const build={...fixed,rows,exits,faults,moves};
  if(seat){
    const i=moves.findIndex(m=>m.name==='伊桑');
    const p=rows.find(o=>o.name==='伊桑');
    if(i<0||!p||p.kind!=='unit'||!scene.seats.includes(seat))throw Error('Unknown control placement');
    moves[i]={...moves[i],...seat};
    p.key=seat.key;
  }
  if(pair){
    if(!scene.pairs.includes(pair))throw Error('Unknown return placement');
    const {spacing}=set;
    const {u}=pair.spec;
    const boat=rows.find(q=>q.kind==='boat'&&q.name===u.name);
    const count=loan.prior+Number(ready!=null);
    const fee=Math.floor(u.v.dp*(1+.5*Math.min(2,count))+eps);
    const total=Math.floor(u.v.dp*(1+.5*Math.min(2,count+1))+eps);
    const flare=danger(scene,pair);
    const away=opts.avoid&&flare?flare.t+fr(.5):0;
    const at=Math.max(ready??0,ticket+spacing,away)+fr(amount(opts.returnDelay,0,45,0));
    const core=at+Math.max(spacing,fr(amount(opts.coreGap,0,6,0)));
    const off=k.portions[1].b+spacing;
    const start=sec(at)+Math.max(.33,u.freeze||0);
    const cast=Math.max(start,sec(at)+(pair.spec.ready||0));
    const m={...pair,at:sec(at),coreAt:sec(core),start,cast,price:fee,
      notBefore:0,chargeAt:cast,leave:sec(off),returning:true};
    const left=exits.find(q=>q.name===u.name);
    if(left){
      left.slot=at;left.fee=fee;left.boat=null;
    }
    moves.push(m);
    rows.push({name:u.name,key:m.key,kind:'return',at,off,price:fee});
    rows.push({name:'重构体',key:pair.core.key,kind:'core',at:core,off,price:V.cost,returning:true});
    boat.price=total;
    exits.push({name:u.name,t:off,ready:off+fr(u.v.redeploy),slot:boat.at,fee:total,boat:boat.boat});
    build.repeat={at,core,off,flare,away,price:fee,total,slot:boat.at,high:m.key,low:pair.core.key};
    if(core>=off)faults.push({t:core,why:'来不及放重构体'});
    if(!left)build.core={at:sec(core),price:V.cost};
  }
  return ledger(set,build);
}


function simulate(scene,seat,pair,opts={}){
  const build=allocate(scene,seat,pair,opts);
  const path=route(scene.set,build,opts);
  const result=W.trial(scene.set,scene.order,opts,path);
  const row=result.rows[1];
  return {path,result,rules:{...opts},met:row.met,spent:row.met==null?null:row.met+1-row.a,
    ok:row.met!=null&&build.ok&&!path.failed,paid:row.paid};
}


function finish(scene,seat,pair,opts={},pass=null){
  const input={scene,seat,pair};
  const opening=pass??simulate(scene,seat,pair,opts);
  if(!opening.ok)return {...opening,input,set:scene.set,stable:false};
  const shifted=retime(scene.set,1,opening.spent);
  const fixed=W.book(shifted,scene.order);
  const plan={...scene,set:shifted,fixed};
  const replay=simulate(plan,seat,pair,opts);
  const stable=replay.met===opening.met&&replay.path.age===opening.path.age&&
    Math.abs(replay.result.rows[1].sum-opening.result.rows[1].sum)<eps;
  return {...replay,input,set:shifted,stable,ok:replay.ok&&stable};
}


// Rank shared attack cells, not realizations of the random bind stream.
// A bind before the medic can reach the target can cost an entire cycle.
function combinations(scene){
  const {set,seats,pairs,fixed}=scene;
  const fixedKeys=new Set(fixed.rows.filter(o=>o.off>scene.ticket&&o.kind!=='boat'&&o.name!=='伊桑').map(o=>o.key));
  const choices=[],order=[...set.road.stations.keys()].filter(k=>set.road.stations.get(k)[1]);
  const reach=seats.length?seats:[null];
  const anchors=pairs.length?pairs:[null];
  for(const seat of reach)for(const pair of anchors){
    if(seat&&fixedKeys.has(seat.key))continue;
    if(pair&&(fixedKeys.has(pair.key)||fixedKeys.has(pair.core.key)||seat?.key===pair.core.key))continue;
    const watched=seat?.bins||order;
    const strike=pair?.bins||order;
    const shared=order.filter(k=>watched.includes(k)&&strike.includes(k));
    const begin=order.indexOf(shared[0]);
    if(begin<0)continue;
    const before=order.slice(0,begin).filter(k=>watched.includes(k));
    const cells=order.filter(k=>watched.includes(k));
    const centre=T.cell(shared[0]);
    const delta=seat?Math.abs(seat.pos[0]-centre[0])+Math.abs(seat.pos[1]-centre[1]):0;
    // An extra cell behind the first overlap can catch a failed roll.
    const score=shared.length*100-before.length*50-begin*4-delta*2+cells.length;
    choices.push({seat,pair,shared,before,score});
  }
  choices.sort((a,b)=>b.score-a.score);
  return choices;
}
function point(view,t){
  const {path}=view;
  if(!path)return null;
  const a=path.steps;
  let lo=0,hi=a.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(a[mid].t<=t)lo=mid+1;
    else hi=mid;
  }
  if(!lo)return {age:0,kind:'入定',key:null};
  const p=a[lo-1];
  if(t===p.t)return {age:p.age/100,key:p.key,kind:p.kind};
  return {age:(p.age+p.step)/100,key:null,kind:path.leak!=null&&t>=path.leak?'进门':'无敌'};
}
function recommend(scene){
  if(!scene.ok)return scene;
  const choices=combinations(scene);
  const d=choices[0];
  if(!d||!d.seat&&!d.pair)return {ok:false,reason:'需要留守的伊桑，或一位能提前回场的第三趟乘客 Mon3tr'};
  const hints=choices.filter(o=>o.pair===d.pair);
  const earlier=hints.find(o=>o.before.length&&o.seat?.key===d.seat?.key);
  const pick=(o,props={})=>({seat:o?.seat||null,pair:o?.pair||null,avoid:true,control:true,...props});
  const compare=[pick(d)];
  if(d.pair&&danger(scene,d.pair))compare.push(pick(d,{avoid:false}));
  if(earlier)compare.push(pick(earlier));
  if(d.pair)compare.push(pick(d,{pair:null}));
  if(d.seat)compare.push(pick(d,{control:false}));
  return {ok:true,choices,hints,d,compare,earlier};
}

const api={stats,route,retime,labels,stations,opening,ledger,allocate,simulate,finish,danger,combinations,point,recommend};
if(node)module.exports=api;
else root.LensSermonBind=api;
})(globalThis);
