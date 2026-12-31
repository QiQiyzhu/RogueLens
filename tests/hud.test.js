'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../docs/hud');
const plan={crew:['伊内丝','维什戴尔','阿米娅'],cap:6,max:99};
const card=(name='伊内丝',fee=13,opts={})=>({fee,job:'先锋',hit:{accepted:true,items:[{name}]},...opts});


test('职业与费用均可用时，仍只为唯一的本船乘客预选',()=>{
  const entries=[card(),card('阿米娅',20),card('维什戴尔',24),card('芬',8),
    card('阿米娅',30),{job:'装置或召唤物',fee:3}];
  assert.deepEqual(H.proposed({cards:entries},plan).map(v=>v.choice),['伊内丝','','维什戴尔','','','']);
  assert.ok(H.proposed({cards:entries},plan)[1].duplicate);
  for(const c of [card(undefined,null),card('伊内丝',12,{cooldown:true}),
    card('伊内丝',12,{hit:{accepted:false,items:[{name:'伊内丝'}]}})]){
    assert.equal(H.proposed({cards:[c]},plan)[0].choice,'');
  }
  assert.equal(H.proposed({cards:[card('维什戴尔',0)]},plan)[0].choice,'维什戴尔');
});

test('连续读数只认相邻帧。职业、价格、姓名或卡位变化时重新核对',()=>{
  const current={cards:[card(),card('阿米娅',8)]};
  const match=old=>H.proposed(H.verify(current,old),plan).map(c=>c.choice);
  assert.deepEqual(match(null),['','']);
  assert.deepEqual(match(current),['伊内丝','阿米娅']);
  assert.deepEqual(match({cards:[card()]}),['','']);
  assert.deepEqual(match({cards:[card('伊内丝',12),card('阿米娅',8)]}),['','阿米娅']);
  assert.deepEqual(match({cards:[card('芬'),card('阿米娅',8,{job:'医疗'})]}),['','']);
  assert.equal(H.verify(null,current),null);
  assert.equal(current.cards[0].steady,undefined);
});

test('不勾选刚转场时，仅传卡费。确认时用空位倒推预留席位，保留实读零值',()=>{
  const rows=[{name:'',fee:'12'},{name:'伊内丝',fee:'0'}];
  const base={dp:'0',slots:'0',rows};
  assert.deepEqual(H.transfer(plan,base),{card:{伊内丝:0}});
  assert.deepEqual(H.transfer(plan,{...base,start:true}),{dp:0,reserve:6,card:{伊内丝:0}});
  assert.deepEqual(H.transfer(plan,{start:true,dp:99,slots:6}),{dp:99,reserve:0,card:{}});
  assert.deepEqual(H.transfer(plan,{start:true,dp:89,slots:2,rows}),{dp:89,reserve:4,card:{伊内丝:0}});
});

test('空栏、越界、重复名、非乘客、非十进制不覆盖原参数',()=>{
  assert.throws(()=>H.transfer(plan,{}));
  for(const value of ['',null,' ',undefined,true,Infinity,NaN,'1e1','010',-1,2.2,1000]){
    assert.throws(()=>H.transfer(plan,{rows:[{name:'伊内丝',fee:value}]}));
    assert.throws(()=>H.transfer(plan,{start:true,dp:value,slots:6}));
    assert.throws(()=>H.transfer(plan,{start:true,dp:88,slots:value}));
  }
  assert.throws(()=>H.transfer(plan,{start:true,dp:'100',slots:'5'}));
  assert.throws(()=>H.transfer(plan,{start:true,dp:50,slots:7}));
  assert.throws(()=>H.transfer(plan,{rows:[cardAsRow('阿米娅'),cardAsRow('阿米娅')]}),/重复/);
  for(const name of ['芬','__proto__','constructor','prototype']){
    assert.throws(()=>H.transfer(plan,{rows:[cardAsRow(name)]}));
  }
  function cardAsRow(name){return {name,fee:'19'};}
});

test('忽略边界不合法、信号为空和过小的帧',()=>{
  require('../docs/digits');
  globalThis.LensDigits=require('../docs/digit-reader');
  assert.equal(H.read(),null);
  for(const [width,height,length] of [[4096,1080,5],[50,50,10000],[12501,440,0],[1280,720,1280*720*4]]){
    const data=new Uint8Array(length);
    assert.equal(H.read({width,height,data}),null);
    data.fill(255);
    assert.equal(H.read({width,height,data}),null);
  }
});
