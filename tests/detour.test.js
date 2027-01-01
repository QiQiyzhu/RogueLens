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
const D=require('../docs/detour'),G=require('../docs/corridor'),L=require('../docs/shackle');
const {estimate,compatible}=require('../tools/detour-check.cjs');
const approx=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<=eps,a+' vs '+b);
const route=(r)=>r.visits.map(v=>S.coord(v.pos));
const at=(empAt,extra={})=>estimate({empAt,...extra});
const live=at(null);
const removed=estimate({open:[[3,1]]});
const first=s=>s.routes[3];

test('Python 编译的默认路与运行时重寻一致，装置从地图读，部署格原样保留',()=>{
  const atlas=require('../docs/atlas');
  let lanes=0,alternate=0;
  const affected=[];
  for(const board of Object.values(atlas)){
    if(!board.barriers)continue;
    const navigation=D.prepare(board),space=D.layout(board,navigation.initial);
    let changed=0;
    for(const line of board.paths.filter(l=>l.via)){
      lanes++;
      assert.deepEqual(D.expand(space,line).steps,line.steps);
      const open=D.expand(D.layout(board,0),line);
      if(JSON.stringify(open.steps)!==JSON.stringify(line.steps))changed++;
      for(let mask=0;mask<(1<<board.barriers.length);mask++){
        const variant=D.expand(D.layout(board,mask),line);
        assert.ok(!variant.steps.some(s=>s[0]==='?'));
        alternate++;
      }
    }
    if(changed)affected.push(board.title);
  }
  assert.equal(lanes,131);
  assert.equal(alternate,864);
  assert.deepEqual(affected,['卫士不语功','奉献','赴敌者','物权纠纷','拆东补西','劳作的清晨','年代断层','争议频发','信号灯']);
  assert.equal(live.board.grid[1][3],'.');
  assert.ok(live.blocked.has(67)&&!removed.blocked.has(67));
  assert.ok(removed.spaces.some(p=>p.key===67));
  assert.ok(!estimate({open:[[6,2]]}).spaces.some(p=>p.key===134&&p.terrain!=='x'));
});
test('装置阻路有代价。保留确定的碎石检查点，绕开禁行的指挥终端',()=>{
  const stone=setup('赴敌者').scene;
  assert.ok(stone.routes.some(r=>r.line.via?.some(v=>v[0]===6&&v[1]===1)&&route(r).includes('B7')));
  const farm=setup('卫士不语功').scene;
  assert.ok(farm.routes.every(r=>!route(r).includes('D10')));
  const open=setup('卫士不语功',common,{},{open:[[9,3]]}).scene;
  assert.ok(open.routes.some(r=>route(r).includes('D10')));
  assert.ok(live.routes.every(r=>!route(r).includes('B4')));
  assert.deepEqual(route(first(live)),['C1','C2','D2','D3','E3','F3','F4','F5','E5','D5','C5','B5','B6','B7','B8','C8','D8','D7']);
  assert.deepEqual(route(first(removed)),['C1','C2','B2','B3','B4','B5','B6','B7','B8','C8','D8','D7']);
  approx(first(live).eta-first(removed).eta,6/.95);
  approx(live.routes[0].eta-removed.routes[0].eta,25);
});
test('年代断层的两套随机储备只纳入选中的额外装置',()=>{
  const {view,scene}=setup('年代断层');
  const pool=scene.clock.groups.find(g=>g.name==='g1');
  const choices=pool.options.map(o=>T.assemble(view,{pins:{[pool.key]:o.i}}));
  const ids=choices.map(s=>G.options(s).map(b=>S.coord(b.pos)).sort());
  assert.ok(ids.some(a=>a.includes('B6')&&!a.includes('E9')));
  assert.ok(ids.some(a=>a.includes('E9')&&!a.includes('B6')));
  for(const s of choices){
    assert.equal(G.options(s).length,3);
    const layout=D.layout(s.board,s.navigation.mask);
    for(const r of s.routes){
      if(!r.line.via)continue;
      assert.deepEqual(r.line.steps,D.expand(layout,s.board.paths[r.event.path]).steps);
    }
  }
});
test('截图的五个手工格位与 7 次到门在同一时刻成立。错误的上路无解',()=>{
  const spans=compatible(live);
  assert.equal(spans.length,1);
  approx(spans[0][0],69.383333333);
  approx(spans[0][1],69.494736842);
  assert.deepEqual(compatible(removed),[]);
  assert.ok(G.markers(live,69.4,0).includes('circle'));
  const {arrived,live:rows}=G.sample(live,69.4);
  assert.equal(arrived.length,7);
  assert.deepEqual(rows.map(v=>v.tile).sort(),['B6','C2','C5','D8','F5']);
  assert.equal(G.sample(live,0).live.length,0);
});
test('第 5 秒起允许手动引爆。目标在路上改道，之前的运动历史与检查点完整保留',()=>{
  for(const bad of [null,4.99,NaN,Infinity,-1,7200.1,'20']){
    assert.equal(at(bad).navigation.pulse,null);
  }
  const early=at(5),late=at(20),dog=first(late);
  const pulse=late.navigation.pulse;
  assert.deepEqual([pulse.at,pulse.impact,pulse.opened,pulse.release],[20,20.75,21.5,27.75]);
  approx(first(early).eta,first(removed).eta);
  approx(dog.eta,33.17368421);
  approx(late.routes[0].waits[0].end-late.routes[0].waits[0].start,60);
  assert.ok(dog.eta<first(live).eta&&dog.eta>first(removed).eta);
  assert.ok(route(dog).includes('B4'));
  assert.ok(dog.visits.filter(v=>v.key===67).every(v=>v.start>=21.5));
  assert.ok(at(20,{asOf:21.499}).blocked.has(67));
  assert.ok(!at(20,{asOf:21.5}).blocked.has(67));
  assert.equal(at(20,{open:[[3,1]]}).navigation.pulse,null);
  assert.equal(at(5).routes[0].emp.delay,0);
  approx(at(58).routes[0].eta,85.75);
  approx(first(at(40)).eta,first(live).eta);
  const clone=structuredClone(late);
  assert.deepEqual(T.travel(clone.board,dog.event,dog.enemy,{navigation:clone.navigation}).visits,dog.visits);
});
test('晕眩重叠、命中减伤、不可对空与免晕各自核算',()=>{
  const scene=at(58);
  const results=V.measure({moves:[]},P.demands(scene,120),{fps:30});
  const hits=results.list.filter(f=>f.empDamage);
  assert.deepEqual(hits.map(f=>f.empDamage).sort(),[450,500,800]);
  for(const f of hits){
    approx(f.arrival,f.r.eta,1/30+.00001);
    assert.ok(f.r.emp);
    approx(f.stunnedUntil,65.75);
  }
  const caster=hits.find(f=>L.isMage(f.r));
  assert.ok(caster.r.emp.waiting);
  const knife=hits.find(f=>f.r.enemy.name==='萨卡兹刀兵').r;
  const e={...knife.event,unit:{...knife.event.unit,stun:true}};
  const immune=T.travel(scene.board,e,knife.enemy,{empAt:58});
  assert.equal(immune.emp.immune,true);
  assert.equal(immune.emp.delay,0);
  approx(knife.eta-immune.eta,7);
  const line={air:true,steps:[[2,1],[6,3]],goal:true};
  const fly=T.travel({...scene.board,paths:[line]},{...e,path:0},knife.enemy,{empAt:58});
  assert.ok(!fly.emp&&!fly.device);
});
test('压力核算按阻挡后的位置复算，能把原本的命中改成落空，反之亦然',()=>{
  function check(empAt,key,bind=false){
    const {scene,crew}=setup('拆东补西','黍',{hard:true},{empAt});
    const target=scene.routes[1];
    const a=P.rank(scene,crew,{width:1,slots:1,pins:[{name:'黍',key,dir:1,at:15}]});
    const result=V.measure(a.best,P.demands(scene,90),{fps:30,output:0,bind});
    const foe=result.list.find(f=>f.r.event.key===target.event.key);
    return {target,foe,result};
  }
  const before=check(26,260),after=check(30,132);
  assert.ok(before.target.emp&&!before.foe.empDamage);
  assert.ok(!after.target.emp&&after.foe.empDamage===500);
  assert.ok(after.foe.lag>0);
  approx(after.foe.arrival,after.foe.r.eta+after.foe.lag,1/30+.01);
  // Restore the caster. Shu cannot hold the swordsman on C5 while locked.
  const locked=check(30,132,true);
  const [b]=locked.result.binds;
  assert.ok(b.start<after.foe.blockedAt&&b.end>after.foe.blockedAt);
  assert.equal(b.reason,'target');
  assert.equal(locked.foe.blockedAt,null);
  assert.equal(locked.foe.lag,0);
  assert.equal(locked.foe.empDamage,undefined);
  assert.ok(after.foe.arrival-locked.foe.arrival>10);
  assert.ok(check(26,260,true).foe.lag>0);
});

