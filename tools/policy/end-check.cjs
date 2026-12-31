/* Independent 30 Hz pass for the analytic intersections in crown-end.js.
 * Rebuild positions from the route segments; ignore the helper's derived
 * motion, shield intervals and pickup list until the comparison. */
'use strict';
const assert=require('node:assert/strict');
const b=require('./truth-check.cjs');
const Q=require('../../docs/crown');
const X=require('../../docs/crown-end');

function sampleAt(r,t){
  if(t<r.enter-1e-7||t>=r.finish-1e-7)return null;
  for(const s of r.segments){
    if(t>=s.start-1e-7&&t<s.end-1e-7){
      const u=(t-s.start)/(s.end-s.start);
      return [s.a[0]*(1-u)+s.b[0]*u,s.a[1]*(1-u)+s.b[1]*u];
    }
  }
  return r.waits.find(w=>!w.hidden&&t>=w.start-1e-7&&t<w.end-1e-7)?.pos||null;
}
function validate(x){
  const grabbed=new Set(),stock=new Map(),logs=[];
  const cup=x.vessel;
  let max=-1,at=-1,total=0,checks=0;
  const dist2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
  for(let f=0;f<=Math.ceil(30*x.until);f++){
    const t=f/30,places=x.rows.map(r=>sampleAt(r,t));
    if(x.picked){
      for(const a of x.rows)if((a.kind==='laser'||a.kind==='caster')&&places[a.id]){
        for(const b of x.rows)if(b.kind==='wisp'&&places[b.id]&&!grabbed.has(b.id)){
          if((stock.get(a.id)||0)>=3)break;
          if(dist2(places[a.id],places[b.id])<=.25**2+1e-7){
            grabbed.add(b.id);stock.set(a.id,(stock.get(a.id)||0)+1);
            logs.push([a.id,b.id,t]);
          }
        }
      }
    }
    let count=0;
    for(const r of x.rows){
      const pos=grabbed.has(r.id)?null:places[r.id],p=X.where(r,t);
      checks++;
      assert.equal(!!p,!!pos);
      if(!pos)continue;
      assert.ok(dist2(p,pos)<1e-9);
      const protectedNow=!!(cup&&!r.air&&places[cup.id]&&dist2(places[cup.id],pos)<=1.7**2+1e-7);
      if(X.protectedAt(r,t)!==protectedNow)
        assert.fail('coverage mismatch '+JSON.stringify([t,r.id,r.zones]));
      if(protectedNow){count++;total++;}
    }
    if(count>max){max=count;at=t;}
  }
  assert.equal(x.covered,max);
  assert.equal(x.at,at);
  if(x.picked)assert.deepEqual(x.taken.map(q=>[q.a,q.b,q.t]),logs);
  return {max,at,total,checks};
}

if(require.main===module){
  let checked=0,n=0;
  for(const name of ['朝谒','魂灵朝谒'])for(const karma of [false,true]){
    const raw=b.context({name,growth:30,tier:2,kit:2},false,karma);
    assert.equal(!!raw.board.karma,karma);
    for(const confusion of [false,true]){
      const x=Q.prepare(raw.scene,[],{confusion});
      for(const key of confusion?['end']:['end','pulse','fixed']){
        const modes=name==='魂灵朝谒'&&key!=='fixed'&&!confusion?[true,false]:[true];
        for(const collect of modes)for(const order of ['script','early','reverse','late','shuffle']){
          const r=X.scene(x,null,{key,order,collect});
          const v=validate(r);
          checked+=v.checks;n++;
          if(karma&&name==='魂灵朝谒'&&key==='end'&&!confusion&&order==='script'){
            console.log({collect,...v,permutations:X.samples(r,96)});
          }
        }
      }
    }
  }
  console.log('Validated',n,'trajectories /',checked,'enemy-frame pairs');
}
module.exports={validate,sampleAt};
