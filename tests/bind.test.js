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


const P=require('../docs/planner'),V=require('../docs/pressure');
const L=require('../docs/shackle');
const approx=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<=eps,a+' vs '+b);
function teamFor(names,extra,cfg){
  const details=Object.fromEntries(names.split(' ').map(name=>[name,{phase:2,level:90,trust:100,potential:1,
    skill:['伊内丝','山'].includes(name)?2:3,rank:10,known:true}]));
  return setup('拆东补西',names,{details,...extra},cfg);
}
// Set attack and output to zero to isolate the timing of the channel.
// Tests that depend on real ATK or aim at a kill explicitly override them.

const hardMode={hard:true};
const tile=(label)=>[+label.slice(1)-1,label.charCodeAt(0)-65];
function replay(plan,opts={}){
  const {scene,crew}=teamFor(plan.map(p=>p[0]).join(' '),{...hardMode,...opts.extra},{empAt:opts.blast});
  const lines=plan.map(([name,pos,at,dir=0,cast])=>({name,key:T.tileKey(tile(pos)),at,dir,cast}));
  const r=P.rank(scene,crew,{width:1,dp:opts.dp??99,slots:lines.length,horizon:opts.until??50,rate:opts.rate,spread:opts.spread,pins:lines});
  if(r.conflict)throw Error(r.conflict);
  const request={...r.request,rows:r.request.rows.filter(q=>opts.all||L.isMage(q))};
  const trial=r.best;
  if(opts.alter)opts.alter(trial,request,scene);
  return V.measure(trial,request,{output:0,fps:30,attack:0,...opts});
}

