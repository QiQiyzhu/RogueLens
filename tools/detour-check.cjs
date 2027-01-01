'use strict';
// Public observation: MAA #9737, first screenshot. Only coarse, manually
// read tiles. The clock is unknown. Search the entire estimated timeline.
const assert=require('node:assert/strict');
global.window??={};
require('../docs/facts');
const E=require('../docs/engine'),T=require('../docs/transit');
const G=require('../docs/corridor');
const source='https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/9737';
const tiles=['萨卡兹术师 C2','萨卡兹迷宫劝导者 C5','萨卡兹刀兵 B6','萨卡兹刀兵 D8','猎狗pro F5'].sort();
const db=window.FACTS;
function estimate(options={}){
  const name='拆东补西',stage=db.stages.find(s=>s.name===name);
  const view=E.advise(stage,null,{d:18,hard:true,depth:2,roles:{},relics:[],squad:[]},db,[]);
  return T.assemble(view,options);
}
function compatible(scene){
  // Compare open intervals delimited by actual visit boundaries, including
  // sub-frame spans. Do not "optimize" per actor by picking different times.
  const bounds=[...new Set(scene.routes.filter(r=>!r.event.conditional).flatMap(r=>
    r.visits.flatMap(v=>[v.start,v.end])))].sort((a,b)=>a-b);
  const fits=[];
  for(let j=1;j<bounds.length;j++){
    const a=bounds[j-1],b=bounds[j];
    if(b-a<1e-8)continue;
    const snapshot=G.sample(scene,(a+b)/2);
    if(snapshot.arrived.length!==7)continue;
    const observed=snapshot.live.map(z=>z.r.enemy.name+' '+z.tile).sort();
    if(tiles.join('|')===observed.join('|'))fits.push([a,b]);
  }
  return fits;
}
function check(){
  const q=estimate(),basic=estimate({open:[[3,1]]});
  const d=q.clock.groups.find(g=>g.name==='d1');
  const branches=d.options.filter(x=>x.affects).map(x=>({pins:{[d.key]:x.i}}));
  const ok=compatible(q),none=compatible(basic);
  assert.ok(ok.length&&ok.some(([a,b])=>a<=G.preset&&b>G.preset));
  assert.equal(none.length,0);
  for(const opts of branches){
    const alt=estimate(opts);
    assert.equal(alt.routes.length,28);
    assert.equal(alt.targets.length,27); // the bonus enemy costs no life
    assert.deepEqual(compatible(alt),ok);
    assert.deepEqual(compatible(estimate({...opts,open:[[3,1]]})),[]);
  }
  const summary={source,tiles,matchedArrivals:7,lateVariants:branches.length,intact:ok,removed:none,
    scope:'Single snapshot used for debugging. Time inferred, no victory or accuracy estimate.'};
  console.log(JSON.stringify(summary));
}
function sweep(){
  const d=estimate().clock.groups.find(g=>g.name==='d1');
  let count=0,hit=0,immune=0;
  for(const opt of d.options.filter(x=>x.affects)){
    const scene=estimate({pins:{[d.key]:opt.i}});
    for(const r of scene.routes){
      const route=config=>T.travel(scene.board,r.event,r.enemy,config);
      const open=route({open:[[3,1]]});
      for(let i=Math.ceil(Math.max(5,r.enter-2)*30);i<=Math.floor((r.finish+1)*30);i++){
        const at=i/30,cur=route({empAt:at});
        assert.ok(cur.eta>0&&cur.eta+1e-6>=open.eta);
        assert.ok(cur.visits.length&&cur.visits.every(v=>v.end>=v.start-1e-7&&Number.isFinite(v.end)));
        assert.deepEqual(cur.end,r.end);
        assert(!cur.visits.some(h=>h.key===67&&h.start+1e-6<at+1.5));
        if(cur.emp){
          hit++;
          if(r.event.unit.stun){
            immune++;
            assert.equal(cur.emp.delay,0);assert.ok(cur.emp.immune);
          }
        }
        let prev=r.start;
        for(const z of cur.segments){
          assert.deepEqual(z.a,prev);prev=z.b;
          const len=Math.hypot(z.a[0]-z.b[0],z.a[1]-z.b[1]);
          assert.ok(Math.abs(z.end-z.start-len/cur.speed)<1e-6);
        }
        count++;
      }
    }
  }
  console.log(JSON.stringify({checks:count,hits:hit,immune}));
}
if(require.main===module){check();if(process.argv.includes('--sweep'))sweep();}
module.exports={estimate,compatible,check};
