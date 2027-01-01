'use strict'
const assert=require('node:assert/strict')
const {test}=require('node:test')
const T=require('../docs/relic-tiers')
const O=require('../docs/observations')
const V=require('../docs/vision')
const C=require('../docs/relic-shape')
global.window=global
require('../docs/models')

test('图形校验覆盖 290 个藏品本体与 6 种支援。相似图标保留候选但需手选',()=>{
  const binary=s=>Buffer.from(s,'base64'),read=s=>V.load(binary(s))
  const labels=read(RLRelics).names.slice(1).map(q=>q[1])
  const extra=read(RLSupport).names.slice(1).map(q=>q[1])
  assert.deepEqual(extra,T.devices.map(q=>q.name))
  assert.equal(labels.length,290)
  assert.deepEqual(read(RLAnchor).names.slice(1).map(q=>q[1]),labels)
  for(const net of [RLDetail,RLClipped,RLTray]){
    const model=read(net)
    assert.equal(model.side,32)
    assert.deepEqual(model.names,read(RLRelics).names)
  }
  assert.equal(read(RLCorner).names.length,9)
  const map=C.decode(binary(RLContour),labels.concat(extra))
  assert.equal(map.size,296)
  assert.throws(()=>C.decode(binary(RLContour).subarray(3),labels.concat(extra)))
  assert.throws(()=>C.decode(binary(RLContour),labels.concat(extra.slice(1),labels[0])))
  const known=Array.from(map).filter(([,row])=>row.tone[25])
  assert.equal(known.length,12)
  assert.ok(known.some(([name])=>name==='国王的延伸'))
  const pick={accepted:true,items:[{name:known[0][0],score:.99}]}
  const reject=C.review(pick,{collision:true},64)
  assert.equal(reject.accepted,false)
  assert.deepEqual(reject.items,pick.items)
  assert.match(reject.reason,/其他主题/)
})

test('颜色和轮廓只能降级，不能把空白、遮挡或低分改成高分',()=>{
  const q={accepted:true,items:[{name:'示例'}]}
  const f={distance:48,strength:45,expected:51,focus:.87,degrees:3,overlap:.98}
  assert.equal(C.review(q,f,60).accepted,true)
  for(const patch of [{distance:115},{strength:3},{overlap:.68},{degrees:53}]){
    assert.equal(C.review(q,{...f,...patch},60).accepted,false)
  }
  assert.equal(C.review({...q,accepted:false},f,60).accepted,false)
  assert.equal(C.review({...q,accepted:false,obscured:true},f,60).accepted,false)
  assert.equal(C.review(q,{...f,strength:8,expected:8,overlap:.2},60).accepted,true)
  assert.equal(C.review(q,null,60).accepted,false)
  assert.equal(V.identifyDevice(null,null,[0,0,64,64]),null)
  const crown=V.load(Buffer.from(RLSupport,'base64'))
  assert.equal(V.identifyDevice(crown,{width:64,height:64,data:new Uint8Array(64*64*4)},[0,0,64,64]),null)
})

test('小图补判要求三次裁剪一致，普通图、相似书封和小图抖动不会补成高分',()=>{
  const q={items:[{name:'统帅肖像',score:.78}],accepted:false}
  const m={name:'统帅肖像',similarity:.8,margin:.31,votes:3}
  assert.equal(V.verifyRelic(q,m,null,32).accepted,true)
  assert.equal(V.verifyRelic(q,m,null,48).accepted,false)
  assert.equal(V.verifyRelic(q,{...m,votes:2},null,32).accepted,false)
  assert.equal(V.verifyRelic({...q,reason:'小图位置敏感，待核对'},m,null,32).accepted,false)
  const name='断杖-凝神'
  assert.equal(V.verifyRelic({accepted:false,items:[{name,score:.99}]},{...m,name},null,32).accepted,false)
  const icon={accepted:true,items:[{name:'残弩-突破',score:.76},{name:'折戟-突破',score:.19}]}
  const mark={role:'折戟',score:.99,votes:3}
  const reviewed=V.checkCorner(icon,mark)
  assert.equal(reviewed.accepted,false)
  assert.equal(reviewed.items[0].name,'折戟-突破')
  assert.equal(V.checkCorner(icon,{...mark,role:'残弩'}).accepted,true)
  assert.equal(V.checkCorner(icon,{...mark,role:'残弩',votes:1}).accepted,false)
  assert.equal(icon.items[0].name,'残弩-突破')
})

