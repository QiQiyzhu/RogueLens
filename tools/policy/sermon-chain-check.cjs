'use strict';
const assert=require('node:assert/strict');
const A=require('../../docs/sermon-bind'),C=require('../../docs/sermon-chain');
const W=require('../../docs/sermon-front'),N=require('../../docs/sermon-run');
const J=require('../../docs/sermon-guide'),G=require('../../docs/sermon-guide-data');
const Q=require('./sermon-front-check.cjs'),B=require('./sermon-bind-check.cjs');
const Y=require('./sermon-sweep-check.cjs');
const {fr}=require('../../docs/ferry');
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,String(a)+' vs '+b);
const two=B.stack,three=two.slice(0,3).concat({name:'蕾缪安',label:'D5→',help:true},two[3]);
const late=two.concat({name:'蕾缪安',label:'D9←',help:true});
function run(set=Q.scene(),opts={},stack=three){
  const first=W.follow(set,stack,opts);
  const head=A.opening(first,opts);
  if(!head.ok)return {stage:0,first,why:head.reason};
  const {seat,pair}=A.recommend(head).d;
  const half=A.finish(head,seat,pair,{...opts,avoid:true});
  if(!half.ok)return {stage:1,first,head,half,why:half.path.failed};
  const plan=C.prepare(half,opts);
  const full=C.close(plan);
  const t=C.transfer(full);
  const stage=full.ok?4:(full.result?.first??2);
  return {stage,first,head,half,plan,full,t,why:full.reason};
}

function checkWallet(v){
  const {set,result:r}=v,{z,cap,rate}=set,{k}=z;
  const plain=C.settle(v,false),book=C.settle(v,true);
  eq(plain.finish,r.build.finish);eq(plain.limit,book.lower);
  assert.deepEqual(plain.receipts,[]);
  const events=new Map(r.build.rows.map(q=>[q.at,q]));
  const credits=new Map();
  for(const e of r.build.exits){
    const actor=r.all.find(a=>a.name===e.name&&a.off===e.t);
    if(!actor||actor.forced||actor.death!=null)continue;
    const cost=events.get(actor.at).price;
    const basic=set.ctx.crew.find(p=>p.name===actor.name).v.dp;
    const grant=Math.min(basic,Math.floor(cost/2));
    if(grant>0)credits.set(e.t,grant);
  }
  const rec=z.plan.receipt;
  const stamp=rec?k.trips[rec.i].start+rec.now:null;
  let deposit=set.dp*30,cash=0;
  for(let t=0;t<=k.transfer;t++){
    if(t)deposit=Math.min(cap*30,deposit+rate);
    if(credits.has(t)){
      const add=credits.get(t);cash+=add;
      deposit=Math.min(cap*30,deposit+30*add);
      const back=book.receipts.find(q=>q.t===t);
      assert.equal(add,back.value);eq(deposit,30*back.bank);
    }
    if(t===stamp&&!rec.length)deposit=Math.min(rec.money*30,deposit);
    if(events.has(t)){
      deposit-=events.get(t).price*30;
      eq(deposit,30*book.payments.find(q=>q.t===t).bank);
    }
    if(t===stamp&&rec.length)deposit=Math.min(rec.money*30,deposit);
    if(t===k.ko)eq(book.finish*30,deposit);
  }
  eq(book.limit*30,deposit);
  assert.equal(cash,book.nominal);
  return cash;
}

