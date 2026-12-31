'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const Session=require('../docs/observations')
const Belt=require('../docs/belt')
const V=require('../docs/vision')

const hit=(first,over={})=>({
  first,h:{phase:2,level:86,skill:3,selected:true,secret:'raw pixels'},
  result:{accepted:true,items:[{name:first,score:.96}]},...over
})

test('连续两帧一致才暂存，跳过招募、强化版、遮挡、重复与低分',()=>{
  const q=Session.create(),ok=hit('逻各斯')
  assert.equal(q.observe('operator',[ok]).total,0)
  assert.equal(q.observe('operator',[ok,hit('白金',{candidate:true})]).offer,true)
  assert.equal(q.observe('operator',[ok]).total,0)
  assert.equal(q.observe('operator',[ok,ok]).total,0)
  assert.equal(q.observe('operator',[ok]).total,0)
  assert.equal(q.observe('operator',[ok]).added,1)
  assert.deepEqual(q.values(),[{name:'逻各斯',hit:{first:'逻各斯',h:{phase:2,level:86,skill:3}}}])
  assert.equal(q.observe('operator',[ok]).added,0)
  assert.throws(()=>q.add('relic',[]))
  q.clear()
  const relics=[hit('地形图',{multi:true}),hit('演出用香水',{result:{obscured:true,accepted:true}}),
    hit('原始痕迹',{result:{accepted:false}}),hit('希望时代的涂鸦')]
  q.observe('relic',relics)
  assert.equal(q.observe('relic',relics).added,1)
  assert.deepEqual(q.values(),[{name:'希望时代的涂鸦',hit:{first:'希望时代的涂鸦',h:{}}}])
})

test('翻页保留已确认项，练度变化重计，移除后不自动收回',()=>{
  const q=Session.create(),a=hit('逻各斯'),b=hit('维什戴尔')
  const low=hit('维什戴尔',{h:{...b.h,level:83}})
  const unselected=hit('流明',{h:{...b.h,selected:false}})
  q.observe('operator',[a,b,unselected],true)
  assert.equal(q.observe('operator',[a,low,unselected],true).total,1)
  assert.equal(q.observe('operator',[b]).total,1)
  assert.equal(q.observe('operator',[b]).total,2)
  q.remove('维什戴尔')
  q.observe('operator',[b])
  assert.equal(q.observe('operator',[b]).total,1)
  q.add('operator',[{name:'维什戴尔',hit:low}])
  q.observe('operator',[b])
  q.observe('operator',[b])
  assert.equal(q.values()[1].hit.h.level,83)
  q.reset()
  assert.equal(q.observe('operator',[unselected]).total,2)
  assert.equal(q.observe('operator',[unselected]).total,3)
  q.clear()
  assert.deepEqual(q.values(),[])
})

test('暂存前抹去未核对属性，手动更名不继承旧等级，同系列按新选择替换',()=>{
  const q=Session.create()
  q.add('operator',[{name:'维什戴尔',hit:hit('逻各斯')},{name:'能天使',hit:hit('能天使',{inconsistent:true})}])
  for(const v of q.values())assert.deepEqual(v.hit.h,{})
  q.clear()
  q.add('relic',[{name:'地形图-α'},{name:'希望时代的涂鸦'}])
  assert.deepEqual(q.merge('relic',[{name:'地形图-β'}]).map(v=>v.name),['地形图-β','希望时代的涂鸦'])
  assert.equal(q.values()[0].name,'地形图-α')
  q.remove('地形图-α')
  assert.equal(q.kind(),'relic')
  q.remove('希望时代的涂鸦')
  assert.equal(q.kind(),'')
})

test('末格特征不会触发预选，空白、相似候选、明显候选分开处理',()=>{
  for(const [hi,lo,count,clear] of [[.80,.61,0,false],[.88,.86,2,false],[.93,.73,2,true]]){
    const r=Belt.review([{name:'甲',score:hi},{name:'乙',score:lo}])
    assert.equal(r.items.length,count)
    assert.equal(r.clear,clear)
    assert.equal(r.accepted,false)
    assert.equal(r.obscured,true)
  }
  assert.throws(()=>Belt.decode(new Uint8Array(1),['甲']))
  const size=64,rgba={width:size,height:size,data:Buffer.alloc(size*size*4)}
  assert.equal(Belt.find(rgba),null)
  assert.deepEqual(Belt.review(Belt.partial(null,rgba)).items,[])
})

test('三路图标识别要求名称一致，严重压缩由专门模型复核',()=>{
  const r=(score,name='甲')=>({items:[{name,score}]})
  assert.equal(V.combineRelic(r(.98),r(.97),r(.96)).accepted,true)
  assert.equal(V.combineRelic(r(.90),r(.24),r(.99)).accepted,true)
  assert.equal(V.combineRelic(r(.98),r(.98),r(.99,'乙')).accepted,false)
  assert.equal(V.combineRelic({items:[]},r(.94),r(.99)).accepted,false)
  assert.equal(V.combineRelic({items:[]},{items:[]},{items:[]}).accepted,false)
})

test('技能角标变化会重计，专三只随精二暂存',()=>{
  const q=Session.create()
  const r=(rank,phase=2)=>hit('维什戴尔',{h:{phase,skill:3,rank,level:72}})
  q.observe('operator',[r(7)])
  assert.equal(q.observe('operator',[r(10)]).total,0)
  assert.equal(q.observe('operator',[r(10)]).total,1)
  assert.equal(q.values()[0].hit.h.rank,10)
  q.clear()
  q.add('operator',[{name:'维什戴尔',hit:r(10,1)}])
  assert.equal(q.values()[0].hit.h.rank,undefined)
  q.clear()
  assert.equal(q.observe('operator',[r(7),r(7)]).duplicates,1)
})

test('只有清晰且唯一的粗下划线才指示携带技能，招募面板须覆盖足够宽度',()=>{
  const C=require('../docs/cards')
  const image={width:410,height:210,data:Buffer.alloc(410*210*4)}
  const at={x:60,y:115,s:1}
  function rect(a,b,w,h,c=[255,255,255]){
    for(let i=0;i<w;i++)for(let j=0;j<h;j++){
      image.data.set(c,4*((at.y+b+j)*image.width+at.x+a+i))
    }
  }
  rect(-2,-6,4,12)
  for(let j=0;j<3;j++)rect(126+57*j,-11,50,1)
  assert.equal(C.readCard(image,at).skill,0)
  rect(160,-30,20,10,[240,165,23])
  assert.equal(C.readCard(image,at).recruit,false)
  rect(155,-30,50,10,[240,165,23])
  assert.equal(C.readCard(image,at).recruit,true)
  rect(240,-11,50,3)
  assert.equal(C.readCard(image,at).skill,3)
  assert.equal(C.readCard(image,at).recruit,false)
  rect(183,-11,50,3)
  assert.equal(C.readCard(image,at).skill,0)
})
