(function(root){
'use strict';
// Bring the same first-board clock to the third ferry, the first KO and
// the other bank. Never use the HP remaining on one board as a proxy for
// the survival of the rest of the team.
const node=typeof module==='object'&&module.exports;
const S=node?require('./schedule'):root.LensSchedule;
const P=node?require('./planner'):root.LensPlanner;
const T=node?require('./transit'):root.LensTransit;
const L=node?require('./lotus'):root.LensLotus;
const V=node?require('./crown-truth'):root.LensCrownTruth;
const F=node?require('./ferry'):root.LensFerry;
const U=node?require('./sermon'):root.LensSermon;
const W=node?require('./sermon-front'):root.LensSermonFront;
const A=node?require('./sermon-bind'):root.LensSermonBind;
const N=node?require('./sermon-run'):root.LensSermonRun;
const J=node?require('./sermon-guide'):root.LensSermonGuide;
const Y=node?require('./sermon-sweep'):root.LensSermonSweep;
const {fr,FPS}=F,sec=t=>t/FPS,eps=1e-8;
const limits=(q,min,max,other)=>Number.isFinite(q)?Math.max(min,Math.min(max,q)):other;
const label=p=>S.coord(p.pos)+P.ARROW[p.dir];
const fail=reason=>({ok:false,reason});
const fee=(u,prior)=>Math.floor(u.v.dp*(1+Math.min(2,prior)*.5)+eps);
const keyOf=p=>T.tileKey(p.pos.map(x=>Math.floor(x+.5+eps)));
// Re-sail a manifest even if the removed rider was last. The first
// successful load changes the speed for every subsequent contact.
function sail(w,cfg,crew){
  const sailing={stacks:cfg.stacks,shadow:cfg.shadow[w.i]||[],record:true};
  const {lane}=w;
  const draft=F.sail(lane,crew.map(p=>p.name),sailing);
  const orders=[];
  for(const p of crew){
    const site=draft.sites.find(a=>a.name===p.name);
    if(!site?.selected||site.full)return null;
    const contact=lane.spawn+site.contact;
    const time=contact-cfg.lead;
    if(time<0||orders.length&&time-orders.at(-1).time<cfg.spacing||
       orders.filter(o=>o.depart>time).length>=cfg.flex)return null;
    orders.push({...p,time,contact,entry:lane.spawn+site.entry,depart:contact+3});
  }
  const selections=orders.map(p=>({at:p.name,deployed:p.time-lane.spawn}));
  const lo=F.sail(lane,selections,sailing);
  for(const p of orders){
    const site=lo.sites.find(a=>a.name===p.name);
    if(!site?.selected||site.mark+lane.spawn!==p.contact||site.leave+lane.spawn!==p.depart)return null;
  }
  return {...w,lo,people:orders};
}
function prepare(view,opts={}){
  if(!view?.ok||!view.stable||view.result.rows[1].met+1!==view.set.z.k.trips[1].start)
    return fail('先在「续接」稳定到达 50%');
  const {set,result:r}=view,{ctx,z}=set,{plan,k}=z;
  const u=ctx.crew.find(o=>o.name==='阿米娅');
  if(!u||u.c.skill!==3||!u.skill||u.skill.name!=='奇美拉'||set.opts.skip?.includes(u.name))
    return fail('需要带三技能「奇美拉」的术师阿米娅');
  const prior=plan.sent.find(o=>o.u.name===u.name);
  if(prior&&prior.boat!==2)return fail('阿米娅已在前两趟上船');
  if(prior&&plan.cfg.pins[prior.j])return fail('已指定阿米娅的船次，请保留原安排');
  if(z.plan.receipt?.gone.includes(u.name)||set.opts.missing?.includes(u.name)||
     r.build.rows.some(q=>q.name===u.name&&q.kind!=='boat'))return fail('阿米娅已有其他任务或不在手牌');
  const j=plan.cfg.crew.findIndex(o=>o.name===u.name);
  const old=prior?.prior??plan.cfg.before[j]??0;
  if(prior&&prior.price!==fee(u,old))return fail('阿米娅的卡费已手动修改，需要核对下次费用');
  const w=plan.waves[2];
  const third=sail(w,plan.cfg,w.people.filter(o=>o.u!==u));
  if(!third)return fail('留人后第三趟的接触时刻不再可用');
  const kept=new Set(z.final.filter(p=>p!==u).map(p=>p.name));
  const spec=V.describe(L.describe(u));
  if(!spec.powerKit)return fail('当前阿米娅技能还没有真伤参数');
  const phases=plan.waves.slice(0,2).concat(third);
  const reserved=new Set(r.build.rows.filter(o=>o.kind!=='boat'&&o.off>k.trips[1].start+set.spacing)
    .map(o=>o.key));
  const spots=ctx.base.spaces.filter(p=>p.type==='high'&&!reserved.has(p.key)&&
    !set.opts.busy?.includes(p.key));
  if(!spots.length)return fail('前场没有可用高台');
  const since=fr(ctx.boss.eta)-fr(ctx.boss.enter);
  const keys=[];
  // Second gate is already known. Only inspect the route that is left.
  for(let t=view.path.age;t<since;t++){
    const p=U.walk(ctx,t);
    if(p&&!p.hidden&&!keys.includes(keyOf(p)))keys.push(keyOf(p));
  }
  const hot=new Set(r.fires.patients.filter(p=>p.saved&&p.stop<k.trips[1].start)
    .map(p=>p.key+'/'+p.t));
  const first=Math.max(k.trips[1].start+set.spacing*2,k.first+(prior?.ready??0));
  const rules={...view.rules,...opts};
  const limit=fr(limits(opts.limit,20,180,100));
  return {ok:true,view,ctx,set,phases,u,spec,old,spots,keys,kept,hot,rules,limit,
    first,removed:!!prior,saved:w.lo.finish-third.lo.finish};
}


// All times carried in the manifest are relative to the first ship.
// All board rows are absolute battle frames.
function clock(scene,g3,g4){
  const {ctx,set,phases,kept}=scene,{z}=set,{plan,k}=z;
  const extra=[plan.cfg.extra[0],g3,g4];
  let at=0;
  const waves=phases.map((p,i)=>{
    const start=at,shift=start+p.lo.finish;
    at=shift+extra[i];
    const people=p.people.map(o=>({...o,at:start+o.time,carry:start+o.depart}));
    return {...p,start,shift,next:at,people};
  });
  if(waves[1].start+k.first!==k.trips[1].start)throw Error('Opening changed');
  const sent=waves.flatMap(p=>p.people);
  const manifest={...plan,waves,sent,count:sent.length,ko:at,cfg:{...plan.cfg,extra}};
  const cfg={...set.opts,first:sec(k.first-k.open)};
  const timer=U.gates(ctx,manifest,cfg);
  const final=sent.filter(p=>kept.has(p.u.name)).map(p=>p.u);
  const status={...z,plan:manifest,k:timer,need:U.limits(ctx,timer),final,left:U.reserve(ctx,manifest)};
  return W.prepare(ctx,status,null,cfg);
}
function proposed(scene,set,second=false){
  const {first,u}=scene,{k}=set.z,{spacing}=set;
  if(!second)return first;
  const w=k.trips[2];
  return Math.max(w.stop+spacing,w.start+spacing+fr(u.v.redeploy));
}
function positions(scene,set,second=false){
  const {ctx,spots,spec,keys,hot,rules}=scene;
  const {k}=set.z;
  const ready=proposed(scene,set,second);
  const lag=fr(limits(second?rules.lastDelay:rules.firstDelay,0,60,0));
  const target=second?k.trips[2].stop:k.trips[1].stop;
  const limit=target+fr(second?35:24);
  const slots=[];
  // The visible flame interval is clipped to the board transition.
  // Forced removal has no expiry burst. Use the intrinsic 50 s fuse to
  // make the same deployment decision before and after the KO retime.
  const flames=k.flames.filter(q=>q.i!==2).map(q=>({...q,until:q.t+fr(F.D.fire.time)}));
  for(const p of spots){
    const risks=flames.filter(q=>q.until>=ready&&q.until<=limit&&
      U.touches(q,p.pos)&&!hot.has(q.key+'/'+q.t));
    const flare=risks.at(-1);
    const delay=flare&&rules.waitFire!==false?flare.until+fr(.5)-ready:0;
    const at=ready+delay+lag;
    const tried=new Set();
    for(let dir=0;dir<4;dir++){
      const m=P.shape(ctx.base,spec,p,dir);
      const seen=keys.filter(key=>m.idle.has(key));
      const reach=keys.filter(key=>m.active.has(key));
      if(!reach.length)continue;
      const signature=seen.join('/')+'|'+reach.join('/');
      if(tried.has(signature))continue;
      tried.add(signature);
      // A newly returned Amiya needs an ordinary target to charge. Include
      // extra tiles downstream, but do not pay for them with a late start.
      const active=reach.reduce((n,key)=>n+1/(1+keys.indexOf(key)),0);
      const common=seen.reduce((n,key)=>n+1/(1+keys.indexOf(key)),0);
      const value=16*common+10*active-sec(Math.max(0,at-target))*1.6;
      slots.push({m,label:label(m),at,ready,wait:delay,flare,risks,seen,reach,value});
    }
  }
  return slots.sort((a,b)=>b.value-a.value||a.m.key-b.m.key||a.m.dir-b.m.dir);
}
function select(scene,set,second=false){
  const menu=positions(scene,set,second);
  const key=second?scene.rules.lastSite:scene.rules.firstSite;
  return {menu,choice:key?menu.find(q=>q.label===key):menu[0]};
}
function enroll(scene,slot,off,count){
  const {u,spec}=scene;
  const {m,at}=slot;
  const price=fee(u,scene.old+count);
  const start=sec(at)+Math.max(.33,u.freeze||0);
  const charge=Math.max(start,sec(at)+(u.skill.delay||0));
  return {...m,name:u.name,label:label(m),price,at:sec(at),start,cast:charge,
    chargeAt:charge,notBefore:0,leave:sec(off),returning:!!count};
}


function book(scene,set,one,two){
  const {view,u}=scene;
  const {k}=set.z,old=view.result.build,prior=view.set.z.k;
  const moves=old.moves.slice(),rows=[],faults=[];
  const note=(t,why)=>faults.push({t,why});
  const people=k.trips[2].people,third=k.trips[2];
  for(const r of old.rows){
    if(r.boat===2){
      const fresh=people.find(q=>q.u.name===r.name);
      if(!fresh)continue;
      rows.push({...r,at:third.start+fresh.time,off:third.start+fresh.depart});
    }else rows.push({...r,off:r.off===prior.ko?k.ko:r.off});
  }
  const exits=old.exits.map(q=>{
    if(q.boat!==2)return {...q};
    const seat=rows.find(o=>o.name===q.name&&o.boat===2);
    if(!seat)note(q.t,q.name+' 缺少预定座位');
    return {...q,slot:seat?.at??0};
  });
  const off=third.start+set.spacing;
  const earlier=enroll(scene,one,off,0);
  if(one.at>=third.start)note(one.at,'来不及提前部署阿米娅');
  if(third.lo.sites.some(q=>q.key===earlier.key&&!q.full&&q.contact!=null&&
    third.start+third.lane.spawn+q.contact<off))note(off,'阿米娅提前接触莲座');
  moves.push(earlier);
  rows.push({name:u.name,key:earlier.key,kind:'unit',at:one.at,off,price:earlier.price});
  const next=off+fr(u.v.redeploy);
  const exit={name:u.name,t:off,ready:next,slot:two?.at??next,fee:fee(u,scene.old+1),boat:null};
  exits.push(exit);
  if(two){
    const later=enroll(scene,two,k.ko,1);
    if(two.at>=k.ko)note(two.at,'第二次部署已超出最后一段');
    if(two.at<third.stop+set.spacing)note(two.at,'第三趟尚未离场');
    moves.push(later);
    rows.push({name:u.name,key:later.key,kind:'return',at:two.at,off:k.ko,price:later.price});
  }
  const build=A.ledger(set,{...old,moves,rows,exits,faults,exit,repeat:old.repeat?{...old.repeat}:null});
  if(build.repeat)build.repeat.slot=rows.find(a=>a.name==='Mon3tr'&&a.boat===2)?.at??null;
  for(const p of set.z.plan.sent){
    const seat=rows.find(q=>q.name===p.u.name&&q.kind==='boat');
    const count=exits.filter(e=>e.name===p.u.name).length;
    p.prior=Math.min(2,p.prior+count);
    p.price=seat.price;p.bank=seat.bank;
  }
  set.z.plan.dp=build.finish;
  return build;
}
function play(scene,g3,g4,last=3){
  const set=clock(scene,g3,g4);
  const one=select(scene,set,false);
  let two=last===3?select(scene,set,true):null;
  // The extra anti-air team can finish before the second redeployment.
  // Replay the shorter schedule without reserving a post-KO card or tap.
  if(scene.rules.sky&&two?.choice?.at>=set.z.k.ko)two=null;
  if(!one.choice||two&&!two.choice)return fail('空余高台无法覆盖剩余路线');
  const build=book(scene,set,one.choice,two?.choice);
  const cfg={...scene.rules,last};
  const path=A.route(set,build,cfg);
  const result=W.trial(set,build.moves,cfg,path);
  const w=result.rows[last];
  const span=w.met==null?null:w.met+1-w.a;
  const stable=span!=null&&!path.failed&&build.ok;
  const reason=build.faults[0]?.why||path.failed||(span==null?'未到血线':'');
  return {set,result,path,ok:stable,stable,last,one,two,span,reason};
}
function close(scene){
  if(!scene.ok)return scene;
  const first=play(scene,scene.limit,scene.limit,2);
  if(!first.ok)return first;
  const second=play(scene,first.span,scene.limit,3);
  if(!second.ok)return second;
  const done=play(scene,first.span,second.span,3);
  if(!done.ok)return done;
  const same=done.span===second.span&&done.path.age===second.path.age&&
    done.result.rows.every((v,i)=>Math.abs(v.sum-second.result.rows[i].sum)<eps)&&
    Math.abs(first.result.rows[2].sum-done.result.rows[2].sum)<eps;
  if(!same||!done.result.ok)return {...done,ok:false,stable:false,reason:'校时后结果变化，请以实际命中为准'};
  return done;
}


// Credit only explicit, observed-in-the-replay manual withdrawals. Neither a
// ferry disappearing nor the board change is treated as a player retreat.
// Replay the cap at each credit and card. A hand correction always wins.
function settle(view,credit=true){
  const {set,result:r}=view,{z,rate,cap}=set,{k,plan}=z;
  const {rows,exits}=r.build;
  const {receipt}=plan;
  const diary=rows.map(q=>({t:q.at,row:q,priority:1}));
  for(const e of exits){
    const paid=rows.find(q=>q.name===e.name&&q.off===e.t&&
      ['unit','help','return'].includes(q.kind));
    if(!paid)continue;
    const actor=r.all.find(a=>a.name===e.name&&a.at===paid.at);
    if(!actor||actor.off!==e.t||actor.death!=null||actor.forced)continue;
    const u=set.ctx.crew.find(p=>p.name===e.name);
    if(!u)continue;
    const value=Math.floor(Math.min(paid.price*.5,u.v.dp));
    if(credit&&value>0)diary.push({t:e.t,refund:value,name:e.name,priority:1});
  }
  if(receipt){
    const w=k.trips[receipt.i],t=w.start+receipt.now;
    const paid=w.people.slice(0,receipt.length).some(p=>p.time===receipt.now);
    diary.push({t,receipt,priority:paid?2:0});
  }
  let balance=set.dp,clock=0,nominal=0;
  const receipts=[],payments=[];
  function tick(t,inc=0){
    balance=Math.min(cap,balance+rate*sec(t-clock)+inc);
    if(Math.abs(balance)<eps)balance=0;
    clock=t;
  }
  for(const q of diary.sort((a,b)=>a.t-b.t||a.priority-b.priority)){
    tick(q.t);
    if(q.receipt)balance=Math.min(balance,q.receipt.money);
    if(q.refund){
      nominal+=q.refund;
      tick(q.t,q.refund);
      receipts.push({t:q.t,name:q.name,value:q.refund,bank:balance});
    }
    if(q.row){
      tick(q.t,-q.row.price);
      payments.push({t:q.t,name:q.row.name,bank:balance});
    }
  }
  tick(k.ko);
  const finish=balance;
  tick(k.transfer);
  const lower=Math.min(cap,r.build.finish+rate*sec(k.transfer-k.ko));
  return {receipts,payments,nominal,finish,limit:balance,lower};
}


// PRTS describes a reset of remaining cooldowns at the map change.
// Prior deployments still determine the next card fee. Fees actually
// read from the new hand can override this per operator.
function transfer(view,opts={}){
  if(!view?.ok||!view.stable||!view.result.ok||view.last!==3)return fail('先核对第一条生命和三趟莲座');
  const {set,result:r}=view,{ctx,z}=set,{k}=z;
  const wallet=settle(view,opts.refund!==false),{limit}=wallet;
  const policy={dp:limits(opts.dp,0,limit,limit),rate:set.rate,spacing:sec(set.spacing),
    reserve:Math.floor(limits(opts.reserve,0,ctx.view.cap,set.opts.reserve??0)),wait:!!opts.wait,delay:set.opts.delay??0,tap:set.opts.tap??.3,
    credit:opts.credit!==false,card:opts.card||{},wave:true,roundUp:opts.roundUp??!!set.opts.roundUp};
  const bank=N.prepare(ctx,z,policy);
  const roster=z.plan.sent.filter(p=>z.final.includes(p.u)).map(p=>({
    name:p.u.name,boat:p.boat,key:T.tileKey(p.pos),carried:k.first+p.carry,
    prior:p.prior,paid:p.price,next:bank.prices.get(p.u.name)
  }));
  return {ok:true,ctx,z,policy,roster,limit,wallet};
}
// Frozen search outputs from the pair, budget and cadence training runs.
// Keep existing ranker indices intact and only add to the linked board.
const extra=Object.freeze([
  '玛恩纳:E20→@12.5 伊内丝:E22↑@2 维娜·维多利亚:C22← Mon3tr:E24←/D22@9.25 蕾缪安:D24←@11 维什戴尔:D18→@12',
  '玛恩纳:E20→@14.25 伊内丝:D20↑ 维娜·维多利亚:C22← Mon3tr:E24←/D22@8 蕾缪安:D24←@11.5 维什戴尔:G19→@17',
  '玛恩纳:E20→@11.25 维娜·维多利亚:C22← Mon3tr:E24←/D22@8.75 伊内丝:D20→@3 蕾缪安:D24←@11 维什戴尔:E18→@3.5'
]);
function choose(t,data,progress=()=>{}){
  if(!t.ok)return t;
  const s=N.prepare(t.ctx,t.z,t.policy);
  if(!s.slots)return fail('当前没有空余部署位');
  const formations=data.lines.concat(extra);
  const list=J.nominal(s,formations,count=>progress({count,total:formations.length}));
  const group=J.pick(s,list,data);
  let picked=group?.chosen,source='模型与复测';
  let count=list.length;
  if(!picked||!J.pass(picked.r)){
    const extra=N.solve(s,{width:2,tiles:2,passes:0});
    count+=extra.visits;
    for(const q of [extra.best,extra.basic]){
      if(!q?.order.length)continue;
      const w=Y.opening(s,q.order);
      if(!J.planned(w,q.order.length))continue;
      const r=Y.result(w);
      if(!picked||+J.pass(r)>+J.pass(picked.r)||J.pass(r)===J.pass(picked.r)&&
        (r.hp<picked.r.hp||r.hp===picked.r.hp&&r.slips<picked.r.slips)){
        picked={i:null,a:q.order,r};source='现有乘客重排';
      }
    }
  }
  if(!picked)return fail('没有找到能付费且按时部署的末段排法');
  return {ok:true,s,a:picked.a,index:picked.i,source,count,templates:list.length,
    passed:list.filter(q=>J.pass(q.r)).length};
}
function judge(s,a,variant={}){
  const w=Y.opening(s,a,variant);
  const r=Y.result(w);
  const paid=J.planned(w,a.length);
  return {w,r,paid,ok:J.pass(r)&&paid};
}
function report(t,data,progress=()=>{}){
  const choice=choose(t,data,progress);
  if(!choice.ok)return choice;
  const {s,a,index,source,count,templates,passed}=choice;
  const {w,r,paid,ok}=judge(s,a);
  const check=J.check(s,a);
  const rows=J.factors.filter(([name],i)=>[2,3,4,5,7].includes(i))
    .map(([name,delta])=>{
      const b=J.variant(s,a,delta);
      return {name,ok:b.ok,paid:b.paid,left:b.r.hp,slips:b.r.slips,fall:b.r.fall,pending:b.r.pending};
    });
  const plan=N.show(s,null,w);
  return {ok:true,index,source,count,templates,passed,plan,paid,through:ok,stats:r,
    check,rows,initial:s.dp,roster:t.roster,wait:t.policy.wait,prelude:s.prelude};
}

const api={sail,prepare,clock,proposed,positions,select,book,play,close,transfer,choose,judge,report,settle,extra};
if(node)module.exports=api;
else root.LensSermonChain=api;
})(globalThis);
