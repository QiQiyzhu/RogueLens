'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../docs/sermon-cup'),U=require('../docs/sermon');
const H=require('../tools/policy/sermon-cup-check.cjs');
const {sample:p,overview:q,options}=H.base();
const clear=n=>q.danger.slice(0,n).map(q=>q.code);
const probe=(n=0,opts={})=>D.examine(p.half,p.full,options,{cleared:clear(n),...opts});

test('22 只飞行圣杯中有 8 只在模拟命中帧与奎隆重合',()=>{
  assert.equal(q.group.length,22);
  assert.equal(q.hits.length,417);
  assert.equal(q.danger.length,8);
  assert.equal(new Set(clear(8)).size,8);
  assert.deepEqual(q.danger.map(q=>q.touches[0].t),[4924,4924,4924,7581,7881,10095,10194,11381]);
  assert.deepEqual(q.danger.map(q=>q.slot.at),[2,3992,4056,6272,7412,7476,9692,10832]);
  assert.equal(q.danger[4].touches[0].t-q.danger[4].slot.at,469);
});
test('多个保护圈不重复乘减伤，保留斩杀，全额过量伤害不转给第二只',()=>{
  const k=p.full.set.z.k;
  const v=D.field(k),loc={x:9,y:4,i:1};
  assert.equal(v.split(4924,loc,100,'甲','execute'),100);
  assert.equal(v.split(4924,loc,100,'甲','true'),5);
  assert.equal(v.summary.events.at(-1).owners,3);
  assert.equal(v.split(4924,loc,1000000,'甲','arts'),50000);
  assert.equal(v.summary.total,569774);
  assert.equal(v.summary.excess,950095-569774);
  assert.equal(v.summary.events.at(-1).left,0);
  assert.equal(v.split(4924,loc,200,'甲','phys'),10);
  assert.notEqual(v.summary.events.at(-1).code,v.summary.events[0].code);
  assert.equal(v.summary.total,569774+190);
});
test('使用连续坐标与实际出生时刻，不使用整格中心近似',()=>{
  const q=D.members(p.full.set.z.k)[1],time=4924;
  const [x,y]=U.where(q.slot,time);
  assert.equal(D.near([q],time,{x:x+1.7,y}).length,1);
  assert.equal(D.near([q],time,{x:x+1.701,y}).length,0);
  assert.equal(D.near([q],q.slot.at-1,{x,y}).length,0);
  assert.equal(D.near([q],q.slot.eta,{x,y}).length,0);
});
test('未清时漏过第二道血线，沿用者优先与后来者优先分别复算',()=>{
  const a=probe(),b=probe(0,{newest:true});
  assert.deepEqual([a.through,a.i,a.stop,a.left],[false,1,7397,377972]);
  assert.equal(H.audit(a),269);
  assert.equal(b.left,378010);
  assert.notEqual(a.shield.events[0].code,b.shield.events[0].code);
  assert.equal(a.shield.events[0].owners,3);
  assert.equal(a.shield.events[0].t,4924);
  assert.equal(a.shield.events[0].key,329);
});
test('按出场批次清除后动态校时，过门槛才推进下一阶段',()=>{
  const three=probe(3),six=probe(6),seven=probe(7),all=probe(8);
  assert.deepEqual([three.i,three.left],[2,391844]);
  assert.deepEqual([six.i,six.left],[3,402478]);
  assert.ok(seven.through&&all.through);
  assert.equal(seven.stop,11381);assert.equal(all.stop,11381);
  assert.equal(seven.shield.events.length,1);
  assert.equal(seven.left,0);assert.equal(all.left,0);
  assert.equal(all.shield.events.length,0);
  assert.deepEqual(all.view.result.rows,p.full.result.rows);
  assert.deepEqual(all.view.result.strikes,p.full.result.strikes);
  assert.equal(p.full.result.shield,undefined);
  H.audit(three);H.audit(six);H.audit(seven);
});
test('残血重放会改变第二趟的出发时刻，原时间轴保持不变',()=>{
  const low=probe(0,{fraction:.1});
  assert.equal(low.through,false);
  assert.equal(low.i,3);
  assert.equal(low.left,24309);
  assert.ok(low.view.set.z.k.trips[1].start>5743);
  assert.equal(p.full.set.z.k.trips[1].start,5743);
});
