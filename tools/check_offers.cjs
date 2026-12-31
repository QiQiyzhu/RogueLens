'use strict'
const assert=require('node:assert/strict')
global.window={}
for(const f of ['facts','profiles','unit-effects'])require('../docs/'+f)
const O=require('../docs/offer-rules')
const R=require('../docs/relic-gains')
const {FACTS:db,RLProfiles:book,RLEffects:rules}=window
const Engine=require('../docs/engine'),Ops=require('../docs/operators'),Field=require('../docs/field')
const model=O.create({Engine,Ops,Field,db,rules,book})
const a={name:'朝谒',squad:['锏','维什戴尔','夜莺'],details:{},d:18,depth:5,roles:{},relics:['巴别塔誓言'],ore:35}
for(const n of a.squad)a.details[n]={phase:2,level:90,skill:3,rank:10,potential:1,trust:100,known:true}
// Rotate the partner by 17 positions in the data table. Exercise every
// item once per stage and urgency, not every possible pair or actual play.
const catalog=db.relics.map(x=>x.name)
let checks=0,stages=0,windows=0,arrivals=0,swaps=0
for(const s of db.stages){
  for(const hard of s.hasEmergency?[false,true]:[false]){
    stages++
    const base={...a,name:s.name,hard,depth:0,field:{inspiration:'no'},relics:[]}
    const original=structuredClone(base)
    for(let i=0;i<catalog.length;i++){
      const pair=[catalog[i],catalog[(i+17)%catalog.length]]
      const r=model.compare(base,'choice',pair)
      const context=s.name+' '+pair.join(' / ')
      assert.ok(!r.lines.some(l=>l.blocked),context)
      for(const goal of ['start','attack','skill']){
        const advice=O.advise(r,goal)
        assert.ok(advice.title&&!/NaN|undefined|Infinity/.test(advice.title+advice.reason),context)
      }
      const timing=O.between(r)
      if(timing){
        windows++
        if(timing.arrivals.flat().length)arrivals++
        for(const route of timing.arrivals.flat()){
          assert.ok(route.earliest<=route.last&&Number.isFinite(route.last),context)
          if(route.type==='cross')assert.ok(route.earliest>=timing.lo-1e-7&&route.last<timing.hi,context)
        }
      }
      for(const {after} of r.lines){
        const line=after.line,prices=line.picks.map(p=>p.cost)
        if(line.end!=null){
          assert.ok(Number.isFinite(line.end)&&line.end>=0&&line.left>=0,context)
          assert.ok(after.a.cap>=line.picks.length,context)
          const rate=after.units[0].dpRate
          assert.ok(prices.reduce((x,y)=>x+y,0)+line.left<=after.a.dp+rate*line.end+1e-7,context)
        }
        for(const p of after.units)assert.ok(Object.values(p.v).every(Number.isFinite),context)
      }
      checks++
    }
    assert.deepEqual(base,original)
  }
}
for(const name of catalog){
  const r=model.compare(a,'exchange',[name])
  const line=r.lines[0]
  assert.equal(!!line.blocked,R.locked.includes(name),name)
  if(line.after)assert.ok(!line.after.a.relics.some(z=>z.name===name),name)
  swaps++
}
assert.equal(checks,stages*catalog.length)
console.log({stages,checks,windows,arrivals,swaps})
