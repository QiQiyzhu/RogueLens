'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../tools/policy/sermon-run-check.cjs');
const R=require('../docs/ferry-repair'),U=require('../docs/sermon');
const C=require('../tools/policy/ferry-repair-check.cjs'),HUD=require('../docs/hud');
const {ctx:c,z}=H.scene(90),base=z.plan;
const repair=(opts={})=>R.repair(c,base,0,0,opts);
const names=plan=>plan.sent.map(o=>o.u.name);

test('授法 · 首位错过后按空船重算下一格和完整三趟，不把旧慢速带回来',()=>{
  const r=repair(),{cp,due,after}=r;
  assert.deepEqual([cp.close,cp.now,cp.missed.time],[1015,1016,926]);
  assert.equal(cp.old.length,2);
  assert.ok(cp.old.every(q=>!q.boarded));
  assert.deepEqual(cp.old.map(q=>q.closes),[1165,1240]);
  assert.equal(cp.estimate,40+1016/30);
  assert.deepEqual(due.map(q=>[q.name,q.u.name,q.time,q.price,Math.floor(q.bank)]),
    [['D11','维什戴尔',1076,23,52],['D12','伊内丝',1223,9,48]]);
  assert.equal(due[0].deadline,1165);
  assert.equal(due[1].deadline,1357);
  assert.equal(after.count,7);assert.equal(r.delay,150);
  assert.deepEqual(after.waves[2].people.map(q=>q.u.name),['Mon3tr','蕾缪安','阿米娅']);
  assert.deepEqual(base.sent.map(o=>o.name),['D9','D11','D12','C12','D7','D9','D12']);
  const preview=U.pass(c,H.seat,after);
  assert.equal(preview.k.transfer,z.k.transfer+150);
  assert.equal(preview.final.length,7);
  C.checkRevision(c,base,r);
});

test('授法 · 最后一帧可以登船，晚一帧或多留一帧提前量就换格',()=>{
  const r=repair({now:1015,wait:0,margin:0});
  const p=r.due[0];
  assert.deepEqual([p.name,p.contact,p.depart],['D9',1015,1025]);
  assert.equal(r.after.waves[0].lo.first+92,1025);
  assert.equal(repair({now:1016,wait:0,margin:0}).due[0].name,'D11');
  assert.equal(repair({now:1015,wait:0,margin:1}).due[0].name,'D11');
  assert.equal(C.checkRevision(c,base,r).late,1);
});

test('授法 · C2 的停顿中可补放，保护到落地十帧后才离场',()=>{
  const pins={'伊内丝':{boat:1,at:'C2'},'玛恩纳':{boat:1,at:'C8'},'阿米娅':{boat:2,at:'D11'}};
  const a=U.schedule(c,{wanted:Object.keys(pins),pins});
  const r=R.repair(c,a,1,0,{now:390,wait:3});
  const w=r.after.waves[1],p=r.due[0];
  assert.equal(w.lo.pause.end-w.lo.pause.start,300);
  assert.deepEqual([r.cp.close,p.name,p.contact,p.depart],[490,'C2',393,403]);
  assert.ok(p.time<w.lane.spawn+w.lo.pause.end);
  C.checkRevision(c,a,r);
});

test('授法 · 实测零空位但有人在等船，先等空位释放。本趟空船不占用后续部署位',()=>{
  const pins={'伊内丝':{boat:0,at:'D12'},'维什戴尔':{boat:0,at:'D11'}};
  const a=U.schedule(c,{wanted:Object.keys(pins),pins,flex:2,lead:6});
  const [fixed,second]=a.waves[0].people;
  const opts={now:second.time,slots:0,wait:0};
  const r=R.repair(c,a,0,1,opts);
  assert.ok(fixed.depart>second.time);
  assert.equal(r.cp.pending,1);assert.equal(r.cp.limit,1);
  assert.equal(r.due[0].time,fixed.depart);
  C.checkRevision(c,a,r);
  assert.throws(()=>R.repair(c,a,0,1,{...opts,slots:a.cfg.cap}),/空位/);
  const no=repair({slots:0});
  assert.deepEqual(no.after.waves.map(w=>w.people.length),[0,3,3]);
  C.checkRevision(c,base,no);
});

test('授法 · 只校准手上卡片，实际余额替代估计，可撤销且不改原队伍',()=>{
  const d=repair({dp:9}),r=repair({dp:9,card:{'维什戴尔':11}});
  assert.equal(d.after.count,6);assert.equal(r.after.count,7);
  assert.equal(dueFee(base),23);assert.equal(dueFee(r.after),11);
  function dueFee(plan){return plan.sent.find(q=>q.u.name==='维什戴尔').price;}
  assert.equal(r.due[0].bank,0);
  assert.equal(r.due[1].time,r.due[0].time+270);
  assert.equal(r.due[1].bank,0);
  assert.equal(repair().due[0].price,23);
  C.checkRevision(c,base,r);
});

