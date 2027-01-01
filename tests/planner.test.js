'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
global.window={};
for(const name of ['facts','profiles','unit-effects'])require('../docs/'+name+'.js');
const E=require('../docs/engine.js');
const S=require('../docs/schedule.js');
const T=require('../docs/transit.js');
const M=require('../docs/operators.js');
const F=require('../docs/field.js');
const Z=require('../docs/tempo.js');
const C=require('../docs/combat.js');
const P=require('../docs/planner.js');
const W=require('../docs/pressure.js');
const db=window.FACTS;
const common='山 维什戴尔 逻各斯 伊内丝 玛恩纳 桃金娘 安赛尔 黍';
const setup=(name='坏邻居',names=common,conf={},stage={})=>{
  const state={d:18,roles:{},relics:[],squad:names.split(' '),...conf};
  const view=E.advise(db.stages.find(s=>s.name===name),null,state,db,[]);
  const crew=F.roster(M,window.RLProfiles,window.RLEffects,state,view);
  const scene=T.assemble(view,stage);
  return {view,crew,scene,specs:crew.map(C.descriptor)};
};

test('莲座以圆形接触范围判断，斜擦、隐身等待、传送分开计算',()=>{
  const r={segments:[{a:[0,0],b:[2,2],start:0,end:2},{a:[4,2],b:[6,2],start:5,end:7}],
    waits:[{pos:[2,2],start:2,end:4,hidden:false},{pos:[3,2],start:4,end:5,hidden:true}]};
  const spans=T.contacts(r,[1,1]);
  assert.equal(spans.length,1);
  assert.ok(Math.abs(spans[0].start-(1-.3/Math.SQRT2))<1e-6);
  assert.equal(T.contacts(r,[1,0]).length,0);
  assert.equal(T.contacts(r,[3,2]).length,0);
  const waits=T.contacts(r,[2,2]);
  assert.equal(waits.length,2);
  assert.equal(waits[1].moveFrom,waits[1].moveTo);
  assert.equal(waits[1].end,4);
  const last=T.contacts(r,[5,2])[0];
  assert.ok(Math.abs(last.moveFrom-2.7)<1e-6);
  assert.equal(T.pickupWindow([last],6.01,10),6.01);
  assert.equal(T.pickupWindow([last],6.31,10),null);
  assert.equal(T.pickupWindow([{...last,uncertain:true}],0,10),null);
});
test('朝谒羯磨强制莲座进敌人主表，部署遇装载时不再预支回费',()=>{
  const {scene,crew,view}=setup('朝谒','桃金娘 维什戴尔',{relics:['阿纳萨羯磨']});
  assert.equal(view.enemies.find(e=>e.name==='托生莲座').minor,false);
  assert.equal(scene.rides.length,2);
  assert.equal(scene.danger.size,10);
  assert.equal(setup('朝谒').scene.danger.size,0);
  assert.equal(setup('授法',common,{}, {trigger:18}).scene.rides.length,0);
  const pins=[{name:'桃金娘',key:T.tileKey([6,6]),dir:2},{name:'维什戴尔'}];
  const plan=P.rank(scene,crew,{pins,slots:2});
  const {best:w}=W.improve(plan,{fps:30,probes:3});
  const [a,b]=w.team;
  assert.equal(a.fallsTo,'托生莲座装载');
  assert.equal(a.m.pickup,4.25);
  assert.ok(a.end>4.34&&a.end<4.4);
  assert.ok(!a.m.wallet.credits.length);
  assert.ok(!b.short);
  assert.equal(b.m.at,25);
  assert.equal(a.skillHits,0);
  assert.equal(w.gaps.some(g=>g.r.enemy.name==='托生莲座'),false);
});
test('空载到半速只延长移动，上限三人，不把已离场的算作首人',()=>{
  const rows=[0,1,2,3,4].map((i)=>({key:i,start:i*2+(i>=2?2:0),end:i*2+(i>=2?2:0)+.6,moveFrom:i*2,moveTo:i*2+.6}));
  const team=rows.map((s,i)=>({up:true,dead:i===0}));
  const ride=W.transportCheck([{index:4,intervals:rows}],new Map(team.map((p,i)=>[i,p])));
  for(let i=0;i<600;i++)ride(i/30);
  assert.deepEqual(team.map(p=>p.carrier),[undefined,4,4,4,undefined]);
  assert.ok(Math.abs(team[1].end-2.1)<1e-4);
  assert.ok(Math.abs(team[2].end-8)<1e-4);
  assert.ok(Math.abs(team[3].end-12)<1e-4);
});


