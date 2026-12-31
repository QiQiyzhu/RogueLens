'use strict';
// Compare two instructions chosen on a single fixed training board.
// For both, the only real-time cue is the first ferry's exit. The test
// board's unblocked collision time is never used to schedule a drop.
const assert=require('node:assert/strict');
const H=require('./sermon-run-check.cjs');
const B=require('../../docs/sermon-block'),U=require('../../docs/sermon'),R=require('../../docs/ferry-repair');
const eps=1e-7;
const coordinate=([x,y])=>String.fromCharCode(y+65)+(x+1);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Independent closed form for C7 -> A7, the one-second portal, then
// D10 -> F10 -> F7. The argument counts movable frames, never ferry time.
function route(speed,frames){
  const dist=speed*frames/30;
  if(dist<2-eps)return [6,2-dist];
  if(dist<2+speed-eps)return null;
  if(dist<4+speed-eps)return [9,1+dist-speed];
  if(dist<7+speed-eps)return [13-dist+speed,5];
  return null;
}
function check(model,r){
  const {ctx,k}=model;
  const speed=ctx.boss.speed;
  const terminal=Math.ceil((7/speed+1)*30-eps);
  const free=new Uint8Array(k.ko+1).fill(1,k.open,k.ko);
  for(const w of k.trips)free.fill(0,w.start,w.stop);
  const stops=new Uint8Array(k.ko+1);
  for(const h of r.holds){
    assert.ok(h.end>=h.t);
    assert.ok(h.t>=r.drop&&h.end<=(r.g.death??k.ko));
    assert.equal((h.t-r.drop)%3,0);
    assert.ok(distance(route(speed,h.age),r.seat.pos)<=.7071);
    for(let t=h.t;t<h.end;t++){
      assert.equal(free[t],1);
      assert.equal(stops[t],0);
      stops[t]=1;
    }
  }
  for(const t of r.strikes){
    assert.equal(free[t],1);
    assert.ok(r.holds.some(h=>h.t<=t&&t<=h.end));
  }
  const count=stops.reduce((a,b)=>a+b,0);
  const budget=free.reduce((a,b)=>a+b,0);
  assert.equal(r.total,count);
  assert.equal(model.z.need.need,Math.max(0,budget-terminal+1));
  assert.equal(r.left,Math.max(0,budget-terminal+1-count));
  let age=0,leak=null;
  for(let t=k.open;t<k.ko;t++){
    if(t%7===0||t===r.first||t===r.drop||t===r.end-1){
      const p=route(speed,age),q=B.position(model,r,t);
      if(!p)assert.ok(!q||q.hidden);
      else assert.ok(!q.hidden&&distance(p,q.pos)<eps);
    }
    age+=free[t]-stops[t];
    if(age>=terminal){leak=t+1;break;}
  }
  assert.equal(age,r.walked);
  assert.equal(leak,r.leak);
  assert.equal(!leak,r.left===0);
  assert.equal(r.ok,!r.left&&r.bill.ok&&!r.concealed.length&&r.settled);
  // Check incoming contact strips against lane geometry for this seat.
  for(const hit of r.seat.pressure){
    const before=U.where(hit.s,hit.at-1);
    if(before&&hit.at!==k.open)assert.ok(distance(before,r.seat.pos)>.70709);
    const p=U.where(hit.s,hit.at);
    assert.ok(p&&distance(p,r.seat.pos)<=.7071);
    const after=U.where(hit.s,hit.end);
    if(after&&hit.end!==k.ko)assert.ok(distance(after,r.seat.pos)>.70709);
  }
  return r.end-k.open;
}
function scene(ctx,opts={},dp){
  const params={...H.seat,first:18,...opts};
  const plan=U.schedule(ctx,params);
  assert.equal(coordinate(plan.waves[0].people[0].pos),'D9');
  const r=R.repair(ctx,plan,0,0,{dp});
  assert.equal(r.after.count,7);
  return B.study(ctx,U.pass(ctx,params,r.after),params);
}
function lock(ctx){
  const a=scene(ctx),opts={clear:2};
  const choice=B.solve(a,opts)[0],tune=B.tune(a,choice,opts);
  const offsets=[tune.base,tune.best].map(o=>o.grid[0].variants[0].step-a.k.trips[0].stop);
  assert.deepEqual([choice.id,...offsets],['煌/F10',31,-5]);
  return {name:choice.u.name,seat:choice.seat.name,offsets};
}

function validation(n=256){
  const {ctx}=H.scene(90),fixed=lock(ctx);
  let state=0x73b6ad;
  function pick(lo,hi){
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    return lo+Math.floor(state/4294967296*(hi-lo+1));
  }
  let frames=0,added=0,lost=0,both=0,neither=0;
  const tally=[0,0],life=[0,0],money=[0,0],posN=[0,0],samples=[];
  for(let i=0;i<n;i++){
    const first=18+pick(-24,24)/30,gaps=[0,1,2].map(()=>10+pick(-24,24)/30);
    const dp=73-pick(0,24);
    const model=scene(ctx,{first,gaps},dp);
    const {k}=model,u=model.z.left.find(p=>p.name===fixed.name);
    const seat=model.seats.find(p=>p.name===fixed.seat);
    const data=B.panel(u,ctx.crew,ctx.board,seat);
    const offsets=[0];
    for(let j=0;j<4;j++)offsets.push(offsets.at(-1)+pick(2,15)+(j===3?pick(1,10):0));
    const scenario={wind:pick(1,36),offsets};
    const clear=pick(0,180)/30,late=pick(0,75);
    const pair=fixed.offsets.map((cue,j)=>{
      const opts={at:k.trips[0].stop+cue,clear,late};
      const r=B.test(model,data,seat,opts,scenario);
      frames+=check(model,r);
      tally[j]+=+r.ok;
      life[j]+=+(r.g.death!=null);
      money[j]+=+!r.bill.ok;
      posN[j]+=+(r.total>=model.z.need.need);
      return r;
    });
    if(pair[0].ok&&pair[1].ok)both++;
    else if(pair[0].ok)lost++;
    else if(pair[1].ok)added++;
    else{
      neither++;
      if(samples.length<2)samples.push({i,first,gaps,late,clear,scenario,need:model.z.need.need,held:pair.map(s=>s.total)});
    }
  }
  return {n,fixed,tally,added,lost,both,neither,frames,money,life,posN,samples};
}
if(require.main===module)console.log(JSON.stringify(validation()));
module.exports={route,check,scene,lock,validation};
