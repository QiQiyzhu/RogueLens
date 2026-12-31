'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const H=require('../tools/policy/sermon-run-check.cjs'),A=require('../tools/policy/sermon-check.cjs');
const Q=require('../tools/policy/sermon-block-check.cjs');
const B=require('../docs/sermon-block'),U=require('../docs/sermon'),F=require('../docs/ferry');
const {ctx}=H.scene(90),model=Q.scene(ctx),{z,k}=model;
const cases=B.solve(model,{clear:2});
const item=(id,list=cases)=>list.find(q=>q.id===id);
const blaze=item('煌/F10'),seat=blaze.seat;
function run(opts={},id=blaze.id,p=1){
  const q=item(id),data=B.panel(q.u,ctx.crew,ctx.board,q.seat,opts);
  return B.test(model,data,q.seat,opts,B.scenarios[p],true);
}
const team={'煌':[2,'CEN-Y'],'史尔特尔':[3,'AFT-Y'],'年':[2,'PRO-X'],'泥岩':[2,'UNY-X'],
  '斥罪':[3,'UNY-X'],'黍':[3,'GUA-X'],'塞雷娅':[1,'GUA-Y'],'幽灵鲨':[2,'CEN-X'],'归溟幽灵鲨':[2,'PUM-Y'],'森蚺':[3,'']};
const gr=A.context({relics:['城墙之子']},team);
function guard(name,opts={}){
  const u=gr.crew.find(q=>q.name===name),d=B.panel(u,gr.crew,gr.board,seat,opts);
  return B.createGuard(d,0,300,opts);
}
test('正面 · 按地面阻挡半径列接敌格，已上船的干员不可再选',()=>{
  assert.deepEqual(model.seats.map(q=>[q.name,q.first]),[['F10',5060],['F9',5231],['F8',7241]]);
  assert.equal(z.need.need,211);
  assert.equal(cases.length,6);
  assert.ok(cases.every(a=>z.left.includes(a.u)&&!z.final.includes(a.u)));
  for(const p of model.seats){
    assert.equal(B.toClock(k,p.age),p.first);
    assert.ok(!B.inRange(model.path[p.age-1],p));
    assert.ok(B.inRange(model.path[p.age],p));
  }
  assert.equal(B.toClock(k,k.first-k.open),k.trips[0].stop);
  assert.equal(B.toClock(k,z.need.moving),null);
});

test('正面 · 从落地扫描相位推接触，五段分开扣血，船期间不计阻挡',()=>{
  const r=run({clear:2});
  assert.deepEqual([r.drop,r.first,r.total,r.left],[5036,5060,245,0]);
  assert.equal(r.first%3,r.drop%3);
  assert.equal(run({clear:2,late:1}).first,r.first+1);
  assert.equal(run({clear:2,late:2}).first,r.first+2);
  assert.equal(run({clear:2,late:3}).first,r.first);
  const strikes=r.log.filter(q=>q.title.startsWith('惩五戒')&&q.kind==='damage');
  assert.deepEqual(strikes.map(q=>q.t),[5075,5085,5095,5105,5120]);
  assert.deepEqual(strikes.map(q=>q.action),['紧急除颤','锁血','锁血','锁血','锁血']);
  assert.equal(r.holds[0].end,k.trips[1].start);
  const a=B.position(model,r,r.first);
  for(let t=r.first;t<k.trips[1].stop;t++)assert.deepEqual(B.position(model,r,t),a);
  assert.equal(r.g.death,5480);assert.equal(r.g.reason,'无羁的“盛怒”');
  Q.check(model,r);
});

test('正面 · 小怪驻留、阻挡位耗尽和保命已用会改变站位排序',()=>{
  assert.equal(blaze.pass,3);
  const late=item('煌/F8');
  assert.equal(late.pass,0);assert.equal(late.mid.total,202);
  assert.equal(late.mid.left,9);
  assert.ok(!late.mid.ok&&run({},late.id).ok);
  const full=run({busy:3});
  assert.ok(full.misses>0&&full.first==null&&full.leak);
  assert.equal(run({spent:true},blaze.id,0).total,0);
  assert.equal(run({spent:true},blaze.id,2).total,30);
  assert.equal(run({clear:2},'黍/F10',1).total,15);
  const held=run({clear:0});
  assert.equal(held.holds.length,2);
  assert.equal(held.total,260);
  assert.ok(held.passes>1&&held.settled);
  Q.check(model,held);
});

