'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../docs/sermon-sky'),V=require('../docs/sermon-flight');
const C=require('../docs/sermon-cup'),W=require('../docs/sermon-front');
const A=require('../docs/sermon-bind');
const G=require('../docs/sermon-guide-data'),tempo=require('../docs/tempo');
const F=require('../tools/policy/sermon-flight-check.cjs');
const L=require('../tools/policy/sermon-chain-check.cjs');
const set=F.scene(),order=V.example;
const run=(cfg=F.left,options={})=>V.run(set,order,cfg,options);
const eq=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,`${x} vs ${y}`);
const sample=run(),right=run(F.right);
const route={segments:[
  {a:[0,0],b:[1,0],start:0,end:1},{a:[1,0],b:[1,2],start:4,end:6},
  {a:[10,3],b:[9,3],start:7,end:8}
],waits:[{pos:[1,0],start:1,end:4},{pos:[1,2],start:6,end:7,hidden:true}]};

test('对空 · 路径权重排除传送距离与驻留时间，停顿跨驻留边界按余帧推进',()=>{
  const k=S.course(route);
  eq(S.distance(k,0,0,0),4);
  eq(S.distance(k,.75,.75,0),3.25);
  eq(S.distance(k,2.8,1,0),3);
  eq(S.distance(k,4.5,1,.5),2.5);
  eq(S.distance(k,7.3,9.7,3),.7);
  eq(S.walk(k,.9,.6,.2),1.1);
  eq(S.walk(k,3.9,.3,.2),4.04);
  eq(S.walk(k,1.3,.7,.2),2);
});
test('对空 · 能天使专三间隔、潜能、自身增益和五连射各记一次',()=>{
  assert.deepEqual(tempo.info['能天使3'].ranks.map(p=>p.interval),
    [0,0,0,-.1,-.1,-.1,-.16,-.16,-.16,-.22]);
  const ex=sample.view.result.build.moves.find(q=>q.name==='能天使');
  assert.equal(ex.spec.kit.one.attack_speed,15);
  assert.equal(ex.spec.kit.two.atk,.08);
  assert.equal(ex.spec.manual,false);
  assert.equal(ex.spec.active.hits,5);
  eq(ex.spec.active.atk,ex.spec.u.v.atk*1.08);
  const times=sample.shield.air.rows.filter(q=>q.name===ex.name);
  assert.deepEqual(times.slice(0,10).map(e=>e.t),Array(5).fill(1120).concat(Array(5).fill(1127)));
  eq(times[0].amount,ex.spec.u.v.atk*1.08*1.1*1.35*.9);
  assert.equal(times.some(h=>h.t<1120),false);
});
test('对空 · 没有伊桑、缺人、占用 E2 或改动既定席位时不暗换站位',()=>{
  assert.ok(V.eligible(set));
  const exclude={...set,opts:{...set.opts,skip:['能天使']}};
  assert.equal(V.run(exclude,order,F.left).ok,false);
  const noEthan=order.filter(q=>q.name!=='伊桑');
  assert.deepEqual(V.choices(set,noEthan).spare,[]);
  const busy=W.prepare(set.ctx,set.z,set.guard,{...set.opts,busy:[257]});
  assert.deepEqual(V.choices(busy,order).spare,[]);
  assert.equal(V.run(set,order,{...F.left,med:'夜莺/257/0'}).ok,false);
  assert.equal(run({...F.left,logo:'D7↓'}).ok,false);
  assert.equal(V.eligible({...set,opts:{helpers:2}}),false);
});
test('对空 · 首命重生结束前核对全部 22 只圣杯，各帧位置、吸收与出手对账',()=>{
  assert.deepEqual(sample.time,[3002,5672,7852,11052]);
  assert.equal(sample.total,22);assert.equal(sample.down,18);assert.equal(sample.rest,4);
  assert.equal(sample.cap,11272);
  assert.equal(sample.cap-sample.time.at(-1),220);
  assert.equal(sample.cost,0);assert.equal(sample.firstLeak,null);
  assert.deepEqual(F.verify(sample),{cards:18,peak:6,frames:31144,impacts:3580,split:230,lost:0});
  assert.ok(sample.shield.air.slow>0);
  assert.ok(sample.shield.events.some(e=>e.owners>1));
  assert.ok(sample.shield.excess>0);
});
test('对空 · 同队伍不补左边时，打倒首领的账上还有九只进门',()=>{
  assert.deepEqual(right.time,[2993,5672,9892,12732]);
  assert.ok(right.through);assert.equal(right.firstLeak,4605);
  assert.equal(right.group.find(q=>q.arrival===right.firstLeak).code,'入定1 A2 1');
  assert.equal(right.cost,9);
  assert.equal(F.verify(right).lost,9);
  const lost=right.group.find(p=>p.arrival===right.firstLeak);
  assert.ok(S.position(lost,4604));
  assert.equal(S.position(lost,4605),null);
  assert.equal(V.balance(lost,4605),'进门');
  assert.equal(V.balance(lost,lost.slot.at-1),'未出场');
});
test('对空 · 提前上能天使只用一次卡，伊桑等首船离场重新计费',()=>{
  const {view}=sample,{set,result:r}=view;
  const a=r.build.rows.filter(e=>e.name==='能天使'||e.name==='伊桑');
  assert.deepEqual(a.map(q=>[q.name,q.at,q.price,q.key]),
    [['能天使',1110,12,257],['伊桑',4640,17,329]]);
  assert.equal(a[1].at,set.z.k.trips[0].stop+set.spacing);
  assert.ok(!sample.shield.air.rows.some(h=>['伊桑','Mon3tr','维娜·维多利亚'].includes(h.name)));
  assert.ok(r.all.find(p=>p.name==='阿米娅').casts[0].charged>0);
  assert.ok(sample.shield.air.rows.some(h=>h.name==='阿米娅'&&h.type==='true'));
});