test('10 费只扣一次，先部署的人不能挤掉引爆费，费用不足也不借未来的先锋回费',()=>{
  const budget=(empAt,extra={})=>{
    const {scene,crew}=setup('拆东补西','伊内丝',{hard:true},{empAt});
    return P.rank(scene,crew,{width:1,slots:1,...extra}).bank;
  };
  const fake=fee=>({u:{v:{dp:fee}}});
  const early=budget(5),later=budget(12);
  assert.equal(early.credits.length,1);
  assert.equal(C.pay(early,fake(11)).at,11);
  assert.equal(C.pay(later,fake(11)).at,1);
  assert.equal(C.pay(C.pay(later,fake(11)),fake(10)).at,21);
  assert.equal(C.pay(budget(null),fake(11)).at,1);
  assert.equal(C.pay(budget(5,{rate:0,dp:9}),fake(0)),null);
  const prepaid=C.pay(budget(5,{rate:0,dp:10}),fake(0),6);
  assert.equal(prepaid.dp,0);
  assert.equal(prepaid.credits.length,0);
  const cash={m:{at:7,wallet:{credits:[]}},u:{name:'砾',v:{dp:8}}};
  V.cashier([cash],early)(7);
  assert.equal(cash.short,1);
  assert.equal(cash.dead,true);
});
test('B4 只在本场主序列定时，转独立分支后重新起算',()=>{
  const extra=estimate({trigger:0,empAt:10});
  assert.ok(extra.clock.branch);
  assert.equal(extra.navigation.pulse,null);
  assert.ok(!extra.routes.some(r=>r.emp));
  assert.equal(setup('授法',common,{},{empAt:10}).scene.navigation,null);
  const hit=first(live),air=T.travel(live.board,hit.event,{...hit.enemy,flying:true},{empAt:10});
  assert.ok(!air.emp&&!air.device);
  assert.deepEqual(air.line.steps,hit.line.via);
});
test('两名术师各占一次判定，普通射程、半径 3 和边界余量分开',()=>{
  const [a,b]=L.casters(live);
  assert.equal(a.event.unit.radius,2.5);
  assert.equal(a.enemy.power,982);
  const gone=new Set([a.event.key]);
  assert.equal(L.danger(live,[1,1],20,33).order,1);
  assert.equal(L.danger(live,[1,1],20,33,gone),null);
  assert.equal(L.danger(live,[1,1],103,120,gone).r,b);
  assert.ok(L.danger(live,[5,1],20,30)); // exactly 3
  assert.equal(L.danger(live,[5,2],20,30),null);
  assert.ok(L.danger(live,[5,2],20,30,null,.25));
  assert.equal(L.danger(live,[6,1],20,30,null,.25),null);
  const now=at(20);
  assert.equal(L.danger(now,[1,1],21,27),null);
  approx(L.danger(now,[1,1],21,28).at,27.75);
  const hit=L.damage(a,{res:15,hp:1888});
  approx(hit.hit,982*.35*.85);
  assert.equal(hit.fatal,7);
});
test('实时提醒先避开未用的枷锁，确认用过后重算同一只目标。若只有危险格就附风险',()=>{
  const {scene,crew}=setup('拆东补西','伊内丝',{hard:true},{empAt:20});
  const report=W.forecast(scene,{at:0,scene,synced:true,time:20,margin:0,live:false});
  const hand={dp:38,slots:2,meter:{speed:1},cards:[]};
  const pick=(t,skip)=>W.suggest(scene,t,hand,crew,'伊内丝',skip).pick;
  const guarded=pick(report),a=L.casters(scene)[0];
  assert.ok(guarded&&!guarded.exposure);
  const excluded=new Set(scene.spaces.filter(x=>x.key!==65).map(x=>x.key));
  const only=pick(report,excluded);
  assert.equal(only.exposure.order,1);
  const done=pick({...report,spent:new Set([a.event.key])},excluded);
  assert.ok(done&&done.holds&&!done.exposure);
  assert.equal(only.move.key,65);
  assert.equal(done.move.key,65);
});

