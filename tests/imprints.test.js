'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
global.window={};
for(const k of ['facts','profiles','unit-effects'])require('../docs/'+k)
const {FACTS:db,RLProfiles:book,RLEffects:rules}=window
const E=require('../docs/engine'),F=require('../docs/field'),M=require('../docs/operators'),C=require('../docs/combat'),T=require('../docs/transit'),P=require('../docs/planner'),L=require('../docs/lotus')
const view=(name,relics=[],hard=false,extra={})=>E.advise(db.stages.find(s=>s.name===name),null,{d:18,roles:{},squad:[],ore:0,relics,hard,...extra},db,[])
const scenes=db.stages.map(s=>view(s.name))

const I=require('../docs/imprints'),S=require('../docs/schedule');
const seed={d:18,depth:4,name:"争议频发",squad:['伊内丝','逻各斯','维什戴尔','山','锏','提丰','黍','夜莺'],roles:{},tech:true,relics:['文学的开端','雕词錾刀','眼熟的雕像'],details:{}}
for(const n of seed.squad)seed.details[n]={phase:2,level:90,trust:100,potential:1,skill:['伊内丝','山'].includes(n)?2:3,rank:10,known:true};
const v=view(seed.name,seed.relics,false,seed),crew=F.roster(M,book,rules,seed,v)
const setup=(pick,opts={})=>T.assemble(v,{pins:{'1/0/g3':pick},...opts})
const path=s=>s.routes.find(r=>r.event.group==='1/0/g3'&&r.threat)

const approx=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b)
const tile=k=>S.coord(T.cell(k))
test('年代断层只落三根随机刺，另两根预置。切组和天灾分别处理',()=>{
  const s=T.assemble(view('年代断层')),g=s.clock.groups.find(g=>g.imprint)
  assert.equal(s.view.fx.thorns,'5')
  assert.equal(s.view.fx.reportedThorns,'8')
  assert.equal(s.zone.list.length,5)
  assert.equal(g.options.length,2)
  const seen=new Set()
  for(const o of g.options){
    const alt=T.assemble(s.view,{pins:{[g.key]:o.i}})
    const random=alt.zone.list.filter(q=>q.group)
    assert.equal(random.length,3)
    assert.deepEqual(alt.zone.list.filter(q=>!q.group).map(q=>tile(q.key)),['B8','D3'])
    for(const q of random){
      assert.ok(o.label.includes(tile(q.key)))
      seen.add(q.key)
      assert.ok(alt.blocked.has(q.key))
      assert.ok(!alt.spaces.some(p=>p.key===q.key))
    }
  }
  assert.equal(seen.size,6)
  const calamity=T.assemble(view('年代断层',[],false,{age:'天灾'}))
  assert.equal(calamity.view.fx.thorns,'6')
  assert.equal(calamity.zone.list.filter(q=>q.flag==='calamity').length,1)
  assert.equal(I.stats(calamity.view,calamity.zone.list[0]).health,43200)
})

test('争议频发切换 95% 与 5% 整包，D6 普通刺与饮泣之刺、组长进出点同步变化',()=>{
  const s=setup(0),z=setup(2),a=s.zone.list[0],b=z.zone.list[0],r=path(z)
  assert.deepEqual(s.clock.groups.find(g=>g.imprint).options.map(o=>o.weight),[.95,.05])
  assert.deepEqual([a.key,b.key,a.kind,b.kind],[197,197,'device','tear'])
  assert.deepEqual([a.cells.length,b.cells.length],[8,19])
  assert.ok(a.cells.every(k=>b.cells.includes(k)))
  assert.ok(!b.cells.includes(b.key))
  assert.equal(T.footprint({grid:Array(5).fill('.....')},[2,2],true).length,20)
  assert.deepEqual([S.coord(path(s).start),S.coord(path(s).end),S.coord(r.start),S.coord(r.end)],['B5','B10','B10','D9'])
  approx(r.eta,110/3)
  assert.equal(I.crossing(path(s)).seconds,0)
  const x=I.crossing(r)
  approx(x.seconds,70/3)
  approx(x.first,25/3)
  approx(x.last,35)
  assert.equal(x.times.length,2)
  const clear=setup(2,{open:[[5,1],[6,1],[7,1],[8,1]]})
  assert.deepEqual([I.timeline(s).length,I.timeline(z).length,I.timeline(clear).length],[32,36,42])
  const before=new Map(I.timeline(z).map(x=>[x.r.event.key,x]))
  const difference=I.timeline(clear).filter(x=>!before.has(x.r.event.key))
  assert.equal(difference.length,6)
  for(const {r:other} of difference){
    const full=z.routes.find(x=>x.event.key===other.event.key)
    assert.equal(full.enemy.name,'深池伙友卫队精英')
    assert.ok(full.visits.some(x=>tile(x.key)==='G11'))
    assert.ok(other.visits.some(x=>tile(x.key)==='D5'))
    assert.ok(full.visits.every(x=>tile(x.key)!=='D5'))
  }
  assert.deepEqual([I.stats(v,a).health,I.stats(v,a).armor,I.stats(v,b).health,I.stats(v,b).armor],[14400,600,159504,500])
})

