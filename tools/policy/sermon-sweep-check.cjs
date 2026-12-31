'use strict';
// A prospective user still needs complete attempts. This reproducible
// grid contains no game footage, player account or observed outcomes.
const assert=require('node:assert/strict');
const H=require('./sermon-run-check.cjs');
const N=require('../../docs/sermon-run');
const Y=require('../../docs/sermon-sweep');
const F=require('../../docs/ferry');
const {fr}=F;
const rescue='阿米娅:E18→ 伊内丝:F21←';
const mirror='玛恩纳:E20→:7 Mon3tr:D18→/D20 维娜·维多利亚:C22← 维什戴尔:D24←';
const five='维娜·维多利亚:C22← 阿米娅:D18→ Mon3tr:E24←/D22:7 玛恩纳:E22←:7 蕾缪安:G19→';
const sum=list=>list.reduce((n,q)=>n+q,0);
const eq=(x,y)=>assert.ok(Math.abs(x-y)<.00001,`${x} vs ${y}`);
function helpers(s,line=rescue){
  const extra=line.split(' ').map(spec=>{
    const [name,label]=spec.split(':');
    const agent=s.specs.find(k=>k.u.name===name);
    return N.menu(Y.projected(s),agent,true).find(q=>q.label===label);
  });
  assert.ok(extra.every(Boolean));
  return extra;
}
function verify(s,w){
  H.cash(s,w);
  const counts=H.ledger(s,w);
  const fall=w.fall==null?s.steps:fr(w.fall);
  assert.ok(fall<=s.steps);
  assert.ok(w.fall!=null||s.steps===w.ended);
  assert.ok(w.hits.every(q=>q.t<=fall));
  assert.ok(w.lights.patients.every(q=>q.born<=fall));
  const team=w.threat.units;
  let packets=0;
  for(const e of team){
    const end=e.arrival!=null?fr(e.arrival):e.death!=null?fr(e.death):w.ended;
    let before=e.at,loss=0;
    for(const h of e.ledger){
      assert.ok(h.t>=before&&h.t<=end);
      assert.ok(h.n>0&&Number.isFinite(h.n));
      loss+=h.n;before=h.t;packets++;
      if(e.parent)assert.equal(h.n,1);
    }
    eq(loss+e.remaining,e.initial);
    if(e.death!=null){
      assert.equal(e.arrival,null);
      eq(e.remaining,0);assert.equal(before,end);
    }
    let pauses=0,last=e.at;
    for(const [a,b] of e.pauses){
      assert.ok(a>=last&&b>a&&b<=end+1);
      pauses+=b-a;last=b;
    }
    assert.equal(e.lag,pauses);
    assert.ok(e.lag>=e.slow+e.snared);
    if(e.arrival!=null){
      assert.equal(end,e.eta+pauses);
      assert.ok(e.remaining>0);
      assert.equal(e.death,null);
    }
    if(e.parent){
      const stem=team.find(p=>p.id===e.parent);
      const delay=e.at-fr(stem.death);
      assert.ok(e.initial===30&&delay>=1&&delay<=21);
      assert.equal(e.blockAt,null);assert.equal(e.shots,0);
      assert.equal(e.lag,e.slow+e.snared);
      const v=s.side[e.parent-1].positions[fr(stem.death)-stem.at-stem.lag];
      assert.ok(Math.abs(e.route.r.start[0]-v.x)<=.5&&Math.abs(e.route.r.start[1]-v.y)<=.5);
    }
    if(e.name==='新硎'&&e.death!=null){
      assert.equal(team.filter(q=>q.parent===e.id).length,Math.max(1,4-e.landed));
    }
  }
  const paid=w.deploy.moves;
  for(const p of paid){
    if(s.road.dwell.has(p.key)||p.core&&s.road.dwell.has(p.core.key))
      assert.ok(w.fall!=null&&fr(p.at)>fall);
  }
  eq(sum(team.map(e=>sum(e.ledger.map(q=>q.n)))),sum(w.party.map(p=>p.sideDamage||0)));
  assert.equal(Y.result(w).entries,sum(team.filter(p=>p.arrival!=null).map(q=>q.lifeCost)));
  return {frames:counts.frames,primary:counts.events,side:packets,shards:team.filter(q=>q.parent).length};
}

// None of these input combinations are used for candidate selection.
// Conservative stresses have their own column and are not pooled.
function perturb(i,harsh){
  return {
    opts:{tap:[.20,.35,.55][i%3],spacing:[.70,1.05][Math.floor(i/3)%2],
      dp:[99,95,89,83][Math.floor(i/6)%4],wind:i%48<24 ? .65:1.4,
      reaction:[.70,1.50,2.70][(11*i+2)%3],credit:i%5!==1,inheritWait:i%2===0},
    v:{seed:61743+2077*i,delay:[.03,.27,.45,.67,.83][(13*i+1)%5],
      output:harsh ? .95:1,bindScale:harsh ? .50:1,slow:!harsh}
  };
}
function run(grid){
  let cases=0;
  const totals={frames:0,primary:0,side:0,shards:0};
  const rows=[];
  for(const {ore,confusion=false,hard=false} of grid){
    const v=H.scene(ore,{},{confusion});
    const orig=H.choose(v,H.four),flip=H.choose(v,mirror),plan=H.choose(v,five),save=helpers(v);
    const groups=['old','help','flip','five'].map(name=>({name,down:0,clean:0,leaked:0,scheduled:0,allyLoss:0}));
    for(let i=0;i<48;i++){
      const {opts,v:change}=perturb(i,hard);
      const s=N.prepare(v.ctx,v.z,opts);
      const b=Y.opening(s,orig,change),res=Y.attempt(s,orig,b,save,change);
      assert.ok(Y.unchanged(b,res));
      for(const [j,w] of [b,res,Y.opening(s,flip,change),Y.opening(s,plan,change)].entries()){
        const counts=verify(s,w),r=Y.result(w);
        const line=groups[j];
        line.down+=+r.down;line.clean+=+r.clean;line.leaked+=+(r.transport>0);
        line.scheduled+=+r.pending;line.allyLoss+=+(r.lost>0);
        for(const k in counts)totals[k]+=counts[k];
        cases++;
      }
    }
    rows.push({ore,confusion,hard,groups});
  }
  return {cases,...totals,rows};
}
const grid=[{ore:80},{ore:90},{ore:95},{ore:95,hard:true},{ore:95,confusion:true},{ore:105,confusion:true}];
if(require.main===module)console.log(JSON.stringify(run(grid)));
module.exports={helpers,mirror,five,rescue,verify,perturb,run,grid};
