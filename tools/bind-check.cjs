// node tools/bind-check.cjs [--sweep] [--time 74] [--medic 54] [--hands 512] [--seed 104729]
// All cases reuse one stage. Counts are not estimates of a win probability.
'use strict';
const assert=require('node:assert/strict');
const {parseArgs}=require('node:util');
global.window={};
for(const name of ['facts','profiles','unit-effects'])require('../docs/'+name);
const E=require('../docs/engine'),M=require('../docs/operators'),F=require('../docs/field');
const T=require('../docs/transit'),P=require('../docs/planner');
const D=require('../docs/decision'),V=require('../docs/pressure');
const {values}=parseArgs({options:{
  sweep:{type:'boolean'},time:{type:'string',default:'78'},medic:{type:'string',default:'54'},
  hands:{type:'string',default:'0'},seed:{type:'string',default:'104729'}
}});
const n=Number(values.hands),seed=Number(values.seed),medic=Number(values.medic);
if(!Number.isInteger(n)||n<0||n>1024||n%2)throw Error('Expected an even --hands count in [0, 1024]');
if(!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('Expected an unsigned 32-bit --seed');
if(!Number.isFinite(medic)||medic<0||medic>240||!values.medic.trim())throw Error('Expected --medic in [0, 240]');
const first=Number(values.time);
if(!Number.isFinite(first)||first<0||first>=240||!values.time.trim())throw Error('Expected --time in [0, 240)');
const pins=D.bindOrder();
pins[3].cast=first;
pins[2].cast=medic;
const opts={fps:30,horizon:240,width:1,slots:pins.length,cycles:true,pins};
const {FACTS:db,RLProfiles:book,RLEffects:effects}=window;
function sample(promote,extra){
  const state={d:18,depth:2,hard:true,roles:{},relics:[],...D.bindTeam(M,book,promote)};
  const view=E.advise(db.stages.find(s=>s.name==='拆东补西'),null,state,db,[]);
  const crew=F.roster(M,book,effects,state,view);
  const scene=T.assemble(view,extra?{pins:{'0/0/t1':1,'0/0/t2':5}}:{});
  return {scene,crew};
}
function sweep(promote){
  const groups=['base','firstTickLate','hot','slow'].map(name=>({name,clear:0,n:0,worstLeaks:0}));
  const failures=[];
  for(const extra of [false,true]){
    const {scene,crew}=sample(promote,extra);
    const variants=[{},{bindFirst:1},...D.STRESS].map(p=>[p,p.speedFactor?D.alternatives(scene,240,p):null]);
    for(const delay of [0,.5,1,2,3]){
      for(let i=-1;i<(delay?pins.length:0);i++){
        const moved=pins.map((p,j)=>i===j||i<0?
          {...p,at:p.at+delay,cast:p.cast==null?p.cast:p.cast+delay}:p);
        const r=P.rank(scene,crew,{...opts,pins:moved});
        assert.equal(r.conflict,'');
        assert.equal(r.best.moves.length,pins.length);
        for(const [k,[params,request]] of variants.entries()){
          const q=D.compact(V.measure(r.best,request||r.request,{...opts,...params}));
          const g=groups[k];
          g.n++;
          g.worstLeaks=Math.max(g.worstLeaks,q.leaks);
          if(!q.leaks&&!q.short&&!q.left&&q.handled===27)g.clear++;
          else failures.push({extra,delay,who:i<0?'all':pins[i].name,variant:g.name,
            leaks:q.leaks,short:q.short,active:q.left});
        }
      }
    }
  }
  const n=groups.reduce((z,p)=>z+p.n,0);
  assert.equal(n,200);
  return {clear:n-failures.length,n,groups,failures};
}
for(const promote of [false,true]){
  const {scene,crew}=sample(promote,false);
  const {answer,review,conflict}=D.solve(scene,crew,opts,null);
  assert.equal(conflict,'');
  const row={stage:'拆东补西',difficulty:18,depth:2,hard:true,mountain:promote?'E2 60':'E1 80',
    requested:first,casts:answer.team[3].rounds.map(p=>p.at),
    medic:answer.team[2].rounds.map(p=>p.at),
    tests:review.tests.map(p=>p&&({leaks:p.leaks,active:p.left,short:p.short,removed:p.removed})),
    times:review.times||[]};
  if(values.sweep)row.sweep=sweep(promote);
  if(n)row.hands=D.hands(scene,crew,opts,answer,n,seed);
  console.log(JSON.stringify(row));
}
