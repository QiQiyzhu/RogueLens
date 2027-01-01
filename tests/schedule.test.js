'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
global.window={};
require('../docs/facts.js');
const D=window.FACTS;
const A=require('../docs/atlas.js');
const S=require('../docs/schedule.js');
const E=require('../docs/engine.js');
const T=require('../docs/transit.js');
const advise=(name,opts={})=>E.advise(D.stages.find(s=>s.name===name),null,
  {d:18,roles:{},relics:[],...opts},D,[]);
const inspect=(name,opts={},config={})=>T.assemble(advise(name,opts),config);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
const ids=v=>v.clock.events.map(e=>e.unit.id);
const count=(v,name)=>v.clock.events.filter(e=>e.unit.name===name).length;

test('74 stages, 78 distinct layouts or queues, all source variants resolve',()=>{
  assert.equal(Object.keys(A).length,78);
  assert.equal(Object.values(A).reduce((n,b)=>n+b.paths.length,0),1721);
  assert.equal(Object.values(A).reduce((n,b)=>n+b.extra.length,0),154);
  for(const s of D.stages){
    const keys=s.stageIds.filter(key=>A[key]);
    // Each emergency id reuses the same geometry with FOUR_STAR runes.
    assert.equal(s.stageIds.length-keys.length,Number(s.hasEmergency));
    for(const key of keys)assert.equal(A[key].title,s.name);
    assert.equal(S.pick(A,s).karma,false);
    if(s.karmaPrts)assert.equal(S.pick(A,s,[S.KARMA]).karma,true);
  }
});
test('raw clocks with every alternative retain the catalog counts',()=>{
  let n=0,timed=0,solo=0;
  for(const b of Object.values(A)){
    const t=S.follow({...b,modes:[{groups:[],swaps:{}}]},{inspectAll:true});
    timed+=t.fragments.filter(f=>f.timedOut).length;
    n+=t.events.length;
    solo+=t.events.filter(e=>e.hi===e.lo).length;
    assert.equal(new Set(t.events.map(e=>e.key)).size,t.events.length);
    for(const e of t.events){
      assert.ok(e.lo<=e.frame&&e.frame<=e.hi);
      assert.ok(e.unit.name&&b.paths[e.path]);
    }
  }
  assert.deepEqual([n,solo,timed],[4085,1585,4]);
});
test('a wave pre-delay overlaps its final automatic cue and a timeout skips only unstarted fragments',()=>{
  function raw(title){
    const b=advise(title).board;
    return S.follow({...b,modes:[{groups:[],swaps:{}}]},{inspectAll:true});
  }
  assert.equal(raw('王冠之下').events.find(e=>e.key==='1-0-3-0').lo,2582);
  assert.equal(raw('有序清场').fragments.find(f=>f.frag===5).finish,3808);
  assert.equal(raw('圣城').waves[2].gate,6506);
  const end=raw('火力小队');
  assert.ok(end.waves[1].timedOut);
  assert.ok(!end.events.some(e=>e.wave===1&&e.frag===2));
});
test('emergency and normal spawns are disjoint where specified, the shared saxophonist remains',()=>{
  const plain=inspect('坏邻居'),raid=inspect('坏邻居',{hard:true});
  assert.deepEqual([plain.routes.length,raid.routes.length],[21,20]);
  assert.deepEqual([count(plain,'残党萨克斯手'),count(raid,'残党萨克斯手')],[1,2]);
  assert.deepEqual([count(plain,'萨卡兹狙击手'),count(raid,'萨卡兹狙击手')],[2,0]);
  assert.notDeepEqual(ids(plain),ids(raid));
  assert.ok(!plain.clock.active.includes('calamity'));
  assert.ok(inspect('坏邻居',{age:'天灾'}).clock.active.includes('calamity'));
  assert.equal(count(inspect('坏邻居',{relics:['预言显像']}),'终曲合声'),1);
});
test('fixing a variant never includes its siblings or its empty entry',()=>{
  const v=inspect('坏邻居');
  const g=v.clock.groups.find(x=>x.affects);
  for(const o of g.options){
    const selected=inspect('坏邻居',{},{pins:{[g.key]:o.i}});
    const e=selected.clock.events.filter(x=>x.group===g.key);
    assert.equal(e.length,o.i===0?0:1);
    if(e.length){
      assert.equal(e[0].unit.name,o.label);
      assert.equal(e[0].optional,false);
    }
  }
});
test('a user gate delays downstream slots, cannot rewind the preceding queue',()=>{
  const early=inspect('朝谒'),later=inspect('朝谒',{},{gates:{1:130}}),invalid=inspect('朝谒',{},{gates:{1:0}});
  assert.equal(early.clock.waves[1].conditional,true);
  assert.equal(later.clock.waves[1].gate,3900);
  assert.equal(invalid.clock.waves[1].gate,early.clock.waves[1].earliest);
  const first=x=>x.clock.events.find(e=>e.wave===1);
  assert.ok(!first(later).conditional);
  near(first(later).after,first(early).after);
  assert.equal(early.clock.events[0].lo,later.clock.events[0].lo);
});
test('N18 doubles branch: level modifier, relic and zone growth are each applied once',()=>{
  for(const [name,total] of [['朝谒',67],['魂灵朝谒',100]]){
    const view=advise(name,{relics:[S.KARMA]});
    const boss=view.enemies.find(x=>x.rank==='领袖');
    assert.equal(view.mode.enemyCount,String(total));
    assert.equal(count(view,'托生莲座'),2);
    assert.equal(boss.health,Math.round(120000*1.22**5*1.2*1.5*1.5*1.25));
    assert.equal(boss.power,Math.round(1800*1.22**5*1.1*1.25));
    assert.equal(boss.armor,2500);
    assert.equal(count(advise(name),'托生莲座'),0);
  }
  assert.equal(advise('授法',{d:3}).priority[0].health,360000);
  assert.equal(advise('不容拒绝',{d:3}).priority[0].health,240000);
});
test('explicit movement modifiers and directional terrain affect each traversed tile',()=>{
  const ordinary=inspect('劳作的清晨'),raid=inspect('劳作的清晨',{hard:true});
  const first=ordinary.targets.find(r=>raid.targets.some(x=>x.event.unit.id===r.event.unit.id));
  near(raid.targets.find(r=>r.event.unit.id===first.event.unit.id).speed,first.speed*1.5);
  const round=inspect('坏邻居'),rush=inspect('坏邻居',{relics:['滚动先祖']});
  near(rush.routes[0].speed,round.routes[0].speed*1.3);
  assert.equal(T.surface('^'),'high');
  assert.equal(T.surface('x'),'ground');
  assert.equal(T.surface('_'),null);
});
test('arrival at the goal centre, first entry, and the static portal break are separate',()=>{
  const a=inspect('坏邻居'),sax=a.routes[0];
  const v=sax.visits.map(v=>S.coord(v.pos));
  assert.deepEqual(v.slice(0,4),['B5','B4','A11','B11']);
  assert.equal(sax.waits[0].end-sax.waits[0].start,50);
  assert.ok(sax.visits[2].leg>sax.visits[1].leg);
  assert.ok(!sax.segments.some(seg=>Math.abs(seg.a[0]-seg.b[0])>6));
  assert.equal(a.first.enemy.name,'萨卡兹刀兵');
  near(a.first.eta,25.2);
  near(a.first.visits.at(-1).start,24.2);
  assert.equal(S.coord(a.first.end),'A8');
});
test('wave and fragment waits absorb delays, portals contain no targetable time',()=>{
  const board={paths:[{steps:[[0,0],[1,0],['W',10],['D'],['S',5],['A',6,1],['F',16],[7,1]],goal:true}]};
  const r=T.travel(board,{unit:{},path:0,sec:1,since:0,fragment:2},{lifeCost:1,move:1});
  assert.equal(r.eta,19);
  assert.equal(r.waits.length,3);
  assert.equal(r.waits[1].hidden,true);
  near(r.visits.reduce((s,x)=>s+x.end-x.start,0),13);
  assert.deepEqual(r.visits.map(x=>x.pos),[[0,0],[1,0],[6,1],[7,1]]);
});
test('duel preview pens stay separate, two selected lotus seats are objectives even at life cost zero',()=>{
  const board=advise('轻舟共渡').board;
  assert.equal(inspect(board.title).routes.length,0);
  const lotus=board.units.findIndex(x=>x.name==='托生莲座');
  const chosen=inspect(board.title,{},{duel:[lotus,lotus]});
  assert.equal(chosen.targets.length,2);
  assert.deepEqual(chosen.targets.map(t=>t.enemy.lifeCost),[0,0]);
  assert.notDeepEqual(chosen.routes[0].start,chosen.routes[1].start);
  assert.ok(chosen.spaces.every(x=>x.pos[0]>=10));
  assert.equal(inspect(board.title,{},{duel:[-1,500]}).routes.length,0);
});
test('授法 phase zones exclude one another and conditional queues have their own origins',()=>{
  const main=inspect('授法'),duel=inspect('授法',{},{trigger:0}),transport=inspect('授法',{},{trigger:18});
  assert.equal(main.part,'main');
  assert.equal(duel.part,'final');
  assert.ok(duel.spaces.every(x=>x.pos[0]>=16));
  assert.ok(main.spaces.every(x=>x.pos[0]<14));
  assert.equal(transport.part,'main');
  assert.equal(duel.clock.waves[0].gate,0);
  assert.equal(duel.targets.length,1);
  assert.equal(S.coord(duel.targets[0].end),'G21');
  assert.ok(transport.routes.some(r=>r.enemy.name==='托生莲座'&&!r.threat));
});
test('full views conserve walking, holding and invisible time for every active route',()=>{
  let total=0;
  for(const b of Object.values(A)){
    const view=advise(b.title,{relics:b.karma?[S.KARMA]:[]});
    for(let trigger=-1;trigger<b.extra.length;trigger++){
      const v=T.assemble(view,{trigger});
      assert.ok(!v.spaces.some(p=>v.blocked.has(p.key)));
      assert.equal(T.groupByPath(v.routes).reduce((n,g)=>n+g.members.length,0),v.routes.length);
      for(const r of v.routes){
        total++;
        const elapsed=r.visits.reduce((s,x)=>s+x.end-x.start,0)+r.waits.reduce((s,x)=>x.hidden?s+x.end-x.start:s,0);
        near(elapsed,r.finish-r.enter);
        if(r.incomplete)assert.ok(!r.threat&&r.event.friendly);
        for(const v of r.visits)assert.deepEqual(T.cell(v.key),v.pos);
        if(r.threat){
          assert.ok(Number.isFinite(r.eta)&&r.eta>=r.spawn);
          assert.equal(b.grid[r.end[1]][r.end[0]],'G');
        }
      }
    }
  }
  assert.ok(total>3700);
});

