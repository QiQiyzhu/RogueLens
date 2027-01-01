/* Compare deployment choices with and without multi-cast evaluation.
 * Replay both choices with identical full rotations at 30 Hz. These are
 * scenario forecasts, not observed outcomes or complete runs. */
'use strict';
const D=require('../../docs/decision');
const {SPLITS,sample,W,E,F,T,B,M,R,D:db}=require('./cases.cjs');
const fs=require('node:fs');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const {probes}=require('./benchmark.cjs');
const extras=[[],['衣卡兹'],['绿叶菜罐头','叙拉古人的愤怒'],['衣卡兹','绿叶菜罐头']];
function fixture(i,salt,split){
  const x=sample(split,i,salt);
  const focus=extras[(x.series+i%SPLITS[split].length)%extras.length];
  const state={...x.state,relics:[...new Set(x.state.relics.concat(focus))]};
  const view=E.advise(db.stages.find(s=>s.name===x.name),null,state,db,[]);
  const crew=F.roster(M,B,R,state,view),scene=T.assemble(view,x.cfg);
  return {...x,focus,scene,view,state,crew};
}
function one(i,salt,model,split){
  const {scene,crew,opts,name,focus,seed,state}=fixture(i,salt,split);
  const start=performance.now();
  // 拆东补西 already used rotations in both selectors.
  const old=D.solve(scene,crew,{...opts,cycles:false},model).answer;
  const mid=performance.now();
  const result=D.solve(scene,crew,{...opts,cycles:true,auditRotations:true},model);
  const current=result.answer;
  const end=performance.now();
  const simple=x=>x.team.map(p=>[p.u.name,p.m.key,p.m.dir,p.m.at,p.m.cast]);
  const changed=JSON.stringify(simple(old))!==JSON.stringify(simple(current));
  const metrics=[{},...probes].map((p,j)=>{
    const req=j?D.alternatives(scene,current.until,p):require('../../docs/planner').demands(scene,current.until);
    const replay=plan=>D.compact(W.measure(plan.trial,req,{...opts,...p,cycles:true}));
    const a=replay(old),b=changed?replay(current):a;
    if(!j&&(b.handled!==current.cleared||b.leaks!==current.gaps.length||b.left!==current.unfinished))
      throw Error('Replay mismatch '+name+' '+i);
    return {a,b};
  });
  return {i,name,seed,hard:state.hard,focus,changed,ms:[Math.round(mid-start),Math.round(end-mid)],
    repeats:current.team.reduce((n,p)=>n+Math.max(0,(p.rounds?.length||0)-1),0),
    source:result.summary?.source??result.rotations?.prior??'pinned',decision:result.rotations?.reason,metrics};
}
function report(rows){
  console.log('scenarios',rows.length,'different plans',rows.filter(x=>x.changed).length,
    'with repeat casts',rows.filter(x=>x.repeats).length);
  function summary(label,list){
    console.log(label,list.length);
    for(const k of ['leaks','life','critical','left','removed','short']){
      const val=t=>list.reduce((v,r)=>v+r[t][k],0);
      console.log(k,val('a'),val('b'),'fewer',list.filter(r=>r.b[k]<r.a[k]).length,
        'more',list.filter(r=>r.b[k]>r.a[k]).length);
    }
  }
  summary('nominal',rows.map(r=>r.metrics[0]));
  summary('stress',rows.flatMap(r=>r.metrics.slice(1)));
}
async function run(split,rounds,count,filename,weights,salt){
  if(!filename||!['tune','test'].includes(split)||!Number.isSafeInteger(salt)||!Number.isInteger(rounds)||!(rounds>0)||!Number.isInteger(count)||count<1||count>16)throw Error('Expected tune/test, rounds, workers and output file');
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
  if(rows.length!==n||rows.some((r,i)=>r.i!==i||r.metrics.length!==probes.length+1))
    throw Error('incomplete worker result');
  fs.writeFileSync(filename,JSON.stringify(rows));
  report(rows);
}
if(!isMainThread&&require.main===module){
  const {weights,split,count,id,n,salt}=workerData;
  const model=D.compile(weights);
  // Rotate assignment between rounds for groups with expensive long waves.
  for(let i=0;i<n;i++){
    const j=i%SPLITS[split].length;
    if((j+Math.floor(i/SPLITS[split].length))%count===id)parentPort.postMessage(one(i,salt,model,split));
  }
}else if(require.main===module){
  const [split,rounds,workers,filename,salt='0',source]=process.argv.slice(2);
  const weights=source?JSON.parse(fs.readFileSync(source)):require('../../docs/policy-weights.js');
  run(split,+rounds,+workers,filename,weights,+salt).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports={report,fixture,one};
