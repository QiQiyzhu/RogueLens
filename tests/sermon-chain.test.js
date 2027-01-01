'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../docs/sermon-chain'),W=require('../docs/sermon-front'),N=require('../docs/sermon-run');
const J=require('../docs/sermon-guide'),G=require('../docs/sermon-guide-data');
const L=require('../tools/policy/sermon-chain-check.cjs'),Q=require('../tools/policy/sermon-front-check.cjs');
const trainer=require('../tools/policy/sermon-chain-train.cjs');
const o={trace:true,frames:true};
const start=L.run(undefined,o);
const {full,half,plan,t}=start;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);

test('三人提前上场以五种按键条件相互比较，原有二人开局仍然可选',()=>{
  const s=Q.scene();s.opts.helpers=3;
  const report=W.report(s);
  const q=report.items[report.bestIndex];
  assert.deepEqual(q.order,L.three);
  assert.deepEqual([q.checks.reaches,q.checks.total],[5,5]);
  assert.equal(q.met,3084);
  assert.ok(report.items.some(p=>p.loans===2&&p.checks?.reaches===3));
  assert.equal(full.result.build.peak,6);
});
test('第一条生命四个门槛次帧计时，六人有船位，末次技力与真伤另算',()=>{
  assert.equal(start.stage,4);
  assert.equal(full.ok,true);assert.equal(full.result.first,null);
  const {k}=full.set.z;
  assert.deepEqual(full.result.rows.map(q=>q.met),[3084,5742,8181,11381]);
  assert.deepEqual(k.trips.map(w=>w.start),[3085,5743,8182]);
  assert.equal(k.ko,11382);assert.equal(k.transfer-k.ko,220);assert.equal(k.debut-k.transfer,90);
  assert.equal(k.spawns.filter(q=>q.phase<2&&!q.ride).length,200);
  const verified=L.audit(full,o);
  assert.deepEqual([verified.contacts,verified.checked,verified.seconds,verified.refunds],[6,86,27,44]);
  assert.equal(verified.check,k.ko+1);
});
test('第三趟移除阿米娅重新行驶，保留原方案和船位',()=>{
  const before=half.set.z.plan;
  assert.ok(plan.removed&&before.sent.some(p=>p.u.name==='阿米娅'));
  assert.equal(before.sent.length,7);
  assert.notEqual(plan.phases[2],before.waves[2]);
  assert.equal(plan.phases[2].lo.finish,1913);
  const rows=full.set.z.k.trips[2].people;
  assert.deepEqual(rows.map(p=>p.u.name),['Mon3tr','蕾缪安']);
  const {k:clock}=full.set.z;
  assert.deepEqual(rows.map(p=>p.time+clock.trips[2].start),[8958,9255]);
  const repeat=C.close(plan);
  assert.deepEqual(repeat.result.rows,full.result.rows);
  assert.deepEqual(C.transfer(repeat).roster,t.roster);
  assert.equal(before.sent.length,7);
});
test('奇美拉撤回后等待 70 秒，二次部署重新积累技力',()=>{
  const u=full.result.all.filter(q=>q.name==='阿米娅');
  assert.deepEqual([u[0].at,u[0].off,u[1].at],[5791,8206,10306]);
  assert.equal(u[1].at-u[0].off,70*30);
  assert.deepEqual(u.map(q=>q.casts[0].charged),[8,19]);
  assert.deepEqual(u.map(q=>q.casts[0].hits),[33,53]);
  assert.deepEqual(u.map(q=>q.label),['D9↓','D11↓']);
  const costs=full.result.build.rows.filter(q=>q.name==='阿米娅').map(q=>q.price);
  assert.deepEqual(costs,[18,27]);
  assert.ok(!full.set.z.final.some(u=>u.name==='阿米娅'));
});
test('技力恰好充满后、按键等待中的普攻不重复付技力',()=>{
  const settings=L.samples(66).at(-1);
  const {full:v}=L.run(undefined,settings);
  const a=v.result.all.find(p=>p.name==='阿米娅');
  const c=a.casts[0];
  const normals=v.result.strikes.filter(q=>q.name===a.name&&q.type==='arts'&&q.t<c.t);
  assert.equal(c.charged,8);
  assert.equal(18+(normals[8].t-a.at)/30+8*5,120);
  assert.equal(normals.length,10);
  L.audit(v,settings);
});
test('开场未到、干员被锁定、指定船次与离谱的站位均会拒绝续排',()=>{
  assert.equal(C.prepare(null).ok,false);
  assert.equal(C.transfer(half).ok,false);
  const other=structuredClone({set:half.set,result:half.result,ok:true,stable:true});
  const cfg=other.set.z.plan.cfg;
  const j=cfg.crew.findIndex(u=>u.name==='阿米娅');
  cfg.pins[j]={boat:2,at:'D11'};
  assert.match(C.prepare(other).reason,/指定/);
  cfg.pins[j]=null;
  other.set.opts.skip=['阿米娅'];
  assert.match(C.prepare(other).reason,/奇美拉/);
  assert.equal(C.close(C.prepare(half,{firstSite:'A99←'})).ok,false);
});
test('错误朝向、再次部署太晚时止于实际断点，不打开决战',()=>{
  const first=C.close(C.prepare(half,{...o,firstSite:'D7←'}));
  const late=C.close(C.prepare(half,{...o,lastDelay:60}));
  assert.equal(first.last,2);assert.equal(late.last,3);
  for(const q of [first,late]){
    assert.equal(q.ok,false);
    assert.equal(q.result.rows[q.last].met,null);
    assert.equal(C.transfer(q).ok,false);
  }
  const alt=C.close(C.prepare(half,{...o,firstSite:'D11↓'}));
  assert.equal(alt.one.choice.label,'D11↓');
  assert.equal(alt.ok,true);
  assert.equal(full.one.choice.label,'D9↓');
});
test('手动撤退有返费，过岸余额按实际时刻封顶，不给阵亡或强退返费',()=>{
  const wallet=t.wallet;
  assert.deepEqual(wallet.receipts.map(p=>p.value),[5,8,10,12,9]);
  near(wallet.lower,95+22/30);
  near(t.limit,98+4/30);
  near(C.transfer(full,{refund:false}).limit,wallet.lower);
  assert.equal(wallet.receipts.length,5);assert.equal(wallet.nominal,44);
  const changed={...full,result:{...full.result,all:full.result.all.map(p=>
    p.name==='玛恩纳'?{...p,death:p.off}:p.name==='阿米娅'?{...p,forced:true}:p)}};
  assert.equal(C.settle(changed).nominal,30);
  assert.equal(C.settle(full).nominal,44);
});
test('转场重置冷却，按历史加价。已观察的卡费覆盖预测，预算禁止凭空上调',()=>{
  assert.deepEqual(t.roster.map(o=>o.next),[34,13,20,28,32,40]);
  const next=C.transfer(full,{dp:999,card:{蕾缪安:30,伊内丝:'',Mon3tr:0},roundUp:true,credit:false});
  assert.equal(next.policy.dp,t.limit);
  assert.deepEqual(next.roster.map(o=>o.next),[34,13,20,28,0,30]);
  assert.equal(next.policy.roundUp,true);
  assert.equal(next.policy.credit,false);
  const empty=C.transfer(full,{reserve:8});
  assert.equal(empty.policy.reserve,6);
  assert.match(C.report(empty,G).reason,/空余部署位/);
  const low=C.transfer(full,{dp:65,wait:true});
  assert.equal(low.policy.dp,65);
  assert.equal(N.prepare(low.ctx,low.z,low.policy).prelude,0);
  assert.equal(t.roster.at(-1).next,40);
});