test('支援只占一个位置。连续识图不合并相互冲突的两格，也不替换手选结果',()=>{
  const a='支援补给站',b='支援起重机',c='支援轰隆隆'
  const hit=first=>({first,result:{accepted:true}})
  assert.equal(T.conflict(b,[a]),true)
  assert.equal(T.conflict(b,[b]),false)
  assert.deepEqual(T.unique([a,'地形图','巴别塔誓言',b,'地形图-γ']),[b,'地形图-γ','巴别塔誓言'])
  const q=O.create()
  for(let i=0;i<2;i++)assert.equal(q.observe('relic',[hit(a),hit(b)]).total,0)
  assert.equal(q.observe('relic',[hit(a)]).total,0)
  assert.equal(q.observe('relic',[hit(b)]).total,0)
  assert.equal(q.observe('relic',[hit(b)]).total,1)
  q.add('relic',[{name:c}])
  for(let i=0;i<3;i++)q.observe('relic',[hit(b)])
  assert.deepEqual(q.values().map(v=>v.name),[c])
  assert.deepEqual(q.merge('relic',[{name:a}]).map(v=>v.name),[a])
})

test('背包预览列出替换双方，同名刷新不重复加入且不改原数组',()=>{
  const bag=['支援地雷组','地形图','希望时代的涂鸦']
  const selected=['地形图-γ','支援轰隆隆','支援雾机','原始痕迹','希望时代的涂鸦']
  const result=T.plan(bag,selected)
  assert.deepEqual(result.next,['支援雾机','地形图-γ','希望时代的涂鸦','原始痕迹'])
  assert.deepEqual(result.changes,[{from:'地形图',to:'地形图-γ'},{from:'支援地雷组',to:'支援雾机'}])
  assert.deepEqual(result.kept,['希望时代的涂鸦'])
  assert.deepEqual(result.added,['原始痕迹'])
  assert.deepEqual(bag,['支援地雷组','地形图','希望时代的涂鸦'])
  assert.deepEqual(T.plan(result.next,result.next).added,[])
})

test('扩大取样限制在本格，旁边的白色图案不能带来多票',()=>{
  const img={width:100,height:100,data:new Uint8ClampedArray(40000).fill(255)}
  for(let y=20;y<80;y++)for(let x=20;x<80;x++){
    const k=(y*100+x)*4
    img.data.fill(0,k,k+3)
  }
  const rect=[20,20,60,60]
  assert.ok(V.sample(img,rect,1.27,.105,0,48).contrast>0)
  assert.ok(V.sample(img,rect,1.27,.105,0,48,true).input.every(v=>v===-1))
  let calls=0
  const net={names:[['other',''],['relic','投币玩具'],['relic','先锋-尖兵']],side:48,
    infer(input,cosine){
      assert.equal(cosine,true)
      assert.ok(input.every(v=>v===-1))
      calls++
      return Float32Array.of(.1,.72,.12)
    }}
  const original={accepted:true,items:[{name:'投币玩具',score:.87}]}
  const review={...original,accepted:false}
  const check={name:'投币玩具',votes:2,similarity:.53,margin:.08}
  const result=V.recheckLarge(net,img,rect,original,review,check)
  assert.ok(result.accepted)
  assert.equal(calls,2)
  assert.equal(V.recheckLarge(net,img,[20,20,47,50],original,review,check),review)
  assert.equal(V.recheckLarge(net,img,rect,review,review,check),review)
  const strong={name:check.name,votes:3,similarity:.63,margin:.20}
  assert.ok(V.recheckLarge(net,img,rect,review,review,strong).accepted)
  assert.equal(calls,5)
  const cover={...review,items:[{name:'先锋-尖兵',score:.99}]}
  assert.equal(V.recheckLarge(net,img,rect,cover,cover,{...strong,name:'先锋-尖兵'}),cover)
  assert.equal(V.recheckLarge(net,img,rect,{...original,obscured:true},review,strong),review)
  assert.equal(calls,5)
})
