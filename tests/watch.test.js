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
const C=require('../docs/combat.js');
const W=require('../docs/watch.js');
const db=window.FACTS;
const common='山 维什戴尔 逻各斯 伊内丝 玛恩纳 桃金娘 安赛尔 黍';
const setup=(name='坏邻居',names=common,conf={},stage={})=>{
  const state={d:18,roles:{},relics:[],squad:names.split(' '),...conf};
  const view=E.advise(db.stages.find(s=>s.name===name),null,state,db,[]);
  const crew=F.roster(M,window.RLProfiles,window.RLEffects,state,view);
  const scene=T.assemble(view,stage);
  return {view,crew,scene,specs:crew.map(C.descriptor)};
};

const meter=(opts={})=>({defeated:0,total:31,life:3,speed:1,paused:false,...opts});
const live=(at,changes={},span=0)=>({at,live:true,meter:meter(changes),span});
const anchor={seconds:9};
const advance=(g,t,ms,opts)=>W.follow(g,t,live(ms,opts));
const hand=(names=['山','伊内丝','维什戴尔'])=>({dp:38,slots:4,cards:names.map(name=>({
  fee:18,job:'近卫',hit:{accepted:true,items:[{name}]},steady:true
}))});

test('普通范围、紧急、单选与离散总数分开核对。同为 31 不能启动时钟',()=>{
  for(const i of [53,54,56])assert.equal(W.matches('53-54或56',i),true);
  for(const i of [0,55,57,'53',NaN])assert.equal(W.matches('53-54或56',i),false);
  assert.equal(W.matches('未知',5),null);
  assert.equal(W.matches('12~3',8),null);
  assert.equal(W.field(setup('坏邻居').scene),'21~22');
  assert.equal(W.field(setup('坏邻居',common,{hard:true}).scene),'20~21');
  const {scene}=setup('授法');
  assert.equal(W.follow(scene,null,live(10)).synced,false);
  assert.equal(W.follow(scene,null,live(10,{total:65}),anchor).synced,false);
  for(const n of [-1,NaN,'0',3600.5]){
    assert.equal(W.follow(scene,null,live(10),{seconds:n}).synced,false);
  }
});

test('计时按单调截帧时刻，计数跳变不改变速度，暂停不走秒，切换有上下界',()=>{
  const {scene}=setup('授法');
  let t=W.follow(scene,null,live(100),anchor);
  t=advance(scene,t,1100,{defeated:4});assert.equal(t.time,10);
  t=advance(scene,t,2100,{defeated:4,speed:2});assert.equal(t.time,11.5);
  assert.equal(t.margin,.5);
  t=advance(scene,t,3100,{defeated:4,speed:2});assert.equal(t.time,13.5);
  t=advance(scene,t,4100,{defeated:4,speed:2,paused:true});assert.equal(t.time,14.5);
  assert.equal(t.margin,1.5);
  for(let i=5;i<100;i++)t=advance(scene,t,i*1000+100,{defeated:4,paused:true,speed:null});
  assert.equal(t.time,14.5);
  assert.equal(t.margin,1.5);
  t=advance(scene,t,100100,{defeated:4,speed:2});
  assert.equal(t.margin,2.5);
  assert.equal(advance(scene,t,101100,{defeated:4,speed:1}).synced,false);
});

test('掉帧、回退、切换分支、计数满或失效后不按旧时间外推，单帧只预览',()=>{
  const {scene}=setup('授法');
  const t=W.follow(scene,null,live(500,{defeated:2}),anchor);
  const frozen=W.follow(scene,null,{meter:meter({speed:null})},anchor);
  assert.ok(frozen.synced&&!frozen.live);
  assert.ok(!W.follow(scene,frozen,live(700)).synced);
  for(const f of [live(500),live(499),live(4200),live(600,{speed:3,defeated:3}),
    live(700,{life:0,defeated:3}),live(950,{paused:null,defeated:3}),live(600,{defeated:3},900),
    live(900,{defeated:1}),live(1000,{defeated:31}),live(1100,{total:32}),{},null]){
    const stopped=W.follow(scene,t,f);
    assert.ok(!stopped.synced);
    assert.equal(W.forecast(scene,stopped),null);
    assert.ok(!W.follow(scene,stopped,live(1300,{defeated:3})).synced);
  }
  assert.ok(!W.follow(setup('授法',common,{},{trigger:0}).scene,t,live(750,{defeated:2})).synced);
});

test('朝谒没有清场信号时不报第二波，选定仁慈之触后才显示该段时间',()=>{
  const {scene}=setup('朝谒');
  const start=live(0,{total:65});
  const main=W.forecast(scene,W.follow(scene,null,start,{seconds:122}));
  assert.equal(main.next.length,0);
  assert.equal(main.door,null);
  assert.equal(main.change.enemy.name,'仁慈之触');
  const first=main.change;
  const next=W.forecast(scene,W.follow(scene,null,start,{seconds:1,id:first.event.key}));
  assert.ok(next.next.length>0);
  assert.equal(next.origin,first);
  assert.ok(next.door.eta>next.at);
  assert.ok(next.threats.every(r=>r.event.wave===1));
  assert.ok(next.next.every(r=>r!==first&&!r.event.optional));
  assert.equal(W.follow(scene,null,start,{seconds:1,id:'stale'}).synced,false);
});