test('15 秒手动拆除截断路段，重叠不叠乘，已移除的一根不再影响其他来源',()=>{
  const a=setup(2),q=a.zone.list[0],r=path(a)
  const z=setup(2,{clears:{197:15}}),p=path(z)
  approx(I.crossing(p).seconds,20/3)
  approx(I.relieved(r,a.zone,q,15),50/3)
  approx(I.relieved(r,{...a.zone,list:[q,{...q,key:900,end:30}]},q,15),5)
  assert.equal(I.relieved(r,a.zone,q,36),0)
  const old=r.visits.map(p=>({...p}))
  const segments=T.light(p,100)
  approx(segments.filter(v=>v.branded).reduce((n,x)=>n+x.end-x.start,0),20/3)
  approx(segments.reduce((n,x)=>n+x.end-x.start,0),p.eta-p.enter)
  assert.deepEqual(r.visits,old)
  const key=T.tileKey([6,1])
  assert.equal(T.shaded(z.zone,key,14.999),true)
  assert.equal(T.shaded(z.zone,key,15),false)
  const free=setup(0,{open:[[5,3]]})
  assert.equal(free.zone.list[0].off,true)
  assert.equal(free.blocked.has(197),false)
  assert.equal(free.zone.intervals.size,0)
  const grid=Array(7).fill('.......')
  const mixed=T.imprints({d:18,board:{grid}},{mode:{spines:[[2,2],[4,2]]},devices:[],events:[]},
    {min:0,max:7},{clears:{130:12,132:18}})
  assert.deepEqual(mixed.intervals.get(131),[{begin:0,end:18}])
  assert.equal(T.coveredFor(mixed,131,2,40),16)
})
test('N13 有凋亡而无敌方物法减伤，N14 才开始标记物法区间',()=>{
  const s=T.assemble(view('争议频发',[],false,{d:13}),{pins:{'1/0/g3':2}})
  const r=path(s)
  approx(I.crossing(r).seconds,70/3)
  assert.equal(T.shaded(s.zone,70,10),false)
  assert.equal(I.danger(s.zone,70,2,20),12)
  assert.equal(T.light(r,90).some(t=>t.branded),false)
  const z=T.assemble(view('争议频发',[],false,{d:14}),{pins:{'1/0/g3':2}})
  assert.equal(T.shaded(z.zone,70,10),true)
  const a=T.light(path(z),90).filter(x=>x.branded)
  approx(a.reduce((n,x)=>n+x.end-x.start,0),70/3)
})

test('萨卡兹仅按结构标签承受额外物法伤害，真伤、其他敌人和非刺防御不变',()=>{
  const u=view(seed.name,[],false,{depth:4})
  const a=v.enemies.find(e=>e.sarkaz),b=u.enemies.find(e=>e.index===a.index)
  assert.equal(a.tagScale,1.5)
  assert.equal(a.armor,b.armor)
  for(const kind of ['phys','arts','true']){
    const opts={kind,atk:4000,interval:1,count:1}
    const x=E.trial(a,v,opts),y=E.trial(b,u,opts)
    approx(x.dps/y.dps,kind==='true'?1:1.5)
    approx(E.trial(a,v,{...opts,brand:true}).dps/x.dps,kind==='true'?1:.5)
  }
  const foe=path(setup(0)).enemy
  assert.equal(foe.tagScale,1)
  assert.equal(foe.attackSpeed,85)
  approx(foe.interval,5/.85)
  const race=view(seed.name,['眼熟的雕像','滚动先祖'])
  assert.equal(race.enemies.find(e=>e.name===foe.name).attackSpeed,115)
  const model=require('../docs/offer-rules').create({Engine:E,Ops:M,Field:F,db,rules,book})
  const {lines}=model.compare({...seed,relics:[]},'choice',seed.relics)
  assert.match(lines[0].delta.stage[0],/萨卡兹.*100% → 150%/)
  assert.deepEqual(lines[1].delta.stage,['年代之刺 防御 1200 → 600','饮泣之刺 防御（随机） 1000 → 500'])
  assert.match(lines[2].delta.stage[1],/5 秒 → 5.88 秒/)
})

