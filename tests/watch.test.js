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

function resupply(ticks=85,speed=1){
  const {scene,crew}=setup('授法','伊内丝 山 逻各斯 黍',{depth:6,ore:40,tech:true,relics:['金酒之杯','《大静谧》']});
  const t=W.forecast(scene,W.follow(scene,null,live(0),anchor));
  const panel={...hand(['伊内丝']),meter:meter({speed})};
  Object.assign(panel.cards[0],{job:'先锋',cooldown:true,coolTicks:ticks});
  const reserve=(match='',taken=new Set())=>W.reserve(scene,t,panel,crew,0,match,taken);
  return {scene,crew,t,panel,reserve,card:panel.cards[0]};
}
test('冷却补位 · 看得见但未能部署的卡不能成为当前推荐',()=>{
  const {scene,t,panel,crew,reserve}=resupply();
  assert.equal(W.suggest(scene,t,panel,crew).pick,null);
  assert.equal(W.suggest(scene,t,panel,crew,'伊内丝').pick,null);
  assert.equal(W.clocks(panel,crew)[0].name,'伊内丝');
  const q=reserve().pick;
  assert.equal(q.move.at,18);
  assert.equal(q.card.name,'伊内丝');
  assert.equal(q.card.manual,false);
  assert.equal(S.coord(q.move.pos),'F8');
  assert.ok(q.holds&&q.blockAt>q.move.first&&q.blockAt<t.door.eta);
  assert.equal(q.slack,2);
  assert.equal(q.latest,20);
  assert.notEqual(reserve('',new Set([q.move.key])).pick?.move.key,q.move.key);
  assert.equal(reserve('',new Set(scene.spaces.map(x=>x.key))).why,'geometry');
});
test('冷却补位 · 用规划器重算同格的最后一次阻挡，慢一档会错过',()=>{
  const {scene,t,reserve}=resupply();
  const {move,slack}=reserve().pick;
  const P=require('../docs/planner');
  function trial(after){
    const wallet={at:move.at+after,credits:[]},prev={moves:[],rem:[1],held:new Set(),leftCost:0};
    return P.mark(move,wallet,prev,{until:t.door.eta+5,rides:scene.rides},null);
  }
  for(let j=0;j<=slack*10;j++)assert.deepEqual(trial(j/10).chokes,[0]);
  assert.deepEqual(trial(slack+.1).chokes,[]);
  const delayed=resupply(110).reserve().pick;
  assert.ok(delayed&&!delayed.holds);
  assert.equal(delayed.blockAt,null);
  assert.equal(S.coord(delayed.move.pos),'F9');
  assert.equal(resupply(251).reserve().why,'late');
});
test('冷却补位 · 倍速、时间误差、费用和位置都能阻止部署',()=>{
  const {panel,t,reserve,card}=resupply();
  panel.slots=0;assert.equal(reserve().why,'slots');
  panel.slots=1;panel.dp=16;
  assert.match(reserve().note,/差 2 费/);
  panel.dp=18;
  card.fee=null;
  assert.equal(reserve().why,'numbers');
  card.fee=18;card.coolTicks=130;
  assert.ok(reserve().pick);
  panel.meter.speed=2;
  assert.equal(reserve().why,'late');
  panel.meter.speed=1;t.margin=.5;
  assert.equal(reserve().why,'late');
  t.door=null;assert.equal(reserve().why,'route');
});
test('冷却补位 · 设备、读数矛盾、重复身份、职业冲突和移位逐一排除',()=>{
  const {scene,crew,panel,card,reserve,t}=resupply();
  for(const v of [null,1.1,-1,1000,NaN]){
    card.coolTicks=v;
    assert.equal(reserve().why,'time');
  }
  card.coolTicks=85;
  card.steady=false;assert.equal(reserve().why,'operator');
  assert.equal(reserve('山').why,'operator');
  assert.equal(reserve('伊内丝').pick.card.manual,true);
  card.steady=true;
  panel.cards.push({...card});
  assert.equal(reserve().why,'operator');
  panel.cards.pop();
  card.job='医疗';assert.equal(reserve().why,'crew');
  card.job='装置或召唤物';assert.equal(reserve().why,'device');
  card.cooldown=false;assert.equal(reserve().why,'missing');
  assert.equal(W.reserve(scene,t,panel,crew,3).why,'missing');
});
test('冷却补位 · 解除遮罩后须再次确认，前帧姓名与价格不能直接带入',()=>{
  const H=require('../docs/hud');
  const {panel}=resupply();
  const next={...panel,cards:panel.cards.map(c=>({...c,cooldown:false,coolTicks:null}))};
  const proposal=previous=>H.proposed(H.verify(next,previous),{crew:['伊内丝']})[0];
  assert.equal(proposal(panel).choice,'');
  assert.equal(proposal(next).choice,'伊内丝');
});

test('冷却补位 · 提醒只可跟随同一张卡，计时与暂停或倍速相矛盾就解除选择',()=>{
  const {panel,crew}=resupply();
  const a=W.clocks(panel,crew)[0];
  const next=(ticks,speed=1,prior=1,changes={},gap=1000)=>{
    const one=s=>live(0,{speed:s||1,paused:!s});
    return W.consistent(a,{...a,ticks,...changes},one(prior),{...one(speed),at:gap});
  };
  assert.ok(next(75));
  assert.ok(next(65,2,2));
  assert.ok(next(68,2,1));
  assert.ok(next(85,0,0));
  assert.ok(next(77,0,2));
  assert.equal(next(85),false);
  assert.equal(next(65),false);
  assert.equal(next(82,0,0),false);
  assert.equal(next(86,0,0),false);
  assert.equal(next(65,2,2,{index:1}),false);
  assert.equal(next(75,1,1,{fee:a.fee+1}),false);
  assert.equal(next(45,1,1,{},4000),false);
  assert.equal(next(null),false);
  assert.equal(W.consistent(a,a,live(0),{...live(1000),live:false}),false);
});

test('从抓帧推到显示 · 二倍速下识别 0.6 秒，路线前进 1.2 秒，冷却同步缩短一次',()=>{
  const {scene,panel,crew,card}=resupply(85,2);
  const clock=W.follow(scene,null,live(0,{speed:2}),anchor);
  const t=W.forecast(scene,clock,600);
  assert.equal(t.at,10.2);
  assert.equal(t.elapsed,1.2);
  const first=W.reserve(scene,W.forecast(scene,clock),panel,crew,0);
  const second=W.reserve(scene,t,panel,crew,0);
  assert.ok(Math.abs(second.pick.wait-7.4)<.00001);
  assert.equal(first.pick.move.at,second.pick.move.at);
  assert.equal(first.pick.latest,second.pick.latest);
  assert.equal(card.coolTicks,85);
  const next=W.follow(scene,clock,live(1000,{speed:2}));
  assert.equal(next.time,11);
  assert.equal(W.forecast(scene,next,300).at,11.6);
  card.coolTicks=11;
  assert.equal(W.reserve(scene,t,panel,crew,0).why,'refresh');
  assert.equal(W.suggest(scene,t,panel,crew).pick,null);
});

test('从抓帧推到显示 · 暂停和定格按原时刻，超时不沿用',()=>{
  const {scene}=resupply();
  const frozen=W.follow(scene,null,live(200,{paused:true}),anchor);
  const still=W.follow(scene,null,{meter:meter()},anchor);
  assert.equal(W.forecast(scene,frozen,1800).at,9);
  assert.equal(W.forecast(scene,still,8000).at,9);
  for(const bad of [3001,-.1,NaN,Infinity])assert.equal(W.forecast(scene,frozen,bad),null);
});
