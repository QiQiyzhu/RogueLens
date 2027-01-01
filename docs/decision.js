(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const T=common?require('./transit'):root.LensTransit;
const P=common?require('./planner'):root.LensPlanner;
const W=common?require('./pressure'):root.LensPressure;
const L=common?require('./shackle'):root.LensShackle;
const Policy=common?require('./policy'):root.LensPolicy;
const Lotus=common?require('./lotus'):root.LensLotus;
const WEIGHT=.35;
const STRESS=[
  {speedFactor:1.06,output:.9,attack:1.08,late:false},
  {speedFactor:.94,output:1,attack:1,late:true}
];
function alternatives(scene,limit,params){
  const routes=scene.routes.map(r=>T.travel(scene.board,r.event,r.enemy,{...params,navigation:scene.navigation}));
  const targets=routes.filter(r=>r.threat);
  const first=targets.slice().sort((a,b)=>Number(a.event.conditional)-Number(b.event.conditional)||a.eta-b.eta)[0]||null;
  const moved={...scene,targets,routes,first,...T.carriers(scene.board,routes,scene.spaces)};
  return P.demands(moved,limit);
}
function compact(w){
  const b=W.harmBudget(w);
  return {...b,first:w.earliest?.arrival??null,leaks:w.gaps.length,left:w.unfinished,handled:w.cleared,
    removed:w.deaths.length,merit:w.merit,threats:w.list.length};
}
function noMoreLoss(a,b){
  return a.short<=b.short&&a.critical<=b.critical&&a.life<=b.life&&a.leaks<=b.leaks&&
    (b.left>0||b.leaks>0||a.left===0);
}
function passes(a,b){
  return noMoreLoss(compact(a),compact(b))&&W.safer(a,b);
}
function compare(scene,old,proposal,opts,prepared,previous){
  const regular=compact(old),next=compact(proposal);
  const safe=passes(proposal,old);
  const probes=STRESS.map((params,i)=>{
    const req=prepared?.[i]||alternatives(scene,old.until,params);
    const options={...opts,...params};
    const base=previous?.[i]||compact(W.measure(old.trial,req,options));
    const other=safe?compact(W.measure(proposal.trial,req,options)):null;
    const pass=other&&noMoreLoss(other,base);
    return {base,other,pass};
  });
  const use=safe&&probes.every(x=>x.pass);
  return {regular,next,use,safe,probes,chosen:probes.map(p=>use?p.other:p.base)};
}
// Give the model the stronger of two guarded rules searches to beat. Neither
// challenger's nominal score can compensate for added losses in the probes.
// An optional observer is used only by the offline paired benchmark.
function solveCore(scene,crew,opts,model,observe,ranks=null){
  if(opts.lotus&&!opts.ruleOnly&&Lotus?.air(scene)){
    const before=opts.pins?.length?null:solveCore(scene,crew,{...opts,lotus:false},model);
    const outcome=Lotus.solve(scene,crew,opts,before?.answer);
    if(outcome)return outcome;
    if(before)return before;
  }
  function search(key,settings){
    const ranked=ranks?.get(key)||P.rank(scene,crew,settings);
    ranks?.set(key,ranked);
    const out=W.improve(ranked,settings);
    if(!out)throw Error('No initial plan');
    const branch={answer:out.best,checks:ranked.tests,probes:out.probes,accepted:out.accepted,
      conflict:ranked.conflict,cap:ranked.cap};
    if(observe)observe(key,branch);
    return branch;
  }
  const base=search('base',opts);
  if(!model||base.conflict||!base.answer.list.length||!base.cap||opts.ruleOnly)return base;
  if((opts.pins?.length||0)>=base.cap)return base;
  const wide=search('wide',{...opts,width:2*(opts.width??5),probes:2*(opts.probes??12)});
  const machine=search('ml',{...opts,scorer:model.scorer(WEIGHT)});
  if(wide.conflict||machine.conflict)return base;
  const prepared=STRESS.map(p=>alternatives(scene,base.answer.until,p));
  const first=compare(scene,base.answer,wide.answer,opts,prepared);
  const control=first.use?wide:base;
  const last=compare(scene,control.answer,machine.answer,opts,prepared,first.chosen);
  const selected=last.use?machine:control;
  const summary={regular:first.regular,wide:first.next,control:last.regular,next:last.next,
    selected:compact(selected.answer),source:last.use?'ml':first.use?'wide':'base',
    wideUse:first.use,wideSafe:first.safe,use:last.use,safe:last.safe,
    probes:last.probes.map((p,i)=>({...p,initial:first.probes[i].base})),chosen:last.chosen};
  return {...base,answer:selected.answer,
    probes:base.probes+wide.probes+machine.probes,checks:base.checks+wide.checks+machine.checks,
    accepted:base.accepted+wide.accepted+machine.accepted,summary};
}

// A candidate from the contact and deployment search. These are pins,
// never cached outcomes. Actual cost, tiles, level and SP are checked anew.
function bindOrder(first='预备干员-近战',last='斑点',medic='安赛尔',cast=78){
  return [[first,[4,1],3,1],['山',[3,5],2,12,20],[medic,[5,4],2,29,medic==='安赛尔'?54:undefined],
    ['玛恩纳',[4,4],2,41,cast],[last,[4,3],0,63,83]]
    .map(([name,p,dir,at,cast])=>({name,key:T.tileKey(p),dir,at,cast}));
}
function bindTeam(ops,book,promote=false){
  const squad=bindOrder().map(p=>p.name),details={};
  for(const name of squad){
    const phase=name==='玛恩纳'||promote&&name==='山'?2:1;
    const level=phase===2?60:name==='山'?80:55;
    const skill=name==='山'?2:name==='玛恩纳'?3:1;
    details[name]=ops.normalize(book,name,{phase,level,skill,rank:7,trust:0,potential:1,known:true});
  }
  return {squad,details};
}
function fill(scene,crew,opts,pins){
  const x=P.rank(scene,crew,{...opts,pins,slots:pins.length,width:1});
  if(x.conflict||x.best.moves.length!==pins.length)return null;
  return x;
}
function proposed(scene,crew,opts,cap){
  if(scene.board.id!=='ro4_n_2_2'||opts.pins?.length||cap<5)return null;
  const has=name=>crew.find(x=>x.name===name);
  if(has('山')?.c.skill!==2||has('玛恩纳')?.c.skill!==3)return null;
  const first=['预备干员-近战','黑角','翎羽','芬','香草','砾'].find(has);
  const last=['斑点','米格鲁','卡缇','古米','黍','黑角','芬'].find(n=>n!==first&&has(n));
  const medic=['安赛尔','芙蓉','夜莺','闪灵'].find(has);
  if(!first||!last||!medic)return null;
  return fill(scene,crew,opts,bindOrder(first,last,medic));
}
function inspect(w){
  const first=w.earliest;
  const sample=first?{key:first.r.event.key,name:first.r.enemy.name,enter:first.r.enter,
    end:first.r.end,arrival:first.arrival,remaining:Math.ceil(first.life)}:null;
  const lost=w.deaths.filter(p=>!p.short&&p.end!=null&&p.end<(first?.arrival??w.until))
    .map(p=>({name:p.u.name,pos:p.m.pos,at:p.end,by:p.fallsTo}));
  return {...compact(w),sample,lost};
}
function replay(scene,crew,opts,w,requests){
  const run=(trial,req,change)=>inspect(W.measure(trial,req,{...opts,...change}));
  const base=P.demands(scene,w.until);
  // Offset both deployment commands and the desired first manual activations.
  // A missing deployment is reported separately instead of dropping that row.
  const pins=w.trial.moves.map(m=>({name:m.spec.u.name,key:m.key,dir:m.dir,
    at:m.at+1,cast:m.planned==null?null:m.planned+1}));
  const late=fill(scene,crew,{...opts,horizon:w.until},pins);
  const hot=STRESS[0];
  const tests=[inspect(w),run(w.trial,base,{bindFirst:1}),
    ...STRESS.map((p,i)=>run(w.trial,requests[i],p)),
    late?run(late.best,base,{}):null,late?run(late.best,requests[0],hot):null];
  const extra=scene.routes.filter(r=>r.goal&&!r.threat&&!r.event.friendly);
  return {tests,extra:extra.map(r=>r.enemy.name),last:Math.max(0,...w.list.map(f=>f.death||0))};
}

function windowTest(scene,crew,opts,answer,requests,report){
  const moves=answer.trial.moves;
  const pick=moves.find(m=>m.spec.id==='玛恩纳3'&&m.cast!=null);
  if(!pick||!Number.isFinite(pick.planned)||pick.planned>=answer.until)return report;
  const stamp=t=>Math.round(t*30)/30;
  const times=[];
  for(let n=-4;n<=4;n++){
    const at=stamp(pick.planned+n*.5);
    if(at>=answer.until||at+1e-6<pick.at+pick.spec.ready)continue;
    let tests;
    if(!n)tests=report.tests;
    else{
      const pins=moves.map(m=>({name:m.spec.u.name,key:m.key,dir:m.dir,
        at:m.at,cast:m===pick?at:m.planned}));
      const x=fill(scene,crew,opts,pins);
      if(!x)continue;
      const scenario=W.measure(x.best,x.request,opts);
      tests=replay(scene,crew,opts,scenario,requests).tests;
    }
    const valid=tests.every(p=>p&&!p.short);
    const peak=k=>Math.max(...tests.filter(Boolean).map(p=>p[k]));
    const leaks=peak('leaks'),left=peak('left'),removed=peak('removed');
    times.push({at,current:!n,valid,leaks,left,removed,complete:valid&&!leaks&&!left});
  }
  return times.some(p=>p.current)?{...report,times}:report;
}

// Paired perturbations with independent deployment and reaction times.
// This fixed design exercises player timing. Its frequencies are arbitrary.
function hands(scene,crew,opts,answer,n=24,seed=104729){
  if(!answer?.team.length||!answer.binds)return null;
  const count=Math.max(2,Math.min(1024,Math.floor(n/2)*2));
  if(!Number.isFinite(count)||!Number.isInteger(seed))return null;
  const base=P.demands(scene,answer.until),hot=alternatives(scene,answer.until,STRESS[0]);
  const groups=['base','hot'].map(mode=>({mode,n:0,plain:0,rolled:0,gain:0,loss:0,blocked:0,
    leaks:0,worst:0,first:null}));
  const countable=p=>!p.short&&!p.leaks&&!p.left&&p.threats>0;
  const benefits={crits:0,evades:0,pairs:0};
  const saves=answer.trial.moves.map(m=>({name:m.spec.u.name,count:0}));
  for(let i=0;i<count;i++){
    const index=i%2,g=groups[index];
    g.n++;
    // Use the same timing draw for a regular wave and its hot counterpart.
    const code=(seed+Math.imul(Math.floor(i/2),0x9e3779b9))>>>0;
    let s=code;
    const draw=max=>{
      s=(Math.imul(s,1664525)+1013904223)>>>0;
      return Math.floor(s/4294967296*(max+1))/30;
    };
    const taps={},pins=answer.trial.moves.map(m=>{
      const name=m.spec.u.name,at=m.at+draw(90);
      taps[name]=Array.from({length:12},()=>draw(45));
      return {name,key:m.key,dir:m.dir,at,cast:m.planned};
    });
    const plan=fill(scene,crew,{...opts,horizon:answer.until},pins);
    if(!plan){g.blocked++;continue;}
    const params={...opts,...(index?STRESS[0]:{}),taps,bindFirst:Math.floor(i/2)%2,cycles:true};
    const req=index?hot:base;
    const a=inspect(W.measure(plan.best,req,{...params,talentSeed:null}));
    const w=W.measure(plan.best,req,{...params,talentSeed:code^0x5f3759df});
    for(const p of w.team)for(const key of Object.keys(benefits))benefits[key]+=p[key]||0;
    const b=inspect(w),before=countable(a),after=countable(b);
    if(before)g.plain++;
    if(after)g.rolled++;
    if(!before&&after)g.gain++;
    if(before&&!after)g.loss++;
    g.leaks+=b.leaks;
    const rescued=[];
    if(!after){
      // Restore one operator's inputs. Keep the rest of the timing draws,
      // board, SP and random streams paired. Re-price the entire sequence.
      for(const [k,m] of answer.trial.moves.entries()){
        const name=m.spec.u.name;
        const placed=pins.map((p,j)=>j===k?{...p,at:m.at}:p);
        const test=fill(scene,crew,{...opts,horizon:answer.until},placed);
        if(!test)continue;
        const run=W.measure(test.best,req,{...params,taps:{...taps,[name]:[]},talentSeed:code^0x5f3759df});
        if(countable(compact(run))){saves[k].count++;rescued.push(name);}
      }
    }
    if(b.leaks>g.worst){
      g.worst=b.leaks;
      g.first={...b.sample,index:Math.floor(i/2)+1,rescued,
        moves:w.team.map(p=>({name:p.u.name,at:p.m.at,casts:p.rounds?.map(r=>r.at)||
          (p.m.cast==null?[]:[p.m.cast+(p.stall||0)]).filter(t=>t<(p.end??w.until))}))};
    }
  }
  return {seed,count,groups,benefits,saves};
}

function samePlan(a,b){
  const list=b.trial.moves;
  return a.trial.moves.length===list.length&&a.trial.moves.every((x,i)=>{
    const y=list[i];
    return x.spec.id===y.spec.id&&x.key===y.key&&x.dir===y.dir&&x.at===y.at&&x.cast===y.cast;
  });
}
// The quick estimate and the final measure rank the same beam candidates.
// Preserve the best single-use plan as a fallback, but score it with real
// rotations before comparing it to any multi-cast proposal. Never compare
// one simulator's loss to the other simulator's loss.
function regular(scene,crew,opts,model,observe){
  const settings={cycles:true,...opts};
  const check=!!(settings.auditRotations&&settings.cycles&&!settings.ruleOnly&&
    !(settings.lotus&&Lotus?.air(scene)));
  const ranks=check?new Map():null;
  const out=solveCore(scene,crew,settings,model,observe,ranks);
  if(!check||out.conflict||!out.cap||!out.answer.list.length)return out;
  const req=ranks.get('base').request;
  if(!ranks.get('base').pools.some(pool=>W.dynamic(pool.spec)))return out;
  const old=solveCore(scene,crew,{...settings,cycles:false},model,null,ranks);
  out.probes+=old.probes;
  if(samePlan(out.answer,old.answer))return out;
  const base=W.measure(old.answer.trial,req,settings);
  const audit=compare(scene,base,out.answer,settings);
  const chosen=audit.use?out.answer:base;
  const reason=audit.use?'improved':!audit.safe?'nominal':'stress';
  return {...out,answer:chosen,summary:audit.use?out.summary:null,
    rotations:{reason,before:audit.regular,after:audit.next,probes:audit.probes,chosen:audit.chosen,
      source:out.summary?.source||'base',prior:old.summary?.source||'base'}};
}
function solve(scene,crew,opts={},model,observe){
  if(!L.enabled(scene))return regular(scene,crew,opts,model,observe);
  const settings={...opts,cycles:true,horizon:opts.horizon??240};
  const base=solveCore(scene,crew,settings,model,observe);
  if(opts.ruleOnly||base.conflict||!base.answer?.list.length||!base.answer.binds)return base;
  const req=STRESS.map(o=>alternatives(scene,base.answer.until,o));
  const audit=(w,report)=>{
    const result=windowTest(scene,crew,settings,w,req,report);
    if(opts.testHands)result.hands=hands(scene,crew,settings,w);
    return result;
  };
  const baseline=replay(scene,crew,settings,base.answer,req);
  const extra=proposed(scene,crew,settings,base.cap);
  if(extra){
    const q=W.measure(extra.best,extra.request,settings);
    if(passes(q,base.answer)){
      const probe=replay(scene,crew,settings,q,req);
      const ok=probe.tests.every((p,i)=>p&&(!baseline.tests[i]||noMoreLoss(p,baseline.tests[i])));
      if(ok)return {...base,answer:q,summary:null,checks:base.checks+extra.tests,
        review:audit(q,{...probe,before:baseline.tests[0]})};
    }
  }
  return {...base,review:audit(base.answer,baseline)};
}

const api={solve,bindOrder,bindTeam,hands,compare,compact,alternatives,passes,noMoreLoss,WEIGHT,STRESS,compile:Policy.compile};
if(common)module.exports=api;
else root.LensDecision=api;
})(globalThis);