test('对空 · 手动保留原朝向时，不能把未到半血的模拟带去决战',()=>{
  const r=run({});
  assert.equal(r.i,1);
  assert.deepEqual(r.time,[2993,null,null,null]);
  assert.equal(r.left,59716);assert.equal(r.reason,'观察期结束');
  assert.equal(r.transfer,null);assert.equal(r.through,false);
  assert.ok(r.view.events.every(q=>q.t<=r.cap));
  assert.equal(r.group.every(p=>p.slot.at<=r.cap),true);
  assert.ok(r.shield.air.rows.every(h=>h.t<=r.cap));
});
test('对空 · 飞行圣杯在减速下可晚于原进门帧，底图的静态光环保持独立',()=>{
  const shifted=V.run(F.scene([]),order,{logo:'E8→'});
  const p=shifted.group.find(q=>q.code==='入定1 A12 1');
  assert.equal(p.arrival,p.slot.eta+288);
  assert.ok(S.position(p,p.slot.eta));
  assert.equal(S.position(p,p.arrival),null);
  const clean=run({...F.left,slow:false});
  assert.ok(clean.group.every(p=>!p.slow));
  assert.equal(clean.shield.air.slow,0);
  const plain=C.field(sample.view.set.z.k);
  assert.ok(plain.summary.group.every(q=>q.life===q.max));
  assert.equal(plain.summary.air,undefined);
  assert.equal(set.opts.sky,undefined);
});
test('对空 · 每笔分担只对应一个已经受过减免的伤害包，同时保留直接击落与分担击落',()=>{
  const a=sample.group.find(q=>q.killer);
  assert.ok(a);
  const p=sample.group.find(q=>q.death!=null&&!q.killer);
  assert.ok(p);
  assert.equal(V.balance(a,a.death),'已清');
  for(const item of [a,p]){
    const hits=V.diary(sample,item);
    assert.equal(hits.at(-1).t,item.death);
    assert.ok(hits[0].left<item.initial);
    assert.ok(hits.every((q,i)=>!i||hits[i-1].t<=q.t&&hits[i-1].left>=q.left));
    assert.equal(S.position(item,item.death+1),null);
  }
});
test('对空 · 传给浏览器的校时、账本与第二条命可完整拷贝，固定决战排法可复算',()=>{
  const q=structuredClone(V.report({set,order,cfg:F.left},G));
  assert.equal(q.answer.index,110);
  assert.equal(q.answer.through,true);
  assert.equal(q.answer.stats.fall,554);
  assert.equal(q.answer.check.passed,24);
  assert.ok(L.tail(q.transfer,G.lines[q.answer.index]).ok);
  assert.equal(q.transfer.roster.length,6);
  const t=q.shield.events[0].t;
  assert.deepEqual(A.point(q.view,t),A.point(sample.view,t));
  assert.deepEqual(q.view.events,sample.view.events);
});
test('对空 · 只改变开技和落点也会改变圣杯占用，横向对照共用同一份队伍',()=>{
  const calls=[];
  const r=V.report({set,order,compare:true},G,z=>calls.push(z.index));
  assert.deepEqual(calls,[0,1,2,3,4,5]);
  assert.deepEqual(r.rows.map(q=>q.cost),[3,7,10,9,9,0]);
  assert.deepEqual(r.rows.at(-1).time,sample.time);
  assert.ok(r.rows.every(q=>!q.view&&!q.transfer));
  const v=run({...F.left,site:'Z99↑'});
  assert.equal(v.through,false);
  assert.match(v.reason,/高台/);
});

test('对空 · 转场消失不当作火焰爆炸，缩短时间轴后不多等 26 秒',()=>{
  const a=run(F.left,L.samples(2)[1]);
  const k=a.view.set.z.k;
  const slot=a.view.two.choice;
  const fire=k.flames.find(q=>q.t===11252&&q.key===264);
  assert.equal(fire.until,k.transfer);
  assert.equal(k.transfer,12635);
  assert.equal(slot.label,'D9↓');
  assert.equal(slot.at,11876);
  assert.equal(slot.wait,0);
  assert.equal(a.time.at(-1),12414);
  assert.ok(a.through);
  assert.equal(F.verify(a).lost,0);
});
test('对空 · 单独改变选敌时，速射手先打空中，神射手先看防御，其他人按路径',()=>{
  const maker=C.field(set.z.k),air=S.flight(maker,set,null,{sky:{}});
  const first={index:1,armor:800,left:2,cup:{}};
  const second={index:2,armor:300,left:4,cup:{}};
  const boss={index:0,armor:2400,left:1};
  function who(branch,kind){
    return air.sort({u:{op:{branch}},kind},[second,boss,first])[0];
  }
  assert.equal(who('fastshot','volley'),first);
  assert.equal(who('deadeye','salute'),second);
  assert.equal(who('caster','multi'),boss);
});
test('对空 · 初始残血和已清列表不再重复受伤，飞行单位没有莲座标记',()=>{
  const k=set.z.k;
  const base=C.members(k);
  const field=C.field(k,{cleared:[base[0].code],fraction:.2});
  const air=S.flight(field,set,null,{sky:{},trace:true});
  const pending=[];
  air.attach((path,index)=>{
    const p={path,index};pending.push(p);return p;
  });
  assert.equal(pending.length,base.length-1);
  const first=pending[0];
  assert.ok(first.path.airborne);
  assert.equal(first.path.seat,undefined);
  eq(first.life,first.cup.max*.2);
  assert.equal(first.cup.code,base[1].code);
});
