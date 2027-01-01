'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const V=require('../docs/vision')
const B=require('../docs/belt')
const C=require('../docs/relic-shape')
const O=require('../docs/observations')

function syntheticBar(panel=true){
  const width=640,height=360,data=Buffer.alloc(width*height*4,4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const dx=x-67,dy=y-322
    let v=4
    if(dx>=0&&dx<46&&dy>=0&&dy<33){
      v=7
      if(panel&&dx>=9&&dx<37&&dy>=2&&dy<31)v=(dx+dy)%7===0?39:12
    }
    const p=(y*width+x)*4
    data.fill(v,p,p+3)
    data[p+3]=255
  }
  return {width,height,data}
}

const name='希望时代的涂鸦'
const ev=(over={})=>({name,votes:3,similarity:.76,margin:.33,...over})
const item=(score=.76,n=name)=>({kind:'relic',name:n,score})
const mark=(score=.91)=>({accepted:true,items:[item(score)]})
const shape=()=>({distance:42,expected:28,strength:29,overlap:.95,focus:.7,degrees:2})

test('暗色计数栏不足四级亮度差时仍以两侧边界和三段内部纹理定位',()=>{
  const img=syntheticBar(),input=Buffer.from(img.data)
  const bar=B.find(img)
  assert.ok(bar.recovered)
  assert.equal(bar.boxes.length,4)
  assert.equal(bar.scale,.5)
  assert.ok(Math.abs(bar.boxes[3][0]-209)<.5)
  assert.equal(B.find(syntheticBar(false)),null)
  for(let i=0;i<4;i++){
    const cell=B.readPixels(img,bar,i)
    assert.deepEqual(cell.rect,[0,0,32,32])
    assert.ok(cell.image.data.every((v,i)=>i%4!==3||v===255))
  }
  assert.deepEqual(img.data,input)
})

test('模糊边缘的候选连续出现也不加入背包',()=>{
  const bar={recovered:true,score:.54,scale:.5}
  const result=B.guard(bar,mark(.99))
  assert.equal(result.accepted,false)
  assert.match(result.reason,/边缘/)
  assert.equal(B.guard({...bar,score:.89},mark()).accepted,true)
  assert.equal(B.guard(null,mark()).accepted,true)
  assert.equal(B.uncertain({...bar,score:.87,scale:.38}),true)
  const q=O.create()
  for(let i=0;i<3;i++)assert.equal(q.observe('relic',[{h:{},first:name,result}]).total,0)
})

test('邻格不能为两套余弦复核器补票',()=>{
  const data=new Uint8ClampedArray(64*64*4).fill(255)
  const image={width:64,height:64,data}
  for(let y=16;y<48;y++)for(let x=16;x<48;x++)data.fill(0,(y*64+x)*4,(y*64+x)*4+3)
  for(const side of [32,48]){
    const model={names:[['',''],['relic',name]],side,infer(input,cosine){
      assert.equal(cosine,true)
      assert.ok(input.every(x=>x===-1))
      return Float32Array.of(0,.78)
    }}
    assert.equal(V.evidence(model,image,[16,16,32,32]).votes,3)
  }
})

test('辅助模型可找回弱候选，不能推翻位置、色差、遮挡和职业封面的否决',()=>{
  const q={accepted:false,items:[item(.35)]}
  const check=(r,m=shape,d=ev())=>V.detailReview(r,ev(),d,34,null,m,true)
  assert.equal(check(q).accepted,true)
  assert.equal(check(q,()=>({...shape(),distance:80})).accepted,false)
  assert.equal(check(q,()=>({...shape(),collision:true})).accepted,false)
  assert.equal(check(q,()=>({...shape(),overlap:.51})).accepted,false)
  assert.equal(check(q,()=>({...shape(),similar:true})).accepted,false)
  assert.equal(check(q,shape,ev({votes:2})).accepted,false)
  assert.equal(check({...q,reason:'小图位置敏感，待核对'}).accepted,false)
  assert.equal(check({...q,obscured:true}).accepted,false)
  assert.equal(V.detailReview(q,ev(),ev(),34,null,null,true).accepted,false)
  assert.equal(V.detailReview(q,ev(),ev(),34,{names:[['relic',name]]},shape,true).accepted,false)
  assert.equal(V.detailReview(q,ev(),ev(),64,null,shape,true).accepted,false)
  const weak={accepted:false,items:[item(.09,'错位'),item(.01)]}
  const revised=check(weak)
  assert.equal(revised.items[0].name,name)
  assert.equal(revised.accepted,false)
  assert.equal(weak.items[0].name,'错位')
})