test('对决名单仅含原表成组对手，宣告人数和时限优先于普通部署格',()=>{
  for(const [name,size,count] of [['以血还血',1,31],['善恶同道',2,26],['石心双子',2,28],['轻舟共渡',2,7]]){
    const {scene,view,crew}=setup(name),groups=T.duelGroups(scene.board);
    assert.equal(scene.routes.length,0);
    assert.equal(view.entrants,size);
    assert.equal(view.depth,5);
    assert.equal(T.slots(view,12),size);
    assert.equal(T.slots(view,0),0);
    assert.equal(groups.length,count);
    assert.equal(new Set(groups.map(g=>g.key)).size,count);
    for(const g of groups){
      const s=T.assemble(view,{duel:g.ids});
      assert.deepEqual(s.routes.map(r=>r.event.id),g.ids);
      assert.equal(s.routes.length,size);
      assert.equal(s.targets.length,size-s.routes.filter(r=>r.enemy.name==='乌萨斯平民').length);
      assert.ok(s.targets.every(r=>r.objective));
      assert.equal(P.demands(s,600).until,size===1?120:180);
      assert.equal(P.demands(s,60).until,60);
    }
    const q=T.assemble(view,{duel:groups.at(-1).ids});
    assert.ok(P.rank(q,crew,{slots:10}).best.moves.length<=size);
    const pinned=P.rank(q,crew,{declared:['逻各斯','不存在的队员']});
    assert.deepEqual(pinned.team.map(u=>u.name),['逻各斯']);
  }
  const a=setup('轻舟共渡',common,{depth:3},{duel:[9,8]});
  assert.equal(a.view.depth,3);
  assert.equal(a.scene.targets.length,0);
  const b=setup('善恶同道'),v=b.scene.board;
  const g=T.duelGroups(v).find(x=>x.ids.some(i=>v.units[i].name==='乌萨斯平民'));
  const s=T.assemble(b.view,{duel:g.ids});
  assert.equal(s.targets.length,1);
  assert.notEqual(s.targets[0].enemy.name,'乌萨斯平民');
});
test('双莲座装载与击破相互独立，接人减速不延长等待',()=>{
  const {scene,crew}=setup('轻舟共渡','芬',{depth:3},{duel:[9,9]});
  assert.equal(scene.rides.length,2);
  assert.equal(setup('轻舟共渡','芬',{},{duel:[8,8]}).scene.rides.length,0);
  assert.equal(setup('授法',common,{},{trigger:18}).scene.rides.length,0);
  const key=T.tileKey([16,1]);
  const t=P.rank(scene,crew,{pins:[{name:'芬',key}]});
  const w=W.choose(t,{fps:30}).best;
  const [a,b]=w.list;
  assert.equal(w.team[0].carrier,0);
  assert.equal(a.loadedAt,w.team[0].end);
  assert.ok(Math.abs(a.arrival-(60+50-a.loadedAt))<1/30);
  assert.equal(b.arrival,62.5);
  assert.equal(w.earliest,b);
  assert.equal(W.rideDelay(a.r.segments,2,10),.5);
  const p={up:true,dead:false};
  const take=W.transportCheck(scene.rides,new Map([[key,p]]),w.list);
  a.death=1;
  for(let i=0;i<900;i++)take(i/30);
  assert.equal(p.dead,false);
});