test('累计 10 秒凋亡与开技同帧时先锁技；15 次法伤结算，冻结期间不回技',()=>{
  const zone={intervals:new Map([[1,[{begin:0,end:10}]]])}
  const p={u:{skill:{initial:20,sp:30,source:'time',rate:1},v:{res:20}},at:0,start:10,
    m:{key:1,spec:{},cast:10},kit:{gear:{}},hp:1500,up:true,lost:0,next:300,casts:[],attacks:0}
  const run=t=>L.necrosis(p,t,{zone,fps:30})
  for(let t=0;t<300;t++)assert.ok(run(t))
  assert.equal(p.injury.bursts.length,0)
  for(let t=300;t<750;t++)assert.equal(run(t),false)
  assert.deepEqual(p.injury.bursts,[10])
  assert.equal(p.lost,14*80)
  assert.ok(run(750))
  assert.equal(p.lost,1200)
  assert.equal(p.hp,300)
  approx(p.injury.sp,15)
  for(let t=751;t<1200;t++){
    assert.ok(run(t))
    assert.equal(p.next,Infinity)
  }
  assert.ok(run(1200))
  assert.equal(p.next,1200)
})

test('覆盖间断会暂停积累，锁技结束可再次爆发，低血量不再继续开技',()=>{
  const zone={intervals:new Map([[1,[{begin:0,end:4},{begin:8,end:Infinity}]]])}
  const p={u:{v:{res:0}},at:0,m:{key:1,spec:{}},hp:1600,up:true,lost:0,casts:[],attacks:0}
  assert.equal(I.danger(zone,1,0,13.9),null)
  assert.equal(I.danger(zone,1,0,14),14)
  for(let t=0;t<=40*30;t++)L.necrosis(p,t,{zone,fps:30})
  assert.deepEqual(p.injury.bursts,[14,39])
  assert.equal(p.lost,1600)
  assert.equal(p.end,40)
  assert.ok(p.dead&&!p.up)
})

test('单人试拆共用绝对时限，首轮技能可被静默，不能占用被标记的格子',()=>{
  const s=setup(0),q=s.zone.list[0],r=path(s)
  const report=I.compare(s,q,crew,{route:r})
  assert.equal(report.best.length,6)
  assert.equal(report.pairs.length,0)
  assert.equal(report.best.filter(q=>q.ok).length,5)
  const w=report.best[0]
  assert.deepEqual([w.name,w.at,w.skill,w.lock,w.limit,w.ok],['维什戴尔',15,25,null,60,true])
  approx(w.fall,30+25/30)
  assert.equal(I.simulate(s,q,w.moves,{busy:[w.key]}),null)
  assert.equal(I.simulate(s,q,w.moves,{dp:0,rate:0}),null)
  assert.equal(I.simulate(s,q,w.moves,{slots:0}),null)
  assert.equal(I.simulate(s,q,w.moves,{window:15}),null)
  const m=report.best.find(o=>o.name==='山')
  assert.deepEqual([m.lock,m.end,m.skill,m.ok],[11,49,null,false])
  assert.equal(I.simulate(s,q,[m.move,m.move]),null)
  assert.equal(I.shape(s,q,197,2,crew[3]),null)
})

