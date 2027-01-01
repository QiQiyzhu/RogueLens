'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
for(const f of ['facts','profiles','unit-effects'])require('../docs/'+f);
const E=require('../docs/engine'),M=require('../docs/operators'),T=require('../docs/transit');
const F=require('../docs/field'),L=require('../docs/lotus'),Decision=require('../docs/decision');
const book=window.FACTS;
const mods={'蕾缪安':'DEA-Y/3','维什戴尔':'BOM-X/3','提丰':'SIE-X/3','逻各斯':'CCR-D/3','玛恩纳':'LIB-X/3'};
const names='蕾缪安 维什戴尔 提丰 逻各斯 玛恩纳 伊内丝 桃金娘 芬 能天使 假日威龙陈'.split(' ');
function fixture(relics=[],extra={},duel=[9,9]){
  const details=Object.fromEntries(names.map(name=>[name,{phase:2,trust:100,potential:6,rank:10,
    skill:['提丰','伊内丝'].includes(name)?2:3,known:true,module:mods[name],...extra[name]}]));
  const state={d:18,depth:5,relics,details,roles:{},squad:names,ore:0};
  const view=E.advise(book.stages.find(s=>s.name==='轻舟共渡'),null,state,book,[]);
  const scene=T.assemble(view,{duel});
  const crew=F.roster(M,window.RLProfiles,window.RLEffects,state,view);
  return {scene,crew,run:(pins,opts)=>L.run(scene,crew,pins,opts)};
}
const tile=(name,cell,dir=0,cast,at=0)=>({name,dir,cast,at,
  key:T.tileKey([+cell.slice(1)-1,cell.charCodeAt(0)-65])});
const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<=tolerance,a+' != '+b);
const ammo=t=>tile('蕾缪安','C16',0,t);
const {scene,crew,run}=fixture();
const declared=['蕾缪安','逻各斯'];

test('只对轻舟指定的两座启用，核对生命、直飞、停靠和装载后的移动时间',()=>{
  assert.ok(L.air(scene));
  assert.equal(L.air(fixture([],{},[8,8]).scene),false);
  const plain=run([]);
  assert.deepEqual(plain.list.map(f=>f.initial),[162162,162162]);
  assert.deepEqual(plain.list.map(f=>f.arrival),[60,62.5]);
  const path=L.prepare(scene).paths[0].clean.frames;
  for(const t of [75,225,375])near(path[t].x,16);
  const w=run([tile('芬','B17')]);
  // 0.7 / 0.4 -> 1.75s. First sampled contact 53/30, then 3 more ticks.
  near(w.team[0].end,56/30);
  near(w.list[0].arrival,2*60-10-56/30);
  assert.equal(w.list[1].arrival,62.5);
  assert.equal(w.list[1].loadedAt,null);
  assert.equal(w.deaths.length,1);
});

test('蕾缪安开技时结算弹药，末锁取攻击力，后续 0.3 秒逐次落弹',()=>{
  const early=run([ammo(14.9)]),late=run([ammo(15)]);
  assert.equal(early.team[0].casts[0].ammo,5);
  assert.equal(late.team[0].casts[0].ammo,7);
  const w=run([ammo(19.4)]),p=w.team[0],[first,next]=p.casts;
  assert.deepEqual(w.list.map(f=>f.wantedAt),[6,6]);
  assert.deepEqual([first.hits,first.ammo,first.center],[7,7,14]);
  near(first.end,19.4+7*.5);
  const shot=(1467*1.18*4.5-2000)*.9*1.18;
  near(first.damage,14*shot);
  near(early.team[0].casts[0].damage,5*shot);
  const partial=run([ammo(19.4)],{horizon:23.2}).team[0].casts[0];
  near(partial.damage,4*shot);
  near(next.at,first.end+38-10);
  const held=run([{...ammo(),times:[19.4,52]}]).team[0];
  assert.equal(held.casts[1].at,52);
  const rushed=run([{...ammo(),times:[2,3]}]).team[0];
  assert.equal(rushed.casts[0].at,4);
  assert.ok(rushed.casts[1].at>rushed.casts[0].end);
  const noBonus=fixture([],{蕾缪安:{module:'',potential:1}});
  assert.deepEqual(noBonus.run([ammo(19.4)]).list.map(f=>f.wantedAt),[8,8]);
  assert.equal(noBonus.run([ammo(19.4)]).team[0].casts[0].ammo,5);
  const x=fixture([],{蕾缪安:{module:'DEA-X/3'}});
  assert.deepEqual(x.run([ammo(19.4)]).list.map(f=>f.wantedAt),[4,4]);
});

