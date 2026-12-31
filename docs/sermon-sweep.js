(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const N=node?require('./sermon-run'):root.LensSermonRun;
const F=node?require('./ferry'):root.LensFerry;
const T=node?require('./transit'):root.LensTransit;
const {fr,FPS,D}=F;
const EPS=1e-7;
const sec=t=>t/FPS;
const phase=fr(D.phases[2].interval);
const horizon=fr(95);
const projected=s=>({...s,bookUntil:horizon,places:s.lines});
function resolve(s,outline){
  return outline.map(a=>{
    const k=s.specs.find(q=>q.u.name===a.name);
    const m=k&&N.menu(s,k).find(q=>q.key===a.key&&q.dir===a.dir&&q.core?.key===a.core);
    if(!m)throw new Error('Unknown formation');
    return {...m,hold:a.hold||0};
  });
}
// Only a new deployment is allowed to use a lane tile after the boss
// falls. A helper may not change an earlier command or a paid slot.
function opening(s,order,variant={}){
  return N.scenario(s,order,{...variant,sweep:true,trace:true});
}
function unchanged(a,b){
  if(a.fall!==b.fall||a.remaining!==b.remaining)return false;
  const t=fr(a.fall??Number.MAX_SAFE_INTEGER);
  const buttons=w=>w.commands.filter(x=>x.t<=t).map(q=>q.name+'/'+q.t).join(',');
  const slots=w=>w.deploy.moves.filter(x=>fr(x.at)<=t).map(q=>q.name+'/'+fr(q.at)).join(',');
  const strikes=w=>w.hits.map(x=>x.t+'/'+x.n+'/'+x.type+'/'+Math.round(1e4*x.amount)).join(',');
  return buttons(a)===buttons(b)&&slots(a)===slots(b)&&strikes(a)===strikes(b);
}
function attempt(s,order,base,extra=[],v={}){
  if(!extra.length||base.fall==null||fr(base.fall)<phase)return base;
  const tap=v.tap??s.opts.tap??.3;
  const delay=Math.max(1,fr(tap),fr((s.opts.reaction??1)+(v.reaction||0)));
  const after=sec(fr(base.fall)+delay);
  const paid=extra.map(m=>({...m,after}));
  const w=opening(projected(s),order.concat(paid),v);
  if(!unchanged(base,w))return base;
  // A late request cannot reserve a seat or buy extra time in a trial.
  if(w.deploy.moves.some(m=>fr(m.at)>w.ended)){
    const valid=extra.filter(q=>w.deploy.moves.some(m=>q.spec.u===m.spec.u&&fr(m.at)<=w.ended));
    if(valid.length<extra.length)return attempt(s,order,base,valid,v);
    return base;
  }
  return w;
}
function result(w){
  const release=w.fall!=null?fr(w.fall):w.ended;
  const arrived=release>=phase;
  const pending=release>=2*phase;
  const units=arrived?w.threat.units:[];
  const leaked=units.filter(q=>q.arrival!=null);
  const open=units.filter(q=>q.remaining>EPS&&q.arrival==null);
  const left=units.reduce((n,q)=>n+(q.parent?0:q.remaining),0);
  const count=units.reduce((n,q)=>n+(q.parent?q.remaining:0),0);
  const lost=w.party.filter(p=>p.dead);
  const down=w.fall!=null;
  const clears=down&&arrived&&!open.length&&!leaked.length&&units.length>0;
  const entries=leaked.reduce((n,q)=>n+q.lifeCost,0);
  const slips=entries+open.reduce((n,q)=>n+q.lifeCost,0);
  return {down,arrived,pending,clears,clean:clears&&!pending,entries,slips,left,count,lost:lost.length,
    alive:open.length,total:units.length,transport:leaked.length,ended:w.ended,cost:w.deploy.cost,
    fall:down?fr(w.fall):null,hp:w.remaining,margin:clears?
      Math.min(...units.map(q=>q.eta+q.lag-fr(q.death))):null};
}
function trial(s,order,base,extra=[],v={}){
  const w=attempt(s,order,base,extra,v);
  const success=extra.every(m=>w.deploy.moves.some(p=>p.spec.u===m.spec.u));
  return {...result(w),extra,success};
}
function compare(a,b){
  return +b.down- +a.down||a.slips-b.slips||a.left-b.left||a.count-b.count||a.lost-b.lost||
    a.extra.length-b.extra.length||a.ended-b.ended||a.cost-b.cost;
}
function variety(rows,n){
  const names=new Set(),tiles=new Set(),out=[];
  for(const q of rows){
    const id=q.extra.map(m=>m.name).join('/');
    if(names.has(id))continue;
    names.add(id);out.push(q);
    if(out.length===n)return out;
  }
  for(const q of rows){
    const id=q.extra.map(m=>m.name+'/'+m.key).join(' ');
    if(tiles.has(id)||out.includes(q))continue;
    tiles.add(id);out.push(q);
    if(out.length===n)return out;
  }
  return out.concat(rows.filter(x=>!out.includes(x))).slice(0,n);
}


const rehearsal=[
  {loss:10,delay:.35,wind:1.1,seed:13201,reaction:.3},
  {space:.2,delay:.55,wind:.6,seed:57113,reaction:1.5},
  {credit:false,seed:33221,reaction:1.25},
  {loss:4,delay:.2,output:.97,wind:.7,seed:7037,reaction:.5}
];
function rank(s,order,short){
  if(short.length<2)return short;
  const runs=rehearsal.map(v=>({v,base:opening(s,order,v)}));
  for(const item of short){
    const results=runs.map(({v,base})=>trial(s,order,base,item.extra,v));
    item.saved=results.filter(v=>v.clean).length;
    item.danger=results.reduce((a,v)=>a+v.slips,0);
    item.loss=results.reduce((a,v)=>a+v.lost,0);
    item.slow=Math.max(...results.map(q=>q.ended));
  }
  return short.sort((a,b)=>b.saved-a.saved||a.danger-b.danger||a.loss-b.loss||
    a.slow-b.slow||compare(a,b));
}
function select(s,order,base,options={},progress=()=>{}){
  const all=[];
  const seen=new Set();
  let visits=0;
  function evaluate(extra){
    const u=N.tag(extra);
    if(seen.has(u))return;
    seen.add(u);
    visits++;
    const value=trial(s,order,base,extra);
    if(!value.success)return;
    all.push(value);
    return value;
  }
  const keep=evaluate([]);
  const room=s.slots-order.length;
  if(!keep.down||!keep.arrived||keep.clears||room<=0||!keep.total)
    return {keep,best:keep,short:[keep],visits};
  const pools=s.specs.filter(k=>!order.some(q=>q.spec.u===k.u))
    .map(k=>N.menu(projected(s),k,true).filter(m=>!m.med&&!N.conflict(order,m))).filter(a=>a.length);
  const singles=[];
  for(const pool of pools){
    for(const m of pool){
      const q=evaluate([m]);
      if(q)singles.push(q);
    }
    progress({stage:'收尾补位 1 人',damage:base.damage,visits});
  }
  singles.sort(compare);
  if(room>=2&&pools.length>=2){
    const first=variety(singles,options.width||8);
    // Include a range of orientations. An earlier agent can fund a
    // second operator who was too expensive to deploy alone.
    for(const q of first){
      for(const pool of pools){
        const v=q.extra[0];
        if(v.spec.u===pool[0].spec.u)continue;
        const avail=pool.filter(m=>!N.conflict(q.extra,m));
        const candidates=singles.map(w=>w.extra[0]).filter(m=>avail.includes(m));
        for(const m of candidates.concat(avail.filter(m=>!candidates.includes(m))).slice(0,options.tiles||10))
          evaluate([v,m]);
      }
      progress({stage:'收尾补位 2 人',damage:base.damage,visits});
    }
  }
  all.sort(compare);
  // Consider a later burst to retain shots for the last path segment.
  for(const r of variety(all.slice(0,20),3))for(const [i,m] of r.extra.entries()){
    if(!m.spec.canPress)continue;
    for(const hold of [32,38,42,46,49]){
      if(fr(hold)<=fr(base.fall))continue;
      const alt=r.extra.slice();
      alt[i]={...m,hold};
      evaluate(alt);
    }
  }
  all.sort(compare);
  const short=variety(all.filter(q=>q.slips===all[0].slips&&q.lost<=all[0].lost&&
    (q.slips===0||q.left<=keep.left&&q.count<=keep.count)),options.short||9);
  const best=rank(s,order,short)[0]||keep;
  return {keep,best,short,visits};
}

// These are reusable formations found in the four- and five-slot
// sweeps. Never add a missing passenger, skill or tile to make one fit.
const formations=[
  [['玛恩纳','E20→',7],['Mon3tr','D18→ / D20'],['维娜·维多利亚','C22←'],['维什戴尔','D24←']],
  [['维娜·维多利亚','C22←'],['阿米娅','D18→'],['Mon3tr','E24← / D22',7],['玛恩纳','E22←',7],['蕾缪安','G19→']]
];
function replayPlans(s,order){
  const plans=[];
  for(const plan of formations){
    if(plan.length>s.slots)continue;
    const line=[];
    for(const [name,label,hold] of plan){
      const host=s.specs.find(q=>q.u.name===name&&q.u.c.skill===3&&q.canPress);
      if(!host)break;
      const move=N.menu(s,host).find(q=>q.label===label&&!N.conflict(line,q));
      if(!move)break;
      line.push({...move,hold:hold||0});
    }
    if(line.length!==plan.length||N.tag(line)===N.tag(order))continue;
    const w=opening(s,line);
    if(w.deploy.dropped.length||w.deploy.moves.some(q=>fr(q.at)>w.ended))continue;
    // Rank by three one-change checks, not by the 24 reported pairs.
    const index=result(w);
    const checks=[{output:.95},{roundUp:true},{delay:.5,loss:9}];
    index.cushion=index.clean?checks.filter(v=>result(opening(s,line,v)).clean).length:0;
    plans.push({...index,extra:[],rebuild:line});
  }
  return plans.sort((a,b)=>+b.clean- +a.clean||b.cushion-a.cushion||a.hp-b.hp||a.slips-b.slips||a.lost-b.lost||
    a.ended-b.ended||a.cost-b.cost);
}
function cases(s,order,base,choice,v={}){
  if(choice.rebuild)return opening(s,choice.rebuild,v);
  return attempt(s,order,base,choice.extra,v);
}

function paired(s,order,choices){
  const samples=N.probes();
  const rows=samples.map((v,i)=>{
    const base=opening(s,order,v);
    return {i,items:choices.map(x=>result(cases(s,order,base,x,v)))};
  });
  const resultByChoice=choices.map((q,i)=>{
    const a=rows.map(r=>r.items[i]);
    return {down:a.filter(r=>r.down).length,clean:a.filter(r=>r.clean).length,
      queued:a.filter(r=>r.pending).length,leaks:a.filter(r=>r.transport).length,
      worst:Math.max(...a.map(r=>r.entries)),unresolved:a.filter(r=>r.down&&r.alive>0).length};
  });
  return {count:rows.length,results:resultByChoice,rows};
}
function recommend(s,order,opts={},progress=()=>{}){
  const openingRun=opening(s,order);
  const plan=select(s,order,openingRun,opts,progress);
  const {keep,best,short,visits}=plan;
  const choices=keep===best?[keep]:[best,keep];
  const labels=choices.length>1?['补位','原队']:['原队'];
  const alternatives=replayPlans(s,order);
  const shown=alternatives.filter(q=>q.down||q.hp<keep.hp);
  let next=0;
  for(const reset of shown){
    const ahead=reset.clean||!best.clean&&(reset.hp<best.hp||reset.hp===best.hp&&reset.slips<best.slips);
    const label=reset.rebuild.length+'人改排';
    if(ahead){choices.splice(next,0,reset);labels.splice(next++,0,label);}
    else{choices.push(reset);labels.push(label);}
  }
  if(keep!==best&&choices.length<4){
    const distinct=short.filter(q=>q.extra.some(m=>!best.extra.some(p=>m.name===p.name)));
    for(const q of distinct.concat(short)){
      if(!q.extra.length||choices.some(x=>x.extra[0]?.name===q.extra[0].name))continue;
      choices.push(q);
      labels.push(q.extra[0].name+'先上');
      if(choices.length===4)break;
    }
  }
  const rows=choices.map(q=>{
    const w=cases(s,order,openingRun,q);
    const view=N.show(s,null,w);
    view.fresh=!!q.rebuild;
    view.cushion=q.cushion;
    view.stats=result(w);
    view.added=q.extra.map(m=>m.name);
    view.rows.forEach((r,i)=>{r.counters=w.party[i].counterHits||0;});
    view.sweep=true;
    return view;
  });
  progress({stage:'首批增援复测',damage:openingRun.damage,visits});
  const pairs=paired(s,order,choices);
  const factors=[
    ['不算束缚',{bindScale:0}],['不算移速降低',{slow:false}],['两项都关闭',{slow:false,bindScale:0}],
    ['补位慢 3 秒',{reaction:3}],['不提前花回费',{credit:false}],['命中伤害按 95%',{output:.95}],
    ['向上取帧',{roundUp:true}]
  ].map(([title,v])=>({title,v,base:opening(s,order,v)}));
  const sensitivity=choices.map(q=>factors.map(({title,v,base})=>({title,...result(cases(s,order,base,q,v))})));
  return {labels,rows,pairs,visits,sensitivity,templates:alternatives.length};
}
const api16={replayPlans,cases,projected,resolve,opening,unchanged,attempt,result,trial,compare,select,paired,recommend};
if(node)module.exports=api16;
else root.LensSermonSweep=api16;

})(globalThis);