test('正面 · 同一部署位待释放和实际费用都属于硬约束，不把预留费当作撤退退款',()=>{
  const calc=(t,opts={},until=k.ko)=>B.ledger(model,blaze.data,t,until,opts);
  assert.equal(calc(4001).failure,'已过校准时刻');
  assert.equal(calc(4473).failure,'操作间隔不够');
  assert.equal(calc(5170,{slots:1}).failure,'与登船的人抢空位');
  assert.ok(calc(5170,{slots:1},6156).ok);
  assert.equal(calc(5000).fee,22);
  assert.equal(Math.floor(calc(5000).bank),39);
  const paid=calc(5170,{prepaid:true});
  assert.equal(paid.bank,null);assert.equal(paid.finish,z.plan.dp);
  const short={...model,z:{...z,plan:{...z.plan,receipt:{...z.plan.receipt,money:36}}}};
  const conflict=B.ledger(short,blaze.data,4410,k.ko);
  assert.ok(!conflict.ok&&conflict.short>0);
  assert.match(conflict.failure,/登船费用不足/);
});

test('正面 · 交叉延迟、小怪和前摇，推荐同格较稳的落地时刻',()=>{
  const q=B.tune(model,blaze,{clear:2});
  assert.deepEqual([q.base.pass,q.best.pass,q.best.total],[29,36,36]);
  assert.deepEqual([q.best.lead,q.best.low],[2,245]);
  assert.equal(q.best.grid[0].variants[0].step,5000);
  const fail=q.base.grid.find(p=>p.clear===2&&p.late===60);
  assert.equal(fail.variants[0].left,2);
  assert.equal(q.best.grid.filter(p=>p.pass===3).length,12);
  assert.equal(B.tune(model,blaze,{clear:2,at:5000}).best.grid[0].variants[0].step,5000);
});

test('正面 · 煌的模组双阈值、潜能和锁血结束帧',()=>{
  const g=guard('煌');
  assert.deepEqual(g.d.gates,[{threshold:.5,length:270},{threshold:.25,length:270}]);
  const hit=t=>B.strike(g,t,'五连',50000);
  assert.equal(hit(0).action,'紧急除颤');
  assert.equal(hit(269).action,'锁血');
  assert.equal(hit(270).action,'紧急除颤');
  assert.equal(hit(539).action,'锁血');
  assert.equal(hit(540).death,true);
  assert.equal(blaze.data.gates.length,1);
  assert.equal(blaze.data.gates[0].length,210);
});
test('正面 · 余烬结束强制退场，幽灵鲨和归溟幽灵鲨按所选二技能持续时间保命',()=>{
  const g=guard('史尔特尔');
  assert.equal(B.strike(g,123,'物理',30000).action,'余烬');
  assert.equal(g.exit,423);
  assert.equal(B.strike(g,422,'物理',30000).hp,1);
  B.advanceGuard(g,423);assert.equal(g.death,423);
  for(const name of ['幽灵鲨','归溟幽灵鲨']){
    const s=guard(name);
    assert.equal(s.skill,291);
    assert.equal(s.duration,F.fr(s.d.u.skill.duration));
    assert.equal(B.strike(s,s.skill,'普攻',30000).hp,1);
    assert.equal(B.strike(s,s.off-1,'普攻',30000).death,false);
    const cancel=guard(name,{skill:false});
    assert.equal(B.strike(cancel,s.skill,'普攻',30000).death,name==='幽灵鲨');
  }
});
test('正面 · 年按段破盾叠防、泥岩按周期补盾、斥罪耗屏障，真实伤害穿过庇护',()=>{
  const n=guard('年');n.blocked=1;
  const hits=[0,10,20,30].map(t=>B.strike(n,t,'惩五戒',1800));
  assert.deepEqual(hits.map(q=>q.shield),[2,1,0,0]);
  assert.equal(hits[2].action,'护盾');
  assert.equal(hits[3].action,'');
  assert.ok(hits.every((q,i)=>!i||q.def>hits[i-1].def));
  const m=guard('泥岩');
  assert.equal(m.shield,1);
  assert.equal(B.strike(m,0,'怒目',1500,'arts',true,true).action,'护盾');
  const a=B.strike(m,269,'惩五戒',3500,'physical',true,true);
  assert.equal(a.shield,0);
  assert.equal(a.amount,Math.ceil((3500-a.def)*.7*.85-1e-8));
  assert.equal(B.strike(m,270,'惩五戒',3500).action,'护盾');
  B.advanceGuard(m,2000);assert.equal(m.shield,3);
  const p=guard('斥罪'),barrier=p.barrier;
  const x=B.strike(p,0,'普通',3000);
  assert.equal(x.hp,p.d.cap);
  assert.equal(x.barrier,barrier-x.amount);
  const s=guard('黍');
  assert.equal(s.d.cover,.17);
  assert.equal(B.strike(s,0,'阵雷',1500,'true').amount,1500);
  assert.equal(guard('森蚺').d.one.hp_ratio,.5);
});
test('正面 · 中段伤害、怒目和火焰治疗的时序收敛，传送时不能多算一次阻挡',()=>{
  const group=Q.validation(8);
  assert.ok(group.frames>100000&&group.neither>0);
  assert.equal(group.tally[1]-group.tally[0],group.added-group.lost);
  const p={...H.seat,first:12},t=U.pass(ctx,p);
  const q=B.study(ctx,t,p),a=B.solve(q,{prepaid:true});
  assert.ok(a.every(x=>!x.mid.ok&&x.mid.concealed.includes(0)));
});

