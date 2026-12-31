/* Numerical comparison only. All plans, including the general planner, are
 * rescored on identical clocks. No stage clears or run outcomes are used. */
'use strict';
const {D,B,R,M,F,E,T,SPLITS,random,sample}=require('./cases.cjs');
const L=require('../../docs/lotus');
const Dec=require('../../docs/decision');
const model=Dec.compile(require('../../docs/policy-weights'));
const {Worker,workerData,parentPort,isMainThread}=require('node:worker_threads');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const pairs=['蕾缪安 逻各斯','蕾缪安 维什戴尔','维什戴尔 逻各斯','玛恩纳 维什戴尔',
  '蕾缪安 提丰','提丰 逻各斯','蕾缪安 芬','提丰 维什戴尔'];
const gear={蕾缪安:'DEA-Y',维什戴尔:'BOM-X',提丰:'SIE-X',逻各斯:'CCR-D',玛恩纳:'LIB-X'};
const packs=[[],['残弩-百步穿杨'],['损坏的左轮弹巢'],['断杖-凝神'],['显圣吊坠','皇帝的恩宠'],
  ['残弩-交叉火力','断杖-织法者'],['迷梦香精'],['残弩-神速','损坏的左轮弹巢','羽兽肝酱']];
const tiers=[
  {level:60,potential:1,rank:7,module:1},
  {level:90,potential:1,rank:10,module:3},
  {level:90,potential:6,rank:10,module:3}
];
const index=SPLITS.test.indexOf('轻舟共渡');
const generic=80;
const count=generic+pairs.length*packs.length*tiers.length;
function stateAt(i){
  if(i<generic)return {...sample('test',index+i*SPLITS.test.length,721893),set:'general'};
  const id=i-generic,pair=pairs[id%pairs.length],squad=pair.split(' ');
  const tier=Math.floor(id/(packs.length*pairs.length)),profile=tiers[tier];
  const pack=Math.floor(id/pairs.length)%packs.length;
  const relics=['片瓣',...packs[pack]];
  for(const name of relics)assert.ok(D.relics.some(r=>r.name===name),name);
  const details=Object.fromEntries(squad.map(name=>[name,{phase:2,trust:100,...profile,
    skill:name==='提丰'&&pair.startsWith('蕾缪安')?2:3,
    module:gear[name]?gear[name]+'/'+profile.module:undefined,known:true}]));
  const state={d:18,depth:5,roles:{},ore:0,squad,relics,details};
  const view=E.advise(D.stages.find(s=>s.name==='轻舟共渡'),null,state,D,[]);
  const crew=F.roster(M,B,R,state,view);
  const scene=T.assemble(view,{duel:[9,9]});
  return {scene,crew,opts:{declared:squad},state,set:'paired',tier,pack,pair};
}
function summary(w){
  const life=w.list.reduce((s,f)=>s+f.life,0);
  return {remain:Math.ceil(life),removed:w.deaths.length,both:w.cleared===2,kills:w.cleared,
    time:w.cleared===2?Math.max(...w.list.map(f=>f.death)):null,short:w.short};
}
function line(w){
  return w.team.map(p=>({name:p.u.name,key:p.m.key,dir:p.m.dir,at:p.m.at,times:p.casts.map(c=>c.at)}));
}
function project(scene,crew,opts,w){
  // Let the first-use planner benefit from multi-cycle mechanics as well.
  // Treat its first cast as a lower bound, follow-up casts as automatic.
  const pins=w.team.map(p=>({name:p.u.name,key:p.m.key,dir:p.m.dir,at:p.m.at,wait:p.m.cast}));
  return L.run(scene,crew,pins,opts);
}
function withDevelopment(scenario,value){
  if(!value)return scenario;
  const {state,cfg}=scenario;
  const field={growth:{atk:value,hp:value,def:value}};
  const next={...state,field};
  const view=E.advise(D.stages.find(s=>s.name==='轻舟共渡'),null,next,D,[]);
  const crew=F.roster(M,B,R,next,view);
  const scene=T.assemble(view,cfg||{duel:[9,9]});
  return {...scenario,state:next,view,scene,crew};
}
function check(i,draws,salt,development=0){
  const cfg=withDevelopment(stateAt(i),development),{scene,crew,opts,state,set,tier,pack,pair}=cfg;
  assert.ok(L.air(scene));
  const old=Dec.solve(scene,crew,opts,model);
  const control=project(scene,crew,opts,old.answer);
  const start=performance.now();
  const solution=L.solve(scene,crew,opts,old.answer);
  const elapsed=Math.round(performance.now()-start);
  const answer=solution?.answer||control;
  if(!control.short)assert.ok(L.guard(answer,control));
  const early=L.run(scene,crew,line(answer).map(({times,...pin})=>pin),opts);
  const tuned=L.replayable(answer),preserve=L.replayable(control);
  const reference=L.prepare(scene,opts);
  assert.deepEqual(L.compact(L.measure(tuned,reference)),L.compact(answer));
  assert.deepEqual(L.compact(L.measure(preserve,reference)),L.compact(control));
  const stresses=[];
  for(let j=0;j<draws;j++){
    const seed=(salt+Math.imul(i,65537)+Math.imul(j,9973))>>>0;
    const rand=random(seed);
    const ctx=L.prepare(scene,{...opts,seed,aim:.35*rand(),output:.9+rand()*.15,
      speedFactor:.95+rand()*.1,castDelay:.9*rand()});
    stresses.push([summary(L.measure(preserve,ctx)),summary(L.measure(tuned,ctx))]);
  }
  return {i,set,tier,pack,pair,squad:state.squad,relics:state.relics,elapsed,found:!!solution,
    base:summary(control),chosen:summary(answer),early:summary(early),
    general:line(control),plan:line(answer),stresses};
}

