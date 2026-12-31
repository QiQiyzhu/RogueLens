/* Public numerical scenarios, with no personal battle history. A boss
 * bar and four first-wave enemies are NOT an N18 ending or a run. */
'use strict';
const assert=require('node:assert/strict');
const setup=require('./sermon-check.cjs');
const U=require('../../docs/sermon'),N=require('../../docs/sermon-run');
const S=require('../../docs/schedule'),T=require('../../docs/transit');
const charge=['金酒之杯','《大静谧》','阿纳萨羯磨','“文明的存续”','光环',
  '《第二经济改革法》','骑士戒律·新编','医者-妙手'];
const seat={...setup.initial,wanted:['伊内丝','玛恩纳','维娜·维多利亚','Mon3tr','阿米娅','蕾缪安','维什戴尔']};
const four='玛恩纳:E22←:7 维娜·维多利亚:C22← Mon3tr:E24←/D22 维什戴尔:D18→';
const six='玛恩纳:E22← 维娜·维多利亚:C22← Mon3tr:E24←/D22:10 伊内丝:D20→ 维什戴尔:D24← 蕾缪安:D18→';
const exposed='玛恩纳:E20→:7 Mon3tr:D24←/D22:7 阿米娅:D18→ 维娜·维多利亚:C22← 伊内丝:D20→ 维什戴尔:E24←';
function scene(ore=95,opts={},mods={},pass=seat){
  const c=setup.context({ore,relics:charge,...mods});
  const z=U.pass(c,pass);
  return N.prepare(c,z,opts);
}
function choose(s,line){
  return line.split(' ').map(row=>{
    const [name,p,hold]=row.split(':');
    const spec=s.specs.find(q=>q.u.name===name);
    const m=N.menu(s,spec).find(q=>q.label.replace(' / ','/')===p);
    assert.ok(m,row);
    return {...m,hold:Number(hold)||0};
  });
}
const eq=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,`${x} vs ${y}`);
const frame=v=>Math.ceil(v*30-1e-8);
// Reconstruct one exact frame at a time instead of using C.pay or the
// ranker's order selection. Verify the posted balance and actual credits.
function cash(s,w){
  const bills=w.deploy.moves.map(m=>{
    const seat=s.z.plan.sent.find(q=>q.u.name===m.name);
    const counts=s.opts.fresh?0:Math.min(2,seat.prior+1);
    const card=s.opts.card?.[m.name];
    const price=Number.isInteger(card)&&card>=0&&card<1000?card:Math.floor(m.spec.u.v.dp*(2+counts)/2+1e-8);
    assert.equal(price,m.price);
    return {t:frame(m.at),price,bank:m.bank};
  });
  if(w.deploy.core)bills.push({t:frame(w.deploy.core.at),price:3,bank:w.deploy.core.bank});
  bills.sort((a,b)=>a.t-b.t);
  assert.equal(bills.reduce((n,q)=>n+q.price,0),w.deploy.cost);
  const earned=s.opts.credit===false||w.conservative?[]:w.income;
  const credits=new Map();
  for(const q of earned){
    const t=frame(q.at)-s.prelude;
    assert.ok(t>0);
    credits.set(t,(credits.get(t)||0)+q.amount);
  }
  const gap=frame(s.opts.tap??.3);
  let release=-Infinity;
  for(const c of w.commands){
    assert.ok(c.t>=release);
    assert.ok(bills.every(b=>Math.abs(b.t-c.t)>=gap));
    release=c.t+gap;
  }
  let money=s.dp,i=0,since=-Infinity;
  for(let t=-s.prelude;t<=Math.max(s.steps,w.ended);t++){
    if(t> -s.prelude)money=Math.min(s.max,money+s.rate/30);
    money=Math.min(s.max,money+(credits.get(t)||0));
    if(i<bills.length&&t===bills[i].t){
      const b=bills[i++];
      assert.ok(t-since>=frame(s.spacing));since=t;
      money-=b.price;assert.ok(money>=-1e-6);
      eq(money,b.bank);
    }
  }
  assert.equal(i,bills.length);
}
function ledger(s,w){
  const pieces=w.hits.reduce((n,q)=>n+q.amount,0);
  eq(pieces+w.remaining,s.ctx.enemy.health);
  eq(pieces,w.party.reduce((n,p)=>n+(p.focusDamage||0),0));
  const side=w.threat.units.reduce((n,p)=>n+p.initial-p.remaining,0);
  eq(side,w.party.reduce((n,p)=>n+(p.sideDamage||0),0));
  assert.equal((w.fall!=null),w.remaining===0);
  const busy=new Set();
  for(const p of w.party){
    const m=p.m;
    assert.ok(s.z.final.includes(m.spec.u));
    assert.ok(!busy.has(m.key));busy.add(m.key);
    if(m.core){assert.ok(!busy.has(m.core.key));busy.add(m.core.key);}
    if(!s.opts.allowLane&&(w.fall==null||m.at<=w.fall))assert.ok(!s.road.dwell.has(m.key));
    if(p.dead)assert.ok(p.end!=null&&p.fallsTo);
  }
  assert.ok(w.party.length<=s.slots);
  let i=0,life=s.ctx.enemy.health,hitAt=-Infinity;
  for(const r of w.life){
    while(i<w.hits.length&&w.hits[i].t<=r.t){
      assert.ok(w.hits[i].t>=hitAt);
      hitAt=w.hits[i].t;life-=w.hits[i].amount;i++;
    }
    eq(life,r.remaining);
  }
  assert.equal(i,w.hits.length);
  const patients=w.lights.patients;
  for(const row of w.lights.times){
    assert.equal(row.n,patients.filter(q=>q.t<=row.t&&row.t<q.stop).length);
  }
  for(const e of w.threat.shocks){
    const q=w.threat.units.find(a=>a.id===e.id);
    assert.ok(q.at<=e.t&&(q.death==null||frame(q.death)>=e.t));
    assert.ok(e.damage>0&&Number.isFinite(e.hp));
    assert.ok(e.key===T.tileKey(T.cell(e.key)));
  }
  return {events:i,frames:w.ended+1};
}
function replay(s,order,over={}){
  const w=N.run(s,order,{...over,trace:true});
  cash(s,w);
  const count=ledger(s,w);
  return {w,count};
}


