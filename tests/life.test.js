'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
for(const name of ['facts','profiles','unit-effects'])require('../docs/'+name);
const E=require('../docs/engine'),F=require('../docs/field'),M=require('../docs/operators');
const O=require('../docs/offer-rules'),R=require('../docs/relic-gains');
const W=require('../docs/pressure'),C=require('../docs/combat'),L=require('../docs/lotus');
const {FACTS:db,RLProfiles:book,RLEffects:rules}=window;
const model=O.create({Engine:E,Field:F,Ops:M,db,book,rules});
const squad=['伊内丝','逻各斯','维什戴尔','黍','山','夜莺'];
const details=Object.fromEntries(squad.map(name=>[name,{phase:2,level:90,trust:100,potential:1,
  skill:['伊内丝','山'].includes(name)?2:3,rank:10,known:true}]));
const relics=['国王的新枪','国王的延伸','魔王的旗帜','魔王的床榻','魔王的祭器','湖中神盾'];
const state={squad,name:'朝谒',details,d:18,depth:5,roles:{},relics,ore:0};
const choices=['诸王的冠冕','老蒲扇'];
const full={current:1,max:1,shield:'yes'};
function compare(life,opts={},names=choices,more={}){
  return model.compare({...state,...opts},'choice',names,{life,...more});
}

test('两套互不排斥，1/1 全开，1/3 只有国王，2/2 只有魔王，2/3 均不激活',()=>{
  const copy=structuredClone(state);
  for(const [current,max,atk,speed,rate] of [[1,1,1598,180,3.6],[1,3,1598,150,1.6],[2,2,639,130,3.6],[2,3,639,100,1.6]]){
    const r=compare({current,max,shield:'yes'});
    assert.deepEqual(O.advise(r,'attack').indices,[current===1?0:1]);
    assert.equal(O.between(r,'attack'),null);
    const p=r.lines[0].after.units[0],v=p.v;
    assert.equal(v.atk,atk);assert.equal(v.speed,speed);
    assert.equal(v.hp,Math.round(p.baseValues.hp*rate));
    assert.equal(v.def,Math.round(p.baseValues.def*(max===current?1.2:1)));
    assert.equal(v.res,p.baseValues.res+(max===current?10:0));
    assert.equal(r.lines[1].after.units[0].v.atk,1022);
    assert.equal(p.used.filter(s=>s==='国王的延伸').length,current===1?1:0);
  }
  assert.deepEqual(state,copy);
});
test('套装只点算不同成员，第三件替代基础倍率，交换时从新背包重算',()=>{
  for(const group of [R.king,R.fiend]){
    const base=group.find(n=>rules[n]?.[0]?.suit);
    const rule=rules[base][0];
    assert.deepEqual(new Set(rule.members),new Set(group));
    const team=group.filter(n=>n!==base);
    for(let k=0;k<=3;k++){
      const rest=team.slice(0,k);
      const r=compare(full,{relics:rest.concat(rest)},[base,'老蒲扇']);
      const f=r.lines[0].after.units[0].field;
      assert.equal(f[rule.suit==='king'?'atkPct':'hpPct'],k>=2?rule.boost:rule.atkPct??rule.hpPct);
    }
  }
  const swap=model.compare({...state,relics:[]},'exchange',['魔王的旗帜','魔王的祭器','魔王的床榻'],{life:full});
  assert.equal(swap.before.units[1].field.hpPct,2);
  assert.equal(swap.lines[0].after.units[1].field.hpPct,.8);
  assert.ok(swap.lines[0].delta.table[0].entries.some(e=>e.label==='生命'));
});
test('同职业不重复加层，未确认上限不套用满血，开战护盾单独确认',()=>{
  const r=compare({current:1},{squad:['伊内丝','桃金娘','夜莺']});
  assert.equal(O.advise(r,'attack').indices,undefined);
  const u=r.lines[1].after.units[0];
  assert.equal(u.v.speed,u.baseValues.speed+50);
  assert.equal(u.v.hp,u.baseValues.hp);
  assert.equal(u.field.atkPct,.2);
  assert.equal(u.protocols.find(t=>t.name==='老蒲扇').count,2);
  assert.ok(r.report.unknown.includes('湖中神盾'));
  const one=compare({current:1},{relics:[]});
  assert.equal(one.lifePending,false);
  const invalid=compare({current:2,max:1,shield:'yes'});
  assert.ok(invalid.report.error);
  assert.deepEqual(invalid.report.active,['湖中神盾']);
  assert.equal(O.advise(invalid,'attack').indices,undefined);
  assert.equal(O.between(invalid),null);
});
test('换节点、重新开局和移除最后一件相关物品不保留旧读数',()=>{
  const cfg={life:full,growth:{atk:20}};
  const blank={current:null,max:null,shield:''};
  assert.deepEqual(F.battle(cfg,rules,relics).life,full);
  assert.deepEqual(F.battle(cfg,rules,['国王的延伸']).life,{...full,shield:''});
  assert.deepEqual(F.battle(cfg,rules,['湖中神盾']).life,{...blank,shield:'yes'});
  assert.deepEqual(F.battle(cfg,rules,relics,true).life,blank);
  assert.deepEqual(F.persistent(cfg,rules).life,blank);
  assert.deepEqual(F.config({life:{current:'1',max:Infinity,shield:true}},rules).life,blank);
  assert.deepEqual(F.config({life:{current:0,max:0,shield:'no'}},rules).life,{...blank,shield:'no'});
});
test('获取后的生命变化必须显式选择立即开战，之前拿到的收益不重复结算',()=>{
  const alt={current:2,max:3,shield:'no'};
  assert.deepEqual(O.grantLife(F,alt,'王命凡形'),full);
  assert.deepEqual(O.grantLife(F,alt,'国王的铠甲'),{current:null,max:3,shield:'yes'});
  assert.deepEqual(O.grantLife(F,alt,'特殊抑制器'),{current:5,max:5,shield:'no'});
  assert.deepEqual(O.grantLife(F,alt,'阿卡胡拉饭碗'),{current:3,max:3,shield:'yes'});
  const names=['湖中神盾','长生者之证'];
  const opts={relics:['魔王的祭器']};
  const fixed=compare({...full,shield:'no'},opts,names);
  const now=compare({...full,shield:'no'},opts,names,{immediate:true});
  assert.equal(fixed.lines[0].after.units[0].field.hpPct,.8);
  assert.equal(fixed.lines[1].after.units[0].field.hpPct,.8);
  assert.equal(now.lines[0].after.units[0].field.hpPct,1.4);
  assert.equal(now.lines[1].after.units[0].field.hpPct,.8);
  assert.deepEqual(O.advise(now,'hp').indices,[0]);
  assert.equal(O.between(now,'hp'),null);
});

