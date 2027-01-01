'use strict';
// Stand-alone audit of a synthetic opening. Reconstruct positions by
// traversing each route in seconds instead of querying display snapshots.
const assert=require('node:assert/strict');
const setup=require('./sermon-check.cjs');
const flights=require('./sermon-flight-check.cjs');
const H=require('./sermon-run-check.cjs');
const U=require('../../docs/sermon');
const E=require('../../docs/sermon-early');
const Sky=require('../../docs/sermon-sky');
const same=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b);
const cell=([x,y])=>Math.floor(x+.5000001)+64*Math.floor(y+.5000001);
const time=seconds=>Math.ceil(seconds*30-1e-8);
function scene(ore=60,items=E.light,changes={},actors={}){
  const team={...setup.example,'能天使':[3,''],...actors};
  delete team['黍'];
  for(const [k,v] of Object.entries(team))if(!v)delete team[k];
  const ctx=setup.context({ore,relics:[...items],...changes},team);
  const opts={...H.seat,first:18};
  return E.desk({ctx,z:U.pass(ctx,opts),opts});
}
function fees(m,p){
  const {set}=m;
  const rows=p.build.issued||p.build.rows;
  let value=set.dp*30,j=0;
  const taken=new Set(),names=new Set();
  for(let t=0;t<=p.end;t++){
    if(t)value=Math.min(set.cap*30,value+set.rate);
    if(t!==rows[j]?.at)continue;
    const r=rows[j];
    const u=set.ctx.crew.find(u=>u.name===r.name);
    if(j)assert.ok(t-rows[j-1].at>=set.spacing);
    assert.ok(!taken.has(r.key)&&!names.has(r.name));
    taken.add(r.key);names.add(r.name);
    assert.equal(r.used,++j);assert.ok(r.used<=set.seats);
    assert.equal(r.price,u.v.dp);
    value-=30*u.v.dp;
    assert.ok(value>=0);same(value/30,r.bank);
  }
  assert.equal(j,rows.length);same(value/30,p.build.finish);
  const manual=E.actions(p).filter(v=>v.type!=='auto');
  for(let i=1;i<manual.length;i++)assert.ok(manual[i].t>manual[i-1].t);
  return j;
}
function allies(m,p){
  // Check the order of simultaneous effects on this five-member team.
  // The fire strips HP before the current heal. Ordinary projectiles can
  // still arrive after the healer has already used this frame's action.
  let seen=0;
  const {r,e}=p;
  for(const a of p.build.issued||p.build.rows){
    const who=a.name;
    const u=m.cards.get(who).u,player=r.all.find(q=>q.name===who);
    const max=u.v.hp*(who==='能天使'?1+(m.cards.get(who).spec.kit.two.max_hp||0):1);
    let value=Math.min(max,(u.start??u.v.hp)*max/u.v.hp),fall=null;
    const ledger=[];
    for(const b of r.fires.harm)if(b.name===who)ledger.push({...b,
      rank:b.kind==='怒目'&&p.duel?.hits.some(s=>s.t===b.t)?5:0});
    for(const b of r.fires.cures)if(b.who===who)ledger.push({...b,rank:1});
    for(const b of e.bolts)for(const v of b.snapshot)if(v.type==='ally'&&v.name===who&&v.n){
      const n=b.cells.filter(key=>Math.abs(key%64-a.key%64)+Math.abs((key>>6)-(a.key>>6))<=1).length;
      assert.equal(n,v.n);
      ledger.push({t:b.t,before:v.hp,damage:(b.merge?1:n)*1500,hp:v.after,rank:2});
    }
    for(const h of e.spells)if(h.name===who&&h.damage!=null)ledger.push({...h,t:h.land,rank:3});
    for(const h of p.duel?.hits||[])if(h.name===who)ledger.push({...h,rank:4});
    let last=null;
    for(const h of ledger.sort((a,b)=>a.t-b.t||a.rank-b.rank)){
      assert.equal(fall,null);
      assert.ok(h.t>=a.at&&h.t<p.end);
      if(h.before!=null)same(h.before,value);
      value=Math.max(0,value+(h.amount||0)-(h.damage||0));
      if(who==='煌'&&h.damage!=null){
        const talent=m.cards.get(who).spec.kit.one;
        if(last==null&&value<=talent.hp_ratio*max+1e-7){
          last=h.t+time(talent['huang_t_1[lock].duration']);
          value=Math.max(value,1)+max*talent['huang_t_1[heal].hp_ratio'];
        }
        if(h.t<last)value=Math.max(value,max*talent['huang_t_1[lock].min_hp_ratio']);
      }
      assert.ok(value<=max+1e-5);
      same(value,h.hp);seen++;
      if(value<1e-7)fall=h.t;
    }
    if(player)same(value,player.hp);
    assert.equal(fall,player?player.death:r.fires.death);
  }
  return seen;
}
function verify(m,p,boss=null){
  assert.ok(p.ok);const {r,e}=p;
  if(boss)assert.equal(p.end,p.path.stop);
  else assert.equal(p.end,m.set.z.k.open);
  assert.equal(e.until,p.end-1);
  const cards=fees(m,p);
  const data=e.group.filter(q=>q.slot.at<=e.until);
  const air=r.shield.group.filter(q=>q.slot.at<=e.until);
  const points=new Map();
  const targets=[...data,...air];
  let frames=0;
  for(const q of targets){
    const route=flights.follow(q,e.until,true);
    frames+=route.size;
    points.set(q.code,route);
    for(const t of [q.slot.at-1,q.death!=null?q.death+1:q.arrival]){
      if(t!=null)assert.equal(Sky.position(q,t),null);
    }
  }
  let debt=0,loss=0,help=0;
  for(const q of targets){
    const hits=q.kind?e.hits:r.shield.air.rows;
    const items=hits.filter(h=>h.code===q.code).concat(r.shield.events.filter(h=>h.code===q.code));
    let hp=q.initial;
    for(const hit of items.sort((a,b)=>a.t-b.t||b.left-a.left)){
      const where=points.get(q.code).get(hit.t);
      assert.ok(where);
      assert.equal(cell(where),hit.key);
      if(hit.mob){
        const other=points.get(hit.mob).get(hit.t);
        assert.equal(cell(other),hit.source);
        assert.ok(Math.hypot(where[0]-other[0],where[1]-other[1])<=1.7000001);
        same(hit.moved,hit.before*.95);same(hit.paid,Math.min(hit.moved,hp));
        debt+=hit.paid;
      }else if(hit.paid!=null){
        const other=boss?.get(hit.t);
        assert.ok(other);
        assert.equal(cell(other),hit.source);
        assert.ok(Math.hypot(where[0]-other[0],where[1]-other[1])<=1.7000001);
        same(hit.moved,hit.before*.95);same(hit.paid,Math.min(hit.moved,hp));
        help+=hit.paid;
      }
      hp-=hit.amount??hit.paid;same(Math.max(0,hp),hit.left);
    }
    same(hp,q.life);
    if(q.death!=null){
      same(hp,0);assert.equal(q.arrival,null);assert.equal(items.at(-1).t,q.death);
    }
    if(q.arrival!=null){
      assert.ok(hp>0);loss+=q.slot.r.enemy.lifeCost;
    }
  }
  same(e.paid,debt);same(r.shield.total,debt+help);assert.equal(loss,p.cost);
  assert.equal(p.total,p.left+e.arrivals+e.down);
  for(const h of e.spells){
    const loc=points.get(h.code).get(h.t);
    assert.equal(cell(loc),h.from);
    const distance=Math.hypot(loc[0]-h.key%64,loc[1]-(h.key>>6));
    assert.ok(distance<=(h.arts?2.5:.70710)+1e-6);
    assert.equal(h.release,h.t+e.options.wind);
    assert.equal(h.land,h.release+(h.arts?e.options.flight:0));
    if(h.damage!=null){
      const after=h.arts?h.power*(1-h.resistance/100):h.power-h.resistance;
      const raw=Math.max(after,h.power*.05);
      assert.equal(h.damage,h.avoid?0:Math.ceil(raw*(1-h.mitigate)-1e-7));
    }
  }
  return {cards,frames,hits:e.hits.length,cover:r.shield.events.length,
    direct:r.shield.air.rows.length,spells:e.spells.length,updates:allies(m,p)};
}
function group(model,i,seeds,options={weather:true}){
  const {rows:plan,missing}=E.select(model,i);
  assert.deepEqual(missing,[]);
  const tally={samples:0,ok:0,noLeaks:0,safe:0,cups:0,clear:0,injury:{},leaks:{}};
  for(const s of seeds){
    const row=E.check(model,plan,options,s);
    assert.ok(!row.fault);
    tally.samples++;tally.ok+=+row.ok;tally.noLeaks+=+(row.cost===0);tally.safe+=+(row.lost===0);
    tally.cups+=+(row.ok&&row.opening===2);
    tally.clear+=+(row.ok&&row.left===0);
    if(row.who)tally.injury[row.who]=(tally.injury[row.who]||0)+1;
    if(row.code)tally.leaks[row.code]=(tally.leaks[row.code]||0)+1;
  }
  return tally;
}
module.exports={scene,fees,allies,verify,group};
if(require.main===module){
  const large=process.argv.includes('--full');
  const n=large?384:12;
  const seeds=E.samples(n,0xac721d01);
  const sets=[
    [60,E.light,[0,1,2,3]],
    [90,E.light.concat(E.plus),[1,2]],
    [40,E.light,[0]]
  ];
  for(const [ore,items,indices] of sets){
    const m=scene(ore,items);
    for(const i of indices){
      const y=E.select(m,i);
      const p=E.simulate(m,y.rows);
      const audit=verify(m,p);
      const stats=group(m,i,seeds);
      console.log(JSON.stringify({ore,items:items.length,i,audit,stats}));
    }
  }
}