// A separate stress grid for a fixed four-operator schedule. No re-search
// when changing ore, first strike, operator input latency or rounding.
function check(){
  let cases=0,events=0,frames=0;
  const curves=[];
  for(const ore of [80,90,95]){
    const s=scene(ore),team=choose(s,four);
    for(const roundUp of [false,true]){
      let kill=0,adds=0;
      const residual=[];
      for(let i=0;i<48;i++){
        const dp=99-[0,3,8,13][i%4];
        const tap=[.2,.4,.55][Math.floor(i/4)%3];
        const spacing=[.7,.95][Math.floor(i/12)%2];
        const wind=i<24?.65:1.35;
        const delay=[.05,.25,.45,.65,.85][(7*i+1)%5];
        const opts={dp,tap,spacing,wind,roundUp};
        const m=N.prepare(s.ctx,s.z,opts);
        const {w,count}=replay(m,team,{delay,seed:240171+811*i});
        cases++;events+=count.events;frames+=count.frames;
        kill+=Number(w.fall!=null);
        adds+=Number(w.fall!=null&&w.threat.units.every(q=>q.remaining===0));
        residual.push(w.remaining);
      }
      residual.sort((a,b)=>a-b);
      curves.push({ore,roundUp,kill,noAddsAtKill:adds,worst:Math.round(residual.at(-1)),
        median:Math.round((residual[23]+residual[24])/2)});
    }
  }
  const u=scene(80);
  for(let i=0;i<48;i++){
    const m=N.prepare(u.ctx,u.z,{dp:32+i,rate:[.4,.65,.95,1][i%4],tap:.15+i%5*.1,
      credit:i%3!==1,spacing:.6+i%4*.15,wait:i%2===0});
    const {count}=replay(m,choose(m,i%2?six:exposed),{seed:77541+333*i});
    cases++;events+=count.events;frames+=count.frames;
  }
  const road=s=>[...s.road.dwell.keys()].map(q=>S.coord(T.cell(q)));
  assert.deepEqual(road(u),['C20','C21','D21','E21','F21','G21']);
  return {curves,cases,events,frames};
}
module.exports={scene,choose,four,six,exposed,seat,charge,ledger,cash,replay,check};
if(require.main===module)console.log(JSON.stringify(check()));