test('first use facts resolve for every skill, with no phantom conditional DP',()=>{
  assert.equal(Object.keys(Z.info).length,27);
  assert.equal(Object.keys(Z.gain).length,33);
  for(const name of Object.keys(window.RLProfiles.units)){
    const op=window.RLProfiles.units[name];
    for(let skill=1;skill<=Math.max(1,op.skills.length);skill++){
      const u=M.profile(window.RLProfiles,name,{skill});
      const s=C.descriptor(u);
      assert.ok(s.active.interval>0&&s.active.atk>=0&&s.idle.range,name);
      if(s.grant)assert.ok(s.first>=0&&u.skill.source==='time');
    }
  }
  const {specs}=setup('坏邻居','伊内丝 桃金娘 玛恩纳 维什戴尔 山');
  assert.equal(specs[0].grant,0);
  assert.equal(specs[0].a.perHit,1);
  assert.ok(specs[1].idle.block&&!specs[1].active.block);
  assert.equal(specs[2].idle.attack,false);
  assert.ok(specs[2].active.air&&!specs[2].idle.air);
  assert.ok(C.power(specs[2],40).atk>C.power(specs[2],20).atk);
  assert.equal(specs[3].active.ammo,6);
  assert.ok(!specs[3].idle.air&&specs[3].active.air);
  assert.equal(specs[4].active.block,2);
});
test('one shared wallet, conservative or spread income, no infinite waits',()=>{
  const {view,crew,specs}=setup('坏邻居','桃金娘 维什戴尔 逻各斯 黍');
  for(const [spread,times] of [[false,[0,23,32,54]],[true,[0,19,32,54]]]){
    let w=C.budget(view,crew,{spread});
    assert.deepEqual(specs.map(s=>(w=C.pay(w,s)).at),times);
    assert.ok(w.dp>=0);
  }
  assert.equal(C.pay(C.budget(view,crew,{rate:0}),specs[1]),null);
  assert.equal(C.pay({...C.budget(view,crew),cap:5},specs[1]),null);
  const pinned=C.pay(C.budget(view,crew),specs[0],14);
  assert.equal(pinned.at,14);
  assert.equal(pinned.dp,14);
});
test('a defeated flag holder cannot finance later deployments',()=>{
  const {crew,view,specs}=setup('坏邻居','桃金娘 维什戴尔');
  const bank=C.budget(view,crew);
  let w=bank;
  const rows=specs.map((s,i)=>{
    w=C.pay(w,s);
    return {m:{wallet:w,at:w.at},u:crew[i],dead:false};
  });
  const pay=W.cashier(rows,bank);
  pay(0);rows[0].dead=true;pay(23);
  assert.equal(rows[1].short,2);
});
test('no double charging of ASPD or armor floors, phase and anti-air checks',()=>{
  const a=setup('坏邻居','维什戴尔 逻各斯');
  const [bomb,arts]=a.specs;
  const r={air:true,enemy:{armor:99999,resistance:90,mitigation:.9},arts:1.2,phys:1};
  assert.equal(C.harm(bomb.idle,r),0);
  assert.ok(C.harm(bomb.active,r)>0);
  assert.ok(Math.abs(C.harm(arts.idle,r)-arts.idle.atk*.1*.9*1.2)<1e-7);
  assert.ok(Math.abs(C.harm(arts.idle,r,0,false,true)-C.harm(arts.idle,r)/2)<1e-7);
});
test('sweep-line optimum agrees with a direct scan of independent windows',()=>{
  for(let n=1;n<24;n++){
    const ts=Array.from({length:n},(_,i)=>[i%6,i%6+2+i%4,1+i%3]);
    const calc=x=>ts.reduce((z,[a,b,w])=>z+w*Math.max(0,Math.min(x+4,b)-Math.max(x,a)),0);
    const choice=P.bestWindow(ts,2,4);
    assert.equal(calc(choice),Math.max(...Array.from({length:12},(_,i)=>calc(2+i/2))));
  }
});
test('invulnerability, independent arena, and lotus loading speed are respected',()=>{
  const {scene}=setup('授法');
  const q=scene.routes.find(r=>r.enemy.rank==='领袖');
  assert.equal(q.immunity,95);
  assert.ok(q.visits.every(v=>v.start>=q.spawn+95));
  const final=setup('授法',common,{},{trigger:0});
  assert.equal(final.scene.targets[0].immunity,0);
  assert.equal(P.rank(final.scene,final.crew).best.moves.length,0);
  const one=P.rank(final.scene,final.crew,{sent:['逻各斯','不存在的队员']});
  assert.deepEqual(one.team.map(u=>u.name),['逻各斯']);
  const first=setup('授法',common,{},{trigger:18}).scene;
  const stops=T.seatStops(first),carried=T.seatStops(first,stops.map(x=>x.key));
  assert.deepEqual(stops.map(x=>S.coord(x.pos)),['D3','D5','D7','D9','D11','D12']);
  assert.equal(carried.filter(x=>x.selected).length,3);
  // The lotus continues at full speed for the three-frame withdrawal delay.
  assert.equal(Math.round(30*(carried[1].contact-carried[0].contact)),297);
  const second=setup('授法',common,{},{trigger:19}).scene;
  const c=T.seatStops(second);
  assert.equal(S.coord(c[0].pos),'C2');
  const loaded=T.seatStops(second,[c[0].key]);
  assert.equal(Math.round(30*(loaded[1].contact-loaded[0].contact)),897,'300 wait frames and 597 moving frames');
});
test('twin separation changes mitigation and prevents interleaving gated waves',()=>{
  const a=setup('朝谒',common,{relics:[S.KARMA]});
  const z=P.demands(a.scene,160);
  assert.equal(z.rows.length,1);
  const boss=z.rows[0];
  assert.equal(T.sisters(boss.twin,boss.start).taken,.1);
  assert.equal(T.sisters(boss.twin,[0,0]).taken,.65);
  assert.ok(P.demands(setup('朝谒',common,{},{gates:{1:70}}).scene,150).rows.length>1);
});
test('locks, fixed cells, earliest drop and skill timing are immutable in a replay',()=>{
  const a=setup(),blocked=T.tileKey([2,2]);
  const forbidden=setup('坏邻居',common,{},{locked:[[2,2]]});
  const pins=[{name:'伊内丝',key:blocked,dir:2,at:4,cast:18}];
  const conflict=P.rank(forbidden.scene,forbidden.crew,{pins});
  assert.match(conflict.conflict,/第 1 步/);
  assert.equal(conflict.best.moves.length,0);
  const planned=P.rank(a.scene,a.crew,{pins});
  const winner=W.improve(planned,{probes:4}).best;
  const first=winner.trial.moves[0];
  assert.equal(first.spec.u.name,'伊内丝');
  assert.deepEqual([first.key,first.dir,first.at,first.cast],[blocked,2,4,18]);
});
test('scenario search preserves funds, unique slots, air eligibility and first breach',()=>{
  for(const name of ['坏邻居','通道封锁','轻舟共渡','授法','朝谒','魂灵朝谒']){
    const b=setup(name).scene.board;
    const seat=b.units.findIndex(u=>u.name==='托生莲座');
    const {scene,crew,view}=setup(name,common,{relics:['授法','朝谒','魂灵朝谒'].includes(name)?[S.KARMA,'巴别塔誓言']:[]},{duel:[seat,seat]});
    const search=P.rank(scene,crew,{width:4});
    const {best,baseline}=W.improve(search,{fps:15,probes:5});
    const a=W.harmBudget(best),z=W.harmBudget(baseline);
    assert.ok(a.critical<=z.critical&&a.life<=z.life&&a.first>=z.first&&a.short<=z.short,name);
    const m=best.trial.moves;
    assert.ok(m.length>0&&m.length<=view.cap);
    assert.equal(new Set(m.map(x=>x.key)).size,m.length);
    assert.equal(new Set(m.map(x=>x.spec.u.name)).size,m.length);
    for(const step of m){
      assert.equal(T.surface(scene.board.grid[step.pos[1]][step.pos[0]]),step.spec.u.op.high?'high':'ground');
      assert.ok(!scene.blocked.has(step.key)&&step.wallet.dp>=0);
      assert.ok(step.cast==null||step.cast>=step.at+step.spec.ready-1e-5);
    }
    assert.equal(best.cleared+best.gaps.length+best.unfinished,best.list.length);
    if(name==='轻舟共渡')assert.equal(best.list.length,2);
  }
});
test('arming the anti-air burst after both flyers leave gives zero damage',()=>{
  const b=setup('轻舟共渡').scene.board;
  const seat=b.units.findIndex(x=>x.name==='托生莲座');
  const a=setup('轻舟共渡','维什戴尔',{depth:3},{duel:[seat,seat]});
  const p=P.rank(a.scene,a.crew,{pins:[{name:'维什戴尔',cast:200}]});
  const report=W.choose(p).best;
  assert.equal(report.touched,0);
  assert.equal(report.gaps.length,2);
});
