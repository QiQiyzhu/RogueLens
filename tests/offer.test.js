'use strict'
const assert=require('node:assert/strict')
global.window={}
for(const f of ['facts','profiles','unit-effects'])require('../docs/'+f)
const O=require('../docs/offer-rules')
const H=require('../docs/offer-guide')
const R=require('../docs/relic-gains')
const {FACTS:db,RLProfiles:book,RLEffects:rules}=window
const Engine=require('../docs/engine'),Ops=require('../docs/operators'),Field=require('../docs/field')
const model=O.create({Engine,Ops,Field,db,rules,book})
const a={name:'朝谒',squad:['锏','维什戴尔','夜莺'],details:{},d:18,depth:5,roles:{},relics:['巴别塔誓言'],ore:35}
for(const n of a.squad)a.details[n]={phase:2,level:90,skill:3,rank:10,potential:1,trust:100,known:true}
const options=['老近卫军之锋','原始痕迹']
const test=require('node:test')
const photos=require('../docs/offer-detect')

test('国服获取奖励、套装和交换限制与藏品清单对应，拒绝支援和结局物品',()=>{
  const names=new Set(db.relics.map(q=>q.name))
  assert.equal(Object.keys(R.gifts).length,111)
  assert.equal(R.acquisitionOnly.length,58)
  assert.equal(R.locked.length,23)
  assert.equal(Object.keys(H.notes).length,106)
  for(const n of [...Object.keys(H.notes),...Object.keys(R.gifts),...R.locked,...R.king,...R.fiend])assert.ok(names.has(n),n)
  for(const n of R.acquisitionOnly)assert.ok(O.eligible(n)&&R.gifts[n])
  for(const n of ['先知长角','片瓣','阿纳萨羯磨','巴别塔誓言','支援补给站'])assert.ok(!O.eligible(n))
  assert.deepEqual(R.gifts['古怪的长笛'],{hope:4,team:1})
  assert.deepEqual(R.gifts['红色蝴蝶结'],{hope:2})
  assert.equal(R.gifts['无终之钥'],undefined)
  assert.equal(R.gifts['古地树实'].small,3)
  assert.equal(R.gifts['无名图腾'].different,3)
  assert.match(H.describe(R,'湖中神盾'),/护盾值.*60%/)
  assert.ok(R.fiend.includes('王命凡形'))
  assert.ok(!R.fiend.includes('未叙魔王残片'))
  assert.ok(R.king.includes('诸王的冠冕'))
})

test('朝谒先锏再维什戴尔，未用灵感可提前 12 秒铺场，攻击优先时建议相反',()=>{
  const original=structuredClone(a)
  const r=model.compare(a,'choice',options,{inspiration:'no'})
  const [left,right]=r.lines
  assert.deepEqual(left.after.line.picks.map(x=>[x.cost,x.at,x.ready]),[[26,16,26],[28,44,54]])
  assert.deepEqual(right.after.line.picks.map(x=>[x.cost,x.at,x.ready]),[[20,10,20],[22,32,42]])
  assert.equal(left.after.units[0].v.atk,925)
  assert.equal(right.after.units[0].v.atk,685)
  assert.deepEqual(O.advise(r).indices,[1])
  assert.deepEqual(O.advise(r,'skill').indices,[1])
  assert.deepEqual(O.advise(r,'attack').indices,[0])
  assert.deepEqual(a,original)
  assert.ok(!left.after.a.relics.some(t=>t.name===options[1]))
  assert.ok(!right.after.a.relics.some(t=>t.name===options[0]))
  const waiting=model.compare(a,'choice',options)
  assert.equal(O.advise(waiting).indices,undefined)
  assert.equal(O.between(waiting),null)
  const used=model.compare(a,'choice',options,{inspiration:'yes'})
  assert.equal(used.lines[1].after.line.end,44)
  assert.equal(O.advise(used).indices,undefined)
  assert.equal(O.between(used),null)
  assert.deepEqual(a,original)
})

test('比较共用出场表时才列时差。出场下界、出场动作、抵达目标三个时刻有别',()=>{
  const r=model.compare(a,'choice',options,{inspiration:'no'})
  const t=O.between(r)
  assert.deepEqual([t.lo,t.hi,t.count],[32,44,6])
  assert.equal(t.groups[0].name,'仁慈之触')
  assert.ok(t.groups[0].conditional)
  assert.equal(Math.round(t.groups[0].first*30),982)
  const [goal]=t.arrivals[0]
  assert.equal(goal.cell,'A3')
  assert.equal(goal.n,6)
  assert.equal(goal.type,'future')
  assert.equal(Math.round(goal.earliest*30),2062)
  assert.equal(Math.round(goal.last*30),2426)
  assert.equal(O.between(r,'skill').count,5)
  assert.equal(O.between(r,'attack'),null)
  r.lines[1].after.a.clock.events[0].key='different'
  assert.equal(O.between(r),null)
})

test('只测首两人自然回费，半速、空位、单人上限与重复人名都守约束',()=>{
  const unit=(name,dp)=>({name,capCost:30,dpRate:.5,freeze:0,v:{dp}})
  const v=[unit('甲',12),unit('乙',14),unit('丙',31)]
  assert.deepEqual(O.opening(v,{cap:2,dp:10},['甲','乙']).picks.map(t=>t.at),[4,32])
  assert.equal(O.opening(v,{cap:1,dp:30},['甲','乙']).end,null)
  assert.equal(O.opening(v,{cap:2,dp:30},['甲','丙']).end,null)
  assert.equal(O.opening(v,{cap:2,dp:null},['甲']).end,null)
  assert.equal(O.opening(v,{cap:null,dp:30},['甲']).end,null)
  assert.equal(O.opening(v,{cap:2,dp:17},['甲','甲']).left,5)
  assert.equal(O.opening(v,{cap:2,dp:17},[]).end,null)
})

