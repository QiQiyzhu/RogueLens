'use strict';
const assert=require('node:assert/strict');
const D=require('../../docs/sermon-cup'),A=require('../../docs/sermon-bind');
const U=require('../../docs/sermon'),L=require('./sermon-chain-check.cjs');
const opts={trace:true,frames:true};
function base(){
  const sample=L.run(undefined,opts);
  const overview=D.inspect(sample.full,A.point);
  return {sample,overview,options:opts};
}
function audit(r){
  const {view:v,shield:s}=r;
  const all=new Map(s.group.map(p=>[p.code,p]));
  const bank=new Map();
  let sum=0,over=0;
  const record=new Map();
  for(const e of s.events){
    const c=all.get(e.code);
    const x=U.where(c.slot,e.t);
    const p=U.walk(v.set.ctx,A.point(v,e.t).age);
    assert.ok(x&&p&&!p.hidden);
    assert.ok((x[0]-p.pos[0])**2+(x[1]-p.pos[1])**2<=2.89+1e-5);
    const prev=bank.get(e.code)??c.max;
    assert.ok(prev>0);
    const delta=e.before*.95;
    const debit=Math.min(prev,delta);
    const cost=Math.max(0,prev-delta);
    assert.ok(Math.abs(cost-e.left)<1e-5);
    sum+=debit;over+=delta-debit;bank.set(e.code,cost);
    const id=[e.name,e.type,e.t].join('-');
    if(!record.has(id))record.set(id,[]);
    record.get(id).push(e.before*.05);
  }
  for(const h of v.result.strikes){
    const a=record.get([h.name,h.type,h.t].join('-'));
    if(a?.length&&Math.abs(a[0]-h.amount)<1e-5)a.shift();
  }
  for(const a of record.values())assert.equal(a.length,0);
  assert.ok(Math.abs(s.total-sum)<1e-5&&Math.abs(s.excess-over)<1e-5);
  return s.events.length;
}
function exhaustive(){
  const {sample:p,overview:q}=base();
  const keys=q.danger.map(z=>z.code);
  assert.equal(keys.length,8);
  let hits=0;
  const counts=[0,0,0,0,0],success=[];
  for(let mask=0;mask<2**keys.length;mask++){
    const cleared=keys.filter((x,i)=>mask>>i&1);
    const b=D.examine(p.half,p.full,opts,{cleared});
    assert.equal(b.ok,true);
    hits+=audit(b);
    counts[b.through?4:b.i]++;
    if(b.through)success.push(mask);
  }
  return {counts,keys,success,hits};
}
module.exports={base,audit,exhaustive};
if(require.main===module)console.log(JSON.stringify(exhaustive()));
