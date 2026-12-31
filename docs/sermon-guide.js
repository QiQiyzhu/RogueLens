(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const N=node?require('./sermon-run'):root.LensSermonRun;
const Y=node?require('./sermon-sweep'):root.LensSermonSweep;
const {fr}=node?require('./ferry'):root.LensFerry;
const names=['玛恩纳','维娜·维多利亚','Mon3tr','伊内丝','维什戴尔','蕾缪安','逻各斯','阿米娅'];
const sum=a=>a.reduce((n,v)=>n+v,0);
const pass=r=>r.down&&!r.pending&&(!r.arrived||r.clean);
const planned=(w,n)=>w.deploy.moves.length===n&&w.deploy.moves.every(m=>fr(m.at)<=w.ended)
  &&(!w.deploy.core||fr(w.deploy.core.at)<=w.ended);

function menu(s){
  const grid=new Map();
  for(const k of s.specs){
    const {u}=k;
    if(!names.includes(u.name)||u.c.skill!==(u.name==='伊内丝'?2:3)||!k.canPress)continue;
    const part=new Map();
    for(const m of N.menu(s,k,true))part.set(m.label.replaceAll(' ',''),m);
    grid.set(u.name,part);
  }
  return grid;
}
function decode(s,grid,line){
  const a=[];
  for(const token of line.split(' ')){
    const [name,pos]=token.split(':');
    const [location,hold]=pos.split('@');
    const m=grid.get(name)?.get(location);
    if(!m||a.length>=s.slots||N.conflict(a,m))return null;
    a.push({...m,hold:Number(hold)||0});
  }
  return a;
}
// Features come from a single deterministic replay in the user's current
// state. No variant outcomes, random scenario ID or preset ID is included.
function features(s,w,r){
  const money=w.deploy.moves;
  const total=s.ctx.enemy.health;
  const all=w.income;
  const earnings=at=>sum(all.filter(v=>fr(v.at)-s.prelude<=at).map(v=>v.amount));
  const top=Math.max(...money.map(q=>fr(q.at)));
  const last=money.at(-1);
  const earliest=Math.min(...money.map(q=>q.bank));
  const hits=name=>w.ledger[name]?.hits||0;
  const truePart=sum(Object.values(w.ledger).map(x=>x.true||0));
  const firstThreat=w.threat.units.filter(q=>q.parent==null);
  const alive=firstThreat.filter(q=>q.remaining>0).length;
  const a=[
    +s.ctx.chaos,total/2e6,s.dp/100,s.prelude/90,s.spacing,s.opts.tap??.3,s.opts.delay||0,
    s.rate,+!!s.opts.roundUp,+(s.opts.credit!==false),(s.opts.bankLag||0)/2,(s.opts.withhold||0)/8,
    money.length/6,w.deploy.cost/170,earliest/40,last.bank/40,top/900,
    earnings(top)/60,(earnings(top)-earnings(top-15))/4,hits('伊内丝')/60,
    +!!w.conservative,sum(w.lights.harm.map(q=>q.damage))/10000,w.lights.peak/5,w.lights.expire/5,
    +pass(r),+r.down,+r.pending,r.hp/total,(r.fall??w.ended)/1200,w.ended/2850,
    r.slips/10,r.count/120,alive/4,r.left/320000,r.lost/6,(r.margin??0)/1200,truePart/total
  ];
  for(const name of names){
    const p=w.party.find(q=>q.u.name===name);
    if(!p){a.push(...Array(12).fill(0));continue;}
    const m=p.m,v=p.u.v;
    a.push(1,v.atk/1600,v.speed/400,m.at/24,(m.hold||0)/25,m.price/40,
      (p.casts[0]?.at??60)/30,(p.focusDamage||0)/total,(p.sideDamage||0)/250000,
      hits(name)/100,m.span/s.road.n,m.boost/s.road.n);
  }
  if(!a.every(Number.isFinite))throw Error('Invalid nominal trace at feature '+a.findIndex(q=>!Number.isFinite(q)));
  return a;
}
function nominal(s,lines,progress=()=>{}){
  const grid=menu(s),out=[];
  for(let i=0;i<lines.length;i++){
    const a=decode(s,grid,lines[i]);
    if(a){
      const w=N.run(s,a,{sweep:true});
      if(planned(w,a.length)){
        const r=Y.result(w);
        out.push({i,a,r,x:features(s,w,r)});
      }
    }
    if(i%8===7||i===lines.length-1)progress(i+1,lines.length);
  }
  return out;
}
function variant(s,a,shift){
  const o=s.opts;
  const tune={...shift,sweep:true};
  for(const key of ['tap','delay','withhold','bankLag']){
    if(shift[key]!=null)tune[key]=(o[key]??(key==='tap'?.3:0))+shift[key];
  }
  if(o.credit===false)tune.credit=false;
  if(o.slow===false)tune.slow=false;
  if(shift.bindScale!=null)tune.bindScale=(o.bindScale??1)*shift.bindScale;
  const w=N.scenario(s,a,tune),r=Y.result(w);
  return {r,paid:planned(w,a.length),ok:pass(r)&&planned(w,a.length)};
}


function score(x,data){
  if(x.length!==data.mu.length||data.version!==1)throw Error('Unknown ranker');
  let a=x.map((v,i)=>Math.max(-5,Math.min(5,(v-data.mu[i])/data.sigma[i])));
  for(const [j,k] of data.layers.entries()){
    a=k.w.map((r,i)=>{
      let h=k.b[i];
      for(let n=0;n<r.length;n++)h+=r[n]*a[n];
      return j+1===data.layers.length?1/(1+Math.exp(-h)):Math.max(0,h);
    });
  }
  return a[0]+.17*a[1]-.24*a[2];
}
const focus=r=>r.left/320000+r.slips/10+r.count/120;
function quick(a,b){
  return a.r.hp-b.r.hp||(a.r.fall??Infinity)-(b.r.fall??Infinity)||
    a.r.cost-b.r.cost||a.i-b.i;
}
function priority(a,b){
  return +pass(b.r)- +pass(a.r)||+b.r.down- +a.r.down||+a.r.pending- +b.r.pending||
    a.r.hp-b.r.hp||focus(a.r)-focus(b.r)||quick(a,b);
}
function rank(entries,data){
  const better=entries.some(v=>pass(v.r));
  const options=entries.filter(v=>!better||pass(v.r));
  for(const q of options)q.rating=score(q.x,data);
  return options.sort((a,b)=>b.rating-a.rating||priority(a,b));
}
// Shortlist with the small network, then challenge those candidates with
// the very same six disturbances. The displayed tests use different inputs.
const audition=[
  {loss:7,delay:.23,tap:.05,space:.1,wind:.75,seed:391061},
  {space:.15,delay:.45,wind:1.23,withhold:2,bankLag:.2,seed:29413},
  {loss:3,delay:.19,output:.97,wind:1.4,seed:738221},
  {loss:11,delay:.53,space:.2,withhold:2,bankLag:.35,seed:526012},
  {wait:true,delay:.25,tap:.1,bindScale:.75,wind:.6,seed:882391},
  {loss:5,delay:.35,roundUp:true,withhold:4,wind:.92,seed:341218}
];
function review(s,q){
  const all=audition.map(v=>variant(s,q.a,v));
  const wins=all.filter(x=>x.ok).length;
  const downs=all.filter(x=>x.r.down&&!x.r.pending&&x.paid).length;
  const risk=sum(all.map(({r,paid})=>r.hp/s.ctx.enemy.health+focus(r)*.24+(paid?0:.4)));
  return {...q,wins,downs,risk};
}
function order(a,b){
  return +pass(b.r)- +pass(a.r)||+b.r.down- +a.r.down||+a.r.pending- +b.r.pending||
    b.wins-a.wins||b.downs-a.downs||a.r.hp-b.r.hp||
    (pass(a.r)?a.risk-b.risk:focus(a.r)-focus(b.r))||b.rating-a.rating||priority(a,b);
}
function pick(s,entries,data){
  const base=entries.slice().sort(quick)[0];
  if(!base)return null;
  const ranked=rank(entries,data);
  const shortlist=ranked.slice(0,5);
  const safe=entries.slice().sort(priority)[0];
  if(!shortlist.includes(safe))shortlist.push(safe);
  const tested=shortlist.map(q=>review(s,q)).sort(order);
  return {tested,base,chosen:tested[0],top:ranked[0],safe};
}
function probes(){
  return Array.from({length:24},(_,i)=>{
    const bit=n=>Math.floor(i/n);
    return {loss:[1,6,11][i%3],delay:bit(3)%2?.57:.12,space:bit(6)%2?.2:0,
      wind:bit(12)?1.38:.62,withhold:(i+bit(6))%4,bankLag:[0,.2,.46][(i+bit(3))%3],
      seed:58769+331*i};
  });
}
const factors=[
  ['少 3 费，晚半秒',{withhold:3,bankLag:.5}],
  ['少 6 费，晚 1 秒',{withhold:6,bankLag:1}],
  ['不预支命中回费',{credit:false}],
  ['现身后再下人',{wait:true}],
  ['攻击向上取帧',{roundUp:true}],
  ['伤害打九五折',{output:.95}],
  ['无束缚和减速',{bindScale:0,slow:false}],
  ['起手少 10 费',{loss:10}]
];
function check(s,a){
  const runs=probes().map(v=>variant(s,a,v));
  return {passed:runs.filter(q=>q.ok).length,paid:runs.filter(q=>q.paid).length,
    boss:runs.filter(q=>q.r.down&&q.paid).length,pending:runs.filter(q=>q.r.pending).length,
    worst:Math.max(...runs.map(q=>q.r.hp)),total:runs.length,
    flags:runs.map(q=>+q.ok)};
}


// Delay exactly one player input, hold all earlier inputs to their
// original frames, then let the resource and attack clocks run again.
// A branch that rewrites an earlier input cannot be counted as evidence.
function postpone(s,a,actions,i,frames,trace=false){
  const item=actions[i];
  const later=item.t+frames;
  const floor=later+Math.max(1,fr(s.opts.tap??.3));
  function due(name){
    const j=actions.findIndex(q=>q.name===name&&!q.manual);
    return j<0||j>i?floor:j<i?actions[j].t:later;
  }
  const order=a.map(m=>({...m,after:due(m.name)/30,coreAfter:due('重构体')/30}));
  const tapFrom=Object.fromEntries(a.map(q=>{
    const limits=actions.flatMap((p,j)=>p.name===q.name&&p.manual?[j<i?p.t:j===i?later:floor]:[]);
    return [q.name,limits.concat(floor)];
  }));
  const w=N.run(s,order,{sweep:true,tapFrom,trace});
  const issued=w.deploy.moves.map(q=>({name:q.name,t:fr(q.at)}));
  if(w.deploy.core)issued.push({name:'重构体',t:fr(w.deploy.core.at)});
  for(const q of w.commands)issued.push({name:q.name,t:q.t,manual:true});
  issued.sort((a,b)=>a.t-b.t);
  const same=(q,v)=>q?.name===v.name&&!!q.manual===!!v.manual;
  const earlier=actions.slice(0,i).every((q,j)=>same(issued[j],q)&&issued[j].t===q.t);
  const event=issued[i];
  const seen=earlier&&same(event,item)&&event.t>=later&&event.t<=w.ended;
  const r=Y.result(w),complete=planned(w,a.length);
  const ok=seen&&complete&&pass(r);
  const row={frames,t:seen?event.t:null,ok,earlier,complete,hp:r.hp,spill:r.slips,pending:r.pending};
  return trace?{...row,w}:row;
}
function windows(s,a,actions){
  return actions.map((q,i)=>[9,18,30].map(f=>postpone(s,a,actions,i,f)));
}


// Counterfactuals change the roster's own stats only. The existing manifest,
// travel time, enemy branch, prior deployments and post-transfer wallet are
// held fixed. A missing passenger never gets a free seat in an alternative.
function substitute(s,crew){
  const resolve=u=>crew.find(q=>q.name===u.name);
  const ctx={...s.ctx,crew};
  const plan={...s.z.plan,sent:s.z.plan.sent.map(p=>({...p,u:resolve(p.u)}))};
  const z={...s.z,plan,final:s.z.final.map(resolve)};
  return N.prepare(ctx,z,{...s.opts,dp:s.dp,rate:s.rate});
}
function compare(s,line,changes){
  return changes.map(({title,crew})=>{
    const alt=substitute(s,crew);
    const a=decode(alt,menu(alt),line);
    if(!a)return {title,valid:false};
    const w=N.run(alt,a,{sweep:true}),r=Y.result(w);
    if(!planned(w,a.length))return {title,valid:false,missing:a.filter(m=>
      !w.deploy.moves.some(q=>q.name===m.name&&fr(q.at)<=w.ended)).map(m=>m.name)};
    return {title,valid:true,r,ok:pass(r),check:check(alt,a)};
  });
}
function funding(s,a){
  const hi=Math.min(s.max,Math.ceil(s.dp)+10),lo=Math.max(0,Math.floor(s.dp)-15);
  const groups=[];
  for(let n=lo;n<=hi;n++){
    const test=variant({...s,dp:n},a,{});
    if(!test.ok)continue;
    const prev=groups.at(-1);
    if(prev&&prev.to===n-1)prev.to=n;
    else groups.push({from:n,to:n});
  }
  return {lo,hi,groups};
}
function view(s,q){
  const w=Y.opening(s,q.a),v=N.show(s,null,w);
  v.stats=Y.result(w);
  v.id=q.i;
  v.ok=pass(v.stats);
  v.added=[];
  v.sweep=true;
  v.rows.forEach((p,i)=>{p.counters=w.party[i].counterHits||0;});
  v.check=check(s,q.a);
  v.away=factors.map(([title,shift])=>({title,...variant(s,q.a,shift)}));
  v.reserve=funding(s,q.a);
  v.late=windows(s,q.a,v.actions);
  return v;
}
function recommend(s,data,changes=[],progress=()=>{}){
  const options={initial:s.dp,rate:s.rate,prelude:s.prelude,slots:s.slots,
    count:data.lines.length,prices:Object.fromEntries(s.prices),estimated:Object.fromEntries(s.estimated)};
  const available=menu(s);
  const unmet=names.filter(n=>!available.has(n));
  const need=Array.from(new Set(data.lines.map(row=>row.split(' ').map(v=>v.split(':')[0])
    .filter(name=>unmet.includes(name)).join(' ')))).sort((a,b)=>a.split(' ').length-b.split(' ').length);
  const min=Math.min(...data.lines.map(x=>x.split(' ').length));
  const entries=s.opts.wave===false||s.slots<min?[]:nominal(s,data.lines,n=>progress({
    stage:'检查站位、费用与开技',damage:0,visits:n}));
  const none={...options,need:need.includes('')?[]:need.slice(0,3),min,visits:0,rows:[]};
  if(!entries.length)return none;
  const visits=entries.length;
  progress({stage:'比较模型候选',visits,damage:s.ctx.enemy.health-Math.min(...entries.map(q=>q.r.hp))});
  const {tested,chosen,base,top}=pick(s,entries,data);
  const list=[],labels=[];
  function push(q,label){
    if(!list.some(v=>v.i===q.i)&&list.length<3){
      list.push(q);labels.push(label);
    }
  }
  push(chosen,'复测优先');
  push(base,'击倒优先');
  push(top,'模型首选');
  for(const q of tested){
    if(list.length>=3)break;
    if(q.a.length!==chosen.a.length||q.a.some(p=>!chosen.a.some(m=>p.name===m.name)))
      push(q,q.a.length+' 人备选');
  }
  if(labels.length===3&&labels[1]===labels[2])labels[2]='另一套';
  const rows=list.map((q,i)=>{
    progress({stage:'复测第 '+(i+1)+' 套',visits,damage:s.ctx.enemy.health-q.r.hp});
    return view(s,q);
  });
  progress({stage:'保持推荐排法，替换藏品',visits,damage:rows[0].damage});
  const contrast=compare(s,data.lines[chosen.i],changes);
  return {...options,rows,labels,contrast,visits,checked:tested.length,
    accepted:entries.filter(q=>pass(q.r)).length,rankId:top.i,fastId:base.i};
}

const api={names,pass,planned,menu,decode,features,nominal,variant,score,priority,quick,rank,review,order,pick,probes,factors,check,substitute,compare,funding,postpone,windows,view,recommend};
if(node)module.exports=api;
else root.LensSermonGuide=api;
})(globalThis);
