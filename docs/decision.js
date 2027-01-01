(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const T=common?require('./transit'):root.LensTransit;
const P=common?require('./planner'):root.LensPlanner;
const W=common?require('./pressure'):root.LensPressure;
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
function solve(scene,crew,opts,model,observe){
  if(opts.lotus&&!opts.ruleOnly&&Lotus?.air(scene)){
    const before=opts.pins?.length?null:solve(scene,crew,{...opts,lotus:false},model);
    const outcome=Lotus.solve(scene,crew,opts,before?.answer);
    if(outcome)return outcome;
    if(before)return before;
  }
  function search(key,settings){
    const ranked=P.rank(scene,crew,settings);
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
const api={solve,compare,compact,alternatives,passes,noMoreLoss,WEIGHT,STRESS,compile:Policy.compile};
if(common)module.exports=api;
else root.LensDecision=api;
})(globalThis);
