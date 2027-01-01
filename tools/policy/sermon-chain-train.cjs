'use strict';
// Keep test perturbations and the game user's personal data out of this search.
// Every line begins with one of the already published candidate formations.
const N=require('../../docs/sermon-run'),J=require('../../docs/sermon-guide');
const G=require('../../docs/sermon-guide-data'),C=require('../../docs/sermon-chain');
const L=require('./sermon-chain-check.cjs');
function baseline(mode='mixed'){
  const {full}=L.run(undefined,{},mode==='pair'?L.two:L.three);
  const t=C.transfer(full,{refund:mode!=='pair'&&mode!=='budget'});
  if(!t?.ok)throw Error('Opening must clear the first board');
  return N.prepare(t.ctx,t.z,t.policy);
}
function serial(a){
  return a.map(p=>p.name+':'+p.label.replaceAll(' ','')+(p.hold?'@'+p.hold:'')).join(' ');
}
function sampler(seed){
  return (max=1)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed*max/4294967296;
  };
}
const full=[
  {},
  {roundUp:true},
  {output:.95},
  {delay:1.45,tap:.18,space:.08,withhold:1,wind:.76,seed:42424},
  {delay:.77,tap:.1,roundUp:true,wind:1.3,seed:104857},
  {delay:1.95,tap:.3,roundUp:true,wind:.93,seed:58372},
  {delay:1.18,tap:0,loss:1.5,roundUp:true,wind:1.1,seed:882242},
  {loss:2.5,delay:1.28,tap:.15,wind:1.05,seed:30027}
];
const pair=[
  {},
  {roundUp:true},
  {output:.935},
  {credit:false},
  {delay:1.35,tap:.22,space:.13,withhold:3,wind:.78,seed:42424},
  {loss:4,delay:.78,tap:.1,roundUp:true,wind:1.3,seed:104857}
];
const cadence=[
  {delay:.18,tap:.04,roundUp:true},
  {delay:1.2,tap:.16,roundUp:true},
  {delay:1.81,tap:.28,roundUp:true},
  {delay:.68,tap:0,output:.948},
  {delay:1.64,tap:.22,loss:1.65,roundUp:true}
];
const groups={budget:full,pair,cadence,mixed:full};
function value(s,a,shift){
  const b=J.variant(s,a,shift);
  const {r}=b;
  const loss=r.hp/1000;
  const harm=r.left/1000+r.count*2;
  const bad=(!b.paid?80:0)+(!b.ok?8:0)+(r.pending?50:0);
  const urgency=r.fall==null?5:r.fall/210;
  const risk=bad+harm*.33+r.slips*8+loss;
  return {ok:b.ok,loss,risk,urgency,dead:r.lost};
}
function evaluate(s,a,all=full){
  const parts=all.map(c=>value(s,a,c));
  const worst=Math.max(...parts.map(p=>p.risk)),n=parts.length;
  const total=parts.reduce((sum,p)=>sum+p.risk+p.urgency*.5+p.dead,0);
  const wins=parts.filter(q=>q.ok).length;
  const penalty=total/n+worst*.12+(n-wins)*14+(parts[0].ok?0:20);
  return {line:serial(a),penalty,wins,worst,detail:parts.map(x=>x.ok?'-':Number(x.risk.toFixed(2)))};
}
const core=['维娜·维多利亚','Mon3tr','玛恩纳'];
function search(s,seed,steps=16,batch=75,progress=()=>{},mode='mixed'){
  if(!Object.hasOwn(groups,mode))throw Error('Unknown training protocol');
  const menu=J.menu(s);
  const rand=sampler(seed),pick=a=>a[Math.floor(rand(a.length))],all=[...menu.keys()];
  const scores=new Map();
  function test(a){
    if(!a||a.length<4||a.length>s.slots)return;
    if(a.some((p,i)=>N.conflict(a.slice(0,i),p)))return;
    const key=serial(a);
    if(scores.has(key))return;
    const q=evaluate(s,a,groups[mode]);
    scores.set(key,q);
  }
  function change(source){
    const a=source.slice(),op=Math.floor(rand(10)),i=Math.floor(rand(a.length));
    const p=a[i];
    if(op<=2){
      const start=op===0?(p.hold||0)+pick([-4,-2,-1,-.5,.5,1,2,3,4]):
        p.name==='维什戴尔'?pick([0,3,8,12,14,15,17,18,19,20,21,23]):rand(13);
      a[i]={...p,hold:Math.max(0,Math.round(start*4)/4)};
    }else if(op<=5){
      const k=Math.floor(rand(a.length));
      if(op===5)a.splice(k,0,a.splice(i,1)[0]);
      else [a[k],a[i]]=[a[i],a[k]];
    }else if(op<9){
      const spots=[...menu.get(p.name).values()];
      const q=pick(spots.slice(0,rand()<.8?7:spots.length));
      if(q)a[i]={...q,hold:p.hold};
    }else{
      const free=all.filter(n=>!a.some(v=>v.name===n));
      if(free.length&&a.length<s.slots&&rand()<.65){
        const q=pick([...menu.get(pick(free)).values()].slice(0,6));
        if(q)a.splice(i+1,0,{...q,hold:0});
      }else if(!core.includes(p.name))a.splice(i,1);
    }
    return a;
  }
  function order(){
    const roots=new Map(),rows=Array.from(scores.values()).sort((a,b)=>a.penalty-b.penalty);
    // Retain different positions even when the timing scores are similar.
    const mix=[];
    for(const q of rows){
      const k=q.line.replace(/@[\d.]+/g,'');
      const n=roots.get(k)||0;
      if(n<2)mix.push(q);
      roots.set(k,n+1);
      if(mix.length>=36)break;
    }
    return {rows,mix};
  }
  for(const line of G.lines)test(J.decode(s,menu,line));
  if(mode==='cadence')test(J.decode(s,menu,
    '玛恩纳:E20→@12.5 伊内丝:E22↑@2 维娜·维多利亚:C22← Mon3tr:E24←/D22@9.25 蕾缪安:D24←@11 维什戴尔:D18→@12'));
  for(let j=0;j<steps;j++){
    const before=scores.size,{mix}=order();
    if(!mix.length)break;
    const parents=mix.map(q=>J.decode(s,menu,q.line));
    let trials=0;
    while(scores.size<before+batch&&trials++<batch*70){
      let a=parents[Math.floor(rand()**2.4*parents.length)];
      for(let i=0,n=rand()<.55?1:rand()<.66?2:3;i<n;i++)a=change(a);
      test(a);
    }
    if(!((j+1)%4))progress(j+1,scores.size,order().rows[0]);
    if(scores.size===before)break;
  }
  const {mix,rows}=order();
  return {mode,seed,steps,batch,count:rows.length,top:mix};
}
module.exports={baseline,search,evaluate,serial};
if(require.main===module){
  const [seed,steps,batch]=process.argv.slice(2).map(Number);
  const mode=process.argv[5]||'mixed';
  const q=search(baseline(mode),seed||1727,steps||16,batch||75,(j,n,q)=>console.error(j,n,Math.round(q.penalty),q.wins),mode);
  console.log(JSON.stringify(q));
}
