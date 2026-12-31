'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const H=require('../tools/policy/sermon-run-check.cjs');
const N=require('../docs/sermon-run');
const s=H.scene(),order=H.choose(s,H.four);
const low=H.scene(80),six=H.choose(low,H.six),exposed=H.choose(low,H.exposed);
const w=N.show(s,{order});
test('授法火力 · 转场三秒、单独的重构体与每次再部署按实扣费',()=>{
  const bills=w.actions.filter(v=>!v.manual);
  assert.deepEqual(bills.map(p=>[p.name,p.t,p.cost]),
    [['玛恩纳',-90,15],['维娜·维多利亚',-66,28],['Mon3tr',-42,24],['重构体',-18,3],['维什戴尔',60,34]]);
  assert.equal(bills.at(-1).bank,0);assert.equal(w.cost,104);
  assert.equal(s.prices.get('伊内丝'),13);
  const fresh=N.prepare(s.ctx,s.z,{fresh:true});
  assert.equal(fresh.prices.get('伊内丝'),9);
  const short=N.prepare(s.ctx,s.z,{dp:40,rate:0});
  const t=N.book(short,order);
  assert.ok(t.cost<=40);
  const double=H.scene(95,{}, {},{...H.seat,prior:{'玛恩纳':1}});
  assert.equal(double.prices.get('玛恩纳'),20);
  const none=N.prepare(s.ctx,s.z,{reserve:6});
  assert.equal(N.book(none,order).moves.length,0);
  assert.equal(N.book(s,[...order,order[0]]).moves.length,4);
  assert.equal(N.book(N.prepare(s.ctx,s.z,{skip:['维娜·维多利亚']}),order).moves.length,3);
});
test('授法火力 · 先预留部署操作再串行开技能，手动请求不能同帧挤占',()=>{
  const casts=w.actions.filter(p=>p.manual);
  assert.deepEqual(casts.map(p=>[p.name,p.wanted,p.t]),
    [['维什戴尔',70,70],['维娜·维多利亚',86,86],['Mon3tr',86,95],['玛恩纳',210,210]]);
  const trigger=N.timeline({moves:[{at:3}]},{tap:.3,delay:.2});
  const p={u:{name:'维娜'},m:{spec:{manual:true}}};
  assert.equal(trigger.press(p,76),false);assert.equal(trigger.press(p,83),false);
  assert.equal(trigger.press(p,98),false);assert.equal(trigger.press(p,99),true);
  const a=H.replay(s,order);
  assert.equal(a.w.party.find(p=>p.kind==='melt').tokens.length,1);
});
test('授法火力 · 全队集火与打杂分账，首领倒下时还有两名增援',()=>{
  assert.deepEqual(w.rows.map(p=>Math.round(p.damage)),[166860,724730,699198,118534]);
  assert.deepEqual(w.rows.map(p=>p.casts[0].hits),[52,78,67,6]);
  assert.equal(w.fall,767);assert.equal(w.left,0);assert.equal(w.rest,2);
  assert.equal(w.clear,2);
  assert.deepEqual(w.patients.filter(p=>p.saved).map(p=>p.pos),[[22,2],[22,3]]);
  assert.equal(w.life.at(-1)[1],0);
  assert.ok(w.threat.units.some(r=>r.remaining>0));
  assert.equal(w.threat.units.length,4);
  assert.deepEqual(w.threat.shocks.map(q=>q.target),['维娜·维多利亚','Mon3tr','玛恩纳']);
  assert.deepEqual(w.threat.events.filter(p=>p.kind==='阻挡').map(p=>[p.id,p.t]),[[3,638],[2,688]]);
});
test('授法火力 · 两路法伤、阻挡与索敌可能把纸面击倒变成漏怪',()=>{
  const safe=N.run(low,exposed,{wave:false});
  const pressure=H.replay(low,exposed).w;
  assert.equal(safe.remaining,0);assert.equal(safe.threat.units.length,0);
  assert.ok(pressure.remaining>0);
  const early=pressure.threat.shocks.filter(p=>p.t===630);
  assert.equal(early.length,2);
  assert.ok(early.every(v=>v.target==='维娜·维多利亚'&&v.damage===4440));
  assert.equal(early.filter(v=>v.killed).length,1);
  assert.equal(pressure.party.find(p=>p.kind==='oath').end,21);
  const window=N.scenario(s,order,{roundUp:true});
  assert.equal(Math.round(window.remaining),5205);
});
test('授法火力 · 只花已确认的先锋回费，不按未来命中数一次性预支',()=>{
  const {w}=H.replay(low,six);
  assert.ok(w.income.length>0);
  assert.ok(w.loops>1);
  assert.ok(N.validPayments(low,w.deploy,w.income));
  assert.equal(N.validPayments(low,w.deploy,[]),false);
  const first=w.income[0];
  assert.ok(first.at*30>w.party.find(p=>p.kind==='agent').at+low.prelude);
  const c=N.prepare(low.ctx,low.z,{credit:false});
  const alt=H.replay(c,six).w;
  assert.ok(alt.deploy.cost<=c.dp+(c.prelude+c.steps)*c.rate/30);
  assert.ok(w.damage>=alt.damage);
});
test('授法火力 · 24 组配对扰动不改动排位，不算成整局战绩',()=>{
  const r=N.paired(s,order,order);
  assert.equal(r.count,24);assert.equal(r.gain,0);assert.equal(r.loss,0);
  assert.ok(r.rows.every(p=>p.a===p.b));
  assert.equal(r.after.clears,24);
  const alt=H.choose(low,H.four);
  assert.equal(N.paired(low,alt,alt).after.clears,0);
  assert.equal(new Set(N.probes().map(p=>p.seed)).size,24);
});
test('授法火力 · 零乘客、零费用和不带真伤干员也能返回完整结果',()=>{
  const empty=H.scene(0,{}, {},{wanted:[]});
  const a=N.report(empty);
  assert.equal(a.rows[0].damage,0);assert.equal(a.rows[0].actions.length,0);
  const b=N.prepare(s.ctx,s.z,{dp:0,rate:0});
  assert.equal(N.run(b,order).party.length,0);
  const plain=H.scene(55,{}, {},{wanted:['伊内丝','维什戴尔']});
  const c=N.report(plain,{width:2,tiles:2,robust:2,passes:0});
  assert.ok(c.rows[0].damage>0);
  assert.ok(c.rows[0].rows.every(q=>!q.core));
  assert.doesNotThrow(()=>structuredClone(c));
});
