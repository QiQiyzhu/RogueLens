/* By the time this script sees a plan, its operators, directions, and all
 * DP-bearing actions are frozen. An optional escape never pays for a later
 * deployment. Only take a prior retreat if the extra damage shortfall
 * stays in the preset budget across the four deterministic checks. */
'use strict';
const assert=require('node:assert/strict');
const {cases,context}=require('./crown-check.cjs');
const {replay}=require('./relay-check.cjs');
const J=require('../../docs/crown-fire'),Y=require('../../docs/crown-relay');
function trial(cfg,i,count,salt){
  const ctx=context(cfg);
  const opts={legacyPriority:true,charged:false,dp:cfg.dp,until:160,clear:6,reserve:1,killed:80,tactics:true};
  const out=J.solve(ctx,opts),base=out[out.prefer];
  const strategy={};
  for(const [key,budget] of Object.entries({idle:0,fixed:2,selected:6})){
    const set={...base.set,opts:{...base.set.opts,protect:budget}};
    const pick=Y.shelter(J,{...base,set});
    const main=replay(ctx,pick,opts);
    assert.equal(main.left,Math.round(pick.shot.remaining));
    const draws=[];
    for(let j=0;j<count;j++){
      const seed=(salt+Math.imul(i+1,2654435761)+Math.imul(j+1,1013904223))>>>0;
      const change={hit:pick.set.path.order.hit+(j%3)*.4,missFirst:!!(j&1),margin:.05*((j>>1)%3)};
      const noise={seed,delay:((j>>1)%3)*.45,output:1-(j%3)*.025};
      draws.push(replay(ctx,pick,opts,change,noise));
    }
    const saves=pick.moves.filter(m=>m.leave!=null);
    for(const m of saves)assert.ok(m.contact-m.leave>=1.5-1e-6);
    strategy[key]={main,draws,saves:saves.map(m=>[m.spec.u.name,m.leave,m.contact])};
  }
  return {i,...cfg,strategy};
}
if(require.main===module){
  const [count='12',seed='371183',start='0',limit='144']=process.argv.slice(2);
  assert.ok(+count>=0&&+count<=512&&Number.isInteger(+count));
  for(const [i,cfg] of cases().entries()){
    if(i>=+start&&i<+start+ +limit)console.log(JSON.stringify(trial(cfg,i,+count,+seed)));
  }
}
module.exports={trial};