test('relic movement distinguishes tags and walking from waiting, emergence and spawn times',()=>{
  const check=(names,royal,normal,aspd,life)=>{
    const raw=inspect('朝谒');
    const sc=inspect('朝谒',{relics:names});
    assert.deepEqual(sc.routes.map(r=>r.spawn),raw.routes.map(r=>r.spawn));
    const [king,touch]=sc.routes;
    assert.equal(king.enemy.sarkaz,true);
    assert.equal(touch.enemy.sarkaz,false);
    near(king.speed,.175*royal);
    near(king.waits[0].end,3);
    near(king.segments[0].end,3+1/king.speed);
    near(touch.speed,.5*normal);
    near(touch.enter,raw.routes[1].enter);
    near(king.enemy.interval,380/aspd);
    near(touch.enemy.interval,250/aspd);
    assert.ok(Math.abs(touch.enemy.health-raw.routes[1].enemy.health*life)<1);
    for(const item of sc.view.relics)assert.ok(!E.modLabel(item.m).includes('undefined'));
  };
  check(['光环'],.7,1,100,1);
  check(['“苦痛的快乐”'],.85,.85,100,.85);
  check(['光环','“苦痛的快乐”'],.7*.85,.85,100,.85);
  check(['光环','“苦痛的快乐”','滚动先祖'],.7*.85*1.3,.85*1.3,130,.85*1.3);
});
