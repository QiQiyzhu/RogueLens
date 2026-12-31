'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const b=require('../tools/policy/guard-check.cjs');
const Q=require('../docs/crown'),G=require('../docs/crown-guard'),S=require('../docs/schedule');
const c=b.context(),k=G.opening(c),p=k.cuts[0],one=k.orbs[0];
const aim=c.crew.find(u=>u.name==='逻各斯');
const opts={reserved:['芬','逻各斯'],budget:32};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} vs ${y}`);
test('朝谒按动作结束冷却，首段停留只发生一次，收招同帧可接另一招',()=>{
  assert.deepEqual(k.cuts.map(o=>[o.start/30,o.end/30,o.dir]),[[3,12,2],[22,31,3],[41,50,0],[61.5,70.5,1]]);
  assert.deepEqual(k.orbs.map(o=>o.start/30),[18,38.5,59,79.5]);
  assert.equal(k.orbs[3].complete,false);
  near(one.pos[0],7.05);near(one.pos[1],2);
  near(k.orbs[1].pos[1],2.625);
  near(k.orbs[2].pos[1],4.2);
  assert.equal(G.opening(c,{killed:0}).events.length,0);
  assert.equal(G.opening(c,{killed:12}).events.length,0);
  assert.equal(G.opening(c,{killed:12.1}).events.length,1);
  assert.equal(G.opening(c,{killed:500}).exit,8274);
  const end=G.opening(c,{killed:500,delay:1.5});
  assert.ok(end.casts.every((r,i)=>r.start<end.exit&&(!i||end.casts[i-1].end<=r.start)));
});
test('残影按蓄力时刻选取，去除边路只影响该次召唤，内圈不自动复原',()=>{
  const h=b.context([],'魂灵朝谒');
  assert.equal(G.shades(c,0).length,10);
  assert.equal(G.shades(h,0).length,14);
  const edges=t=>G.shades(c,t*30).filter(o=>o.hidden).map(o=>o.at);
  assert.deepEqual(edges(9.9),[]);
  assert.deepEqual(edges(10),['C2']);
  assert.deepEqual(edges(22),['C2','D2']);
  assert.deepEqual(edges(80),['C2','D2','E2','F2','C12','D12','E12','F12']);
  assert.equal(G.shades(c,250*30).length,8);
  assert.equal(G.shades(c,10*30,[],2).length,10);
  const state={cleared:{C2:30*18,D9:30*22}};
  const test=t=>G.cutoff(c,k,{start:t*30,index:0},state).removed;
  assert.deepEqual(test(10),[]);assert.deepEqual(test(22),['C2','D9']);
  assert.deepEqual(test(90),['D9']);
  assert.equal(G.rays(c,p).length,11);
  assert.equal(G.rays(c,k.cuts[1]).length,13);
  assert.equal(G.rays(c,k.cuts[1],{removed:['C2']}).length,12);
});
test('球只碰第一名非无敌单位，切线算接触，超出线段或零长不计',()=>{
  const o=[0,0],to=[5,0];
  near(G.intercept([2,.75],o,to),2);
  assert.equal(G.intercept([2,.751],o,to),null);
  assert.equal(G.intercept([5.75,0],o,to),null);
  assert.equal(G.intercept([2,0],o,o),null);
  assert.equal(G.intercept([-1,0],o,to),null);
  const f=G.first(o,to,[{pos:[4,0]},{pos:[1,0],immune:true},{pos:[2,.25]},{pos:[2,-.25]}]);
  assert.deepEqual(f.map(p=>p.pos),[[2,.25],[2,-.25]]);
  near(f[0].contact,2-Math.sqrt(.5));
});
test('当刀叠线、可部署地形和友方占位都参与选位，射程与必定击杀分开',()=>{
  const a=G.lanes(c,p,aim);
  const tile=addr=>a.spots.find(o=>o.at===addr);
  assert.deepEqual(tile('C7').hits.map(o=>o.at),['C9','C6','H7']);
  assert.equal(tile('C7').damage,3*(2250-aim.v.def));
  assert.equal(tile('D5').boss,true);
  assert.equal(tile('D5').damage,Math.ceil((5351*1.5-aim.v.def)*3)+2250-aim.v.def);
  assert.equal(a.ranked[0].at,'H6');assert.equal(a.ranked[0].dir,3);
  assert.equal(a.ranked[0].covers.length,3);assert.equal(a.ranked[0].damage,0);
  assert.equal(G.lanes(c,p,aim,{friends:[{name:'他人',at:'H6'}]}).ranked[0].at,'H9');
  assert.equal(G.lanes(c,p,aim,{dir:0}).spots.find(o=>o.at==='D5').boss,false);
});
test('标准图挡球表按速度和残影释放格，魂灵或手动改位不复用',()=>{
  assert.deepEqual(k.orbs.map(r=>G.known(c,r.i)),[['C7'],['C7','C8'],['E8'],[]]);
  const speed=b.context(G.speedItems.slice(0,2)),time=G.opening(speed,{killed:120}),orb=time.orbs[3];
  assert.deepEqual(G.blocking(speed,time,orb).missing,['D9']);
  assert.deepEqual(G.blocking(speed,time,orb,{removed:['D9']}).options.map(v=>v.at),['D9']);
  assert.equal(G.blocking(c,k,one,{blocked:['C7']}).options.length,0);
  assert.equal(G.blocking(c,k,one,{pos:[7,2]}).guide.length,0);
  assert.equal(G.known(b.context([],'魂灵朝谒'),0).length,0);
  assert.equal(G.known(b.context(['滚动先祖']),0).length,0);
  const manual={fixes:{2:{pos:[6,2]}}};
  assert.ok(!G.cutoff(c,k,one,manual).offGuide);
  assert.ok(G.cutoff(c,k,k.orbs[1],manual).offGuide);
});

test('按整组藏品留出，拟合只看其余组合。测试按候选覆盖，不拿攻略未提及格当负例',()=>{
  const r=b.report();
  assert.equal(r.n,16);
  assert.equal(r.fit,G.lift);
  assert.deepEqual(r.offsets,[.3,.35,.3,.3]);
  assert.deepEqual(r.centre,{any:11,top:10,top2:11,tiles:22,found:11,labels:19});
  assert.deepEqual(r.heldOut,{any:16,top:13,top2:15,tiles:35,found:19,labels:19});
});
test('挡球先保留第二阶段人员，再检查重复上场的惩罚、冷却、独立费用和不完整施法',()=>{
  const a=G.assign(c,k,opts);
  assert.deepEqual(a.rows.map(z=>z&&[z.u.name,z.space.at,z.time/30,z.price]),
    [['砾','C7',16.8,6],['红','C8',37.3,7],['砾','E8',57.8,9],null]);
  assert.equal(a.guarded,3);assert.equal(a.spent,22);
  assert.equal(G.assign(c,k,{...opts,budget:12}).guarded,1);
  const rare={reserved:['红','芬','逻各斯']};
  assert.equal(G.assign(c,k,rare).guarded,3);
  assert.equal(G.assign(c,k,{...rare,lead:2}).guarded,2);
  assert.equal(G.assign(c,k,{reserved:c.crew.map(u=>u.name)}).guarded,0);
  const h=b.context([],'魂灵朝谒');
  assert.equal(G.assign(h,G.opening(h)).guarded,0);
  assert.ok(G.assign(h,G.opening(h),{estimate:true}).guarded>0);
});
test('全漏、逐球覆盖、同帧退场和转场边界分别核算。开局技力能接上后续时间线',()=>{
  const all=G.ledger(c,k,[],{clear:6});
  assert.equal(all.pending,1);assert.equal(all.sp,12);
  assert.equal(all.previous,1);assert.equal(all.pulses[0].t,61.5*30);
  assert.equal(all.adds,4);
  const a=G.ledger(c,k,[false,true,true,false],{exits:[[25,2],[51.5,3],[80,1]]});
  assert.equal(a.sp,50);assert.equal(a.previous,0);
  assert.deepEqual(a.delivered,[0]);
  const same=G.ledger(c,k,[false,true,true,false],{exits:[[20.5,22],[20.5,3],[79,1]]});
  assert.equal(same.pulses[0].over,10);
  assert.equal(same.sp,3);
  const profile=Q.timeline(c,{path:[c.map.blink]},{sp:a.sp,previous:a.previous});
  assert.equal(profile.pulses[0].t,340);
});
test('预算前沿保留零费用策略，首轮极限对照与二阶段模型一致',()=>{
  const x={...opts,compare:true,clear:6};
  const rows=G.assign(c,k,x).list;
  assert.deepEqual(rows.map(p=>[p.spent,p.plan.guarded,p.previous,p.sp]),
    [[0,0,1,12],[6,1,0,70],[13,2,0,35],[22,3,0,0]]);
  for(const w of rows){
    assert.equal(w.first,Q.timeline(c,{path:[c.map.blink]},w).pulses[0].t);
    assert.equal(G.assign(c,k,{...x,choice:w.mask}).spent,w.spent);
  }
  assert.equal(rows.at(-1).first-rows.at(-2).first,210);
});
test('不同费用和残影条件，用独立枚举核对能挡的球数与最低部署花费',()=>{
  const ctx=b.context(G.speedItems.slice(0,2));
  const clock=G.opening(ctx,{killed:120});
  for(const budget of [12,24,33,45,65])for(const lead of [1.2,2])for(const removed of [[],['D9']])
    b.checkPlan(ctx,clock,{reserved:[],budget,lead,removed});
});
