'use strict';
// Reproducible sensitivity test for one battle phase, with no player
// records. The fixed acceptance set is never passed to the search.
const assert=require('node:assert/strict');
const H=require('./sermon-run-check.cjs');
const N=require('../../docs/sermon-run');
const B=require('../../docs/sermon-thunder');
const R=require('../../docs/sermon-rear');
const Y=require('../../docs/sermon-sweep');
const {fr}=require('../../docs/ferry');

function holdout(n=128){
  let state=0x4f297b37;
  const coin=(a,b)=>{
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    return Math.floor(state/4294967296*(b-a+1))+a;
  };
  return Array.from({length:n},()=>({
    loss:coin(0,12),delay:coin(0,18)/30,space:coin(0,6)/30,wind:coin(15,45)/30,
    reaction:coin(0,60)/30,seed:coin(1,1000000)
  }));
}
function auditHoldout(s,result,extra){
  const samples=holdout(),a=B.restore(s,result.before.plan),b=B.restore(s,result.after.plan);
  const helpers=B.restore(Y.projected(s),extra||[]);
  const x=R.inspect(s,a,helpers,samples),y=R.inspect(s,b,helpers,samples);
  const gains=x.cases.filter((q,i)=>!q.ok&&y.cases[i].ok).length;
  const losses=x.cases.filter((q,i)=>q.ok&&!y.cases[i].ok).length;
  return {n:x.total,downBefore:x.down,downAfter:y.down,before:x.ok,after:y.ok,gains,losses};
}

function check(){
  const choices=[];
  const trials=[[90,24],[85,16],[95,30]];
  for(const [ore,hold] of trials){
    const s=H.scene(ore),a=R.seed(s);
    a[0].hold=hold;
    const token=N.tag(a);
    const report=R.review(s,a);
    const winner=report.rows[report.choice],extra=winner.extra||[];
    const plan=R.retime(s,a,{extra});
    assert.ok(winner.rear.ok&&plan.after.row.rear.ok);
    assert.equal(N.tag(a),token);
    const raw=R.baseline(s,a);
    H.cash(s,raw);H.ledger(s,raw);
    let stresses=0;
    for(const row of report.rows.slice(1)){
      const assist=B.restore(Y.projected(s),row.extra);
      const replay=R.attempt(s,a,raw,assist);
      assert.equal(replay.spent,row.spent);
      assert.deepEqual(row.rear,replay.q);
      H.cash(s,replay.w);H.ledger(s,replay.w);
      assert.equal(R.prefix(raw,replay.q.fall),R.prefix(replay.w,replay.q.fall));
      for(const x of row.stress){
        const altered=R.attempt(s,a,raw,assist,x.t);
        stresses++;
        assert.equal(!!altered?.q.ok,x.ok);
        if(!altered)continue;
        assert.ok(fr(altered.w.deploy.moves[a.length].at)>=replay.q.fall+fr(x.t));
        H.cash(s,altered.w);H.ledger(s,altered.w);
      }
    }
    assert.equal(stresses,report.stresses);
    for(const item of [plan.before,plan.after]){
      const current=B.restore(s,item.plan);
      const helpers=B.restore(Y.projected(s),extra);
      const replay=R.practice(s,current,helpers);
      assert.deepEqual(item.row.rear,replay.q);
      H.cash(s,replay.w);H.ledger(s,replay.w);
      assert.deepEqual(item.plan.map(p=>[p.name,p.key,p.dir,p.core]),B.outline(a).map(p=>[p.name,p.key,p.dir,p.core]));
    }
    assert.equal(plan.after.paired.ok-plan.before.paired.ok,plan.gain-plan.loss);
    const held=auditHoldout(s,plan,extra);
    assert.equal(held.after-held.before,held.gains-held.losses);
    choices.push({ore,hold,helpers:report.labels[report.choice],visits:report.visits,passed:report.passed,
      rejected:report.rejected,stresses,clocks:plan.visits,qualified:plan.accepted,
      tested:plan.tested,before:plan.before.paired.ok,after:plan.after.paired.ok,
      timings:plan.selected.map(({name},i)=>[name,plan.after.taps[i]/30]),held});
  }
  return choices;
}
module.exports={holdout,auditHoldout,check};
if(require.main===module)console.log(JSON.stringify(check()));
