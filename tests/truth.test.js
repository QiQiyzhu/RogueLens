'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const b=require('../tools/policy/truth-check.cjs');
const M=require('../docs/operators'),E=require('../docs/engine'),F=require('../docs/field');
const S=require('../docs/schedule'),T=require('../docs/transit');
const Q=require('../docs/crown'),J=require('../docs/crown-fire'),V=require('../docs/crown-truth');
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
function bench(relics=[]){
  const mod={'Mon3tr':'XAH-X','维娜·维多利亚':'AFT-X','阿米娅':'CCR-Y'};
  const details=Object.fromEntries(Object.entries(mod).map(([n,key])=>[n,{
    phase:2,level:90,trust:100,potential:1,skill:3,module:key+'/3',rank:10,known:true
  }]));
  const s={d:0,depth:5,roles:{},ore:0,relics,squad:Object.keys(mod),details};
  const book=window.FACTS,stage=book.stages.find(q=>q.name==='魂灵朝谒');
  const v=E.advise(stage,null,s,book,[]);
  const crew=F.roster(M,window.RLProfiles,window.RLEffects,s,v);
  const ctx=Q.prepare(T.assemble(v),crew);
  ctx.enemy.health=1e7;
  return ctx;
}
const ctx=bench();
function setup(o={}){
  const opts={charged:true,tactics:true,until:120,dp:18,...o};
  const set=J.setup(ctx,Q.displacement(ctx,null,opts),opts);
  set.line.pulses=[];
  return set;
}
const pairs=J.choices(setup(),ctx.crew[0]);
const med=pairs.find(m=>S.coord(m.pos)==='G6'&&S.coord(m.core.pos)==='F7');
const queen=J.choices(setup(),ctx.crew[1])[0],amiya=J.choices(setup(),ctx.crew[2])[0];
function run(m,opts={},pulses=[],over={}){
  const set=setup(opts);set.line.pulses=pulses;
  return J.scoreShot(set,[m],over).party[0];
}
test('高台和重构体必须分别合法，重构体不能占用另一位干员的位置',()=>{
  assert.ok(med&&pairs.length>4);
  for(const m of pairs){
    assert.equal(m.core.type,'ground');
    assert.ok(m.idle.has(m.core.key));
    assert.ok(m.active.has(T.tileKey(ctx.map.blink)));
    assert.ok(V.conflict(m,m.core)&&V.conflict(m.core,m)&&V.conflict(m,m));
  }
  assert.equal(queen.spec.kind,'oath');assert.equal(amiya.spec.kind,'chimera');
  assert.equal(V.conflict(med,amiya),false);
});
test('无藏品的专三熔毁按回技和重构体攻幅分段，首击和总伤对齐参照',()=>{
  const p=run(med),single=run(med,{second:false});
  assert.equal(med.spec.u.v.atk,623);
  assert.deepEqual(p.casts.map(q=>q.hits),[21,21]);
  const first=p.casts[0];
  assert.equal(first.end,25);
  assert.equal(first.damage,12*2679+9*2835);
  assert.equal(single.casts[0].damage,21*2679);
  assert.ok(p.teamHealing>0);
  near(p.casts[1].at,60+16/30);
  assert.equal(p.casts[1].charged,15);
  assert.equal(p.tokens[0].why,'熔毁');assert.equal(p.tokens[1].at,15);
  assert.equal(S.coord(T.cell(p.tokens[1].key)),'F8');
  assert.equal(p.tokens[1].key,p.casts[1].key);
  assert.equal(single.tokens[1].at,25.8);
  assert.ok(single.tokens.every(q=>q.key===med.core.key&&!q.during));
});
test('重构体按三费扣除，零回费时不透支，也不把在场时间算入冷却',()=>{
  const play=dp=>J.scoreShot(setup({charged:false,dp,rate:0}),[med]);
  const poor=play(20),one=play(21),two=play(24);
  assert.ok(poor.cut&&!poor.party[0].tokens.length&&!poor.party[0].casts.length);
  assert.ok(!one.cut&&!two.cut);
  assert.equal(one.party[0].tokens.length,1);assert.equal(one.party[0].casts.length,1);
  near(one.deploy.core.at,.8-Q.targetFrames/30);
  assert.equal(one.deploy.core.bank,0);
  assert.deepEqual(two.party[0].tokens.map(q=>q.bank),[3,0]);
  assert.equal(two.party[0].tokens[1].at-two.party[0].tokens[0].end,15);
  const held=run({...med,gates:[8]},{charged:false,dp:24,rate:0});
  assert.equal(held.tokens[1].at,23);
  assert.equal(held.casts[0].charged,4);
});
test('致命震荡打断熔毁，回台不死持续到第 30 帧之前',()=>{
  const wave=t=>({t,damage:60000});
  const a=run(med,{},[wave(150),wave(179)]),b=run(med,{},[wave(150),wave(180)]);
  assert.equal(a.saves,1);assert.equal(a.casts[0].why,'致命伤');
  assert.equal(a.casts[0].end,5);assert.equal(a.dead,false);
  assert.ok(b.dead&&b.end===6&&b.onTile===med.key);
  assert.equal(b.casts.length,1);
});
test('同一莲座只接触当前位置，回台后高台重新生效，部署瞬间无保护',()=>{
  function pass(key,start,opts={}){
    const s=setup(opts);
    s.rides=[{index:7,intervals:[{key,start,end:start+.4,moveFrom:0,moveTo:.4}]}];
    return J.scoreShot(s,[med]).party[0];
  }
  assert.equal(pass(med.key,2).carrier,undefined);
  const mid=pass(med.core.key,2);
  assert.equal(mid.carrier,7);near(mid.end,2.1);
  assert.equal(mid.casts[0].end,mid.end);
  const late=pass(med.key,25);
  assert.equal(late.carrier,7);near(late.end,25.1);
  const t=-Q.targetFrames/30;
  const early=pass(med.key,t,{charged:false});
  assert.equal(early.carrier,7);near(early.end,t+.1);
});
test('维娜按空位召唤，禁止借不存在的阻挡扩大打击范围',()=>{
  const p=run(queen),s=setup();
  const first=p.casts[0];
  assert.equal(first.oaths.length,3);
  assert.equal(first.hits,27);
  assert.equal(first.damage,27*Math.round(801*(2.9+3*.07)));
  const bare={...s,ctx:{...s.ctx,scene:{...s.ctx.scene,spaces:[]}}};
  const q=J.scoreShot(bare,[queen]).party[0];
  assert.equal(q.casts[0].oaths.length,0);
  assert.equal(q.casts[0].damage,27*2323);
  assert.equal(run({...queen,active:new Set()}).casts.length,0);
});
test('阿米娅的普攻击回与时间独立，干扰发生在首次可开技之后，结束强制退场',()=>{
  const o={charged:false},p=run(amiya,o),q=run(amiya,o,[],{delay:5});
  assert.equal(p.casts[0].charged,20);
  near(p.casts[0].at,31+1/30);
  near(q.casts[0].at,p.casts[0].at+5);
  for(const v of [p,q]){
    assert.equal(v.casts.length,1);
    near(v.end-v.casts[0].at,30);
    assert.ok(v.forced&&v.withdrew&&!v.dead&&!v.up);
  }
});
test('二转四真伤示例应从回台点避开两次接触，预留一格，保持压力复算可执行',()=>{
  const x=b.context({name:'魂灵朝谒',growth:30,tier:2,kit:2});
  const o={tactics:true,charged:false,dp:40,until:160,reserve:1,
    clear:6,killed:80,protect:2,showChoices:true,evade:true};
  const plans=J.solve(x,o),r=plans[plans.prefer];
  assert.equal(plans.prefer,'chosen');
  assert.equal(S.coord(r.set.path.loc.pos),'H8');
  assert.equal(plans.base.shot.fall,null);near(r.shot.fall,139+16/30);
  const p=r.shot.party.find(q=>q.kind==='melt'),c=p.casts[0];
  assert.equal(S.coord(p.m.pos),'G9');
  near(c.at,53+26/30);assert.equal(c.hits,32);
  assert.equal(p.tokens.length,2);assert.equal(Math.round(30*p.tokens[1].at)-Math.round(30*c.at),450);
  const covered=r.set.rides.flatMap(w=>w.intervals)
    .filter(w=>w.key===p.m.key&&w.start>=c.at&&w.end<c.end&&!w.uncertain);
  assert.equal(covered.length,2);
  assert.ok(!p.dead&&p.withdrew&&p.end>c.end);
  for(const sample of r.samples)b.audit(r.set,sample.shot);
  assert.equal(r.variants.length,4);
  assert.ok(r.variants.find(v=>v.active).worst<r.variants.find(v=>v.swap.length===1).worst);
  assert.ok(structuredClone(r).shot.life.length>0);
});