test('授法 · 同一趟二次改动时只从上次余额自然回复，不重复扣费或重排已确认的干员',()=>{
  const first=repair({dp:15,slots:1,card:{'维什戴尔':11},blocked:['D9']});
  const p=first.after;
  const again=R.repair(c,p,0,0,{wait:24});
  assert.equal(again.cp.estimate,15+(again.cp.now-first.cp.now)/30);
  assert.ok(again.cp.blocked.has('D9'));
  assert.ok(again.cp.estimate<25);
  C.checkRevision(c,p,again,[first.cp]);
  const later=R.repair(c,p,0,1);
  assert.deepEqual(later.after.sent[0],p.sent[0]);
  assert.throws(()=>R.repair(c,later.after,0,0),/已确认/);
  C.checkRevision(c,p,later,[first.cp]);
  const third=R.repair(c,p,2,0);
  assert.ok(!third.cp.blocked.has('D9'));
  C.checkRevision(c,p,third,[first.cp]);
});

test('授法 · 反应时间和保人优先级影响名单，不覆盖固定船次和禁用条件',()=>{
  const sweep=R.compare(c,base,0,0);
  assert.deepEqual(sweep.map(o=>o.count),[7,7,7,7,7,7,7,6,6,6]);
  assert.deepEqual(sweep[7].missed,['维什戴尔']);
  const r=repair({wait:150,priority:['维什戴尔']});
  assert.deepEqual(r.after.missed.map(q=>q.u.name),['蕾缪安']);
  assert.equal(r.after.waves[2].people[0].name,'D7');
  const gone=repair({excluded:['维什戴尔'],priority:['维什戴尔']});
  assert.ok(!names(gone.after).includes('维什戴尔'));
  assert.deepEqual(repair({blocked:['D12','D11']}).due,[]);
  C.checkRevision(c,base,r);
});

test('授法 · 单列未定落点的阵雷。主动避开熄灭时保留前两船与已支付操作',()=>{
  const cfg={...H.seat,first:18},r=repair();
  const view=U.pass(c,cfg,r.after),risks=R.risks(c,view);
  assert.equal(risks.filter(h=>h.storm).length,2);
  assert.ok(risks.filter(h=>h.storm).every(h=>!h.fire));
  const h=risks.find(h=>h.fire);
  assert.deepEqual([h.q.u.name,h.site,h.fire,h.q.u.v.hp,h.at],['蕾缪安','D9',3500,2352,1109]);
  const dodge=R.repair(c,r.after,h.boat,h.index,{now:h.q.time,wait:0,guards:[{site:h.site,at:h.at}]});
  const q=dodge.due[0];
  assert.deepEqual([q.name,q.u.name,q.time,q.depart],['D9','蕾缪安',1118,1128]);
  assert.equal(dodge.delay,0);assert.equal(dodge.after.count,7);
  const fixed=U.pass(c,cfg,dodge.after);
  assert.ok(R.risks(c,fixed).every(h=>h.storm&&!h.fire));
  C.checkRevision(c,r.after,dodge,[r.cp]);
  const equal={...fixed,k:{...fixed.k,storms:[{hit:fixed.k.trips[2].start+q.depart}]}};
  assert.deepEqual(R.risks(c,equal),[]);
});

test('授法 · 不接收错位截图、重复身份、空位冲突、已付款的卡片和越界帧',()=>{
  for(const opts of [{now:900},{now:999999},{dp:100},{slots:1.2},{slots:-1},{margin:46},{wait:-1},
    {card:{'维什戴尔':-1}},{card:{'维什戴尔':1000}},{card:{'未知':0}},{guards:[{site:'D8',at:2}]}]){
    assert.throws(()=>repair(opts),RangeError);
  }
  assert.throws(()=>R.repair(c,base,0,1,{card:{'阿米娅':5}}),/待上船/);
  const plan={kind:'ferry',cap:6,pending:1,max:99,crew:['维什戴尔']};
  const data={start:true,dp:'21',slots:'5',rows:[{name:'维什戴尔',fee:11}]};
  assert.deepEqual(HUD.transfer(plan,data),{dp:21,reserve:1,card:{'维什戴尔':11}});
  assert.throws(()=>HUD.transfer(plan,{...data,slots:6}),/空位/);
  assert.throws(()=>HUD.transfer(plan,{...data,dp:''}),/当前费用/);
  assert.throws(()=>HUD.transfer(plan,{...data,rows:data.rows.concat(data.rows)}),/重复/);
  assert.throws(()=>HUD.transfer(plan,{...data,rows:[{name:'阿米娅',fee:12}]}),/待上船/);
});

test('授法 · 多种船速、费用与冷却的逐帧复核',()=>{
  const {replays,frames,second,late}=C.scenarios(4);
  assert.ok(replays>100&&frames>500000&&second>10&&late>0);
});