test('争议频发 N18 双人先后顺序会改变残血；双人不重复用人、格子、费用或部署位',()=>{
  const s=setup(2),q=s.zone.list[0],r=path(s)
  const trial=I.compare(s,q,crew,{duo:true,route:r})
  assert.ok(!trial.best.some(z=>z.ok)&&!trial.pairs.some(z=>z.ok))
  assert.equal(trial.joint,104)
  const [top]=trial.pairs
  assert.equal(Math.ceil(top.remaining),77038)
  assert.deepEqual(top.details.map(d=>[d.name,tile(d.key),d.at,d.skill]),[['提丰','C9',14,29],['维什戴尔','D10',39,49]])
  assert.equal(I.simulate(s,q,top.moves,{slots:1}),null)
  const rich=I.simulate(s,q,top.moves,{dp:99})
  assert.deepEqual(rich.details.map(d=>d.at),[0,.8])
  assert.equal(I.simulate(s,q,[top.moves[0],{...top.moves[1],key:top.key}]),null)
  assert.equal(I.simulate(s,q,[top.moves[0],{...top.moves[1],spec:top.moves[0].spec}]),null)
  const long=I.compare(s,q,crew,{duo:true,route:r,window:120})
  assert.equal(long.pairs.filter(z=>z.ok).length,1)
  const [after]=long.pairs
  assert.deepEqual(after.details.map(d=>[d.name,tile(d.key),d.at,d.skill]),[['维什戴尔','C9',15,25],['提丰','D10',39,54]])
  approx(after.fall,107+1/30)
  assert.equal(I.relieved(r,s.zone,q,after.fall),0)
  const [lo,base,hi]=I.stress(s,q,after,{window:120})
  assert.equal(Math.ceil(lo.trial.remaining),528)
  assert.equal(base.trial.fall,after.fall)
  assert.ok(hi.trial.fall<after.fall)
})

test('印痕缓解时机改变桃金娘技能和后续可支配费，15 秒锁定内自然与周期技力全部停回',()=>{
  const W=require('../docs/pressure')
  const state={...seed,squad:['桃金娘'],details:{桃金娘:{phase:2,level:70,skill:1,rank:7,trust:100,potential:1,known:true}}}
  const [unit]=F.roster(M,book,rules,state,v)
  for(const spread of [false,true])for(const [when,cast,pay,ticks,end] of [[null,null,null,16,36],[12,45,53,15,null],[9.97,15,23,0,null]]){
    const scene=setup(2,when?{clears:{197:when}}:{}),spec=C.descriptor(unit)
    const place=scene.spaces.find(t=>S.coord(t.pos)==='D5')
    const req={rows:[],rides:[],until:65,total:2}
    const loc={...P.shape(scene,spec,place,2),tracks:[]}
    const bank=C.budget(scene.view,[unit],{dp:10,rate:0,spread}),wallet=C.pay(bank,spec)
    const m=P.mark(loc,wallet,{moves:[],held:new Set(),rem:[],leftCost:40},req)
    assert.deepEqual([m.planned,m.cast,m.grantAt],[15,cast,pay])
    assert.deepEqual([m.wallet.credits.at(-1)?.at??null,m.wallet.credits.reduce((sum,c)=>sum+c.amount,0)],[pay,pay?14:0])
    assert.equal(m.issued.credits.at(-1).at,23)
    const next=C.pay(m.wallet,spec)
    assert.equal(!!next,pay!=null)
    if(next)assert.ok(next.at>cast&&next.at<=pay)
    const a=W.measure({moves:[m],bank,score:0},req,{fps:30}).team[0]
    assert.deepEqual([a.decayTicks||0,a.end],[ticks,end])
    if(end)assert.equal(a.fallsTo,'凋亡损伤')
  }
  const skill={source:'time',rate:1,sp:40,initial:10,everySP:2}
  // At 10 s, 25 SP. At 25 s, 10 SP. The first post-burst pulse
  // arrives at 26 seconds. The 30 missing SP require 20 s.
  assert.equal(C.delayed(skill,0,20,[10],100),45)
  assert.equal(C.delayed(skill,0,20,[10,35,60,85],100),null)
})

test('印痕 · 衣卡兹在爆发同帧被阻回，锁定结束后不能补发',()=>{
  function total(end){
    const zone={intervals:new Map([[1,[{begin:0,end:10}]]])}
    const p={u:{skill:{initial:0,sp:45,firstSP:30,source:'time',rate:1},v:{res:20}},
      at:0,m:{key:1,spec:{},cast:0},kit:{gear:{}},hp:2500,up:true,lost:0,next:Infinity,
      casts:[{at:0}],attacks:0}
    for(let t=0;t<=750;t++){
      p.using=t<end
      if(!p.using)p.casts[0].end=end/30
      L.necrosis(p,t,{zone,fps:30})
    }
    return p.injury.sp
  }
  // (296,300] includes four natural-recovery intervals. An instant
  // delivery at tick 300 is suppressed by the lock on that very tick.
  approx(total(296),15+4/30)
  approx(total(297),0)
  approx(total(298),0)
})
