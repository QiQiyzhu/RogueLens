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
const D=require('../docs/decision');
function secondFloor(up=false,stage={}){
  const config=D.bindTeam(M,window.RLProfiles,up);
  return setup('拆东补西',config.squad.join(' '),{...config,depth:2,hard:true},stage);
}
const reviewOpts={width:2,probes:2,fps:30};

const O=require('../docs/orders');
const {crew,scene}=secondFloor();
const {answer}=D.solve(scene,crew,{...reviewOpts,pins:D.bindOrder()},null);
const sheet=O.compile(scene,answer,{demo:true});
const report=(at=11,more={})=>({part:0,at,margin:.1,...more});
const base={name:'山',fee:11,job:'近卫',steady:true,hit:{accepted:true,items:[{name:'山'}]}};
const panel=(more={},card={})=>({meter:{life:3,total:27,defeated:1,paused:false,speed:1},
  dp:12,slots:3,cards:[{...base,...card}],...more});
const all=p=>p.steps.flatMap(s=>s.cues);
test('跟随试排 · 直接用最终落点、朝向、施放轮次和枷锁，按时刻排序',()=>{
  assert.equal(sheet.kind,'orders');
  assert.equal(sheet.counts.visible,27);
  assert.deepEqual(sheet.steps.map(s=>O.fmt(s.at)),
    ['1','12','20','29','41','54','63','78','83','115.7','149','177.07','220']);
  assert.equal(O.title(all(sheet)[1]),'下 山 · F4 ← 朝左 · 11 费');
  assert.deepEqual(all(sheet).filter(c=>c.name==='玛恩纳').map(c=>c.at),[41,78,149,220]);
  assert.deepEqual(sheet.hazards.map(h=>O.fmt(h.at)),['3.13','6.13','97.7','107.7']);
  assert.match(O.locate(sheet,90).hazard.text,/枷锁.*斑点 D5/);
  assert.equal(O.locate(sheet,78.6).item.at,78);
  assert.equal(O.locate(sheet,79).item.at,83);
  assert.equal(O.locate(sheet,220.9).item,undefined);
  assert.equal(O.locate(sheet,NaN),null);
  assert.equal(O.locate(sheet,240).item,null);
});
test('空解、决战、分支、缺费、冲突均不生成开局时钟',()=>{
  assert.equal(O.compile(scene,{team:[]}),null);
  for(const overrides of [{part:'final'},{part:'duel'},{clock:{branch:[]}}])
    assert.equal(O.compile({...scene,...overrides},answer),null);
  assert.equal(O.compile(scene,answer,{conflict:'格冲突'}),null);
  const w=structuredClone(answer);w.team[4].short=1;
  assert.equal(O.compile(scene,w),null);
});
test('确实扣除离场、沉默、没能转好的轮次，排除自动和接敌技力，合并同帧动作',()=>{
  const w=structuredClone(answer);
  const [,a,b,c,d]=w.team;
  a.stall=9;
  b.rounds=[];
  c.end=149;
  d.m.spec.manual=false;
  const q=O.compile(scene,w);
  assert.equal(q.steps.find(s=>s.at===29).cues.length,2);
  assert.deepEqual(all(q).filter(c=>c.type==='skill').map(c=>[c.name,c.at]),[['山',29],['玛恩纳',78]]);
  assert.match(O.read(q,report(29),panel({cards:[]})).note,/同一时刻/);
  c.m.spec.conditional=true;a.stall=Infinity;
  assert.deepEqual(all(O.compile(scene,w)).filter(c=>c.type==='skill'),[]);
  const z=O.compile({...scene,navigation:{pulse:{pos:[3,1],cost:10,at:10}}},answer);
  assert.equal(O.title(all(z)[1]),'引爆 B4 · 10 费');
});
test('对照 · 费用、手牌、职业、空位和冷却共同决定能否标计划格',()=>{
  const shot=O.read(sheet,report(),panel());
  assert.equal(shot.pick.card.name,'山');
  assert.equal(shot.pick.move.key,T.tileKey([3,5]));
  for(const [s,rp,v,ex,pattern] of [
    [sheet,report(),panel({dp:10}),null,/差 1 费/],
    [sheet,report(),panel({dp:null}),null,/未读清/],
    [sheet,report(),panel({slots:0}),null,/没有部署空位/],
    [sheet,report(),panel({slots:null}),null,/空位未读清/],
    [sheet,report(),panel({}, {fee:9}),null,/卡费/],
    [sheet,report(),panel({}, {cooldown:true}),null,/冷却/],
    [sheet,report(),panel({}, {job:'先锋'}),null,/职业/],
    [sheet,report(),panel({}, {steady:false}),null,/未可靠/],
    [sheet,report(),panel({cards:[base,base]}),null,/未可靠/],
    [sheet,report(),panel({ambiguous:true}),null,/不完整/],
    [sheet,report(),panel(),new Set([shot.pick.move.key]),/已排除/],
    [sheet,report(2),panel(),null,/6 秒内/],
    [sheet,report(19),panel(),null,/仍在部署栏/],
    [sheet,report(19),panel({cards:[]}),null,/技力/],
    [sheet,report(12,{margin:1.26}),panel(),null,/累计误差/],
    [sheet,report(12,{part:1}),panel(),null,/待清场/],
    [{...sheet,change:{spawn:11}},report(10.95),panel(),null,/待清场/],
    [{...sheet,risk:11},report(),panel(),null,/漏怪/],
    [sheet,null,panel(),null,/校时/]
  ]){
    const x=O.read(s,rp,v,ex||new Set());
    assert.match(x.note,pattern);assert.equal(x.pick,undefined);
  }
});
test('同关总数 28 不能套 27 的试排，四种额外目标各可构造，绝不据数字猜是哪种',()=>{
  const m={life:3,total:28,defeated:0},v=panel({meter:m});
  assert.equal(W.problem(scene,m),'');
  const stopped=O.read(sheet,report(),v);
  assert.ok(stopped.blocked);
  assert.match(stopped.note,/画面 28，试排 27.*圆仔、流泪小子、高普尼克、鸭爵/);
  assert.equal(stopped.pick,undefined);
  for(let i=1;i<=4;i++){
    const {scene:s}=secondFloor(false,{pins:{'1/0/d1':i}});
    const extra=s.routes.find(r=>r.event.group==='1/0/d1');
    assert.equal(extra.enemy.name,sheet.counts.options[i-1]);
    assert.equal(S.coord(extra.start),'A3');
    assert.equal(extra.spawn,168.3);
    const q=O.compile(s,answer);
    assert.equal(q.counts.visible,28);
    assert.equal(O.read(q,report(),v).pick.card.name,'山');
    assert.ok(O.read(q,report(),panel()).blocked);
  }
});

test('跟随试排提示第二轮实际充满时间，动作仍定在接敌时刻',()=>{
  const w=structuredClone(answer);
  const p=w.team.find(x=>x.u.name==='玛恩纳');
  const cast=p.rounds[1];
  cast.ready=cast.at-3;
  const cues=all(O.compile(scene,w)).filter(x=>x.type==='skill'&&x.name===p.u.name);
  assert.equal(cues[0].ready,undefined);
  assert.equal(cues[1].ready,cast.at-3);
  assert.equal(cues[1].at,cast.at);
  assert.equal(O.title(cues[1]),'玛恩纳 · E5 开 3 技能 · 第 2 次');
});