function metrics(set){
  return {n:set.length,both:set.filter(w=>w.both).length,
    kills:set.reduce((s,w)=>s+w.kills,0),
    meanHP:Math.round(set.reduce((s,w)=>s+w.remain,0)/set.length),
    short:set.filter(w=>w.short).length};
}
function compare(base,test){
  const f=(a,b)=>base.filter((x,i)=>x.both===a&&test[i].both===b).length;
  return {gain:f(false,true),loss:f(true,false),
    less:base.filter((x,i)=>test[i].remain<x.remain).length,
    more:base.filter((x,i)=>test[i].remain>x.remain).length};
}
function report(rows){
  const format=r=>JSON.stringify(r);
  for(const label of ['general','paired',0,1,2]){
    const group=rows.filter(r=>r.set===label||r.tier===label);
    const left=group.map(r=>r.base),right=group.map(r=>r.chosen);
    const trials=group.flatMap(r=>r.stresses),a=trials.map(r=>r[0]),b=trials.map(r=>r[1]);
    console.log(label,'general',format(metrics(left)),'earliest',format(metrics(group.map(r=>r.early))),
      'advised',format(metrics(right)),format(compare(left,right)));
    if(trials.length)console.log(label,'perturbations',format(metrics(a)),format(metrics(b)),format(compare(a,b)));
  }
}
async function main(n,output,draws,salt,development){
  assert.ok(Number.isInteger(development)&&development>=0&&development<=30);
  assert.ok([n,draws,salt].every(Number.isSafeInteger)&&n>0&&n<=12&&draws>=0&&draws<=256&&output);
  const rows=[];
  await Promise.all(Array.from({length:n},(_,offset)=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{offset,n,salt,draws,development}});
    worker.on('message',r=>{
      rows.push(r);
      if(rows.length%32===0)console.log('progress',rows.length,count);
    });
    worker.on('error',reject);
    worker.on('exit',code=>code?reject(new Error('worker failed '+code)):resolve());
  })));
  assert.equal(rows.length,count);
  rows.sort((a,b)=>a.i-b.i);
  fs.writeFileSync(output,JSON.stringify({draws,salt,development,rows}));
  report(rows);
}
if(!isMainThread){
  const {n,draws,salt,offset,development}=workerData;
  for(let j=offset;j<count;j+=n)parentPort.postMessage(check(j,draws,salt,development));
}else if(require.main===module){
  const [n,path,draws='20',salt='265013',development='0']=process.argv.slice(2);
  main(+n,path,+draws,+salt,+development).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports={check,metrics,stateAt,withDevelopment,report,pairs,packs,tiers};
