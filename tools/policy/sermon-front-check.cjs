'use strict';
// Freeze the roster and the candidate orders before varying input latency.
// Verify attacks against independent damage formulae for the first bar's
// first quarter, and replay the whole DP account using integer frames.
const assert=require('node:assert/strict');
const H=require('./sermon-run-check.cjs'),Q=require('./sermon-block-check.cjs');
const B=require('../../docs/sermon-block'),W=require('../../docs/sermon-front');
const T=require('../../docs/transit');
const eq=(x,y,n=1e-6)=>assert.ok(Math.abs(x-y)<n,String(x)+' vs '+y);
const boundary=x=>Math.ceil(x*30-1e-8);
function scene(){
  const {ctx}=H.scene(90);
  const base=Q.scene(ctx);
  const a=B.solve(base,{clear:2})[0];
  const block=B.test(base,a.data,a.seat,{clear:2},B.scenarios[1],true);
  return W.prepare(ctx,base.z,block,{...H.seat,first:18});
}
function debit(view){
  const {set,result:r}=view,{z}=set,{k,plan}=z,{build:b}=r;
  const touched=new Map(),picks=new Set();
  const actions=b.rows;
  const limit=plan.cfg.wallet.cap;
  const rate=plan.cfg.wallet.rate;
  const revision=plan.receipt;
  const stamp=revision?k.trips[revision.i].start+revision.now:null;
  const all=new Map(set.ctx.crew.map(u=>[u.name,u]));
  const temp=b.exits.map(e=>e.name);
  const byTime=new Map();
  const occupied=new Map();
  for(const q of actions){
    let price;
    const u=all.get(q.name);
    if(q.kind==='core')price=3;
    else if(q.kind==='boat'){
      const w=k.trips[q.boat];
      const p=w.people.find(p=>p.u===u);
      const previous=temp.filter(n=>n===q.name).length+(plan.cfg.before[p.j]||0);
      price=Math.floor(u.v.dp*(2+Math.min(previous,2))/2);
      assert.equal(w.start+p.time,q.at);
      assert.equal(w.start+p.depart,q.off);
      assert.ok(!picks.has(q.name));
      picks.add(q.name);
    }else{
      const visit=touched.get(q.name)||0;
      if(visit)assert.equal(q.kind,'return');
      touched.set(q.name,visit+1);
      price=Math.floor(u.v.dp*(2+Math.min(visit,2))/2);
    }
    assert.equal(q.price,price);
    if(!byTime.has(q.at))byTime.set(q.at,[]);
    byTime.get(q.at).push(q);
  }
  assert.equal(picks.size,plan.count);
  assert.deepEqual(Array.from(touched).flatMap(([n,count])=>picks.has(n)?Array(count).fill(n):[]).sort(),temp.filter(n=>picks.has(n)).sort());
  for(const q of b.exits){
    const out=actions.find(a=>a.name===q.name&&a.off===q.t&&['help','return','unit'].includes(a.kind));
    const seat=actions.find(a=>a.name===q.name&&a.at>=q.t);
    assert.ok(out&&seat);
    assert.equal(q.slot,seat.at);
    assert.equal(q.fee,seat.price);
    assert.equal(q.t+boundary(all.get(q.name).v.redeploy),q.ready);
    assert.ok(q.ready<=seat.at);
  }
  const keys=actions.map(q=>q.at).concat(b.exits.map(q=>q.t)).sort((a,b)=>a-b);
  for(let i=1;i<keys.length;i++)assert.ok(keys[i]-keys[i-1]>=plan.cfg.spacing);
  let peak=0,m=set.dp*30;
  for(let t=0;t<=k.ko;t++){
    if(t)m=Math.min(limit*30,m+rate);
    if(t===k.first)eq(m/30,b.first);
    if(t===stamp){
      eq(m/30,b.seen);m=Math.min(m,revision.money*30);
    }
    const orders=byTime.get(t);
    if(!orders)continue;
    for(const q of orders){
      for(const [key,old] of occupied)if(old.off<=t)occupied.delete(key);
      assert.ok(!occupied.has(q.key));
      occupied.set(q.key,q);
      const slots=[...occupied.values()].filter(a=>a.kind!=='core').length;
      assert.equal(slots,q.used);peak=Math.max(peak,slots);
      assert.ok(slots<=set.seats);
      m-=q.price*30;
      eq(m/30,q.bank);
      assert.ok(m>=-1e-6);
    }
  }
  assert.equal(peak,b.peak);
  eq(b.finish,m/30);
  return k.ko+1;
}
function verify(view,opts={}){
  const {set,result:r}=view,{k}=set.z;
  const check=debit(view);
  const sums=[0,0,0,0],first=[null,null,null,null],tags=[0,0,0,0];
  const taps=r.events.map(e=>e.t).sort((a,b)=>a-b);
  const fixed=r.build.rows.map(q=>q.at).concat(r.build.exits.map(q=>q.t));
  for(const [i,t] of taps.entries()){
    if(i>0)assert.ok(t-taps[i-1]>=boundary(opts.tap??.3));
    for(const v of fixed)assert.ok(Math.abs(t-v)>=boundary(opts.tap??.3));
  }
  let prior=-1,count=0;
  for(const hit of r.strikes){
    const {t,i,name,type,amount}=hit;
    assert.ok(t>=prior);prior=t;
    const q=k.portions[i];
    assert.ok(q.a<=t&&t<q.b);
    assert.ok(!k.trips.some(w=>t>=w.start&&t<w.stop));
    if(!view.path)assert.ok(set.road.active[t]);
    const lights=r.fires.patients.filter(p=>p.born<=t&&(t<p.stop||hit.direct&&p.afterDirect&&t===p.stop)).length;
    assert.equal(hit.layers,lights);
    if(!i){
      // The adaptive check independently integrates every frame, including
      // a first bind before the first ship. Straight movement only here.
      if(!view.path){
        const d=(t-k.open)*.175/30;
        assert.ok(d<2||d>=2.175);
        const xy=d<2?[6,2-d]:[9,d-2.175+3];
        assert.equal(hit.key,T.tileKey(xy.map(Math.round)));
      }
      if(name==='Mon3tr'&&type==='true'){
        eq(amount,Math.round(972*4.3)*2.5);
        count++;
      }
      if(name==='玛恩纳'){
        const loss=r.fires.debuffs.some(q=>q.name===name&&q.at<=t&&t<q.end) ? .5 : 0;
        const atk=668*(1+2*2-loss);
        if(type==='true')eq(amount,atk*.12*2.5);
        else eq(amount,(atk*1.8*1.23-2400)*.9*Math.pow(.8,lights));
        count++;
      }
    }
    sums[i]+=amount;
    const target=r.rows[i].target;
    if(sums[i]>=target-1e-8)first[i]??=t;
    tags[i]+=hit.credit;
    eq(tags[i],Math.min(sums[i],target));
  }
  for(let i=0;i<4;i++){
    eq(r.rows[i].sum,sums[i]);eq(r.rows[i].paid,tags[i]);
    assert.equal(first[i],r.rows[i].met);
  }
  if(first[0]!=null&&view.stable)assert.equal(k.first,first[0]+1);
  eq(r.paid,tags.reduce((n,x)=>n+x,0));
  return {check,count};
}

