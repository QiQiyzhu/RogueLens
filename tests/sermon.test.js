'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const U=require('../docs/sermon'),B=require('../docs/ferry'),S=require('../docs/schedule');
const h=require('../tools/policy/sermon-check.cjs');
const ctx=h.context(),cfg=h.initial,z=U.pass(ctx,cfg),[lo,hi]=ctx.boats;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`);
test('授法 · 莲座初速、接触、三帧离场和停留分开计时',()=>{
  assert.equal(lo.spawn,92);
  assert.equal(B.sail(lo).time,1277);
  const p=B.sail(lo,['D7'],{record:true}),q=p.sites[2];
  near(p.trail[5],.05);
  assert.deepEqual([q.entry,q.contact,q.leave,q.out],[714,729,732,816]);
  near(p.trail[q.leave]-p.trail[q.leave-1],.4/30);
  near(p.trail[q.leave+1]-p.trail[q.leave],.2/30);
  const late=B.sail(lo,[{at:'D7',deployed:731}]);
  assert.equal(late.first,741);
  const miss=B.sail(lo,[{at:'D7',deployed:2000}]);
  assert.equal(miss.count,0);
  const h=B.sail(hi,['C2','C6','C8','C12']);
  assert.equal(h.count,3);
  assert.deepEqual([h.sites[0].leave,h.sites[1].contact,h.pause.end-h.pause.start],[57,951,300]);
  assert.equal(h.sites[3].full,true);
  assert.equal(h.sites[3].leave,null);
});
test('授法 · D7 跳船参考只适用于下排且受上游登船影响',()=>{
  const j=B.jump(lo,['D7'],{seconds:65.5,change:3});
  assert.deepEqual([j.entry,j.press,j.last,j.next.label,j.next.advance],[714,692,694,42.5,2]);
  assert.equal(B.jump(hi),null);
  assert.equal(B.jump(lo,['D3']).entry,996);
  assert.equal(B.stopwatch(20,1,692),null);
  assert.equal(B.stopwatch(62.1,4,692),null);
  assert.ok(B.jump(lo,[],{shadow:[2,3]}).press>692);
  assert.equal(h.crossTravel(ctx),144);
});
test('授法 · 七人三趟按地形、优先级、再部署与费用筛选',()=>{
  const a=z.plan;
  assert.deepEqual(a.waves.map(w=>w.people.map(q=>q.name)),[['D9','D11','D12'],['C12'],['D7','D9','D12']]);
  assert.deepEqual(a.waves.map(w=>w.people.map(q=>q.time)),[[926,1223,1373],[1151],[776,1073,1523]]);
  assert.deepEqual([a.cost,a.count,a.pinned,a.ko,a.dp],[114,7,1,6114,99]);
  assert.deepEqual(z.left.map(u=>u.name),['阿米娅','维娜·维多利亚','夜莺','煌','黍']);
  const lock=U.schedule(ctx,{...cfg,locked:[['D9'],[],['D7']]});
  assert.equal(lock.pinned,0);
  assert.ok(lock.missed.some(o=>o.u.name==='Mon3tr'));
  assert.equal(U.schedule(ctx,{...cfg,flex:0}).count,0);
  assert.equal(U.schedule(ctx,{...cfg,rate:0,funds:5}).count,0);
  assert.ok(h.brute(ctx,{wanted:['逻各斯','伊内丝','玛恩纳','Mon3tr'],pins:cfg.pins,prior:{'伊内丝':2},
    funds:15,reserve:5,rate:.25,ready:{Mon3tr:206,'伊内丝':44},lead:5,spacing:3})>200);
});
test('授法 · 三艘船的事件时钟、正面隐去和复活衔接',()=>{
  const {k,need,loads}=z;
  assert.deepEqual([k.born,k.open,k.first,k.ko,k.transfer,k.debut,k.goal],[2,2852,3152,9266,9486,9576,10626]);
  assert.equal(k.spawns.length,190);
  assert.deepEqual(k.batches.map(w=>w.list.length),[30,4,37,10,7,37,7,37,10,7,4]);
  assert.deepEqual(k.spawns.filter(v=>v.ride).map(o=>[o.at,o.eta]),[[3244,4915],[5307,6753],[7145,8966]]);
  for(const o of k.spawns.filter(v=>v.ride)){
    assert.equal(U.where(o,o.at-1),null);
    near(U.where(o,o.at)[0],0);
    assert.equal(U.where(o,o.eta),null);
    near(U.where(o,o.at+5)[0],.05);
  }
  assert.deepEqual(U.position(ctx,k,k.open),[6,2]);
  assert.equal(U.position(ctx,k,k.open+240),null);
  assert.deepEqual(U.position(ctx,k,k.open+270),[9,3]);
  assert.deepEqual(U.position(ctx,k,k.trips[0].start),U.position(ctx,k,k.trips[0].stop));
  assert.deepEqual([need.raw,need.moving,need.need],[870,1200,331]);
  assert.equal(U.position(ctx,k,k.ko-1),null);
  assert.ok(U.position(ctx,k,k.ko-1,need.need));
  assert.equal(U.position(ctx,k,k.transfer),null);
  assert.deepEqual(U.position(ctx,k,k.debut),[19,2]);
  assert.equal(U.position(ctx,k,k.goal),null);
  assert.deepEqual(loads.map(w=>w.useful),[270,300,300,300,1050]);
  assert.equal(loads.slice(0,4).reduce((v,q)=>v+q.target,0),ctx.enemy.health);
});
test('授法 · 承三身计时假设不混入固定触发和思维混乱组',()=>{
  const a=U.gates(ctx,z.plan,{pause:true});
  assert.deepEqual([a.spawns.length,a.flames.length,a.trips.length],[159,12,3]);
  const q=h.context({confusion:true});
  const k=U.gates(q,z.plan,{extend:100});
  assert.equal(q.chaos,true);
  assert.deepEqual(k.batches.filter(v=>v.phase===2).map(t=>t.list.length),[4,1,4,1,22,4]);
  assert.equal(k.spawns.filter(v=>v.ride).length,3);
  assert.ok(k.spawns.some(v=>v.r.enemy.name==='新硎'));
  assert.equal(k.storms[0].hit,1050);
  const early=U.gates(ctx,z.plan,{first:8});
  assert.deepEqual(U.limits(ctx,early).hides,[0]);
});
test('授法 · 逐帧清火复核、跳跃、十字爆炸以及可选怒目',()=>{
  const [a,b]=z.files;
  assert.deepEqual([a.medic.id,a.cleared,a.expired,a.covered],['夜莺/263/3',4,8,5]);
  assert.deepEqual([b.medic.id,b.cleared,b.lights[0].at,b.lights[0].heals],['Mon3tr/273/3',1,'C19',11]);
  assert.equal(z.medics[0].off.expired,11);
  assert.ok(a.lights.some(p=>p.bursts));
  assert.equal(b.medic.period,49);
  near(b.medic.decay,.85);
  for(const i of [0,1])assert.ok(h.reference(ctx,z.k,z.files[i],i,cfg)>1000);
  for(const mod of [{uptime:.65},{chain:false},{every:5},{missing:['Mon3tr']},{meds:['','off']}]){
    const v=U.pass(ctx,{...cfg,...mod});assert.equal(v.files[1].cleared,0);
  }
  assert.equal(U.countAt(b,b.lights[0].t-1),0);
  near(U.ratio(b,b.lights[0].t),.64);
  assert.equal(U.countAt(b,b.lights[0].stop),3);
});
test('授法 · 物法门槛的真实伤害抵扣和不可选中时间',()=>{
  const {k,files}=z;
  assert.deepEqual(z.loads.map(v=>v.per),[74190,108401,59423,85947,84374]);
  const test=U.demand(ctx,k,files,{pure:50000});
  assert.equal(test[4].per,0);
  assert.ok(z.loads.every(v=>v.per>=v.clean));
  const quick=U.gates(ctx,z.plan,{first:0});
  assert.equal(U.demand(ctx,quick,files)[0].per,null);
});
test('授法 · 决战联排排除留守、途中损失和已占用高台',()=>{
  const a=U.deploy(ctx,z);
  assert.equal(a.match.rows.length,5);
  const picked=a.match.rows;
  assert.equal(new Set(picked.map(p=>p.key).concat(a.medic.key)).size,6);
  assert.deepEqual(picked.map(p=>S.coord(p.pos)).sort(),['D18','D20','D24','E24','F21']);
  for(const u of z.left)assert.deepEqual(U.faces(ctx,z,u),[]);
  near(a.match.sum/30,44.53450666666667);
  const b=U.pass(ctx,{...cfg,missing:['Mon3tr','维什戴尔']});
  assert.equal(b.final.length,5);assert.equal(b.files[1].medic,null);
  assert.ok(U.deploy(ctx,b).squad.every(u=>!['Mon3tr','维什戴尔'].includes(u.name)));
  const c=U.deploy(ctx,z,{offsets:{'逻各斯':38}});
  assert.ok(!c.match.rows.some(p=>p.u.name==='逻各斯'));
});
