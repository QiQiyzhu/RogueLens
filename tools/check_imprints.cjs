'use strict';
// Exercise all published base and emergency boards in normal & calamity
// conditions. Cross-check the merged intervals against independent
// per-source predicates. Use --drills for a slower, seeded firing audit.
const assert=require('node:assert/strict');
global.window={};
for(const k of ['facts','profiles','unit-effects'])require('../docs/'+k)
const {FACTS:db,RLProfiles:book,RLEffects:rules}=window
const E=require('../docs/engine'),F=require('../docs/field'),M=require('../docs/operators'),C=require('../docs/combat'),T=require('../docs/transit'),P=require('../docs/planner'),L=require('../docs/lotus')
const view=(name,relics=[],hard=false,extra={})=>E.advise(db.stages.find(s=>s.name===name),null,{d:18,roles:{},squad:[],ore:0,relics,hard,...extra},db,[])
const scenes=db.stages.map(s=>view(s.name))

const I=require('../docs/imprints'),S=require('../docs/schedule');
const seed={d:18,depth:4,name:"争议频发",squad:['伊内丝','逻各斯','维什戴尔','山','锏','提丰','黍','夜莺'],roles:{},tech:true,relics:['文学的开端','雕词錾刀','眼熟的雕像'],details:{}}
for(const n of seed.squad)seed.details[n]={phase:2,level:90,trust:100,potential:1,skill:['伊内丝','山'].includes(n)?2:3,rank:10,known:true};
const v=view(seed.name,seed.relics,false,seed),crew=F.roster(M,book,rules,seed,v)


const thorough=process.argv.includes('--drills')
const count={modes:0,scenes:0,withFields:0,regular:0,calamity:0,random:0,transitions:0,paths:0,through:0,sources:0,drills:0,single:0,pairs:0,decisions:0}
const names=new Set(),tolerance=1e-5
for(const stage of db.stages){
  for(const hard of stage.hasEmergency?[false,true]:[false]){
    count.modes++
    for(const age of ['','天灾']){
      const v=view(stage.name,seed.relics,hard,{age,tech:true})
      const a=T.assemble(v)
      assert.ok(a)
      count.scenes++
      assert.equal(+v.fx.thorns,a.zone.list.length,stage.name)
      if(a.zone.list.length){
        count.withFields++
        count[age?'calamity':'regular']+=a.zone.list.length
        names.add(stage.name)
      }
      for(const g of a.clock.groups)if(g.imprint){
        for(const o of g.options){
          const b=T.assemble(v,{pins:{[g.key]:o.i}})
          assert.ok(b.clock.groups.find(h=>h.key===g.key).manual)
          assert.ok(b.zone.list.some(q=>q.group===g.key)===o.imprint)
          assert.equal(new Set(b.zone.list.map(p=>p.key)).size,b.zone.list.length)
          count.random++
        }
      }
      if(!a.zone.list.length)continue
      const clears={}
      for(const q of a.zone.list){
        count.sources++
        const {health,armor,resistance}=I.stats(v,q)
        assert.ok(Number.isFinite(health)&&health>0&&armor>=0&&resistance>=0)
        assert.ok(!q.cells.includes(q.key))
        assert.ok(q.cells.length<=(q.kind==='tear'?20:8))
        assert.equal(q.cells.length,new Set(q.cells).size)
        if(q.kind==='device')assert.ok(a.blocked.has(q.key))
        for(const k of q.cells){
          const [x,y]=T.cell(k)
          assert.ok(a.board.grid[y]?.[x]&&a.board.grid[y][x]!=='#')
        }
        clears[q.key]=q.begin+10+q.key%23
        if(thorough){
          const active=F.roster(M,book,rules,seed,v)
          const test=I.compare(a,q,active,{duo:true})
          count.drills++
          count.single+=test.tried;count.pairs+=test.joint
          for(const t of [...test.best,...test.pairs]){
            count.decisions++
            assert.ok(t.remaining>=0&&t.remaining<=health)
            assert.ok(Math.abs(health-t.remaining-t.details.reduce((s,u)=>s+u.damage,0))<tolerance)
            assert.ok(t.details.every(u=>u.at<=t.limit&&u.key!==q.key&&u.price>=0))
            assert.ok(t.details.every(u=>u.casts.every(c=>!u.bursts.some(b=>c>=b&&c<b+15-1e-6))))
            if(t.ok)assert.ok(t.fall<=t.limit&&t.remaining===0&&!t.lost)
            if(t.details.length>1)assert.ok(t.details[1].at>=t.details[0].at+.8-tolerance)
          }
        }
      }
      const corrected=T.assemble(v,{clears})
      for(const b of [a,corrected]){
        for(const [k,intervals] of b.zone.intervals){
          for(const t of new Set([0,6,12,24,100,...intervals.flatMap(p=>[p.begin,p.end,p.end-.01]).filter(Number.isFinite)])){
            const oracle=b.zone.list.some(q=>q.cells.includes(k)&&q.begin<=t&&t<q.end)
            assert.equal(T.shaded(b.zone,k,t),oracle)
            count.transitions++
          }
        }
        for(const r of b.targets){
          count.paths++
          const x=I.crossing(r)
          if(x.seconds)count.through++
          const light=T.light(r,Infinity)
          const duration=vs=>vs.reduce((n,c)=>n+c.end-c.start,0)
          assert.ok(Math.abs(duration(light)-duration(r.visits))<tolerance)
          assert.ok(Math.abs(duration(light.filter(c=>c.branded))-x.seconds)<tolerance)
          for(const q of b.zone.list){
            const saved=I.relieved(r,b.zone,q,0)
            assert.ok(saved>=0&&saved<=x.seconds+tolerance)
          }
        }
      }
    }
  }
}
console.log(JSON.stringify({...count,stages:names.size,thorough},null,2))