test('萨卡兹主题提升生命上限时，当前值先获得等量生命，再结算单独的治疗',()=>{
  for(const [name,amount] of [['热水壶',1],['特殊抑制器',2],['石像鬼塑像',3],['血魔的寝床',4],['长生者之证',6]]){
    assert.deepEqual(O.grantLife(F,full,name),{current:1+amount,max:1+amount,shield:'yes'});
    const v=O.grantLife(F,{current:1,max:6},name);
    assert.equal(v.current,1+amount+(name==='特殊抑制器'?2:0));
    assert.equal(v.max,6+amount);
  }
  assert.deepEqual(O.grantLife(F,{current:1},'长生者之证'),{current:7,max:null,shield:''});
  assert.deepEqual(O.grantLife(F,{max:9},'长生者之证'),{current:null,max:15,shield:''});
  const names=['长生者之证','老蒲扇'];
  const r=compare(full,{},names,{immediate:true});
  assert.equal(r.lines[0].after.field.life.current,7);
  assert.equal(r.lines[0].after.field.life.max,7);
  assert.ok(r.lines[0].after.report.active.includes('魔王的祭器（三件套）'));
  assert.ok(r.lines[0].after.report.off.includes('国王的新枪'));
  assert.equal(r.lines[0].after.units[0].v.hp,r.lines[1].after.units[0].v.hp);
  assert.equal(r.lines[0].after.units[0].v.speed,r.lines[1].after.units[0].v.speed-50);
  const swap=model.compare({...state,relics:[...relics,'长生者之证']},'exchange',['长生者之证'],{life:full,immediate:true});
  assert.deepEqual(swap.lines[0].after.field.life,full);
});

test('每 2 秒加技力，混乱只影响自然回复，技能结束后保留首个部署刻度',()=>{
  assert.equal(C.recharge(6,1,2),4);
  assert.equal(C.recharge(5,.8,2),4);
  assert.equal(C.recharge(2,1,2,1.5),1);
  assert.equal(C.recharge(2,1,2,2),2);
  assert.equal(C.recharge(1,1,2,1.95),2/30);
  for(const cost of [NaN,Infinity,1e22])assert.equal(C.recharge(cost,1,2),null);
  const first=compare(full,{confusion:true}).before.units[0];
  assert.equal(first.skill.rate,.8);
  assert.equal(first.skill.delay,C.recharge(first.skill.need,.8,2));
  const attack=compare(full,{squad:['能天使'],details:{能天使:{skill:1}}}).before.units[0];
  assert.equal(attack.skill.source,'hit');
  assert.equal(attack.skill.delay,null);
});
test('普通关压力复核和首领逐帧推演都在部署满两秒回血一次，提前倒下不能复活',()=>{
  const src=compare(full).before.units[0];
  const u={...src,v:{...src.v,hp:1000,res:0},start:500};
  const spec=L.describe(u);
  const move={spec,at:.5,start:1,idle:new Set(),active:new Set(),form:spec.active,key:64};
  assert.equal(C.pulseHP(u,0,1.99),0);assert.equal(C.pulseHP(u,1.99,2),30);
  assert.equal(C.pulseHP(u,2,6),60);
  const life=(until,fps)=>W.measure({moves:[move]},{rows:[],until},{fps}).team[0].life;
  for(const fps of [1,10,30]){
    assert.equal(life(2.49,fps),500);
    assert.equal(life(3,fps),530);
    assert.equal(life(5,fps),560);
  }

  const ranged=power=>{
    const at=74/30,visits=[{start:at,end:10,key:0,pos:[0,0]}];
    const row={weight:1,visits,enter:at,eta:10,enemy:{power,interval:30,health:1e5},
      event:{unit:{ranged:true,radius:2,damage:'arts'}}};
    return W.measure({moves:[{...move,pos:[0,1]}]},{rows:[row],until:4.5},{fps:30}).team[0];
  };
  assert.equal(ranged(499).life,61);
  assert.equal(ranged(500).end,74/30);
  assert.ok(ranged(500).dead);

  const shot=(damage,direct)=>L.focus([move],{health:1e6},[],[{t:74,damage}],{
    steps:135,cold:true,tactics:true,mod:{},rules:direct?{
      create:()=>({clock(){},act(){},shock(){},stop(){}})}:null
  }).party[0];
  for(const direct of [false,true]){
    assert.equal(shot(499,direct).hp,61);
    const ko=shot(500,direct);
    assert.ok(ko.dead);
    assert.equal(ko.hp,0);
  }
});
