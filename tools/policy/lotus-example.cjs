/* Re-run the public two-operator example separately from the test matrix.
 * The only varying inputs to the 500 repetitions are the model's draws
 * for talent procs, targeting and shell impact points. */
'use strict';
const {stateAt,withDevelopment,pairs,packs,tiers}=require('./lotus-check.cjs');
const L=require('../../docs/lotus');
const Dec=require('../../docs/decision');
const model=Dec.compile(require('../../docs/policy-weights'));
const P=require('../../docs/planner');
const S=require('../../docs/schedule');
const assert=require('node:assert/strict');
const numbers=xs=>xs.map(x=>Number(x.toFixed(2)));
function compare(v){
  const id=80+pairs.length*packs.length*(tiers.length-1);
  const {scene,crew,opts,state}=withDevelopment(stateAt(id),v);
  assert.deepEqual(state.squad,['蕾缪安','逻各斯']);
  assert.deepEqual(state.relics,['片瓣']);
  const {answer,lotus}=Dec.solve(scene,crew,{...opts,lotus:true,frames:true},model);
  const context=L.prepare(scene),plan=L.replayable(answer);
  const stats=[0,0,0],n=500;
  for(let i=0;i<n;i++){
    const test=L.measure(plan,{...context,seed:30977+i*64261});
    stats[test.cleared]++;
  }
  const moves=answer.team.map(p=>({operator:p.u.name,tile:S.coord(p.m.pos)+P.ARROW[p.m.dir],
    deploy:p.m.at,cast:numbers(p.casts.map(c=>c.at)),attack:p.u.v.atk}));
  console.log(JSON.stringify({growth:v,moves,remaining:lotus.main.left,
    stops:numbers(lotus.main.at),three:lotus.stress.map(s=>s.left),
    diagnostics:lotus.draws,randomOnly:{n,none:stats[0],one:stats[1],both:stats[2]}},null,2));
}
for(const v of [0,30])compare(v);