test('N18 紧急 · 血量逐跳结算，比较首跳立即与延后一秒，不消耗第二次枷锁',()=>{
  const plan=[['砾','B2',5]];
  for(const bindFirst of [0,1]){
    const w=replay(plan,{attack:1,bindFirst});
    assert.equal(w.binds.length,1);
    const [b]=w.binds,[p]=w.team;
    assert.equal(b.reason,'target');
    assert.equal(b.order,1);
    assert.equal(b.ticks,6);
    approx(b.hit,343.7);
    approx(b.damage,p.initial);
    approx(b.start,5+1/3);
    approx(b.end-b.start,5+bindFirst);
    assert.equal(p.attacks,0);
    assert.equal(p.fallsTo,'萨卡兹术师 · 枷锁');
    assert.equal(p.locked,false);
  }
});
test('B3 等待时触发只用掉等候时间，行走中施法会暂停路程',()=>{
  for(const fps of [10,30]){
    const waiting=replay([['黍','B5',7]],{fps});
    const moving=replay([['黍','B5',0]],{fps});
    for(const w of [waiting,moving]){
      const [b]=w.binds;
      assert.equal(b.reason,'timeout');
      approx(b.end-b.start,20);
      assert.equal(b.ticks,20);
    }
    approx(waiting.list[0].lag,0);
    approx(moving.list[0].lag,20);
    assert.equal(waiting.team[0].locked,false);
  }
});
test('施法跨过等待结束只补剩余路程时间。半径 3 按移动中心判断',()=>{
  const w=replay([['黍','B5',60]],{until:85});
  const [f]=w.list,[b]=w.binds;
  assert.ok(b.start<f.r.waits[0].end);
  approx(f.lag,b.end-f.r.waits[0].end,1/30+.001);
  const mid=L.centre(f.r,4.3);
  approx(mid[0],2);
  assert.ok(mid[1]>0&&mid[1]<1);
  assert.equal(L.centre(f.r,0),null);
  assert.equal(L.centre(f.r,f.r.eta),null);
  assert.equal(L.centre({waits:[{hidden:true,start:0,end:2,pos:[1,1]}],segments:[]},1),null);
});
test('施法中被 B4 打断立即解除，开路不重新施法。命中前还没选人则在醒后首次触发',()=>{
  const w=replay([['黍','B2',18]],{blast:20,attack:1});
  assert.equal(w.binds.length,1);
  const [b]=w.binds;
  assert.equal(b.reason,'stun');
  approx(b.end,20.75,1/30);
  assert.equal(b.ticks,3);
  assert.equal(w.team[0].locked,false);
  const later=replay([['黍','B2',23]],{blast:20});
  assert.equal(later.binds.length,1);
  approx(later.binds[0].start,27.75,1/30);
});
test('攻击者倒下，当帧解除。高伤害仅用于提前结束施法的机制测试',()=>{
  const w=replay([['砾','B2',7],['逻各斯','C3',9,3]],{output:100});
  const [b]=w.binds;
  assert.equal(b.reason,'defeat');
  approx(b.end,w.list[0].death);
  assert.equal(b.ticks,3);
  assert.equal(w.team[0].locked,false);
});
test('隐匿阻挡者单独不触发。圈内另有可选目标时仍优先锁阻挡者',()=>{
  // Move the skill window earlier to isolate visibility independently of SP.
  const plan=[['伊内丝','B3',0,1,5]];
  const alter=t=>{const m=t.moves[0];m.off=m.off-m.cast+2;m.cast=2;};
  const alone=replay(plan,{alter});
  assert.ok(alone.binds[0].start>=14);
  const withOther=replay([...plan,['黍','B5',8]],{alter});
  const [b]=withOther.binds;
  assert.ok(b.start>8&&b.start<14);
  assert.equal(b.slot,0);
  assert.equal(b.trigger,1);
  assert.ok(b.block&&b.hidden);
  assert.equal(b.reason,'timeout');
});
test('精二玛恩纳嘲讽高于后部署，同级取最近。已被锁的人不触发第二位术师',()=>{
  const high=replay([['玛恩纳','B2',0],['山','B5',1]]);
  assert.equal(high.binds[0].slot,0);
  assert.equal(high.binds[0].taunt,1);
  const equal=replay([['黍','B2',0],['山','B5',1]]);
  assert.equal(equal.binds[0].slot,1);
  const w=replay([['黍','B2',80]],{until:150});
  assert.equal(w.binds.length,2);
  const [a,b]=w.binds;
  assert.ok(w.list[1].r.enter<a.end&&b.start>=a.end);
  assert.equal(b.order,2);
  const pair=structuredClone(w);
  assert.equal(pair.list[0].channel,pair.binds[0]);
});
test('先锋尚未开技就被锁，后续回费推迟。未用掉的候选钱包可以原样重放',()=>{
  const flags=at=>[['桃金娘','B2',0],['山','E5',at]];
  const options={dp:10,rate:0};
  for(const spread of [true,false]){
    const opts={...options,spread};
    const base=replay(flags(18),{...opts,bind:false});
    const stunned=replay(flags(18),opts);
    const ready=replay(flags(40),opts);
    assert.equal(base.team[1].short,undefined);
    assert.ok(stunned.team[1].short>0);
    assert.equal(ready.team[1].short,undefined);
    const [p]=stunned.team;
    approx(p.stall+p.m.cast,stunned.binds[0].end);
    assert.equal(p.m.cast,base.team[0].m.cast);
    assert.deepEqual(p.m.wallet.credits,base.team[0].m.wallet.credits);
  }
});
test('被锁干员不攻击、不治疗、不阻挡。短窗口以进行中收尾，不补未来的跳数',()=>{
  const w=replay([['安赛尔','C3',6],['黍','B2',7]],{until:20,attack:.1});
  assert.equal(w.binds[0].end,null);
  assert.equal(w.binds[0].ticks,14);
  assert.equal(w.team[0].healed,0);
  assert.equal(w.team[0].locked,true);
  assert.ok(w.team[0].taken>0);
  const p=replay([['山','B3',8]],{until:20});
  assert.ok(p.binds[0].block);
  assert.equal(p.team[0].held,0);
  assert.equal(p.team[0].attacks,0);
  assert.equal(p.list[0].holder,null);
});

