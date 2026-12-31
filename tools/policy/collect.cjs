'use strict';
const {sample,random,SPLITS,W,P,C}=require('./cases.cjs');
const {extract}=require('../../docs/policy-input');
const fs=require('node:fs'),path=require('node:path');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const sort=(a,b)=>b.score-a.score;
function prefix(q,steps,trial){
  let state={moves:[],rem:new Float64Array(q.request.rows.length).fill(1),leftCost:q.team.reduce((v,p)=>v+p.v.dp,0),
    busy:new Set(),held:new Set(),used:new Set(),score:0,wallet:q.bank,bank:q.bank};
  for(const move of trial.moves.slice(0,steps))state=P.extend(state,move,q.request);
  return state;
}
function propose(q,prev,rand,fast=false){
  const out=[];
  for(const pool of q.pools){
    const {spec}=pool;
    if(prev.used.has(spec.u.name))continue;
    const cash=C.pay(prev.wallet,spec);
    if(!cash||cash.at>=q.request.last)continue;
    const spots=pool.unique.filter(o=>!prev.busy.has(o.key));
    const good=spots.slice(0,fast?4:12);
    if(!fast){
      for(const o of pool.slots.slice(0,5))if(!prev.busy.has(o.key)&&!good.includes(o))good.push(o);
      if(spots.length>good.length)good.push(spots[Math.floor(rand()*spots.length)]);
    }
    const list=good.map(o=>P.mark(o,cash,prev,q.request)).sort(sort);
    if(!list.length)continue;
    out.push(list[0]);
    if(fast)continue;
    const alt=list.find(m=>m.key!==list[0].key);
    if(alt)out.push(alt);
    if(list.length>3)out.push(list[2+Math.floor((list.length-2)*rand())]);
  }
  return [...new Set(out)].sort(sort);
}
function value(w){
  const n=w.list.length, costs=W.harmBudget(w);
  const life=w.list.reduce((z,f)=>z+Math.max(1,f.r.enemy.lifeCost||0),0);
  const first=w.earliest?.arrival??w.until;
  return .35*w.service+.25*(w.cleared/n)+.18*(1-costs.life/life)+.12*(first/w.until)+
    .1*(1-w.missed.length/n)-.025*costs.short-.01*w.deaths.length;
}
function group(split,i){
  const {seed,scene,crew,name,opts}=sample(split,i);
  const rand=random(seed^0x6141);
  const q=P.rank(scene,crew,{...opts,width:3});
  const trial=q.trials[Math.floor(rand()*q.trials.length)];
  if(!trial?.moves.length||!q.request.rows.length)return null;
  // Different prefixes include empty openings, partially formed squads and
  // the last slot. No candidate's final evaluation enters its features.
  const steps=Math.floor(rand()*trial.moves.length);
  const prev=prefix(q,steps,trial);
  const choices=propose(q,prev,rand);
  if(choices.length<2)return null;
  const stress={fps:10,output:.83+rand()*.29,attack:.92+rand()*.27};
  const check=state=>value(W.measure(state,q.request,stress));
  const base=check(prev),look=steps+1<q.cap;
  const samples=choices.map(move=>{
    const features=extract(move,prev,q.request);
    if(features.some(v=>!Number.isFinite(v)))throw Error('non-finite features '+name);
    const state=P.extend(prev,move,q.request);
    const immediate=check(state);
    const extra=look?propose(q,state,rand,true)[0]:null;
    const withNext=extra?check(P.extend(state,extra,q.request)):immediate;
    const target=.62*(immediate-base)+.38*(withNext-base);
    return {x:features.map(v=>+v.toFixed(5)),y:+target.toFixed(7),imm:+(immediate-base).toFixed(7)};
  });
  return {i,stage:name,step:steps,samples};
}
function runShard({split,count,workers,id,folder}){
  const file=path.join(folder,split+'-'+id+'.ndjson');
  const fd=fs.openSync(file,'w');
  let groups=0,pairs=0;
  try{
    for(let i=id;i<count;i+=workers){
      const g=group(split,i);
      if(!g)continue;
      fs.writeSync(fd,JSON.stringify(g)+'\n');
      groups++;pairs+=g.samples.length;
      if(groups%150===0)parentPort.postMessage({id,groups,pairs,i});
    }
  }finally{fs.closeSync(fd);}
  parentPort.postMessage({id,groups,pairs,done:true});
}
async function generate(split,rounds,workers,folder){
  if(!['train','tune'].includes(split)||!Number.isInteger(rounds)||rounds<=0||!Number.isInteger(workers)||workers<1||workers>16)
    throw Error('Usage: node collect.cjs [train|tune] rounds workers output_directory');
  fs.mkdirSync(folder,{recursive:true});
  const count=rounds*SPLITS[split].length,t0=Date.now();
  console.log({split,count,workers,rounds});
  let groups=0,pairs=0;
  await Promise.all(Array.from({length:workers},(_,id)=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:{split,count,workers,id,folder}});
    w.on('message',m=>{
      if(m.done){groups+=m.groups;pairs+=m.pairs;}
      if(!m.id||m.done)console.log((Date.now()-t0)/1000,m);
    });
    w.on('error',reject);
    w.on('exit',code=>code?reject(Error('Worker '+code)):resolve());
  })));
  console.log({groups,pairs,seconds:(Date.now()-t0)/1000});
}
if(!isMainThread)runShard(workerData);
else if(require.main===module)generate(process.argv[2],Number(process.argv[3]),Number(process.argv[4]),process.argv[5]).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={prefix,propose,value,group};