test('通缉在目标离开有效视野后重新计时，第二名拉特兰干员可补足视野',()=>{
  const q=tile('蕾缪安','E12',3,19.4);
  const w=run([q]);
  assert.ok(w.list.every(f=>f.wantedAt>24));
  const helped=run([q,tile('能天使','C16')],{dp:99});
  near(helped.list[0].wantedAt,6.8);
  assert.equal(L.talents(crew.find(u=>u.name==='芬')).nation,'kazimierz');
  assert.equal(helped.list[1].wantedAt,w.list[1].wantedAt);
});

test('维什戴尔主目标、两次余震与两次残影分别扣防，无目标不耗弹',()=>{
  const one=run([tile('维什戴尔','C15',1,19.5)],{horizon:20});
  const c=one.team[0].casts[0];
  assert.deepEqual([c.ammo,c.hits,one.list[1].hits,one.list[0].hits],[6,1,5,0]);
  const atk=874*(1+1.8),primary=atk*2.2*1.25;
  near(c.damage,.9*((primary-2000)+2*(primary*.5-2000)+2*(atk*1.85-2000)));
  const none=run([tile('维什戴尔','C16',0,19.5)],{horizon:20});
  assert.equal(none.team[0].casts[0].hits,0);
  assert.equal(none.team[0].damage,0);
});

test('玛恩纳初次部署模组蓄力不跨轮继承，击倒按加成百分点衰减',()=>{
  const s=L.describe(crew.find(u=>u.name==='玛恩纳'));
  near(L.meleePower(s,0),445*3);
  near(L.meleePower(s,19.99),445*4.9);
  near(L.meleePower(s,20),445*5);
  near(L.meleePower(s,20,false),445*3);
  near(L.meleePower(s,40,false,1),445*4.9);
});

test('提丰按每支箭递增穿防，首击停顿三秒，无视晕眩，三技能每 0.1 秒分发',()=>{
  function shoot(skill,freeze=19.5,horizon=20,control=true){
    // Isolate the opening volley by suppressing earlier normal attacks.
    const u=fixture([],{提丰:{skill}}).crew.find(x=>x.name==='提丰');
    return L.run(scene,[{...u,freeze}],[tile('提丰','C15',1,freeze)],{horizon,control});
  }
  const w=shoot(2);
  assert.equal(w.list[1].hits,2);
  const arrow=1279*1.5*1.15;
  near(w.team[0].damage,.9*((arrow*1.7-2000*.88)+(arrow-2000*.76)));
  const full=shoot(2,19.5,180);
  assert.deepEqual(full.list.map(f=>f.arrival),[62.4,64.9]);
  assert.deepEqual(shoot(2,19.5,180,false).list.map(f=>f.arrival),[60,62.5]);
  assert.deepEqual(shoot(3,19.8).list.map(f=>f.hits),[0,3]);
  const mark=shoot(3),c=mark.team[0].casts[0];
  assert.deepEqual([c.hits,c.ammo,c.arrows],[1,10,5]);
  const rain=1279*1.75*1.15;
  near(c.damage,.9*(rain*5.7-2000*(5-.12*15)));
});

test('逻各斯首击减抗、后续停顿和凋亡触发均受实际命中约束',()=>{
  const w=run([tile('逻各斯','C16',0,19.5)],{horizon:20});
  const first=w.list[0],other=w.list[1];
  assert.equal(other.initial-other.life,0);
  assert.equal(first.slows,7);
  assert.equal(first.hits,12+7);
  near(first.initial-first.life,((855+165)*12+(855*.65+165)*7)*.6*.9);
  near(first.decay,w.team[0].damage*.08);
  assert.ok(first.lag>0);
  const later=run([tile('逻各斯','C16',2,19.5)]);
  assert.ok(later.list.some(f=>f.decayEnd>0));
});


test('逐帧图表的弹着时刻、两路位置、伤害与终值可复核，工作线程可传递',()=>{
  const plan=structuredClone(Decision.solve(scene,crew,{lotus:true,frames:true,declared,pins:[ammo(19.4)],fixedCrew:true}));
  const {lanes,last,events,fps}=plan.lotus.record;
  assert.equal(fps,30);
  assert.equal(last,1875);
  assert.equal(events.length,14);
  assert.deepEqual(events.slice(0,7).map(v=>v.at),[687,696,705,714,723,732,741]);
  assert.ok(events.slice(0,7).every(e=>e.hits.every(k=>k===2)));
  near(lanes[0].x[60],16.2,1e-5);
  assert.equal(lanes[0].life[0],162162);
  assert.ok(lanes[0].life[687]<lanes[0].life[686]);
  for(const [i,r] of lanes.entries()){
    assert.equal(r.life[last],plan.lotus.main.left[i]);
    assert.ok(r.flags[last]&8);
    for(let j=1;j<=last;j++)assert.ok(r.life[j]<=r.life[j-1]);
  }
});