test('多轮开技 · 技能结束才开始回技，延异视阈不早于实际充满和重新接敌',()=>{
  const plan=[['逻各斯','C3',0,3,30]];
  const opts={until:240,cycles:true,all:true,bind:false};
  const run=alter=>replay(plan,{...opts,alter}).team[0].rounds;
  const basic=run();
  assert.deepEqual(basic.map(a=>[a.at,a.end]),[[30,60],[105,135],[180,210]]);
  const pulses=run(t=>{t.moves[0].spec.u.skill.everySP=2;});
  approx(pulses[1].ready,90);
  assert.ok(pulses[1].at>pulses[1].ready);
  const lock=run(t=>{t.moves[0].bursts=[95];});
  approx(lock[1].ready,135);
  assert.equal(replay(plan,{...opts,cycles:false}).team[0].rounds,undefined);
});
test('多轮开技 · 余弹不作废，必须打完 6 发才能自然回技，再次开技仍有 6 发',()=>{
  const plan=[['维什戴尔','E6',0,3,23]];
  const run=all=>replay(plan,{until:240,cycles:true,bind:false,all}).team[0];
  const idle=run(false),busy=run(true);
  assert.equal(idle.rounds.length,1);
  assert.ok(idle.rounds[0].end>170);
  assert.equal(idle.rounds[0].shots,6);
  assert.equal(busy.rounds.length,3);
  for(const [i,r] of busy.rounds.entries()){
    assert.equal(r.shots,6);
    assert.equal(r.reason,'ammo');
    assert.ok(r.end-r.at>=25);
    if(i)approx(r.ready-busy.rounds[i-1].end,busy.u.skill.sp);
  }
});
test('多轮开技 · 不重复预支旗手费用或重开永久姿态，被锁后按真正开技时刻回算',()=>{
  const plan=[['伊内丝','B5',0,2,9]];
  const w=replay(plan,{all:true,cycles:true,until:150});
  const [a,b]=w.team[0].rounds;
  assert.ok(a.at>=w.binds[0].end);
  approx(a.end-a.at,12);
  assert.ok(b.at>=a.end+20-1e-6);
  const no=replay([['山','E5',1],['桃金娘','F5',12]],{cycles:true,until:150});
  assert.ok(no.team.every(p=>!p.rounds));
});

const D=require('../docs/decision');
function secondFloor(up=false,stage={}){
  const config=D.bindTeam(M,window.RLProfiles,up);
  return setup('拆东补西',config.squad.join(' '),{...config,depth:2,hard:true},stage);
}
const reviewOpts={width:2,probes:2,fps:30};
test('拆东补西 · 按时开技与延后到 85.5 秒对照，保留六组最差条件和第一只漏怪',()=>{
  const {crew,scene}=secondFloor();
  const pins=D.bindOrder();
  const {answer,review}=D.solve(scene,crew,{...reviewOpts,pins},null);
  assert.deepEqual(answer.team[3].rounds.map(p=>p.at),[78,149,220]);
  assert.deepEqual(review.tests.map(p=>[p.leaks,p.left,p.removed,p.short]),
    Array(6).fill([0,0,2,0]));
  assert.deepEqual(review.times.map(p=>p.leaks),Array(9).fill(0));
  const late=D.bindOrder();late[3].cast=85.5;
  const q=D.solve(scene,crew,{...reviewOpts,pins:late},null).review;
  assert.deepEqual(q.tests.map(p=>p.leaks),[0,0,0,0,0,5]);
  const hot=q.tests.at(-1);
  assert.equal(hot.sample.name,'猎狗pro');
  assert.equal(S.coord(hot.sample.end),'D7');
  approx(hot.sample.arrival,4015/30);
  assert.ok(hot.lost.some(p=>p.name==='山'&&p.by==='萨卡兹迷宫劝导者'));
  assert.deepEqual(q.times.map(p=>p.leaks),[0,0,0,0,5,5,5,5,5]);
  assert.equal(review.times.find(p=>p.current).at,78);
  assert.deepEqual(pins,D.bindOrder());
});
test('拆东补西 · 未指定站位时须按本局重算候选，手动固定不能被替换',()=>{
  const {crew,scene}=secondFloor();
  const out=D.solve(scene,crew,reviewOpts,null);
  assert.ok(out.review.before.leaks>out.review.tests[0].leaks);
  assert.ok(out.review.tests.every(p=>p.handled===27&&!p.short));
  assert.equal(out.review.times.filter(p=>p.complete).length,9);
  assert.equal(out.answer.team[3].m.planned,78);
  const pins=D.bindOrder().slice(0,1);
  pins[0].key=T.tileKey(tile('F4'));
  const fixed=D.solve(scene,crew,{...reviewOpts,pins},null);
  assert.equal(fixed.answer.team[0].m.key,pins[0].key);
  assert.equal(fixed.review.before,undefined);
});
test('拆东补西 · 山精二 60 后九组通过，初费不足会推迟落地，F5 改路要重算',()=>{
  const {crew,scene}=secondFloor(true);
  const run=(o,conf)=>D.solve(o.scene,o.crew,{...reviewOpts,pins:D.bindOrder(),...conf},null);
  const up=run({crew,scene});
  assert.equal(up.review.times.filter(p=>p.complete).length,9);
  assert.ok(up.review.tests.every(p=>p.handled===27&&p.removed===2));
  const low=run(secondFloor(),{dp:5});
  assert.equal(low.answer.team[0].m.at,5);
  assert.equal(low.review.tests[2].leaks,1);
  const wall=run(secondFloor(false,{pins:{'0/0/t1':1,'0/0/t2':5}}));
  assert.equal(wall.review.times.find(p=>p.at===77.5).leaks,0);
  approx(wall.answer.team[2].rounds[1].at,3473/30);
});
test('继承 · 只有主序列的实际术师参与预警。排除无关支线和无术师分支',()=>{
  const {scene}=setup('继承','山');
  assert.equal(L.casters(scene).length,3);
  assert.equal(L.casters({...scene,clock:{...scene.clock,branch:true}}).length,0);
  assert.equal(L.enabled({...scene,routes:scene.routes.filter(r=>!L.isMage(r))}),false);
  assert.equal(L.enabled(setup('坏邻居','山').scene),false);
});