test('预览与试排共用入圈时刻，引爆后先眩晕再开路，单次确认只清对应的术师',()=>{
  const paint=(g,time,spent)=>L.field(g,{...W.forecast(g,{scene:g,time,synced:true,margin:0}),spent});
  const key=label=>T.tileKey([+label[1]-1,label.charCodeAt(0)-65]);
  const ground=paint(live,20);
  assert.equal(ground.device.name,'震撼装置');
  approx(ground.until,37.19473684210527);
  assert.equal(ground.tiles.size,10);
  assert.equal(ground.tiles.get(key('B6')).now,true);
  assert.equal(ground.tiles.has(key('B4')),false);
  assert.equal(ground.tiles.has(key('E5')),false);
  const stunned=at(20,{asOf:21}),open=at(20,{asOf:24});
  const down=paint(stunned,21),beyond=paint(open,24);
  assert.ok(down.device);
  assert.equal(down.tiles.get(key('B2')).now,false);
  approx(down.tiles.get(key('B2')).delay,6.75);
  assert.ok(!beyond.device);
  approx(beyond.tiles.get(key('B4')).delay,3.75);
  assert.equal(beyond.countdown,4);
  assert.equal(paint(open,25).countdown,3);
  assert.equal(paint(live,80).countdown,null);
  assert.equal(paint(open,28).tiles.get(key('B4')).now,true);
  assert.equal(L.field(stunned,{at:21,part:0,door:{eta:27}}).tiles.size,0);
  const [a,b]=L.casters(live);
  const left=paint(live,100,new Set([a.event.key]));
  assert.ok(left.tiles.size>0);
  assert.ok([...left.tiles.values()].every(x=>x.order===2));
  assert.equal(paint(live,100,new Set([a.event.key,b.event.key])).tiles.size,0);
  const far=L.field(live,{at:20,part:0,door:{eta:90}});
  assert.equal(far.until,44);
  assert.equal(L.field(live,{at:21,part:1}),null);
  assert.equal(L.field(setup().scene,{at:20,part:0}),null);
});
test('逐格扫描 3 条绕路与 2 种确认状态，紫格覆盖只以显示窗口内的真实进圈为准',()=>{
  for(const g of [live,at(20,{asOf:27}),at(75,{asOf:78})]){
    const done=new Set([L.casters(g)[0].event.key]);
    for(const spent of [done,new Set()])for(let time=0;time<205;time+=.5){
      const t={...W.forecast(g,{scene:g,time,synced:true,margin:0}),spent};
      const map=L.field(g,t);
      for(const s of g.spaces){
        const q=L.danger(g,s.pos,time,map.until,spent);
        const v=map.tiles.get(s.key);
        assert.equal(!!v,!!q);
        if(q){
          assert.equal(v.order,q.order);
          assert.equal(v.now,q.at-time<1e-7);
          approx(v.delay+time,q.at);
        }
      }
    }
  }
});
