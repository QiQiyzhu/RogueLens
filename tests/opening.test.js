'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../docs/engine.js');
global.window={};require('../docs/facts.js');
const db=window.FACTS;
test('所有开局敌种分桶与原统计一致，有飞行目标的关卡能提示对空',()=>{
  for(const [name,w] of Object.entries(db.waves)){
    const s=db.stages.find(x=>x.name===name);
    const a=E.advise(s,null,{roles:{},d:15,relics:[]},db,[]);
    assert.deepEqual(w.bins,w.groups.map(g=>Object.values(g).reduce((a,b)=>a+b,0)));
    const plan=E.briefing(w,a);assert.equal(plan.length,18);
    for(const g of w.groups)for(const n of Object.keys(g))assert.ok(a.enemies.some(x=>x.name===n),n);
    if(name==='浮空城接舷战')assert.ok(plan.some(x=>x.cues.includes('准备对空')));
  }
});
test('高阻挡先核对空余格数，同时尊重三挡和四挡的不同门槛',()=>{
  const run=(name,block)=>E.advise(db.stages.find(x=>x.name===name),db.cards.find(x=>x.name===name),{d:15,block,relics:[],roles:{阻挡:1,对空:1,清杂:1}},db,[]);
  assert.ok(run('浮空城接舷战',0).unknown.includes('阻挡'));
  assert.ok(run('浮空城接舷战',2).blockers.length);
  assert.ok(run('浮空城接舷战',3).confirmed.includes('阻挡'));
  assert.ok(run('信号灯',3).missing.includes('阻挡'));
  assert.ok(run('信号灯',4).confirmed.includes('阻挡'));
});
test('不容拒绝的特雷西斯额外物法减伤，真伤不变',()=>{
  const s=db.stages.find(x=>x.name==='不容拒绝');
  const a=E.advise(s,null,{roles:{},relics:['终结的骨架'],d:15,depth:6},db,[]);
  const boss=a.enemies.find(e=>e.name==='特雷西斯，黑冠尊主');
  const hit=kind=>E.trial(boss,a,{kind,atk:1000,interval:1,count:1}).hit;
  assert.equal(hit('arts'),180);assert.equal(hit('true'),1000);
});
test('每个阵容提示的能力有效，可搜索到已收录的多字干员',()=>{
  const byName=new Set(db.roster.map(x=>x.name));
  assert.equal(byName.size,50);
  for(const x of db.roster){
    assert.ok(x.tags.every(t=>E.ROLES.includes(t)));
    assert.ok(x.url.startsWith('https://prts.wiki/'));
    if(x.name.length>1)assert.ok(E.detect(x.name,db).operators.includes(x.name),x.name);
  }
});
test('开局统计区间完整，出现数量与分桶匹配，技能不会增加积压',()=>{
  assert.equal(Object.keys(db.waves).length,56);
  for(const [name,w] of Object.entries(db.waves)){
    assert.ok(db.stages.some(x=>x.name===name));
    assert.equal(w.opening,w.bins.reduce((a,x)=>a+x,0));
    for(const rate of [0,1,3,12])for(const ready of [0,7,16,29,55,60]){
      const o=E.pressure(w.bins,{rate,ready,extra:2,duration:15});
      assert.ok(o.best.peak<=o.base.peak);
      assert.ok(o.best.start>=ready&&o.best.start+15<=90);
      assert.ok(o.choices.every(r=>r.curve.every((v,i)=>v>=0&&v<=o.base.curve[i])));
    }
  }
});
test('清杂位未就绪时仍有积压，技能窗口在合法选项中最早消峰',()=>{
  const wave=[0,4,3,...Array(15).fill(0)];
  const t=E.pressure(wave,{rate:1,extra:4,duration:5,ready:0});
  assert.equal(t.base.peak,5);assert.equal(t.best.peak,2);assert.equal(t.best.start,5);
  assert.equal(E.pressure(wave,{rate:1,extra:4,duration:5,ready:50}).base.peak,7);
  assert.equal(E.pressure(wave,{rate:1,extra:0,duration:5}).improves,false);
  assert.equal(E.pressure(wave,{duration:40,ready:60}).best,null);
  assert.throws(()=>E.pressure([1,3]));
});
test('特殊紧急修正按关名和敌人分别判定',()=>{
  function first(name,target){
    const s=db.stages.find(x=>x.name===name);
    return E.advise(s,null,{d:3,roles:{},relics:[],hard:true},db,[]).enemies.find(e=>e.name===target);
  }
  let e=first('安全检查','萨卡兹迷宫归乡者');
  assert.equal(e.health,Math.round(e.hp*1.3*db.stages.find(x=>x.name==='安全检查').emergency.hpPct/100));
  e=first('遮天蔽日','枯朽之种');assert.equal(e.power,Math.round(e.attack*1.5));
  e=first('谋求共识','魂灵涡流');assert.equal(e.armor,Math.round((e.defense+400)*1.2));
});
