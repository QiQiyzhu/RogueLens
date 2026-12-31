(function(root){
// A separate, post-transfer replay. Keep the pre-40 training label and
// the whole-run diary independent from this expanded encounter check.
'use strict';
const node=typeof module==='object'&&module.exports;
const N=node?require('./sermon-run'):root.LensSermonRun;
const Y=node?require('./sermon-sweep'):root.LensSermonSweep;
const B=node?require('./sermon-thunder'):root.LensSermonThunder;
const {fr,FPS,D}=node?require('./ferry'):root.LensFerry;
const S=node?require('./schedule'):root.LensSchedule;
const T=node?require('./transit'):root.LensTransit;
const EPS=1e-7,phase=fr(D.phases[2].interval);
const sec=t=>t/FPS;
const delayGrid=[.5,1,1.5,2,3,4,5,6,8,10];
function seed(s){
  return [['玛恩纳','E22←',24],['维娜·维多利亚','C22←'],['Mon3tr','E24← / D22'],['维什戴尔','D18→']].map(([name,label,hold])=>{
    const spec=s.specs.find(p=>p.u.name===name);
    const loc=spec&&N.menu(s,spec).find(m=>m.label===label);
    if(!loc)throw new Error('示例队员或位置不符');
    return {...loc,hold:hold||0};
  });
}
function outcome(w,count){
  const ride=w.threat.ride,seat=w.threat.units.find(q=>q.seat),down=w.fall!=null;
  const fall=down?fr(w.fall):null,through=fall??w.ended;
  const triggered=through>=phase,second=through>=phase*2;
  const known=(!triggered||w.threat.units.some(q=>!q.seat))&&(!second||!!ride)&&through<phase*3;
  const foes=triggered?w.threat.units.filter(u=>!u.seat):[];
  const slips=foes.filter(q=>q.arrival!=null),active=foes.filter(q=>q.arrival==null&&q.remaining>EPS);
  const left=active.concat(slips);
  const lives=slips.reduce((n,q)=>n+(q.lifeCost||0),0);
  const critical=Math.max(through,...foes.map(q=>fr(q.arrival??q.death??sec(w.ended))));
  // Do not attach strategic value to a late deployment that can only
  // reach a harmless seat after all life-costing enemies have gone.
  const paid=w.deploy.moves.length===count&&!w.deploy.dropped.length&&
    w.deploy.moves.every(m=>fr(m.at)<=critical)&&(!w.deploy.core||fr(w.deploy.core.at)<=critical);
  const riders=ride?.riders||[],early=riders.filter(q=>q.t<=critical).length;
  const losses=w.party.filter(p=>p.dead&&!p.carrier&&fr(p.end)<=critical).length;
  const missed=slips.sort((a,b)=>a.arrival-b.arrival)[0];
  const margin=left.length||!foes.length?null:Math.min(...foes.map(q=>q.eta+q.lag-fr(q.death)));
  return {known,paid,down,fall,triggered,second,critical,losses,early,total:riders.length,
    lives,missed:missed?{name:missed.name,at:fr(missed.arrival),hp:Math.ceil(missed.remaining)}:null,
    escaped:slips.length,active:active.length,margin,ok:!!(paid&&known&&down&&!left.length),
    hp:w.remaining,rest:left.reduce((n,q)=>n+q.remaining,0),
    cost:w.deploy.cost,rideEnd:seat?.arrival!=null?fr(seat.arrival):null,rideKill:seat?.death!=null?fr(seat.death):null};
}
function baseline(s,a,v={}){
  return Y.opening(s,a,{...v,rear:true,limit:150});
}
function snapshot(s,w,n,add=[]){
  const row=N.show(s,null,w);
  row.rear=outcome(w,n);
  row.added=add.map(m=>m.name);
  row.sweep=true;
  row.rows.forEach((p,i)=>{p.counters=w.party[i].counterHits||0;});
  row.stats=Y.result({...w,threat:{...w.threat,units:w.threat.units.filter(q=>!q.seat)}});
  return row;
}
function prefix(w,t){
  const actions=w.commands.filter(v=>v.t<=t).map(v=>[v.name,v.t]);
  const deploy=w.deploy.moves.filter(m=>fr(m.at)<=t).map(m=>[m.name,m.key,m.dir,fr(m.at),m.price]);
  const core=w.deploy.core;
  const shots=w.threat.units.filter(q=>!q.seat).map(q=>[q.id,q.ledger.filter(v=>v.t<=t).map(v=>[v.t,v.by,v.type,v.n])]);
  return JSON.stringify([actions,deploy,core&&fr(core.at)<=t?fr(core.at):null,shots.filter(x=>x[1].length)]);
}
function attempt(s,order,base,extra,reaction=s.opts.reaction??1,v={}){
  const over={...v,rear:true,limit:150};
  const w=Y.attempt({...s,opts:{...s.opts,reaction}},order,base,extra,over);
  const q=outcome(w,order.length+extra.length);
  if(!q.paid||!q.down||!q.known||extra.length&&w===base)return null;
  if(extra.length&&(!Y.unchanged(base,w)||prefix(base,q.fall)!==prefix(w,q.fall)))return null;
  return {w,q,extra,spent:q.cost-base.deploy.cost};
}
function rank(a,b){
  const x=a.q,y=b.q;
  return +y.ok-+x.ok||x.lives-y.lives||x.active-y.active||x.rest-y.rest||
    (b.saved||0)-(a.saved||0)||x.losses-y.losses||x.early-y.early||a.spent-b.spent||
    x.critical-y.critical||(y.margin||0)-(x.margin||0);
}
function shortlist(all,limit){
  const first=[],seen=new Set(),rest=[];
  for(const row of all){
    const key=row.extra.map(q=>q.name).join('+');
    if(seen.has(key))rest.push(row);
    else{first.push(row);seen.add(key);}
  }
  return first.concat(rest).slice(0,limit);
}
function enumerate(s,order,base,opts={},progress=()=>{}){
  const start=outcome(base,order.length);
  const room=s.slots-order.length;
  const candidates=[],tried=new Set();
  let rejected=0;
  const budget=Number.isFinite(opts.budget)?Math.max(0,opts.budget):Infinity;
  const projected=Y.projected(s);
  const pools=s.specs.filter(k=>!order.some(m=>m.spec.u.name===k.u.name))
    .map(k=>N.menu(projected,k,true).filter(m=>!m.med&&!N.conflict(order,m))).filter(a=>a.length);
  function check(extra){
    const tag=N.tag(extra);
    if(tried.has(tag))return;
    tried.add(tag);
    const value=attempt(s,order,base,extra,opts.reaction);
    if(!value||value.spent>budget){rejected++;return;}
    candidates.push(value);
  }
  // No post-KO action can undo a leak which has already happened.
  if(start.down&&start.paid&&start.known&&!start.ok&&room>=1&&(!start.missed||start.missed.at>start.fall)){
    for(const pool of pools){
      for(const m of pool)check([m]);
      progress({stage:'逐格核算补位',visits:tried.size});
    }
    candidates.sort(rank);
    if(!candidates.some(p=>p.q.ok)&&room>=2&&pools.length>=2&&opts.duo!==false){
      // A pair can still succeed when no single location is strong
      // enough. Keep distinct first operators and retest in that order.
      const first=shortlist(candidates,5);
      for(const item of first){
        for(const pool of pools){
          for(const m of pool)if(!N.conflict(item.extra,m))check(item.extra.concat(m));
        }
        progress({stage:'复核双人费用',visits:tried.size});
      }
      candidates.sort(rank);
    }
  }
  const kept=shortlist(candidates,8);
  let stresses=0;
  for(const item of kept){
    item.stress=delayGrid.map(t=>{
      const test=attempt(s,order,base,item.extra,t);
      stresses++;
      return {t,ok:!!test?.q.ok,spent:test?.spent??null,at:test?fr(test.w.deploy.moves[order.length].at):null,
        lives:test?.q.lives??null,critical:test?.q.critical??null,rest:test?.q.rest??null};
    });
    item.saved=item.stress.filter(q=>q.ok).length;
    progress({stage:'检查慢按',visits:tried.size+stresses});
  }
  const variants=kept.sort(rank);
  const best=variants.findIndex(q=>q.q.ok||q.q.lives<start.lives||q.q.lives===start.lives&&q.q.active<start.active);
  return {variants,choice:best<0?0:best+1,visits:tried.size,rejected,stresses,
    singles:candidates.filter(q=>q.extra.length===1).length,passed:candidates.filter(q=>q.q.ok).length};
}
function emptyRoute(s){
  const scene=s.ctx.sets[s.ctx.branches[2][1]];
  const ride=scene.rides[0];
  if(!ride)return [];
  const path=[];
  for(const item of ride.intervals){
    const prev=path.at(-1);
    if(prev?.key===item.key&&prev.end>=item.start-EPS)prev.end=item.end;
    else path.push({key:item.key,start:item.start,end:item.end});
  }
  return path.map(({key,start,end})=>({key,start:phase*2+fr(start),end:phase*2+fr(end)}));
}

// Fix the original deployment order, locations, helpers and reaction
// before evaluating a perturbation. No extra can rescue a live boss.
function practice(s,a,extra,v={},base=null){
  const w=base||baseline(s,a,v),x=outcome(w,a.length);
  let after={w,q:x},used=[];
  if(extra.length&&x.down&&x.paid&&x.known&&x.triggered){
    const r=attempt(s,a,w,extra,undefined,v);
    if(r){after=r;used=extra;}
    // A wave might already have cleared before the helper can be paid.
    // When the plan still needs them, a rejected replay counts as a miss.
    else if(!x.ok)return {w,q:{...x,paid:false,ok:false},used};
  }
  return {...after,used};
}
function short(q){
  return {down:q.down,ok:q.ok,fall:q.fall,lives:q.lives,paid:q.paid,
    hp:Math.ceil(q.hp),rest:Math.ceil(q.rest),second:q.second};
}
function summary(rows){
  const sum=fn=>rows.reduce((n,q)=>n+Number(fn(q)),0);
  return {total:rows.length,ok:sum(q=>q.ok),down:sum(q=>q.down),second:sum(q=>q.second),
    unpaid:sum(q=>!q.paid),lives:sum(q=>q.lives),hp:sum(q=>q.hp),rest:sum(q=>q.rest)};
}
function inspect(s,a,extra,probes=N.probes()){
  const cases=probes.map(v=>short(practice(s,a,extra,v).q));
  return {...summary(cases),cases};
}
const tuneGrid=[
  {loss:8,delay:.3,wind:.7,seed:7043},
  {delay:.5,space:.25,wind:1.25,seed:12269},
  {loss:3,delay:.2,output:.97,wind:.8,seed:6637}
];
function axes(order,w,choice){
  const candidates=order.flatMap((p,i)=>{
    if(!p.spec.manual||!p.spec.canPress||p.med)return [];
    const action=w.commands.find(q=>q.name===p.name);
    if(!action)return [];
    const score=(p.hold>0?8:0)+(p.spec.kind==='melt'?4:p.spec.kind==='liberator'?3:0);
    return [{i,name:p.name,at:action.t,hold:p.hold||0,score}];
  });
  const list=candidates.slice().sort((a,b)=>b.score-a.score||b.at-a.at||a.i-b.i);
  const picked=Array.isArray(choice)?list.filter(x=>choice.includes(x.i)):list;
  return {candidates,selected:picked.slice(0,2)};
}
// Single-key sweeps cover the full lane. For simultaneous adjustments
// stay within six seconds of each currently scheduled first manual hit.
// Only the three design probes enter ranking. Lock the line before the
// 24 paired sensitivity checks. All clocks below are earliest timings.
function retime(s,a,opts={},progress=()=>{}){
  const extra=B.restore(Y.projected(s),opts.extra||[]);
  if(extra.length>2||a.length+extra.length>s.slots||extra.some(m=>N.conflict(a,m)))
    throw new RangeError('Invalid rescue');
  const raw=baseline(s,a);
  const {selected,candidates}=axes(a,raw,opts.targets);
  const first=practice(s,a,extra,{},raw);
  const change=new Map(),last=Math.min(55,Math.floor(sec(s.steps)));
  function add(gates){
    if(gates.some(n=>n<0||n>last))return;
    const key=gates.join('/');
    if(!change.has(key))change.set(key,gates);
  }
  const initial=selected.map(k=>k.hold);
  for(let j=0;j<selected.length;j++){
    for(let t=0;t<=last;t++)add(initial.map((v,i)=>j===i?t:v));
  }
  if(selected.length===2){
    const [a,b]=selected.map(x=>Math.round(sec(x.at)));
    for(let i=a-6;i<=a+6;i++)for(let j=b-6;j<=b+6;j++)add([i,j]);
  }
  change.delete(initial.join('/'));
  const seen=new Set(),options=[];
  let visits=0,rechecks=0;
  function consider(gates,result,order){
    const {w,q}=result;
    const taps=selected.map(k=>w.commands.find(t=>t.name===k.name)?.t??-1);
    const norm=gates.reduce((n,v,i)=>n+Math.abs(v-selected[i].hold),0);
    const token=taps.join('/')+'|'+gates.map((v,i)=>v<=sec(taps[i])?v:'off').join('/');
    if(seen.has(token))return;
    seen.add(token);
    const delta=gates.filter((v,i)=>v!==initial[i]).length;
    options.push({order,gates,taps,q,norm,delta});
  }
  consider(initial,first,a);
  for(const gates of change.values()){
    const order=a.slice();
    selected.forEach(({i},k)=>order[i]={...a[i],hold:gates[k]});
    const result=practice(s,order,extra);
    visits++;
    if(visits%16===0)progress({stage:'复核首轮时刻',visits});
    if(result.q.ok)consider(gates,result,order);
  }
  const seq=(x,y)=>x.q.losses-y.q.losses||x.q.early-y.q.early||
    x.q.fall-y.q.fall||x.delta-y.delta||x.norm-y.norm;
  const base=options[0],sorted=options.slice(1).sort(seq);
  // Bound the cost for overpowered or low-difficulty teams. Keep a
  // spread of different cast times, plus the earliest clean clears.
  const shortlist=[base],groups=new Set();
  for(const item of sorted){
    if(shortlist.length>=49)break;
    const key=item.taps.map(t=>Math.floor(t/fr(2))).join('/');
    if(groups.has(key))continue;
    groups.add(key);shortlist.push(item);
  }
  for(const item of sorted){
    if(shortlist.length>=49)break;
    if(!shortlist.includes(item))shortlist.push(item);
  }
  for(const item of shortlist){
    item.probe=inspect(s,item.order,extra,tuneGrid);
    rechecks+=tuneGrid.length;
    if(rechecks%12===0)progress({stage:'核算开局容错',visits:visits+rechecks});
  }
  const cmp=(x,y)=>Number(y.q.ok)-Number(x.q.ok)||y.probe.ok-x.probe.ok||
    y.probe.down-x.probe.down||x.probe.lives-y.probe.lives||
    x.probe.hp-y.probe.hp||x.probe.rest-y.probe.rest||seq(x,y);
  shortlist.sort(cmp);
  const best=shortlist[0];
  function scan(entry,ref){
    const result=entry===base?first:practice(s,entry.order,extra);
    const row=snapshot(s,result.w,entry.order.length+result.used.length,result.used);
    row.rear=result.q;row.spent=result.spent||0;
    const paired=ref||inspect(s,entry.order,extra);
    return {row,plan:B.outline(entry.order),probe:entry.probe,paired,taps:entry.taps,gates:entry.gates};
  }
  progress({stage:'同条件复测',visits:visits+rechecks});
  const before=scan(base),after=best===base?before:scan(best);
  const a1=before.paired.cases,b1=after.paired.cases;
  const gain=b1.filter((q,i)=>q.ok&&!a1[i].ok).length;
  const loss=b1.filter((q,i)=>!q.ok&&a1[i].ok).length;
  return {before,after,candidates,selected,visits:visits+1,accepted:options.filter(x=>x.q.ok).length,
    tested:shortlist.length,rechecks,gain,loss,changed:best!==base};
}

function review(s,order,opts={},progress=()=>{}){
  if(opts.retune)return retime(s,order,opts,progress);
  if(!order?.length)throw new Error('请先选择一组部署');
  const w=baseline(s,order);
  const base=snapshot(s,w,order.length);
  const rows=[base],labels=['原队'];
  const plan=enumerate(s,order,w,opts,progress);
  for(const entry of plan.variants){
    const row=snapshot(s,entry.w,order.length+entry.extra.length,entry.extra);
    row.extra=B.outline(entry.extra);
    row.stress=entry.stress;row.saved=entry.saved;row.spent=entry.spent;
    rows.push(row);labels.push(row.rows.slice(order.length).map(p=>p.name+' '+p.label).join(' ＋ '));
  }
  progress({stage:'复测转场费用和手速',visits:plan.visits+plan.stresses});
  const opening=inspect(s,order,[]);
  return {rows,labels,opening,choice:plan.choice,visits:plan.visits,stresses:plan.stresses,
    rejected:plan.rejected,singles:plan.singles,passed:plan.passed,plan:B.outline(order),
    reaction:opts.reaction??s.opts.reaction??1,path:emptyRoute(s),slots:s.slots,initial:s.dp,prelude:s.prelude,rate:s.rate};
}
function seatPosition(ctx,row,t){
  const ride=row?.threat.ride;
  const q=ride&&row.threat.units.find(u=>u.seat);
  if(!q||t<q.at||t>row.until||q.arrival!=null&&t>=fr(q.arrival)||q.death!=null&&t>=fr(q.death))return null;
  const span=ride.motion.findLast(([at])=>at<=t);
  if(!span)return null;
  const [at,step,speed]=span;
  const time=q.at+step+speed*(t-at);
  const r=ctx.sets[ride.branch].routes.find(r=>r.event.unit.id==='2090_skzjbc');
  return (node?require('./sermon'):root.LensSermon).where({r,at:q.at,shift:ride.trigger,eta:q.eta,stop:q.eta},time);
}
const api={practice,inspect,summary,short,tuneGrid,axes,retime,seatPosition,seed,baseline,prefix,attempt,outcome,review,enumerate,delayGrid,emptyRoute,snapshot};
if(node)module.exports=api;
else root.LensSermonRear=api;
})(globalThis);