test('授法显示主场刷出与无阻挡进门，阵雷仅在可靠开局附近预警。分支另计',()=>{
  const {scene}=setup('授法');
  const at=seconds=>W.forecast(scene,W.follow(scene,null,live(10),{seconds}));
  const r=at(9);
  assert.equal(r.next[0].enemy.name,'认真的“阿咬”');
  assert.equal(S.coord(r.next[0].start),'G12');
  assert.equal(S.coord(r.door.end),'F7');
  assert.equal((r.next[0].spawn-r.at).toFixed(1),'3.2');
  assert.equal((r.door.eta-r.at).toFixed(1),'14.1');
  assert.equal(W.storm(scene,at(22)),null);
  assert.equal(W.storm(scene,at(25)).lock,5);
  assert.equal(W.storm(scene,at(32)).strike,3);
  assert.equal(W.storm(scene,at(36)),null);
  assert.equal(W.storm(scene,at(62)).strike,3);
  const trigger=setup('授法',common,{},{trigger:0}).scene;
  const arrival=W.forecast(trigger,W.follow(trigger,null,live(0,{defeated:31}),{seconds:0}));
  assert.equal(arrival.next[0].spawn,3);
  assert.equal(W.storm(trigger,arrival),null);
  assert.equal(W.forecast(trigger,W.follow(scene,null,live(0),anchor)),null);
});

test('补位只从可靠手牌选，考虑冷却、费用与空位，按次排除占用格',()=>{
  const {scene,crew}=setup('授法');
  const t=W.forecast(scene,W.follow(scene,null,live(0),anchor));
  const card=hand(['山']);
  const move=(panel,only='',ignore)=>W.suggest(scene,t,panel,crew,only,ignore);
  for(const p of [{dp:null},{dp:17},{slots:0},{slots:null},{cards:[]},hand(['山','山']),hand(['不在队伍'])]){
    assert.equal(move({...card,...p}).pick,null);
  }
  for(const patch of [{cooldown:true},{steady:false},{fee:null},{hit:null}]){
    assert.equal(move({...card,cards:[{...card.cards[0],...patch}]}).pick,null);
  }
  const a=move(card).pick;
  assert.equal(a.card.name,'山');assert.equal(a.card.fee,18);assert.ok(!a.card.manual);
  assert.ok(a.move.first<t.door.eta);
  assert.ok(scene.spaces.some(v=>v.key===a.move.key));
  assert.notEqual(move(card,'',new Set([a.move.key])).pick?.move.key,a.move.key);
  assert.equal(move(card,'',new Set(scene.spaces.map(v=>v.key))).pick,null);
  assert.equal(move(hand([]),'山').pick.card.manual,true);
  assert.equal(move({...card,cards:[{...card.cards[0],cooldown:true}]},'山').pick,null);
  const late=W.forecast(scene,W.follow(scene,null,live(100),{seconds:23}));
  assert.match(W.suggest(scene,late,card,crew).note,/过近/);
});

test('普通、紧急与所有独立触发分支均可构造。锚点不得来自另一个阶段或随机组',()=>{
  let stages=0,extra=0,starts=0;
  for(const st of db.stages)for(const hard of st.hasEmergency?[false,true]:[false]){
    const {scene,view}=setup(st.name,common,{hard});
    stages++;
    assert.ok(scene);
    for(const trigger of [-1,...scene.board.extra.keys()]){
      const g=trigger<0?scene:T.assemble(view,{trigger});
      assert.ok(T.branchName(g.board,trigger));
      if(trigger>=0)extra++;
      for(const r of W.anchors(g))assert.ok(!r.event.friendly&&!r.event.pen&&!r.event.optional);
      if(g.part==='duel')continue;
      const total=parseInt(W.field(g),10);
      assert.equal(W.matches(W.field(g),total),true,st.name);
      const first=W.anchors(g)[0];
      if(!first)continue;
      const t=W.follow(g,null,live(0,{total}),{seconds:0,id:first.event.key});
      const f=W.forecast(g,t);
      assert.equal(f.origin,first);
      assert.ok(f.next.includes(first));
      assert.ok(f.threats.every(r=>r.eta!=null&&r.threat));
      starts++;
    }
  }
  assert.equal(stages,123);
  assert.ok(extra>=154&&starts>100);
});

test('四个缺紧急总数的地图，逐项展开所有随机选择复核去重后的目标数',()=>{
  for(const [name,ref,expected] of [['劫虚济实','7',1],['战场侧面','18',1],['继承','12~15',24],['玩具的报复','75~81',64]]){
    const {view,scene}=setup(name,common,{hard:true});
    const {board,clock}=view;
    const configs=clock.groups.reduce((list,g)=>list.flatMap(pins=>
      g.options.map(o=>({...pins,[g.key]:o.i}))),[{}]);
    const counts=configs.map(pins=>S.follow(board,{hard:true,pins}).events
      .filter(e=>!e.friendly&&!e.pen&&!e.unit.hiddenCount).length);
    assert.equal(configs.length,expected);
    assert.deepEqual(W.support(clock),[...new Set(counts)].sort((a,b)=>a-b));
    assert.deepEqual(W.reference(scene),{text:ref,inferred:true});
  }
  assert.deepEqual(W.support(setup('争议频发').scene.clock),[42,43]);
  assert.deepEqual(W.support(setup('幽灵城').scene.clock),[40,41]);
  assert.equal(W.reference(setup('寄人城池下',common,{hard:true}).scene).inferred,false);
});
