'use strict'
// Cross-check the event clock, numerical conditions, and every selectable
// skill at its final elite rank. No screenshots, accounts, or play records.
const assert=require('node:assert/strict')
global.window={}
for(const name of ['facts','profiles','unit-effects'])require('../docs/'+name)
const E=require('../docs/engine'),F=require('../docs/field'),M=require('../docs/operators')
const C=require('../docs/combat')
const {FACTS:db,RLProfiles:book,RLEffects:rules}=window
const bag=['诸王的冠冕','国王的新枪','国王的铠甲','国王的延伸',
  '魔王的旗帜','魔王的床榻','魔王的祭器','王命凡形','湖中神盾','老蒲扇']
const base={name:'授法',roles:{},d:18,depth:6,relics:bag,ore:0}
const view=E.advise(db.stages.find(s=>s.name===base.name),null,base,db,[])
const fields=F.config({life:{current:1,max:1,shield:'yes'}},rules)
let clocks=0,panels=0,skills=0,active=0,elapsed=0
function direct(need,rate,since,fps){
  // Independent forward integration in integer ticks of native SP.
  let dt=0,left=need*fps*100
  while(left>0){
    ++dt
    left-=Math.round(rate*100)
    if((dt+since)%(2*fps)===0)left-=fps*100
    if(dt>300*fps)throw new Error('clock bound')
  }
  return dt
}
for(const fps of [10,30]){
  for(let since=0;since<fps*4;since++){
    for(const rate of [.6,.8,1,1.12,1.3,1.5,2]){
      for(let need=0;need<=70;need++){
        const expected=direct(need,rate,since,fps)
        const actual=C.recharge(need,rate,2,since/fps,fps)
        assert.equal(Math.round(actual*fps),expected,[rate,since,need].join('/'))
        clocks++
      }
    }
  }
}
const hero=M.profile(book,'伊内丝',{phase:2,rank:10,trust:100,skill:2})
const others=Object.keys(book.units).map(name=>M.profile(book,name,{}))
const jobs=[...new Map(others.map(u=>[u.op.job,u])).values()]
for(let bits=0;bits<(1<<bag.length);bits++){
  const relics=bag.filter((_,i)=>bits&(1<<i))
  const has=n=>relics.includes(n)
  const many=(a,b)=>bag.slice(a,b).filter(has).length>=3
  for(const [current,max] of [[1,1],[1,3],[3,3],[2,3],[null,3],[1,null],[3,1]]){
    for(const shield of ['','yes','no']){
      const st={...base,relics}
      const full=current===max,one=current===1
      const u=F.effective(M,rules,hero,jobs,{...fields,life:{current,max,shield}},st,view)
      const atk=(one&&has('诸王的冠冕')?(many(0,4)?150:50):0)+(has('老蒲扇')?80:0)
      const hp=(full&&has('魔王的祭器')?(many(4,8)?200:80):0)+(has('湖中神盾')&&shield==='yes'?60:0)
      const speed=(one&&has('国王的新枪')?50:0)+(full&&has('魔王的旗帜')?30:0)
      assert.equal(u.v.atk,Math.round(hero.v.atk*(100+atk)/100))
      assert.equal(u.v.hp,Math.round(hero.v.hp*(100+hp)/100))
      assert.equal(u.v.speed,hero.v.speed+speed)
      assert.equal(u.v.def,Math.round(hero.v.def*(full&&has('魔王的床榻')?120:100)/100))
      assert.equal(u.v.res,hero.v.res+(full&&has('魔王的床榻')?10:0))
      assert.equal(u.field.everySP,one&&has('国王的延伸')?2:undefined)
      panels++
    }
  }
}
for(const [name,op] of Object.entries(book.units)){
  for(let i=0;i<Math.max(1,op.skills.length);i++){
    const p=M.profile(book,name,{skill:i+1,trust:100,rank:10})
    skills++
    for(const confusion of [false,true]){
      const u=F.effective(M,rules,p,jobs,fields,{...base,confusion},view)
      const s=u.skill
      assert.ok(Object.values(u.v).every(Number.isFinite),name)
      assert.ok(!u.ignored.length,name)
      if(!s||s.type==='passive')continue
      active++
      if(s.source==='time'&&s.rate>0){
        assert.ok(s.delay>=0&&Number.isFinite(s.delay))
        assert.equal(Math.round(s.delay*30),direct(s.need,s.rate,0,30),name)
        elapsed++
      }else if(s.need)assert.equal(s.delay,null,name)
    }
  }
}
console.log({clocks,panels,operators:others.length,skills,active,elapsed})