test('魂灵朝谒 · 返还技力受上限和重构体限制，维娜的真伤只在首秒提高',()=>{
  function actor(items,index,options={}){
    const c=bench(items);
    const opts={charged:true,tactics:true,until:120,dp:18,...options};
    const set=J.setup(c,Q.displacement(c,null,opts),opts);
    set.line.pulses=[];
    const all=J.choices(set,c.crew[index]);
    const m=index?all[0]:all.find(m=>S.coord(m.pos)==='G6'&&S.coord(m.core.pos)==='F7');
    return J.scoreShot(set,[m]).party[0];
  }
  const q=actor(['衣卡兹'],1),a=actor(['衣卡兹'],2),m=actor(['衣卡兹'],0);
  near(q.casts[0].refund,30);near(q.casts[1].at,45);near(q.casts[2].at,120);
  assert.equal(a.casts.length,1);assert.equal(a.casts[0].refund,undefined);
  near(m.casts[0].refund,15);near(m.casts[1].at,25.1);
  assert.equal(actor(['衣卡兹'],0,{second:false}).casts[1].at>=25.8,true);
  const p=actor(['绿叶菜罐头','叙拉古人的愤怒'],1),base=actor([],1);
  assert.equal(p.casts[0].burstShots,2);
  assert.equal(p.casts[1].burstShots,1);
  near(p.casts[0].damage-base.casts[0].damage,2*(p.casts[1].damage-base.casts[1].damage));
});