test('阻挡顺序 · 后到的猎狗不能挤走已被阻挡的刀兵，也不能重置它的攻击时间',()=>{
  const {crew,scene}=secondFloor();
  const pins=D.bindOrder();
  for(const [i,frame] of [117,439,906,1242,1934].entries())pins[i].at=frame/30;
  const r=P.rank(scene,crew,{...reviewOpts,horizon:240,pins});
  const req=D.alternatives(scene,240,D.STRESS[0]);
  const params={...D.STRESS[0],taps:{'山':[37/30]},cycles:true,fps:30};
  const at=V.measure(r.best,{...req,until:25},params);
  const held=at.list.filter(f=>f.holder?.u.name==='山');
  assert.deepEqual(held.map(f=>f.r.event.key),['0-1-2-0','0-1-2-1']);
  approx(held[1].heldSince,721/30);
  const dog=at.list.find(f=>f.r.event.key==='0-1-3-0');
  assert.equal(dog.holder,null);
  assert.equal(dog.pos.key,held[0].pos.key);
  const next=V.measure(r.best,{...req,until:26},params);
  const second=next.list.find(f=>f.r.event.key==='0-1-2-1');
  approx(second.heldSince,721/30);
  approx(next.list.find(f=>f.r.event.key==='0-1-3-0').heldSince,25.4);
  for(const talentSeed of [null,1416527655^0x5f3759df]){
    const w=V.measure(r.best,req,{...params,talentSeed});
    approx(w.team[1].end,895/30);
  }
});

function strikeFixture(hp,ally=false,until=40){
  const m=['玛恩纳','E5',ally?1:0,2,40];
  const plan=ally?[['砾','D5',0],m]:[m];
  return replay(plan,{until,cycles:true,output:1,extra:{details:{
    '玛恩纳':{phase:2,level:60,trust:0,potential:1,rank:7,skill:3,known:true}
  }},alter(t,req){
    const row=req.rows[0];
    const pos=tile('D5'),key=T.tileKey(pos);
    if(ally)t.moves[0].spec.idle.atk=1;
    req.rows=hp.map((health,i)=>({...row,enter:40,eta:120,air:false,phys:1,truth:1,
      enemy:{name:'target',health,unblockable:true,armor:0},
      event:{unit:{id:'target',damage:'none'},key:'dummy-'+i},
      visits:[{start:40,end:120,pos,key}],waits:[],segments:[],zone:null}));
  }});
}
test('玛恩纳 · 同一刀都按完整蓄力和游侠倍率，击倒后才按基础攻击的 10% 逐个扣除',()=>{
  const w=strikeFixture([1,1,100000]);
  const k=w.team[0];
  const atk=337*5;
  assert.equal(k.attacks,1);
  assert.equal(k.kills,2);
  approx(k.extra,atk*.11);
  approx(100000-w.list[2].life,atk*(1.15*1.5+.11));
  const next=strikeFixture([1,1,100000],false,40.1);
  approx(next.team[0].form.atk,337*4.8);
  const one=strikeFixture([100000]);
  approx(100000-one.list[0].life,atk*(1.1*1.5+.11));
});
test('玛恩纳 · 砾的攻击引发真伤击倒，不会消耗自己的蓄力',()=>{
  const w=strikeFixture([50],true);
  const k=w.team[1];
  assert.equal(w.list[0].firstHitBy,'砾');
  assert.equal(w.list[0].death,40);
  assert.equal(k.attacks,0);
  assert.equal(k.talentKills,1);
  assert.equal(k.reduced,0);
  approx(k.extra,49);
});
test('安赛尔扩大治疗范围，分轮反应时间不提前兑现，试算不污染下一轮',()=>{
  const {crew,scene}=secondFloor(true);
  const m=C.descriptor(crew.find(p=>p.name==='安赛尔'));
  approx(m.active.atk,362*1.4);
  assert.equal(m.idle.range.length,12);
  assert.equal(m.active.range.length,18);
  const pins=D.bindOrder();
  const r=P.rank(scene,crew,{horizon:240,pins});
  const params={fps:30,cycles:true};
  const timed=V.measure(r.best,r.request,{...params,taps:{'山':[1],'玛恩纳':[.5,1,.5]}});
  approx(timed.team[1].stall,1);
  const cycles=timed.team[3].rounds;
  approx(cycles[0].at,78.5);
  assert.ok(cycles[1].at>=cycles[1].ready+1-1e-6);
  const seeded=V.measure(r.best,r.request,{...params,talentSeed:114});
  assert.ok(seeded.team[1].crits>0&&seeded.team[1].evades>0);
  assert.doesNotThrow(()=>structuredClone(seeded));
  const clean=V.measure(r.best,r.request,params);
  assert.equal(clean.team[1].crits,undefined);
  assert.equal(clean.team[1].stall,undefined);
  approx(clean.team[1].defense,33.7);
  assert.deepEqual(clean.team[3].rounds.map(p=>p.at),[78,149,220]);
});

