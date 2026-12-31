/* Freeze every policy before paired replay. All three sets of placements
 * are evaluated with the SAME timers, support auras and seat rules.
 * Here "idle" in the shared report means the older recommendation,
 * "fixed" means revised positions without optional support withdrawals.
 * A clear is scoped strictly to this bar, never a run outcome. */
'use strict';
const assert=require('node:assert/strict');
const {cases,context}=require('./crown-check.cjs');
const Q=require('../../docs/crown'),J=require('../../docs/crown-fire');
const Y=require('../../docs/crown-relay'),S=require('../../docs/schedule');

function validate(set,shot){
  const entries=shot.deploy.list;
  const events=entries.map(p=>[p.at,1,-p.u.v.dp,p.bank,p.u.name]);
  for(const change of set.changes)events.push([change.at,-1,change.refund,null,change.name]);
  let slots=set.reserve,at=-Q.targetFrames/30,wallet=set.opts.dp,last=-Infinity;
  const active=new Set();
  const cap=set.ctx.board.modes[+set.ctx.scene.view.hard].dpLimit||set.ctx.crew[0]?.capCost||99;
  for(const [t,qty,cost,amount,id] of events.sort((a,b)=>a[0]-b[0])){
    assert.ok(t>=last+.8-1e-6);
    assert.equal(active.has(id),qty<0);
    if(qty<0)active.delete(id);
    else active.add(id);
    slots+=qty;
    assert.ok(slots<=set.ctx.scene.view.cap);
    wallet=Math.min(cap,Math.min(cap,wallet+shot.deploy.rate*(t-at))+cost);
    assert.ok(wallet>=-1e-6);
    if(amount!=null)assert.ok(Math.abs(amount-wallet)<1e-5);
    at=last=t;
  }
  const sum=shot.party.reduce((s,p)=>s+p.damage,0);
  assert.ok(Math.abs(sum+shot.remaining-set.ctx.enemy.health)<1e-5);
  if(!shot.cut){
    for(const p of shot.support)assert.ok(!p.lateRetreat);
    for(const r of set.changes)assert.ok(r.at>=Y.endOf(set.path)+.8-1e-6);
  }
}

function replay(ctx,policy,settings,change={},noise={}){
  const opts=Y.settings(ctx,{...settings,tactics:true,swap:policy.set.changes.map(c=>c.name),
    order:policy.set.opts.order,retreatAfter:policy.set.opts.retreatAfter||0,...change});
  const path=Q.displacement(ctx,policy.set.path.loc,opts);
  const set=J.setup(ctx,path,opts);
  const s=J.scoreShot(set,policy.moves,noise);
  validate(set,s);
  return {left:Math.round(s.remaining),at:s.fall,cut:s.cut,success:!s.cut&&s.fall!==null,
    taken:s.party.filter(p=>p.carrier!=null).length,shock:s.count,
    fraction:s.cut?1:s.remaining/ctx.enemy.health};
}
function check(cfg,i,count,seed){
  const ctx=context(cfg);
  const settings={legacyPriority:true,charged:false,dp:cfg.dp,until:160,clear:6,reserve:1,killed:80};
  const strategies={idle:{},fixed:{tactics:true,allowExit:false},selected:{tactics:true}};
  const strategy={};
  for(const [key,more] of Object.entries(strategies)){
    const result=J.solve(ctx,{...settings,...more});
    const pick=result[result.prefer];
    const loc=pick.set.path.loc;
    const main=replay(ctx,pick,settings);
    if(more.tactics)assert.equal(main.left,Math.round(pick.shot.remaining));
    const draws=[];
    for(let j=0;j<count;j++){
      const salt=(seed+Math.imul(i+1,2654435761)+Math.imul(j+1,1013904223))>>>0;
      const change={hit:pick.set.path.order.hit+(j%3)*.4,missFirst:!!(j&1),margin:.05*((j>>1)%3)};
      const noise={seed:salt,delay:((j>>1)%3)*.45,output:1-(j%3)*.025};
      draws.push(replay(ctx,pick,settings,change,noise));
    }
    strategy[key]={main,draws,tile:loc?S.coord(loc.pos):null,
      swaps:pick.set.changes.map(p=>p.name),
      crew:pick.moves.map(m=>m.spec.u.name+S.coord(m.pos))};
  }
  return {i,...cfg,strategy};
}
if(require.main===module){
  const [count='12',seed='371183',start='0',limit='144']=process.argv.slice(2);
  assert.ok(+count>=0&&+count<=512&&Number.isInteger(+count));
  for(const [i,cfg] of cases().entries()){
    if(i>=+start&&i<+start+ +limit)console.log(JSON.stringify(check(cfg,i,+count,+seed)));
  }
}
module.exports={validate,replay,check};