test('离线候选固定，逐手费用与首批敌人独立复查，原模板索引不变',()=>{
  const existing=G.lines.slice();
  const report=C.report(structuredClone(t),G);
  assert.equal(report.ok,true);assert.equal(report.through,true);
  assert.equal(report.index,112);
  assert.equal(report.paid,true);
  assert.equal(report.stats.fall,1017);
  assert.equal(report.stats.ended,1017);
  assert.equal(report.stats.total,4);
  assert.equal(report.stats.slips,0);
  assert.equal(report.templates,31);assert.equal(report.passed,13);
  assert.equal(report.check.passed,24);
  assert.deepEqual(report.rows.map(q=>q.ok),[false,true,true,true,true]);
  assert.equal(report.rows[0].paid,false);
  const actions=report.plan.actions;
  assert.deepEqual(actions.filter(a=>!a.manual).map(q=>q.cost),[20,13,28,32,3,40,34]);
  assert.equal(actions.find(q=>q.manual&&q.name==='玛恩纳').t,428);
  assert.deepEqual(G.lines,existing);
  assert.ok(L.tail(t,C.extra[1]).ok);
});
test('固定两套排法预先承诺，原模板在单独缩减伤害时未通过',()=>{
  const s=N.prepare(t.ctx,t.z,t.policy);
  const menu=J.menu(s);
  const base=J.decode(s,menu,G.lines[77]);
  const fresh=J.decode(s,menu,C.extra[1]);
  assert.equal(J.variant(s,base,{output:.95}).ok,false);
  assert.equal(J.variant(s,fresh,{output:.95}).ok,true);
  assert.equal(J.variant(s,base,{roundUp:true}).ok,false);
  assert.equal(J.variant(s,fresh,{roundUp:true}).ok,true);
  assert.equal(trainer.serial(fresh),C.extra[1]);
  assert.equal(new Set(C.extra).size,3);
  assert.equal(trainer.evaluate(s,fresh).wins,5);
});
test('人员不足或站位不再可用，搜索可以停在空集合',()=>{
  const s=N.prepare(t.ctx,t.z,t.policy);
  assert.deepEqual(trainer.search({...s,slots:2},812,3,8).top,[]);
  assert.deepEqual(trainer.search({...s,specs:[]},812,3,8).top,[]);
  assert.equal(C.choose({ok:false,reason:'门槛不够'},G).reason,'门槛不够');
  assert.equal(C.report({ok:false,reason:'门槛不够'},G).ok,false);
  const spare=C.transfer(full,{card:{'伊内丝':201}});
  const q=L.tail(spare,C.extra[1]);
  assert.equal(q.paid,false);
  assert.equal(q.ok,false);
});
test('两批操作采样有不同种子，未读入训练扰动或改写本地战绩',()=>{
  const paired=L.samples(2),fresh=L.samples(2,true);
  assert.notDeepEqual(paired,fresh);
  assert.deepEqual(fresh,L.samples(2,true));
  assert.equal(paired[0].delay,25/30);
  const r=L.compare(fresh,{three:L.three},[G.lines[77],C.extra[1]])[0];
  assert.equal(r.n,2);
  assert.equal(r.checks.contacts,r.paid*6);
  assert.equal(r.checks.refunds,r.paid*44);
  assert.ok(r.tails.every(q=>q.pass<=q.down&&q.down<=r.paid));
});
