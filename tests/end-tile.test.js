'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../tools/policy/sermon-check.cjs'),diagnostic=require('../tools/check_wall.cjs');
const C=require('../docs/combat'),P=require('../docs/planner'),W=require('../docs/pressure');
const T=require('../docs/transit'),L=require('../docs/lotus'),F=require('../docs/field');
const c=A.context({relics:['城墙之子','金酒之杯']},{...A.example,'桃金娘':[1,'']});
const unit=name=>c.crew.find(q=>q.name===name);

test('城墙之子 · 按八邻域判定，两个相邻蓝门不会重复叠加',()=>{
  assert.deepEqual(window.RLEffects['城墙之子'],[{endTile:true,hpPct:.5,block:2}]);
  assert.match(F.label(window.RLEffects['城墙之子'][0]),/仅蓝门周围八格.*生命\+50%.*阻挡\+2/);
  const u=unit('黍'),near=C.atTile(u,c.board,[7,5]);
  assert.deepEqual([u.v.hp,u.block,near.v.hp,near.block],[5120,3,6826,5]);
  assert.equal(C.atTile(near,c.board,[8,5]),u);
  const b={grid:['G.G','..G']};
  assert.equal(C.atTile(u,b,[1,1]).v.hp,near.v.hp);
  assert.equal(C.atTile(u,b,[1,0]).block,5);
  assert.equal(C.nearGoal(b,[0,0]),false);
  assert.equal(C.nearGoal({grid:['.I.O.']},[0,0]),false);
});

test('城墙之子 · 伏击客可挡，解放者和执旗手按开技状态切换，强攻手更新目标数',()=>{
  for(const [name,idle,on] of [['伊桑',2,2],['玛恩纳',0,5],['桃金娘',3,0],['煌',5,5],['维什戴尔',0,0]]){
    const u=unit(name),b=C.descriptor(u),s=C.placeSpec(b,c.board,u.op.high?[7,4]:[7,5]);
    assert.equal(s.idle.block,idle);
    assert.equal(s.active.block,on);
    if(name==='煌')assert.deepEqual([s.idle.targets,s.active.targets],[5,5]);
    assert.equal(s.u,u);
    assert.notEqual(s.placed,u);
    assert.equal(C.placeSpec(s,c.board,[8,5]),b);
  }
});

test('城墙之子 · 排阵和入场生存复算用同一格的面板，身份与费用不变',()=>{
  const key=T.tileKey([7,5]),pin={name:'黍',key,dir:0};
  const search=P.rank(c.base,c.crew,{dp:99,pins:[pin],slots:1,horizon:170});
  const {best}=W.improve(search,{fps:30,probes:2});
  const q=best.team[0];
  assert.equal(q.m.spec.u,unit(pin.name));
  assert.equal(q.initial,6826);assert.equal(q.cap,6826);assert.equal(q.form.block,5);
  const n=unit('煌'),s=L.describe(n);
  const a=L.tileOptions(c.base,s,{key,dir:2})[0];
  assert.equal(a.spec.placed.v.hp,5642);
  assert.equal(a.spec.u,n);
  assert.equal(a.spec.placed.v.dp,n.v.dp);
});

test('城墙之子 · 全地图坐标与每名干员各技能的近门和远端状态',()=>{
  assert.deepEqual(diagnostic.check(),{boards:78,cells:7485,rings:676,supported:255,overlap:27,
    operators:451,skills:1001,ground:495});
});
