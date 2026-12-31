'use strict';
// Reproduce the N18 exhibition plan. Each time below is a separate
// one-warning experiment. No account, screenshots or network access.
const assert=require('node:assert/strict');
const H=require('./sermon-run-check.cjs');
const B=require('../../docs/sermon-thunder');
const G=require('../../docs/sermon-guide');
const {fr}=require('../../docs/ferry');

function evaluate(){
  const scene=H.scene(95,{},{confusion:true,relics:H.charge.concat('统帅肖像','投币玩具')});
  const row='伊内丝:E20↑ 阿米娅:D18→ 维娜·维多利亚:C22← Mon3tr:E24←/D22@9.5 玛恩纳:E22←@14 维什戴尔:D24←';
  const plan=G.decode(scene,G.menu(scene),row);
  const lag=[.5,1.25,3,5].map(n=>{
    const cells=['D24','E24','D23'].map(name=>B.range.find(k=>B.name(k)===name));
    const r=B.rescue(scene,plan,{t:fr(15.8),cells,lag:n});
    return {seconds:n,edit:r.kind||r.reason,name:r.focus,lock:r.locked,changes:r.diffs,
      budgets:r.row?.cost,passed:r.test?.after,valid:r.test&&r.test.total-r.test.invalid};
  });
  const cases=[];
  for(const t of [8.3,15.8,25,30,45.8])for(const merge of [false,true]){
    const test=B.survey(scene,plan,{t:fr(t),merge});
    assert.equal(test.plain.ok,true);
    assert.deepEqual(test.rows.map(r=>r.count),[72,2556,59640]);
    for(const [i,x] of test.rows.entries()){
      const count=test.heat.reduce((n,k)=>n+k.fail[i],0);
      assert.equal(count,(i+1)*x.fail);
    }
    for(const c of test.examples){
      const r=B.instant(scene,plan,{t:fr(t),cells:c.cells,merge});
      assert.equal(r.hit.ok,c.ok);assert.equal(r.valid,true);
    }
    const entry={t,merge,groups:test.groups,fail:test.rows.map(r=>r.fail),
      loss:test.rows.map(r=>r.newLoss),invalid:test.rows.map(r=>r.invalid)};
    cases.push(entry);
    console.error(JSON.stringify(entry));
  }
  return {row,lag,cases};
}
if(require.main===module)console.log(JSON.stringify(evaluate(),null,2));
module.exports={evaluate};
