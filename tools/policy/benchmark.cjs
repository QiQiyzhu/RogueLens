/* Offline paired measurement. Evaluation perturbs movement and damage using
 * conditions outside those used to select the deployment. The three timing
 * buckets are cumulative through base, base+wide, and base+wide+ML. */
'use strict';
const {W,SPLITS,sample}=require('./cases.cjs');
const L=require('../../docs/decision');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const fs=require('node:fs');
const probes=[
  {speedFactor:1.035,attack:1.15,output:.85,late:true},
  {speedFactor:.90,attack:1.05,output:.95,late:false},
  {speedFactor:1.10,attack:1.0,output:1.05,late:true}
];
const round=n=>+n.toFixed(5);
function summarize(w){
  return {...L.compact(w),merit:round(w.merit),first:w.earliest?round(w.earliest.arrival):null};
}
function fixed(scene,crew,opts,model){
  opts={cycles:true,...opts};
  const start=performance.now(),runs={},ms=[];
  const selected=L.solve(scene,crew,opts,model,(key,branch)=>{
    runs[key]=branch;ms.push(Math.round(performance.now()-start));
  });
  const cross=selected.summary;
  if(!cross)throw Error('Incomplete comparison');
  const baseline=runs.base.answer,wide=runs.wide.answer,ai=runs.ml.answer;
  const control=cross.wideUse?wide:baseline;
  const tests=probes.map(p=>{
    const req=L.alternatives(scene,baseline.until,p);
    const evaluate=solution=>summarize(W.measure(solution.trial,req,{...opts,...p}));
    const base=evaluate(baseline),rule=cross.wideUse?evaluate(control):base;
    return {base,control:rule,new:cross.use?evaluate(ai):rule};
  });
  return {adopted:cross.use,nominalPass:cross.safe,source:cross.source,
    base:summarize(baseline),ml:summarize(ai),new:summarize(selected.answer),wide:summarize(wide),
    control:summarize(control),adoptedWide:cross.wideUse,tests,
    ms,expansions:[runs.base.checks,runs.base.checks+runs.wide.checks,selected.checks],
    comparisons:[runs.base.probes,runs.base.probes+runs.wide.probes,selected.probes]};
}
function one(split,i,model,salt=0){
  const x=sample(split,i,salt);
  const result=fixed(x.scene,x.crew,x.opts,model);
  return {name:x.name,i,seed:x.seed,salt,variant:x.cfg.duel?'pair':x.cfg.trigger===0?'final':x.view.board.id,hard:x.state.hard,...result};
}
function report(rows){
  console.log('cases',rows.length,'adopted',rows.filter(x=>x.adopted).length,'eligible',rows.filter(x=>x.nominalPass).length);
  for(const key of ['base','ml','new','wide','control']){
    const values=rows.map(r=>r[key]);
    const total=k=>values.reduce((s,x)=>s+x[k],0);
    const more=rows.filter(r=>r[key].leaks>r.base.leaks).length,less=rows.filter(r=>r[key].leaks<r.base.leaks).length;
    console.log(key,'fewer/more',less,more,'leaks',total('leaks'),'life',total('life'),'deaths',total('removed'),
      'zero-leak',values.filter(x=>x.leaks===0).length,'resolved',values.filter(x=>!x.leaks&&!x.left&&!x.short&&x.handled).length,
      'critical',total('critical'),'merit',round(total('merit')/values.length));
  }
  const perturbed=rows.flatMap(row=>row.tests);
  for(const key of ['base','new','control']){
    const total=k=>perturbed.reduce((s,x)=>s+x[key][k],0);
    console.log('stress',key,total('leaks'),total('life'),total('critical'),perturbed.filter(r=>r[key].leaks>r.base.leaks).length);
  }
  console.log('mean ms and search',...['ms','expansions','comparisons'].map(k=>[0,1,2].map(i=>Math.round(rows.reduce((s,r)=>s+r[k][i],0)/rows.length))));
}
async function run(split,rounds,count,filename,weights,salt){
  if(!['tune','test'].includes(split)||!Number.isSafeInteger(salt)||!Number.isInteger(rounds)||!(rounds>0)||!Number.isInteger(count)||count<1||count>16)throw Error('Expected tune/test, rounds, workers and output file');
  const n=rounds*SPLITS[split].length;
  const rows=[],t0=Date.now();
  await Promise.all(Array.from({length:count},(_,id)=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{weights,split,count,id,n,salt}});
    worker.on('message',r=>{
      rows.push(r);
      if(rows.length%20===0)console.log('processed',rows.length,'/',n,'seconds',(Date.now()-t0)/1000);
    });
    worker.on('exit',code=>code?reject(Error('worker '+code)):resolve());
    worker.on('error',reject);
  })));
  rows.sort((a,b)=>a.i-b.i);
  if(rows.length!==n)throw Error('incomplete worker result');
  fs.writeFileSync(filename,JSON.stringify(rows));
  report(rows);
}
if(!isMainThread&&require.main===module){
  const {weights,split,count,id,n,salt}=workerData;
  const model=L.compile(weights);
  // Rotate assignment between rounds for groups with expensive long waves.
  for(let i=0;i<n;i++){
    const j=i%SPLITS[split].length;
    if((j+Math.floor(i/SPLITS[split].length))%count===id)parentPort.postMessage(one(split,i,model,salt));
  }
}else if(require.main===module){
  const [split,rounds,workers,filename,salt='0',source]=process.argv.slice(2);
  const weights=source?JSON.parse(fs.readFileSync(source)):require('../../docs/policy-weights.js');
  run(split,+rounds,+workers,filename,weights,+salt).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports={probes,report,fixed,one};