test('同一笔起手费限制两步，禁用重复与超额声明，错误格子不能自动替换',()=>{
  const pins=[ammo(19.4),tile('逻各斯','D15')];
  const w=run(pins);
  assert.deepEqual(w.team.map(p=>p.m.at),[0,9]);
  assert.throws(()=>run(pins,{slots:1}),/人数/);
  assert.throws(()=>run([ammo(),ammo()]),/重复/);
  assert.throws(()=>run([tile('芬','C16')]),/不可用/);
  assert.equal(L.solve(scene,crew,{declared:['芬'],pins:[ammo()]}),null);
  assert.equal(L.solve(scene,crew,{declared,pins:[tile('逻各斯','B17')]}),null);
  const one=L.solve(scene,crew,{declared,pins:[ammo(19.4)],fixedCrew:true});
  assert.equal(one.answer.team.length,1);
  assert.deepEqual(one.lotus.main.left,run([ammo(19.4)]).list.map(f=>Math.ceil(f.life)));
});

test('多轮搜索、面板显示到百分秒、工作线程拷贝与回放一致',()=>{
  const answer=structuredClone(Decision.solve(scene,crew,{lotus:true,declared}));
  const {lotus,answer:w}=answer;
  assert.equal(w.team.length,2);
  assert.equal(w.short,0);
  assert.equal(lotus.stress.length,3);
  assert.ok(lotus.choices>=2);
  const trial=L.replayable(w);
  assert.deepEqual(L.compact(L.measure(trial,L.prepare(scene))),lotus.main);
  for(const [i,s] of L.TESTS.entries()){
    assert.deepEqual(L.compact(L.measure(trial,L.prepare(scene,s))),lotus.stress[i]);
  }
  const pins=w.team.map(p=>({name:p.u.name,key:p.m.key,dir:p.m.dir,at:p.m.at,
    times:p.casts.map(c=>Math.round(Number(c.at.toFixed(2))*30)/30)}));
  const replay=L.solve(scene,crew,{declared,pins,fixedCrew:true});
  assert.deepEqual(replay.lotus.main,lotus.main);
  assert.deepEqual(replay.lotus.stress,lotus.stress);
  const zero=run([]);
  zero.list[0].life=.0001;
  assert.equal(L.compact(zero).left[0],1);
});

test('编队内五名狙击的增益不能直接当作双人宣告结果',()=>{
  const relics=['远程协议-遥击'];
  const {scene,crew}=fixture(relics);
  const x=L.solve(scene,crew,{declared}),report=x.lotus.protocols;
  assert.deepEqual(report.sources,[{name:relics[0],count:5,actual:1}]);
  assert.equal(x.lotus.main.kills,2);
  assert.ok(report.alt.kills<2);
  const reduced=crew.filter(u=>declared.includes(u.name));
  const party=F.roster(M,window.RLProfiles,window.RLEffects,{d:18,squad:declared,relics,ore:0,
    details:Object.fromEntries(reduced.map(u=>[u.name,u.c]))},scene.view);
  const pins=x.answer.team.map(p=>({name:p.u.name,at:p.m.at,key:p.m.key,dir:p.m.dir,times:p.casts.map(c=>c.at)}));
  assert.deepEqual(L.compact(L.run(scene,party,pins)),report.alt);
});

test('衣卡兹只在锁定结束以后回技。首秒加攻不覆盖最后一次锁定才发射的弹药',()=>{
  const tryIt=(relics,who=ammo(4))=>fixture(relics).run([who],{horizon:120,output:.1}).team[0];
  const p=tryIt([]),a=tryIt(['衣卡兹']),b=tryIt(['叙拉古人的愤怒']);
  near(p.casts[0].end,6.5);
  near(p.casts[1].at,34.5);near(a.casts[1].at,12.5);near(a.casts[2].at,43);
  near(p.casts[0].damage,b.casts[0].damage);
  const w=items=>tryIt(items,tile('维什戴尔','C16',0,10)).casts[0];
  const base=w([]),tin=w(['绿叶菜罐头']),mix=w(['绿叶菜罐头','叙拉古人的愤怒']);
  assert.equal(mix.burstShots,1);
  assert.ok(base.damage<tin.damage&&tin.damage<mix.damage);
  near(base.end,mix.end);
});
