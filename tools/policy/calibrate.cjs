'use strict';
const {P,W,sample,SPLITS}=require('./cases.cjs');
const {compile}=require('../../docs/policy');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const fs=require('node:fs');
function quick(model,x,weight){
  const opts={...x.opts,width:5,probes:0,fps:15};
  if(weight!==null)opts.scorer=model.scorer(weight);
  const start=performance.now();
  const q=P.rank(x.scene,x.crew,opts);
  const out=W.choose(q,opts).best;
  const elapsed=performance.now()-start;
  return {out,result:{...W.harmBudget(out),merit:out.merit,handled:out.cleared,checks:q.tests,unresolved:out.unfinished,elapsed}};
}
function one(i,model){
  const x=sample('tune',i);
  const b=quick(model,x,null);
  const row={i,name:x.name,base:b.result};
  for(const v of [0,.12,.35,.8]){
    const r=quick(model,x,v);
    row['w'+v]={...r.result,strict:W.safer(r.out,b.out),worse:W.safer(b.out,r.out)};
  }
  return row;
}
if(!isMainThread){
  const {weights,rounds,count,id}=workerData,model=compile(weights);
  for(let i=id;i<rounds*SPLITS.tune.length;i+=count)parentPort.postMessage(one(i,model));
}else{
  const weights=JSON.parse(fs.readFileSync(process.argv[2]));
  const rounds=+process.argv[3],count=+process.argv[4],file=process.argv[5];
  const rows=[];
  const jobs=Array.from({length:count},(_,id)=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{weights,rounds,count,id}});
    worker.on('message',r=>rows.push(r));worker.on('exit',code=>code?reject(Error('worker '+code)):resolve());worker.on('error',reject);
  }));
  Promise.all(jobs).then(()=>{
    rows.sort((a,b)=>a.i-b.i);
    fs.writeFileSync(file,JSON.stringify(rows));
    for(const name of Object.keys(rows[0]).slice(2)){
      const values=rows.map(r=>r[name]);
      const total=k=>values.reduce((s,x)=>s+Number(x[k]||0),0);
      const mean=k=>+(total(k)/values.length).toFixed(4);
      console.log(name,values.length,total('life'),total('handled'),mean('merit'),total('strict'),total('worse'),Math.round(mean('elapsed')));
    }
  }).catch(e=>{console.error(e);process.exitCode=1;});
}