test('其他主题近似图形与低分放大复核不会直接带入',()=>{
  const m={...shape(),similar:true}
  assert.equal(C.review(mark(.85),m,45).accepted,false)
  assert.equal(C.review(mark(.97),m,45).accepted,true)
  assert.equal(C.review(mark(.97),{...m,distance:73},45).accepted,false)
  const s=k=>({items:[item(k)]})
  const pick=V.combineRelic(s(.92),s(.32),s(.99))
  assert.ok(pick.weakExpert&&pick.accepted)
  assert.equal(V.detailReview(pick,ev(),ev(),32,null,()=>({...m,distance:54})).accepted,false)
  assert.equal(V.detailReview(mark(),ev(),ev({margin:.03}),68,null,shape,false,true).accepted,false)
  const weak={accepted:false,items:[item(.28,'甲')]}
  assert.equal(V.suppressUnrelated(weak,ev(),ev()).items.length,0)
})

test('右侧候选保留手选，封面分歧时允许不显示',()=>{
  const items=[item(.79,'甲'),item(.76)]
  const picked=B.suggest(items,ev(),ev())
  assert.equal(picked.items[0].name,name)
  assert.equal(picked.accepted,false)
  assert.equal(picked.obscured,true)
  assert.equal(items[0].name,'甲')
  const book=ev({name:'钝爪-百战',margin:.02})
  assert.equal(B.suggest([item(.95,book.name),item(.93)],book,book).items.length,0)
  assert.equal(B.suggest(items,ev({similarity:.37}),ev()).items.length,0)
  assert.equal(B.suggest([item(.95),item(.69)],null,null).accepted,false)
  const hi=[item(.96),item(.69)]
  const old=B.identify(null,{},null,{},null,hi)
  assert.ok(old.clear&&!old.accepted)
})

test('暗色底栏补认只改待选列表，不接管支援和职业书，也不覆盖原高分或空白',()=>{
  const manual={items:[item(.38,'旧候选')],accepted:false}
  const add=(q=manual,e=ev(),m=shape())=>V.shelfCandidate(q,e,m,35)
  const result=add()
  assert.deepEqual(result.items.map(x=>x.name),[name,'旧候选'])
  assert.equal(result.accepted,false)
  assert.match(result.reason,/手选/)
  const known=mark()
  assert.equal(add(known),known)
  for(const m of [{collision:true},{similar:true},{distance:79},{overlap:.48}]){
    assert.equal(add(manual,ev(),{...shape(),...m}),manual)
  }
  for(const patch of [{name:'支援雾机'},{name:'钝爪-百战'},{votes:2},{margin:.15},{similarity:.56}]){
    assert.equal(add(manual,ev(patch)),manual)
  }
  const device={...manual,items:[item(.31,'支援防暴桩')]}
  assert.equal(add(device),device)
  const blank={items:[],accepted:false,reason:'空白或对比度过低'}
  assert.equal(V.readShelf(blank,{}, {tray:{},map:{}}),blank)
  const fading={...manual,obscured:true}
  assert.equal(add(fading),fading)
  assert.equal(V.readShelf(fading,{}, {tray:{},map:{}}),fading)
})

test('相似图标清单互斥，支援小格的三票仍需通过分数下限',()=>{
  const exact=require('../tools/vision/lookalikes.json')
  const similar=require('../tools/vision/similar_shapes.json')
  const names=rows=>new Set(rows.map(row=>row[0]))
  assert.deepEqual([names(exact).size,names(similar).size],[12,24])
  assert.ok(names(similar).has('米诺斯颂诗'))
  for(const label of names(exact))assert.equal(names(similar).has(label),false)
  const icon={width:48,height:48,data:Buffer.alloc(48*48*4,255)}
  for(let i=0;i<icon.data.length;i+=8)icon.data.fill(0,i,i+3)
  const fake={side:32,names:[['none',''],['relic','支援雾机']],infer:()=>Float32Array.of(0,3.3)}
  const read=size=>V.identifyDevice(fake,icon,[0,0,size,size])
  assert.ok(read(33).items[0].score>.94)
  assert.equal(read(33).accepted,false)
  assert.equal(read(48).accepted,true)
  assert.ok(V.identifyDevice({...fake,infer:()=>Float32Array.of(0,7)},icon,[0,0,34,34]).accepted)
})
