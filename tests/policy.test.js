'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {P,W,SPLITS,sample}=require('../tools/policy/cases.cjs');
const L=require('../docs/decision');
const data=require('../docs/policy-weights');
const net=L.compile(data);
const compare=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,String(x)+' / '+String(y));
test('训练、调参与验收关卡互斥，同关的全部变体一起留出',()=>{
  for(const split of ['train','tune','test']){
    const pool=SPLITS[split];
    for(let i=0;i<pool.length;i++){
      assert.equal(sample(split,i).name,sample(split,i+pool.length).name);
    }
  }
  assert.equal(new Set([...SPLITS.train,...SPLITS.tune,...SPLITS.test]).size,57);
  assert.equal(SPLITS.train.length,35);
  for(const n of ['朝谒','魂灵朝谒','授法','轻舟共渡'])assert.ok(SPLITS.test.includes(n));
});
test('本机模型输入维度、前向验算与多次调用一致',()=>{
  const zero=new Float64Array(52);
  compare(net.predict(zero),.18460276782755108);
  assert.ok(Number.isFinite(net.predict(zero.fill(.4))));
  assert.ok(Number.isNaN(net.predict([0])));
  compare(net.predict(zero.fill(0)),.18460276782755108);
  assert.deepEqual(data.layers.map(l=>l.weights.length),[32,16,1]);
  assert.equal(data.groups,9095);
  assert.equal(data.samples,121584);
});
test('三路比较保护原方案及扩搜结果，快速模式保留原算法，压力条件不改写场景',()=>{
  const flags=new Set();
  for(const i of [0,1,2,5,8,20]){
    const x=sample('tune',i),start=JSON.stringify(x.scene.routes.map(r=>[r.event.key,r.enter,r.eta]));
    const opts={...x.opts,width:3,probes:1,fps:10};
    const out=L.solve(x.scene,x.crew,opts,net);
    const {summary:t}=out;
    flags.add(t.use);
    const quick=L.solve(x.scene,x.crew,{...opts,ruleOnly:true},net);
    assert.equal(quick.summary,undefined);
    assert.deepEqual(L.compact(quick.answer),t.regular);
    assert.deepEqual(L.compact(out.answer),t.use?t.next:t.control);
    assert.deepEqual(t.control,t.wideUse?t.wide:t.regular);
    assert.deepEqual(t.selected,L.compact(out.answer));
    assert.ok(L.noMoreLoss(t.selected,t.control));
    assert.ok(L.noMoreLoss(L.compact(out.answer),t.regular));
    for(const [j,p] of t.probes.entries()){
      assert.ok(L.noMoreLoss(t.chosen[j],p.base));
      assert.ok(L.noMoreLoss(p.base,p.initial));
    }
    if(t.use){
      assert.ok(t.safe);
      assert.ok((t.next.first??Infinity)>=(t.control.first??Infinity)-1e-6);
    }
    assert.equal(JSON.stringify(x.scene.routes.map(r=>[r.event.key,r.enter,r.eta])),start);
    assert.ok(out.answer.team.every(p=>x.crew.some(u=>u.name===p.u.name)));
  }
  assert.deepEqual([...flags].sort(),[false,true]);
});
test('无法按要求部署时保留冲突信息，模型不能擅自改动锁定格',()=>{
  const x=sample('tune',0);
  const opts={...x.opts,width:2,probes:1,fps:5};
  const q=P.rank(x.scene,x.crew,opts);
  const first=W.choose(q,opts).best.trial.moves[0];
  const pin={name:first.spec.u.name,key:first.key,dir:first.dir,at:first.at,cast:first.cast};
  const out=L.solve(x.scene,x.crew,{...opts,pins:[pin]},net);
  const m=out.answer.trial.moves[0];
  assert.deepEqual([m.spec.u.name,m.key,m.dir,m.at],[pin.name,pin.key,pin.dir,pin.at]);
  const blocked=L.solve(x.scene,x.crew,{...opts,pins:[{...pin,key:-1}]},net);
  assert.ok(blocked.conflict);
  assert.equal(blocked.summary,undefined);
});

test('多轮复核 · 保留单轮挑选的站位作为对照，两边都用多轮战斗测漏怪',()=>{
  const B=require('../tools/policy/rotation-check.cjs');
  const seen=new Set();
  for(const i of [5,18,31]){
    const x=B.fixture(i,3747251,'test');
    const opts={...x.opts,auditRotations:true};
    const result=L.solve(x.scene,x.crew,opts,net);
    const a=result.rotations;
    assert.ok(a);
    seen.add(a.reason);
    const choose=a.reason==='improved';
    const output=L.compact(result.answer);
    assert.deepEqual(output,choose?a.after:a.before);
    assert.ok(L.noMoreLoss(output,a.before));
    assert.ok(result.answer.team.some(p=>p.rounds));
    for(const [j,test] of a.probes.entries()){
      assert.deepEqual(a.chosen[j],choose?test.other:test.base);
      assert.ok(L.noMoreLoss(a.chosen[j],test.base));
    }
    if(!choose)assert.equal(result.summary,null);
    if(a.reason==='stress')assert.ok(a.probes.some(v=>!v.pass));
    assert.equal(structuredClone(result).answer.gaps.length,output.leaks);
  }
  assert.deepEqual([...seen].sort(),['improved','nominal','stress']);
});
