'use strict';
// Compare policies on identical, unseen shifts. Never consult their labels
// while picking a deployment. Missing solutions count as failures.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const G=require('../../docs/sermon-guide');
const Y=require('../../docs/sermon-sweep');
const data=require('../../docs/sermon-guide-data');
const M=require('./sermon-mine.cjs');
const L=require('./sermon-learn.cjs');
const J=require('./sermon-sweep-check.cjs');
function parity(dest){
  const pair=JSON.parse(fs.readFileSync(path.join(dest,'parity.json'),'utf8'));
  const err=Math.max(...pair.x.map((x,i)=>Math.abs(pair.y[i]-G.score(x,data))));
  assert.equal(pair.x.length,pair.y.length);
  assert.ok(err<2e-5,'ranker mismatch '+err);
  return {cases:pair.x.length,max:err};
}
function makeDecision(kind,i){
  const {o}=L.sample(kind,i);
  const s=M.scene(o),rows=G.nominal(s,data.lines);
  const ids=rows.map(q=>q.i);
  if(!rows.length)return {ids};
  const {base,chosen,top,safe,tested}=G.pick(s,rows,data);
  const eligible=rows.filter(q=>G.pass(q.r)===G.pass(safe.r)).sort(G.priority);
  // A second baseline also receives exactly as many six-case rehearsals.
  const heuristic=eligible.slice(0,tested.length).map(q=>G.review(s,{...q,rating:0})).sort(G.order)[0];
  const w=Y.opening(s,chosen.a);
  J.verify(s,w);
  assert.ok(G.planned(w,chosen.a.length));
  assert.equal(Y.result(w).fall,chosen.r.fall);
  return {ids,fast:base.i,safe:safe.i,rank:top.i,heuristic:heuristic.i,
    picked:chosen.i,checked:tested.map(q=>q.i),settled:!!w.settled};
}
const policies=['fast','safe','rank','heuristic','picked'];
function aggregate(samples){
  const out={scenarios:samples.length,eligible:0,nominal:0,stressed:0,k:0,ceiling:0,strictCeiling:0};
  for(const name of policies)out[name]={base:0,passed:0,both:0,better:0,worse:0};
  for(const {row,d} of samples){
    const options=new Map(row.lines.map(q=>[q.i,q]));
    assert.deepEqual([...options.keys()],d.ids);
    out.nominal+=row.lines.length;
    out.stressed+=row.lines.length*row.k;
    out.k+=row.k;
    if(!row.lines.length)continue;
    out.eligible++;
    out.ceiling+=Math.max(...row.lines.map(q=>q.wins));
    out.strictCeiling+=Math.max(...row.lines.map(q=>q.ok?q.wins:0));
    const selected=options.get(d.picked);
    for(const name of policies){
      const r=options.get(d[name]);
      const z=out[name];
      z.passed+=r.wins;
      z.base+=+r.ok;
      z.both+=r.ok?r.wins:0;
      z.better+=+(selected.wins>r.wins);
      z.worse+=+(selected.wins<r.wins);
    }
  }
  return out;
}
function grade(dest,part,threads){
  L.verify(dest);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dest,'lines.json'),'utf8')),data.lines);
  const count=L.groups[part].size;
  const picks=new Map();
  let next=0;
  for(let j=0;j<Math.min(threads,count);j++){
    const w=new Worker(__filename,{workerData:{part}});
    const send=()=>w.postMessage(next<count?next++:null);
    w.on('exit',n=>{if(n)throw Error('worker '+n);});
    w.on('message',({i,result})=>{
      assert.ok(!picks.has(i));
      picks.set(i,result);
      if(picks.size===count){
        const raw=fs.readFileSync(path.join(dest,part+'.jsonl'),'utf8').trim().split('\n');
        assert.equal(raw.length,count);
        const rows=raw.map((line,j)=>{
          const row=JSON.parse(line);
          assert.equal(row.kind,part);assert.equal(row.i,j);
          assert.equal(row.k,L.groups[part].k);
          assert.equal(row.ore,L.sample(part,j).o.ore);
          return {row,d:picks.get(j)};
        });
        const output={part,parity:parity(dest),all:aggregate(rows),
          chaos:aggregate(rows.filter(x=>x.row.confusion)),normal:aggregate(rows.filter(x=>!x.row.confusion))};
        fs.writeFileSync(path.join(dest,part+'-grade.json'),JSON.stringify(output,null,2)+'\n');
        console.log(JSON.stringify(output));
      }
      send();
    });
    send();
  }
}
function grid(){
  const H=require('./sermon-run-check.cjs'),N=require('../../docs/sermon-run');
  const lines=data.lines,output=[];
  for(const config of [
    [95,true,[]],[105,true,[]],[95,true,['统帅肖像']],[95,true,['投币玩具']],
    [95,true,['统帅肖像','投币玩具']],[105,true,['统帅肖像','投币玩具']],[80,false,[]],[95,false,[]]
  ]){
    const [ore,confusion,extras]=config;
    const s=H.scene(ore,{},{confusion,relics:H.charge.concat(extras)});
    const rows=G.nominal(s,lines),{chosen:q,base,top}=G.pick(s,rows,data);
    const check=G.check(s,q.a);
    const scores=[false,true].map(harsh=>{
      let clean=0,paid=0,down=0,conserve=0,lock=0;
      for(let i=0;i<48;i++){
        const {opts,v}=J.perturb(i,harsh),t=N.prepare(s.ctx,s.z,opts);
        const w=Y.opening(t,q.a,v),r=Y.result(w);
        J.verify(t,w);
        if(w.conservative)conserve++;if(w.settled)lock++;
        if(!G.planned(w,q.a.length))continue;
        paid++;down+=+r.down;clean+=+G.pass(r);
      }
      return [clean,paid,down,conserve,lock];
    });
    output.push({ore,confusion,extras,entries:rows.length,pass:rows.filter(q=>G.pass(q.r)).length,
      id:q.i,top:top.i,base:base.i,hp:Math.round(q.r.hp),cost:q.r.cost,fall:q.r.fall,end:q.r.ended,paired:check.passed,scores});
  }

  return output;
}
if(require.main===module){
  if(isMainThread){
    const [dest,part='test',n='6']=process.argv.slice(2);
    if(dest==='demo'){console.log(JSON.stringify(grid()));return;}
    if(!dest||!['valid','test'].includes(part)||!Number.isInteger(+n)||+n<1)
      throw Error('node tools/policy/sermon-guide-check.cjs OUTPUT [valid|test] [threads]');
    grade(dest,part,+n);
  }else parentPort.on('message',i=>{
    if(i==null)parentPort.close();
    else parentPort.postMessage({i,result:makeDecision(workerData.part,i)});
  });
}
module.exports={grade,aggregate,parity,makeDecision,grid};