function audit(view,opts={}){
  const result=B.verify(view,opts);
  const {set,result:r}=view,{z}=set;
  const {k,plan}=z;
  const bodies=r.all.filter(q=>q.name==='阿米娅');
  assert.equal(bodies.length,2);
  assert.equal(bodies[1].at-bodies[0].off>=2100,true);
  const actors=r.build.moves.filter(m=>m.name==='阿米娅');
  let checked=0,seconds=0;
  const lost=r.fires.debuffs.filter(a=>a.name==='阿米娅');
  for(const [i,p] of bodies.entries()){
    const pieces=r.strikes.filter(q=>q.name==='阿米娅'&&p.at<=q.t&&q.t<(p.off??Infinity));
    const cast=p.casts[0];
    let used=0,previous=-Infinity;
    for(const hit of pieces){
      const {t,type,key,amount}=hit;
      const active=cast&&t>=cast.t;
      assert.equal(type,active?'true':'arts');
      assert.ok(t>=p.at+10);
      assert.ok(t-previous>=(opts.roundUp?16:15));
      previous=t;
      assert.ok((active?actors[i].active:actors[i].idle).has(key));
      if(active){
        const gap=lost.some(o=>o.at<=t&&o.end>t&&o.at>=p.at)?.5:0;
        eq(amount,Math.round(1143*(3.3-gap))*2.5);
        checked++;
        assert.ok(t<cast.t+900);
      }else if(18+(t-p.at)/30+5*used<120-1e-6)used++;
    }
    if(cast){
      // One SP per second plus four SP per hit and one for attacking a
      // boss with the selected module. No hit on the cast frame pays SP.
      assert.ok(18+(cast.t-p.at)/30+used*5>=120-1e-6);
      assert.equal(used,cast.charged);
      seconds+=used;
    }
  }
  assert.ok(!plan.sent.some(p=>p.u.name==='阿米娅'));
  let contacts=0;
  const cards=r.build.rows.filter(q=>q.kind==='boat');
  assert.equal(plan.sent.length,cards.length);
  for(const ship of k.trips){
    assert.equal(ship.lo.count,ship.people.length);
    for(const p of ship.people){
      const tile=ship.lo.sites.find(q=>q.name===p.name);
      const mark=p.contact-ship.lane.spawn;
      assert.ok(tile.selected&&!tile.full);
      assert.ok(Math.abs(ship.lo.trail[mark]-p.pos[0])<=.3+1e-6);
      assert.ok(ship.lo.trail[mark-1]<p.pos[0]-.3+1e-6);
      assert.equal(p.depart,Math.max(p.time+10,p.contact+3));
      const paid=cards.find(q=>q.name===p.u.name);
      assert.equal(p.at+k.first,paid.at);assert.equal(p.carry+k.first,paid.off);
      assert.equal(p.price,paid.price);
      const prior=r.build.rows.filter(a=>a.name===p.u.name&&a.at<paid.at);
      assert.equal(p.prior,Math.min(2,prior.length));
      contacts++;
    }
  }
  return {...result,contacts,checked,seconds,refunds:checkWallet(view)};
}

function tail(t,line){
  const s=N.prepare(t.ctx,t.z,t.policy);
  const a=J.decode(s,J.menu(s),line);
  if(!a)return {ok:false,why:'formation'};
  const b=C.judge(s,a);
  if(b.paid)Y.verify(s,b.w);
  return {ok:b.ok,paid:b.paid,r:b.r};
}
module.exports={run,audit,tail,two,three,late};

function draw(seed){
  return (lo,hi)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return lo+Math.floor((hi-lo+1)*seed/4294967296);
  };
}
function samples(n=192,fresh=false){
  const x=draw(fresh?0xa9de312:0x5f720d),y=draw(fresh?0x7398b67:0xdaf6b71),z=draw(fresh?0xca98423:0xbc42a68);
  return Array.from({length:n},()=>({
    delay:x(0,60)/30,tap:x(6,18)/30,seed:x(1,16384),dodgeSeed:x(1,16384),roundUp:x(0,1)===1,
    offset:y(0,32),bindSeed:y(0,4294967295),returnDelay:y(0,120)/30,coreGap:y(24,39)/30,
    firstDelay:z(0,60)/30,lastDelay:z(0,60)/30,trace:true,frames:true
  }));
}
function compare(opts,alternatives,lines,check=true){
  const set=Q.scene();
  const counts=[];
  for(const [name,stack] of Object.entries(alternatives)){
    const c={name,n:opts.length,up:0,pass:[0,0,0,0],why:{},paid:0,
      checks:{},tails:lines.map(()=>({pass:0,up:0,slips:0,down:0,late:0,unpaid:0})),min:Infinity,max:0,examples:[]};
    for(const [i,settings] of opts.entries()){
      const run1=run(set,settings,stack);
      const {stage,full,t,why}=run1;
      c.up+=+settings.roundUp;
      for(let j=0;j<stage;j++)c.pass[j]++;
      if(!t?.ok){
        const k=why||'other';
        c.why[k]=(c.why[k]||0)+1;
        if(c.examples.length<3)c.examples.push({i,stage,k});
        continue;
      }
      if(check){
        const obj=audit(full,settings);
        for(const [k,n] of Object.entries(obj))c.checks[k]=(c.checks[k]||0)+n;
      }
      c.min=Math.min(c.min,t.limit);
      c.max=Math.max(c.max,t.limit);
      c.paid++;
      for(const [j,line] of lines.entries()){
        const q=tail(t,line),d=c.tails[j];
        d.pass+=+q.ok;
        d.up+=+(q.ok&&settings.roundUp);
        d.down+=+(q.r?.down||false);
        d.slips+=+!!q.r?.slips;
        d.late+=+!!(q.r?.down&&q.r.pending);
        d.unpaid+=+!q.paid;
      }
    }
    counts.push(c);
  }
  return counts;
}
Object.assign(module.exports,{samples,compare});

if(require.main===module){
  // Precommit before drawing any evaluation rolls. Both lines are locked
  // to a nominal deployment, so an unknown delay is never a selection key.
  const paired=process.argv.includes('--paired');
  const samplesUsed=samples(paired?192:384,!paired);
  const plans=[G.lines[77],C.extra[1]];
  const result=compare(samplesUsed,{two,three},plans);
  console.log(JSON.stringify({paired,plans,result}));
}
