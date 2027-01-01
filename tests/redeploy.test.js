'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('../docs/redeploy.js');
const H=require('../docs/hud.js');
const V=require('../docs/vision.js');

// A repeatable texture, not an operator image. The visible card and the
// cooldown card differ by an affine tint, circle, digits and fee area.
function tile(cold,seed=1){
  const w=128,data=new Uint8ClampedArray(w*w*4);
  for(let y=0;y<w;y++)for(let x=0;x<w;x++){
    const f=x/w,g=y/w,t=(y*w+x)*4;
    const v=120+50*Math.sin(f*19+seed*4*g)+37*Math.cos(g*31+f*7*seed)+16*Math.cos(f*15+g*19*seed);
    const r=Math.hypot(x-64,y-71);
    if(!cold)data.set([v,v,v,255],t);
    else if(Math.abs(r-35)<4||Math.abs(y-72)<10&&Math.abs(x-64)<25||y<31)data.set([245,245,245,255],t);
    else data.set([60+.15*v,.15*v,.15*v,255],t);
  }
  return {width:w,height:w,data};
}
const light=tile(false),dark=tile(true);
const name='星熊';
const known={accepted:true,items:[{name,score:.99}]};
const blank={accepted:false,items:[]};
function hand(cold,props={},meter={}){
  return {dp:99,slots:4,fade:1,meter:{defeated:0,total:18,...meter},cards:[
    {job:'重装',fee:cold?25:17,cooldown:cold,coolTicks:cold?664:null,
      box:[0,0,128,128],hit:cold?blank:known,...props}
  ]};
}
function memorized(props={},twice=false){
  const s=R.session(),ref=hand(false,{steady:true,...props});
  if(twice)ref.cards.push({...ref.cards[0]});
  s.apply(light,ref,400);
  s.learn(light,ref);
  return s;
}

test('同场头像 · 转费与乱序后按图匹配。连续两次仍不能当成立即可用',()=>{
  const s=memorized(),a=hand(true),b=hand(true);
  a.cards.unshift({box:[0,0,128,128],job:'装置或召唤物'});
  b.cards.unshift({box:[0,0,128,128],job:'装置或召唤物'});
  assert.equal(s.apply(dark,a,1000),true);
  assert.equal(a.cards[1].hit.items[0]?.name,name);
  assert.equal(a.cards[1].hit.remembered,true);
  s.apply(dark,b,1600);
  const v=H.verify(b,a);
  assert.equal(v.cards[1].steady,true);
  assert.deepEqual(H.proposed(v,{crew:[name]})[1],{name,duplicate:false,ready:false,choice:''});
  s.clear();
  const next=hand(true);s.apply(dark,next,2200);
  assert.equal(next.cards[0].hit.accepted,false);
});
test('同场头像 · 只参考连续确认且不重名的正常卡片',()=>{
  for(const s of [memorized({steady:false}),memorized({hit:{...known,accepted:false}}),
      memorized({fee:null}),memorized({cooldown:true}),memorized({},true)]){
    const b=hand(true);
    s.apply(dark,b,1000);
    assert.equal(b.cards[0].hit.accepted,false);
  }
});
test('同场头像 · 冲突、空白、费用回退和同职业其他图案不借用上次姓名',()=>{
  for(const [input,opts] of [[tile(true,17),{}],[light,{}],[dark,{fee:16}],[dark,{fee:null}],
      [dark,{job:'装置或召唤物'}],[dark,{job:'先锋'}],[dark,{job:null}],
      [dark,{hit:{accepted:true,items:[{name:'塞雷娅',score:.96}]}}],
      [dark,{hit:{...blank,veto:'塞雷娅'}}]]){
    const b=hand(true,opts);
    memorized().apply(input,b,900);
    assert.equal(b.cards[0].hit.accepted,false);
    assert.deepEqual(b.cards[0].hit.items,[]);
  }
});
test('同场头像 · 分辨率变化、计数倒退、长间隔和不明画面都会清除',()=>{
  for(const [input,b,at] of [[dark,null,1600],[dark,{ambiguous:true},1600],[dark,{...hand(true),meter:null},1600],
      [dark,hand(true,{}, {total:17}),1600],[dark,hand(true),1600],[dark,hand(true),5000],
      [dark,hand(true),450],[{...dark,height:127},hand(true),1600]]){
    const s=memorized();
    s.apply(dark,hand(true,{},{defeated:1}),1000);
    assert.equal(s.apply(input,b,at),false);
    const next=hand(true);
    s.apply(dark,next,at+500);
    assert.equal(next.cards[0].hit.accepted,false);
  }
});
test('同场头像 · 即便画面连续，超过五分钟也不复用',()=>{
  const s=memorized();
  for(let t=1000;t<=300000;t+=2000)s.apply(dark,{...hand(true),cards:[]},t);
  const b=hand(true);
  assert.equal(s.apply(dark,b,301000),true);
  assert.equal(b.cards[0].hit.accepted,false);
});
test('冷却头像 · 七个位置核对，费用区和中心变化不参与打分，弱预测隐去姓名',()=>{
  const c=hand(true).cards[0],book={units:{星熊:{job:'重装'}}};
  const calls=[];
  let score=.96;
  const fake={...V,rank:()=>[{name,score}]};
  const net={infer:x=>{calls.push(x);return [];}};
  const result=R.identify(fake,dark,c,1,net,book);
  assert.equal(result.accepted,true);
  assert.equal(result.items[0].name,name);
  assert.equal(calls.length,7);
  for(const x of calls){
    for(let j=0;j<32;j++)for(let i=0;i<32;i++){
      if(j>=9&&Math.hypot(i-15.5,j-17.1)>=10.45)continue;
      assert.equal(x[(j*32+i)*3],0);
    }
  }
  for(const [a,b,s] of [[dark,{job:'医疗'},.96],[dark,{job:null},.99],[dark,{},.85],
      [light,{},.99],[dark,{job:'装置或召唤物'},1]]){
    score=s;
    const r=R.identify(fake,a,{...c,...b},1,net,book);
    assert.equal(r.accepted,false);
    assert.deepEqual(r.items,[]);
  }
});
