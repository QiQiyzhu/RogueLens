'use strict'
const assert=require('node:assert/strict')
const {test}=require('node:test')
const T=require('../docs/relic-tiers')
const Obs=require('../docs/observations')
global.window=global
require('../docs/facts')
const tiers=T.create(FACTS.relics.map(r=>r.name))

test('多元奇物只在普通探索合法难度下推定，跨档不会叠加',()=>{
  assert.equal(tiers.count,20)
  const counts=new Map()
  for(const row of FACTS.relics){
    const key=T.family(row.name)
    counts.set(key,(counts.get(key)||0)+1)
    for(let d=0;d<=18;d++){
      const name=tiers.expected(row.name,d)
      if(!name)continue
      assert.equal(T.family(name),key)
      assert.ok(FACTS.relics.some(x=>x.name===name))
      assert.equal(name,key+(d<3?'':d<6?'-α':d<9?'-β':'-γ'))
    }
  }
  assert.equal(counts.size,290)
  assert.equal(tiers.expected('巴别塔誓言',18),null)
  assert.equal(tiers.expected('突击协议-利刃',18),null)
  for(const d of [null,undefined,NaN,'18',-.1,2.6,19,-1])assert.equal(tiers.expected('地形图',d),null)
  assert.equal(T.create(['地形图','地形图-γ']).expected('地形图',18),null)
  const bag=['地形图-γ','凉拌海草','阿纳萨羯磨']
  assert.deepEqual(tiers.check(bag,9),[{from:'凉拌海草',to:'凉拌海草-γ'}])
  assert.deepEqual(tiers.check(bag,0),[{from:'地形图-γ',to:'地形图'}])
  assert.deepEqual(bag,['地形图-γ','凉拌海草','阿纳萨羯磨'])
})

test('文字识别保留明文档位，只有本名时才按本局推定',()=>{
  assert.deepEqual(tiers.text(['地形图','凉拌海草-α','凉拌海草','地形图','阿纳萨羯磨'],18),
    ['地形图-γ','凉拌海草-α','阿纳萨羯磨'])
  assert.deepEqual(tiers.text(['地形图','地形图-α','地形图-β'],8),['地形图-α','地形图-β'])
  assert.deepEqual(tiers.text(['地形图','尖叫樱桃'],null),['地形图','尖叫樱桃'])
})

test('连续读图要求名称和强化档两次相同，遮挡、低分或冲突的版本不暂存',()=>{
  const q=Obs.create(),first='凉拌海草'
  function read(d=18,relics=[],accepted=true,obscured=false){
    const result={accepted,obscured}
    const tier=tiers.recommendation(first,{d,relics},result)
    return {first,tier,multi:!tier?.allow,result}
  }
  for(const r of [read(4,['凉拌海草-γ']),read(18,[],false),read(18,[],true,true),read(20)]){
    assert.ok(r.multi)
    q.observe('relic',[r])
    assert.equal(q.observe('relic',[r]).total,0)
  }
  assert.equal(q.observe('relic',[read(6)]).total,0)
  assert.equal(q.observe('relic',[read(18)]).total,0)
  assert.equal(q.observe('relic',[read(18)]).added,1)
  assert.deepEqual(q.values(),[{name:'凉拌海草-γ',hit:{first:'凉拌海草-γ',h:{}}}])
  q.remove('凉拌海草-γ')
  q.observe('relic',[read(18)])
  assert.equal(q.observe('relic',[read(18)]).total,0)
  q.clear()
  assert.equal(q.observe('relic',[read(18),read(18)]).duplicates,1)
  assert.equal(q.observe('relic',[read(18)]).total,0)
  q.add('relic',[{name:'凉拌海草-β'}])
  for(let i=0;i<3;i++)q.observe('relic',[read(18)])
  assert.equal(q.values()[0].name,'凉拌海草-β')
})