function validation(n=192){
  const set=scene(),search=W.report(set);
  const variants=[search.items[0],search.items[search.bestIndex],search.items.find(o=>o.name==='维娜·维多利亚 + Mon3tr')];
  assert.equal(variants[1].name,'玛恩纳 + Mon3tr');
  const rows=variants.map(v=>({name:v.name,met:0,reached2:0,full:0,low:1e8,high:0,earliest:Infinity,latest:-1,
    medicLost:0,shooterLost:0}));
  let s=0x5f720d;
  const pick=(lo,hi)=>{
    s=(Math.imul(s,1664525)+1013904223)>>>0;
    return lo+Math.floor((s/4294967296)*(hi-lo+1));
  };
  let checked=0,hits=0,damage=0;
  let improved=0,lost=0;
  const examples=[];
  for(let i=0;i<n;i++){
    const opts={delay:pick(0,60)/30,tap:pick(6,18)/30,seed:pick(1,16384),dodgeSeed:pick(1,16384),
      roundUp:pick(0,1)===1,trace:true};
    const cases=[];
    for(let j=0;j<3;j++){
      const q=rows[j];
      const v=W.follow(set,variants[j].order,opts);
      assert.ok(v?.stable&&v.result.build.ok);
      const r=v.result,open=v.set.z.k.open;
      const pass=r.rows[0].met!=null;
      const {count,check}=verify(v,opts);
      checked+=check;hits+=count;damage+=r.strikes.length;
      if(pass){
        q.met++;
        const at=r.rows[0].met-open;
        q.earliest=Math.min(q.earliest,at);q.latest=Math.max(q.latest,at);
        if(r.rows[1].met!=null)q.reached2++;
      }
      q.full+=+r.ok;
      q.medicLost+=+(r.fires.death!=null);
      q.shooterLost+=+r.all.some(p=>p.name==='逻各斯'&&p.death!=null);
      q.low=Math.min(q.low,Math.round(r.rows[0].sum));q.high=Math.max(q.high,Math.round(r.rows[0].sum));
      cases.push(pass);
      if(!pass&&j===1&&examples.length<2)examples.push({i,opts,short:Math.round(r.rows[0].left)});
    }
    improved+=+(cases[1]&&!cases[2]);
    lost+=+(!cases[1]&&cases[2]);
  }
  for(const x of rows)if(!x.met)x.earliest=x.latest=null;
  return {n,checked,hits,damage,improved,lost,rows,examples};
}
module.exports={scene,debit,verify,validation};
if(require.main===module)console.log(JSON.stringify(validation()));