test('正面 · 归溟幽灵鲨换替身时保留部署位，切换动画内不会死，替身阵亡不再回来',()=>{
  const a=guard('归溟幽灵鲨',{animation:1});
  assert.equal(B.strike(a,50,'普攻',40000).action,'切换替身');
  assert.ok(a.interrupted);
  assert.equal(a.skill,Infinity);
  const inv=B.strike(a,79,'阵雷',10000,'true');
  assert.equal(inv.amount,0);
  assert.equal(B.formAt(a,79),'切换中');
  assert.equal(B.formAt(a,80),'替身');
  assert.equal(B.strike(a,80,'阵雷',10000,'true').death,true);
  B.advanceGuard(a,1000);assert.equal(a.death,80);
  assert.equal(B.formAt(a,120),'');
  const b=guard('归溟幽灵鲨');
  B.advanceGuard(b,b.off);
  assert.equal(b.swaps[0].fromSkill,true);
  assert.equal(B.formAt(b,b.off+15),'替身');
  B.strike(b,b.off+15,'阵雷',1500,'true');
  assert.equal(b.hp,b.d.cap-1500);
  B.advanceGuard(b,b.off+630);
  assert.equal(b.hp,b.d.cap);assert.equal(b.alt,null);
  assert.equal(B.formAt(b,b.off+630),'');
  assert.equal(B.formAt(b,b.off+615),'切换中');
});
test('正面 · 被打出替身时立即脱离，乘客不能抢占其空位，本体返回后才会重新阻挡',()=>{
  const d=guard('归溟幽灵鲨').d;
  const run=opts=>B.test(model,d,seat,{clear:0,slots:1,...opts},B.scenarios[1],true);
  const a=run({at:5050});
  assert.ok(a.g.interrupted);
  assert.equal(a.g.death,null);
  assert.equal(a.bill.failure,'与登船的人抢空位');
  assert.equal(a.holds.length,2);
  assert.ok(a.g.swaps[0].end<a.holds[1].t);
  assert.equal(a.holds[0].end,a.g.swaps[0].t);
  assert.equal(a.holds[0].end-a.holds[0].t,15);
  assert.ok(!a.log.some(e=>e.kind==='skill'));
  assert.ok(a.log.some(e=>e.kind==='body'));
  const b=run({slots:2});
  assert.ok(b.g.swaps[0].fromSkill);
  assert.ok(!b.g.interrupted);
  assert.equal(b.log.filter(e=>e.kind==='skill').length,1);
  assert.ok(b.total>a.total);
});