test('失与得只移除当前一件。获取奖励不倒扣，持续部署上限和开局费用分别重算',()=>{
  const bag=['古怪的长笛','微缩舞台模型','红色蝴蝶结','羽兽肝酱','无主的回忆','热水壶']
  const r=model.compare(a,'exchange',bag)
  assert.equal(r.before.a.dp,30)
  assert.equal(r.before.a.cap,6)
  assert.deepEqual(O.advise(r).indices,[0,4,5])
  assert.equal(r.lines[0].kind,'spent')
  assert.deepEqual(r.lines[0].delta,{stage:[],table:[]})
  assert.equal(r.lines[1].after.a.dp,10)
  assert.equal(r.lines[1].after.a.cap,6)
  assert.equal(r.lines[2].after.a.dp,30)
  assert.equal(r.lines[2].after.a.cap,5)
  assert.equal(r.lines[3].delta.table[0].name,'锏')
  assert.ok(r.lines[3].delta.table[0].entries.some(c=>c.label==='自然暖机'))
  const alt=model.compare({...a,relics:['金酒之杯'],ore:8},'choice',['古旧钱币','原始痕迹'])
  assert.equal(alt.lines[0].after.ore,18)
  const held=model.compare({...a,relics:['金酒之杯'],ore:8},'exchange',['古旧钱币'])
  assert.equal(held.lines[0].after.ore,8)
  assert.equal(held.lines[0].after.units[0].v.speed,held.before.units[0].v.speed)
})

test('交换额外奖励、套装阈值、不可交换物品、同系冲突都有提示',()=>{
  const names=['沉眠同胞','笞心魔宝宝','片瓣','古怪的长笛','魔王的床榻','魔王的祭器','王命凡形','支援补给站']
  const r=model.compare(a,'exchange',names)
  assert.deepEqual(O.advise(r).indices,[0,1])
  assert.match(r.lines[1].notes.join(),/8 希望/)
  assert.ok(r.lines[2].blocked)
  assert.ok(r.lines[7].blocked)
  assert.ok(!r.bag.includes('片瓣'))
  assert.ok(r.bag.includes('巴别塔誓言'))
  assert.match(r.lines[4].notes.join(),/低于三件/)
  const conflict=model.compare(a,'choice',['地形图','地形图-γ'])
  assert.ok(conflict.lines.every(x=>x.blocked))
  assert.ok(model.compare(a,'choice',['巴别塔誓言','constructor']).lines.every(x=>x.blocked))
})

test('灰屏、没有底栏、单一色块和分辨率过小不触发奖励或交换页',()=>{
  const image={width:1280,height:720,data:new Uint8ClampedArray(1280*720*4).fill(96)}
  const bar={y:645,scale:1}
  assert.equal(photos.find(image,null),null)
  assert.equal(photos.find(image,bar),null)
  assert.equal(photos.find({...image,width:1,height:1},bar),null)
  for(let k=0;k<image.data.length;k+=4)image.data.set([191,147,71,255],k)
  assert.equal(photos.find(image,bar),null)
})

test('朝谒 · 同一站位可按首人第二轮比较，支持筛出两种时刻之间的敌人',()=>{
  const team=['逻各斯','玛恩纳','维什戴尔','伊内丝']
  const order=team.slice(0,2)
  const s={...a,relics:[],squad:team,details:Object.fromEntries(team.map(n=>
    [n,{...a.details['锏'],skill:n==='伊内丝'?2:3}]))}
  const orig=structuredClone(s),pair=['衣卡兹','叙拉古人的愤怒']
  const evaluate=names=>model.compare(s,'choice',pair,{order:names})
  const r=evaluate(order),[l,right]=r.lines
  assert.deepEqual([l,right].map(x=>O.metric(x,team[0],'again')),[71,101])
  assert.deepEqual([l,right].map(x=>O.metric(x,team[0],'skill')),[26,26])
  assert.deepEqual(O.advise(r,'again').indices,[0])
  assert.equal(O.between(r,'again').count,15)
  assert.equal(O.between(r,'skill'),null)
  assert.equal(l.after.line.picks[0].wait,15)
  assert.match(right.delta.table[0].entries[0].text,/首秒额外攻击 0 → 761/)
  assert.equal(O.metric(evaluate(['伊内丝']).lines[0],'伊内丝','again'),18.1)
  const missing=evaluate(['维什戴尔'])
  assert.equal(O.advise(missing,'again').indices,undefined)
  assert.match(O.advise(missing,'again').reason,/弹药/)
  assert.equal(O.between(missing,'again'),null)
  for(const span of [NaN,-1,null,0,Infinity,.01,601,30,35.77]){
    const test=model.compare(s,'choice',pair,{order:['维什戴尔'],ammoSeconds:span})
    const x=test.lines.map(v=>O.metric(v,'维什戴尔','again'))
    if(span===30||span===35.77){
      assert.deepEqual(x,span===30?[75,105]:[80.8,110.8])
      assert.deepEqual(O.advise(test,'again').indices,[0])
    }else assert.deepEqual(x,[null,null])
  }
  assert.deepEqual(s,orig)
})
