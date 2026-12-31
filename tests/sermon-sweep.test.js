'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../tools/policy/sermon-run-check.cjs');
const J=require('../tools/policy/sermon-sweep-check.cjs');
const N=require('../docs/sermon-run');
const Y=require('../docs/sermon-sweep');
const {fr}=require('../docs/ferry');
const s=H.scene(),order=H.choose(s,H.four);
const base=Y.opening(s,order);
const rescue=J.helpers(s);
const after=Y.attempt(s,order,base,rescue);
const m=H.choose(s,J.mirror);
const flip=Y.opening(s,m);

test('无忧觉收尾 · 击倒后首批继续行动，不触发第 30 秒的火或第 40 秒的船',()=>{
  const shot=N.run(s,order,{trace:true});
  assert.ok(Y.unchanged(shot,base));
  assert.equal(shot.ended,767);
  assert.equal(base.ended,1715);
  assert.equal(Y.result(base).entries,1);
  assert.equal(base.threat.units[0].arrival,1715/30);
  assert.equal(Math.round(base.threat.units[0].remaining),163863);
  assert.equal(base.threat.units[3].death,31.3);
  assert.equal(base.lights.patients.length,4);
  assert.equal(N.show(s,null,base).possible,0);
  assert.equal(Y.result(base).clean,false);
  J.verify(s,base);
});
test('无忧觉收尾 · 固定前九步，首领倒下后按实付费和操作间隔补两个席位',()=>{
  assert.ok(Y.unchanged(base,after));
  assert.equal(after.deploy.cost,144);
  assert.deepEqual(after.deploy.moves.slice(-2).map(p=>[p.name,p.label,p.price,p.at,Math.floor(p.bank)]),
    [['阿米娅','E18→',27,29,0],['伊内丝','F21←',13,42,0]]);
  assert.deepEqual(after.commands.slice(-2).map(x=>x.t),[1415,1510]);
  assert.equal(after.ended,1704);
  assert.equal(Y.result(after).clean,true);
  assert.equal(Y.result(after).entries,0);
  assert.ok(after.threat.units.every(e=>e.remaining===0));
  J.verify(s,after);
});
test('无忧觉收尾 · 改排从转场重算，不能覆盖原队击倒记录',()=>{
  assert.equal(Y.unchanged(base,flip),false);
  assert.equal(flip.ended,806);
  assert.equal(fr(flip.fall),760);
  assert.equal(flip.deploy.cost,104);
  assert.equal(Y.result(flip).clean,true);
  assert.ok(!!Y.replayPlans(s,order).find(p=>N.tag(p.rebuild)===N.tag(m)));
  const skip=N.prepare(s.ctx,s.z,{skip:['维娜·维多利亚']});
  assert.deepEqual(Y.replayPlans(skip,[]),[]);
  assert.deepEqual(Y.replayPlans(N.prepare(s.ctx,s.z,{reserve:3}),[]),[]);
  const noCore=N.prepare(s.ctx,s.z,{treatOnly:true});
  assert.deepEqual(Y.replayPlans(noCore,[]),[]);
  J.verify(s,flip);
});
test('无忧觉收尾 · 伊内丝范围减速只延后移动，保留实际束缚时段',()=>{
  const f=after.threat.units[0];
  assert.equal(f.snared,149);
  assert.equal(f.slow,42);
  assert.equal(f.lag,191);
  for(const v of [{bindScale:0},{slow:false},{bindScale:0,slow:false}]){
    const w=Y.attempt(s,order,Y.opening(s,order,v),rescue,v);
    const q=w.threat.units[0];
    if(v.bindScale===0)assert.equal(q.snared,0);
    if(v.slow===false)assert.equal(q.slow,0);
    assert.equal(Y.result(w).clean,!(v.bindScale===0&&v.slow===false));
    if(v.bindScale===0&&v.slow===false)assert.equal(Math.round(q.remaining),16308);
    J.verify(s,w);
  }
});

test('无忧觉收尾 · 五人排法在 40 秒前击倒，40.27 秒才清首批，船未触发',()=>{
  const plans=Y.replayPlans(s,order);
  assert.deepEqual(plans.map(p=>[p.rebuild.length,p.cushion]),[[5,3],[4,1]]);
  const w=Y.opening(s,plans[0].rebuild),r=Y.result(w);
  assert.equal(r.fall,892);assert.equal(r.ended,1208);
  assert.equal(r.pending,false);assert.equal(r.clean,true);
  assert.equal(w.deploy.cost,127);
  assert.equal(N.show(s,null,w).possible,0);
  assert.equal(w.threat.units[0].ledger.at(-1).by,'阿米娅');
  assert.ok(w.lights.patients.every(q=>q.born<900));
  J.verify(s,w);
});
test('无忧觉收尾 · 思维混乱替换近战本体，断刃逐个按 30 次伤害结算',()=>{
  const chaos=H.scene(95,{},{confusion:true}),m=H.choose(chaos,H.four);
  const w=Y.opening(chaos,m);
  const units=w.threat.units;
  assert.equal(units.length,8);
  assert.deepEqual(units.slice(0,4).map(q=>q.at),[600,600,632,632]);
  assert.equal(units[1].name,'新硎');
  for(const q of units.slice(4)){
    assert.equal(q.parent,2);
    assert.equal(q.name,'铁矛头');
    assert.equal(q.initial,30);
    assert.equal(q.ledger.length,30);
    assert.equal(q.landed,0);
    assert.equal(q.blockAt,null);
  }
  assert.equal(w.fall,null);assert.equal(w.ended,chaos.steps);
  assert.equal(Y.result(w).clean,false);
  assert.equal(N.show(chaos,null,w).possible,1);
  J.verify(chaos,w);
  const a=Y.opening(chaos,m,{seed:9021});
  const b=Y.opening(chaos,m,{seed:9021});
  const c=Y.opening(chaos,m,{seed:1834});
  const draws=z=>z.threat.units.filter(q=>q.parent).map(q=>[q.at,...q.route.r.start]);
  assert.deepEqual(draws(a),draws(b));
  assert.notDeepEqual(draws(a),draws(c));
  J.verify(chaos,a);J.verify(chaos,c);
});
test('无忧觉收尾 · 不因延长窗口而获得额外首领输出，也不在首批触发前预支击倒',()=>{
  const low=H.scene(80),list=H.choose(low,H.four),w=Y.opening(low,list);
  assert.equal(Y.result(w).down,false);
  assert.equal(Y.attempt(low,list,w,J.helpers(low)),w);
  assert.equal(w.ended,low.steps);
  const fast=Y.opening(s,order,{output:10});
  assert.ok(fr(fast.fall)<600);
  assert.equal(fast.ended,fr(fast.fall));
  assert.equal(Y.result(fast).arrived,false);
  assert.equal(Y.result(fast).total,0);
  assert.equal(Y.attempt(s,order,fast,rescue),fast);
  assert.equal(N.show(s,null,fast).rest,0);
});
test('无忧觉收尾 · 同组固定扰动复测，补位不改变原队的首领击倒时刻',()=>{
  const report=Y.paired(s,order,[{extra:[]},{extra:rescue},{rebuild:m,extra:[]}]);
  assert.equal(report.count,24);
  assert.deepEqual(report.results.map(q=>q.clean),[0,24,24]);
  assert.ok(report.rows.every(q=>q.items[0].fall===q.items[1].fall));
  assert.ok(report.rows.every(q=>q.items[0].entries===1&&q.items[1].entries===0));
  assert.doesNotThrow(()=>structuredClone(report));
});
