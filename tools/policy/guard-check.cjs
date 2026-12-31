/* Leave out one entire relic combination at a time. Labels are
 * locations documented by IS Central for standard Court Visit.
 * An unlisted location is unknown, not a verified failed block.
 * Source: https://is-central.github.io/is5-sarkaz/stages/court-visit/
 */
'use strict';
global.window=global.window||{};
for(const f of ['facts','profiles','unit-effects'])require('../../docs/'+f);
const F=require('../../docs/field'),M=require('../../docs/operators'),E=require('../../docs/engine');
const T=require('../../docs/transit'),Q=require('../../docs/crown');
const G=require('../../docs/crown-guard');
const assert=require('node:assert/strict');
const items=G.speedItems;
function context(relics=[],name='朝谒',potential=6){
  const squad=['砾','红','芬','逻各斯'];
  const state={squad,details:Object.fromEntries(squad.map(name=>[name,{phase:2,skill:2,level:90,rank:10,potential,trust:100,known:true}])),
    d:18,depth:5,roles:{},relics,field:{growth:{atk:30,def:30,hp:30}}};
  const view=E.advise(window.FACTS.stages.find(s=>s.name===name),null,state,window.FACTS,[]);
  return Q.prepare(T.assemble(view),F.roster(M,window.RLProfiles,window.RLEffects,state,view));
}
function examples(){
  return [[],[items[0]],[items[1]],items.slice(0,2)].flatMap((kit,id)=>{
    const ctx=context(kit),k=G.opening(ctx,{killed:120});
    return k.orbs.flatMap(r=>{
      const guide=G.known(ctx,r.i);
      if(!guide.length)return [];
      const v=G.blocking(ctx,k,r,{removed:['D9'],offGuide:true});
      assert.ok(!v.guide.length);
      const rows=v.out.map(o=>({pos:o.pos,name:o.at,ok:guide.includes(o.at),cross:o.cross}));
      assert.equal(rows.filter(r=>r.ok).length,guide.length);
      return [{id,n:r.i,guide,rows,a:r.pos,b:ctx.map.sage}];
    });
  });
}
function train(data){
  let best=-1,error=Infinity;
  for(let i=0;i<=15;i++){
    const h=i/20;
    let worst=0;
    for(const x of data)for(const p of x.rows)if(p.ok)
      worst=Math.max(worst,G.distance(p.pos,...G.segment(x.a,x.b,h)));
    if(worst<error){best=h;error=worst;}
  }
  return best;
}
function compare(data,h){
  return data.map(x=>{
    const all=x.rows.map(q=>({...q,...G.geometry(q.pos,x.a,x.b,h)}))
      .filter(q=>q.contact!=null).sort((a,b)=>+a.cross- +b.cross||a.d-b.d);
    return {id:x.id,n:x.n,h,labels:x.guide.length,found:all.filter(z=>z.ok).length,
      tiles:all.length,any:+all.some(z=>z.ok),top:+!!all[0]?.ok,top2:+all.slice(0,2).some(z=>z.ok)};
  });
}
function report(){
  const data=examples(),fit=train(data);
  const tests=[0,1,2,3].flatMap(id=>compare(data.filter(x=>x.id===id),train(data.filter(x=>x.id!==id))));
  const summary=rows=>Object.fromEntries(['any','top','top2','tiles','found','labels'].map(k=>[k,rows.reduce((s,r)=>s+r[k],0)]));
  return {n:data.length,fit,offsets:[0,1,2,3].map(i=>tests.find(q=>q.id===i).h),
    centre:summary(compare(data,0)),heldOut:summary(tests),fitted:summary(compare(data,fit))};
}

// Exhaust all legal allocations for the hand-checked early windows.
// This uses its own DP and redeployment bookkeeping, not C.pay.
function checkPlan(ctx,k,opts){
  const a=G.assign(ctx,k,opts);
  const actors=ctx.crew.filter(u=>!opts.reserved.includes(u.name)&&!u.op.high);
  const limit=ctx.scene.view.dp;
  const lead=Math.round(opts.lead*30);
  const outcomes=k.orbs.map(r=>G.known(ctx,r.i).filter(at=>at!=='D9'||opts.removed.includes('D9')));
  const picks=[];
  function walk(i,used,due,total,count,greedy){
    if(i===k.orbs.length){picks.push({count,total,greedy});return;}
    const r=k.orbs[i],at=r.start-lead;
    const choices=[];
    if(outcomes[i].length&&r.complete)for(const u of actors){
      const n=used[u.name]||0,price=Math.floor(u.v.dp*[1,1.5,2][Math.min(n,2)]);
      if((due[u.name]||0)>at||total+price>opts.budget)continue;
      // All these cases are below the 99 DP cap when they spend.
      if(total+price>limit+at/30)continue;
      choices.push({u,n,price});
    }
    choices.sort((a,b)=>a.price-b.price);
    walk(i+1,used,due,total,count,greedy&&!choices.length);
    for(const [j,{u,n,price}] of choices.entries()){
      const at=r.end+15+30*u.v.redeploy;
      walk(i+1,{...used,[u.name]:n+1},{...due,[u.name]:at},total+price,count+1,greedy&&!j);
    }
  }
  walk(0,{},{},0,0,true);
  picks.sort((a,b)=>b.count-a.count||a.total-b.total);
  const best=picks[0],base=picks.find(p=>p.greedy);
  assert.equal(a.guarded,best.count);
  assert.equal(a.spent,best.total);
  const seen=new Map();
  let spent=0;
  for(const [i,p] of a.rows.entries()){
    if(!p)continue;
    assert.ok(outcomes[i].includes(p.space.at));
    assert.ok(actors.includes(p.u));
    assert.equal(k.orbs[i].start-p.time,lead);
    const prev=seen.get(p.u.name);
    if(prev)assert.ok(prev.depart+p.u.v.redeploy*30<=p.time);
    assert.equal(p.price,Math.floor(p.u.v.dp*(1+.5*Math.min(2,p.n))));
    spent+=p.price;
    assert.ok(spent<=limit+p.time/30);
    seen.set(p.u.name,p);
  }
  assert.equal(spent,a.spent);
  return {base,best,n:picks.length};
}
function grid(){
  let cases=0,n=0,more=0,cheaper=0,total=0,base=0,save=0;
  for(const relics of [[],[items[0]],[items[1]],items.slice(0,2)]){
    for(const potential of [1,6]){
      const ctx=context(relics,'朝谒',potential);
      for(const delay of [1.5,2.5,3.5])for(const lead of [1.2,2]){
        const clock=G.opening(ctx,{killed:120,delay});
        for(const removed of [[],['D9']])for(const budget of [12,21,28,34,45,65]){
          for(const reserved of [[],['砾'],['红'],['芬']]){
            const result=checkPlan(ctx,clock,{lead,budget,reserved,removed});
            cases++;n+=result.n;total+=result.best.count;base+=result.base.count;
            if(result.best.count>result.base.count)more++;
            else if(result.best.total<result.base.total){
              cheaper++;save+=result.base.total-result.best.total;
            }
          }
        }
      }
    }
  }
  return {cases,n,base,total,more,cheaper,save};
}

if(require.main===module)console.log(report(),grid());
module.exports={context,report,train,compare,examples,grid,checkPlan};