test('衣卡兹按首次结束加三帧返技，充满仍要等目标。下一轮正常回技',()=>{
  const opts={all:true,cycles:true,bind:false,until:240,extra:{relics:['衣卡兹']}};
  const play=(alter=()=>{})=>replay([['逻各斯','C3',0,3,30]],{...opts,alter});
  const p=play().team[0],[a,b,c]=p.rounds;
  approx(a.at,30);approx(a.end,60);approx(a.refundAt,60.1);approx(a.refund,30);
  approx(b.ready,75);approx(b.at,82+22/30);approx(c.ready-b.end,45);
  assert.equal(b.refundAt,undefined);
  // Keep the same deployment position and change only the decay trigger.
  for(const [frames,gain,ready] of [[-3,0,119.9],[0,0,120],[3,0,120.1],[4,30,105]]){
    const [one,two]=play(t=>{t.moves[0].bursts=[60+frames/30]}).team[0].rounds;
    approx(one.refund,gain);approx(two.ready,ready);
  }
  for(const frame of [2,3,4]){
    const blocked=replay([['逻各斯','C3',0,3,30]],{...opts,until:75+frame/30,
      alter:t=>{t.moves[0].bursts=[60+frame/30]}}).team[0];
    approx(blocked.cycle.sp,frame===4?15+4/30:0);
  }
  const fast=replay([['伊内丝','B5',0,2,9]],opts).team[0];
  approx(fast.rounds[0].refund,19.9);
  approx(fast.rounds[1].ready,21.1);
  approx(fast.rounds[2].ready-fast.rounds[1].end,20);
  const pulses=replay([['逻各斯','C3',0,3,30]],{...opts,extra:{
    relics:['国王的延伸','衣卡兹'],field:{life:{current:1}},confusion:true}}).team[0];
  approx(pulses.rounds[1].ready,72);
  approx(pulses.rounds[2].ready,137);
});
test('绿叶菜罐头与叙拉古人的愤怒只加开技后首秒，持续时间和后续轮次不变',()=>{
  const run=relics=>replay([['逻各斯','C3',0,3,30]],
    {all:true,cycles:true,bind:false,until:240,extra:{relics},output:.1}).team[0];
  const a=run([]),b=run(['绿叶菜罐头']),c=run(['叙拉古人的愤怒']),d=run(['绿叶菜罐头','叙拉古人的愤怒']);
  assert.equal(a.u.v.atk,d.u.v.atk);
  assert.equal(d.u.field.startAtkPct,1.6);
  for(const dt of [-1/30,1,1.2])approx(C.castBonus(d.u,dt+60,60),0);
  for(const dt of [0,29/30])approx(C.castBonus(d.u,dt+60,60),d.u.v.atk*1.6);
  for(const [i,base] of a.rounds.entries()){
    const boosted=d.rounds[i];
    assert.equal(boosted.burstShots,1);
    approx(boosted.at,base.at);approx(boosted.end,base.end);
    assert.ok(boosted.damage>base.damage);
    approx(boosted.damage-base.damage,b.rounds[i].damage+c.rounds[i].damage-2*base.damage);
  }
});
