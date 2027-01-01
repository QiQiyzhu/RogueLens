'use strict';
// Audit a single pre-boat exercise. No records from a game account enter
// this test. A success here is not an ending, or even a full map clear.
const assert=require('node:assert/strict');
const start=require('./sermon-early-check.cjs');
const E=require('../../docs/sermon-early');
const M=require('../../docs/sermon-meet');
const S=require('../../docs/schedule');
const T=require('../../docs/transit');
const same=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b);
const frame=t=>Math.ceil(t*30-1e-8);
const tile=q=>Math.floor(q[0]+.50000001)+64*Math.floor(q[1]+.50000001);
const coord=k=>S.coord(T.cell(k));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function scene(ore=90,items=ore>=85?E.light.concat(E.plus):E.light,changes={},actors={}){
  return M.desk(start.scene(ore,items,changes,actors).set);
}
function route(m,p){
  const r=m.set.ctx.boss;
  const opened=frame(r.enter);
  const positions=new Map();
  const sections=r.segments.concat(r.waits).sort((a,b)=>a.start-b.start);
  let elapsed=0,now=opened,held=0;
  for(const step of p.path.steps){
    const {t,kind}=step;
    assert.equal(t,now++);same(elapsed,step.age/100);
    const seconds=(opened+elapsed)/30;
    const part=sections.find(x=>x.end>seconds+1e-8&&x.start<=seconds+1e-8);
    const where=M.point(m,p,t);
    assert.equal(where.kind,kind);
    if(part?.hidden||!part){
      assert.equal(where.pos,null);assert.equal(kind,'传送');
    }else{
      const left=(part.end-seconds)/(part.end-part.start);
      const pos=part.pos||part.a.map((a,k)=>a*left+part.b[k]*(1-left));
      const loc=tile(pos);
      same(distance(where.pos,pos),0);assert.equal(loc,step.key);
      if(kind==='阻挡'){
        const who=p.duel.catches.find(c=>t>=c.t&&(c.end==null||t<c.end));
        assert.ok(who);
        assert.ok(distance(pos,T.cell(who.key))<=.707101);
        held++;
      }
      if(kind==='束缚'){
        assert.ok(p.path.rolls.some(s=>s.t<=t&&s.success&&s.end>t));
      }
      positions.set(t,pos);
    }
    const paused=kind==='束缚'||kind==='阻挡';
    if(paused)assert.equal(step.step,0);
    else if(kind==='移动'||kind==='传送')assert.equal(step.step,100);
    else assert.ok(step.step>0&&step.step<100);
    elapsed+=step.step/100;
  }
  same(elapsed,p.path.age);
  assert.equal(held,p.duel.stopped);
  assert.equal(p.end,now);
  return positions;
}
function ledger(m,p,points){
  const {r}=p,v=r.rows[0];
  const target=Math.ceil(m.set.ctx.enemy.health*.25);
  let paid=0,total=0,met=null,lightning=0;
  assert.equal(v.target,target);
  for(const s of r.strikes){
    assert.equal(s.i,0);
    const spot=points.get(s.t);
    assert.ok(spot);
    assert.equal(tile(spot),s.key);
    total+=s.amount;
    if(s.name==='阵雷')lightning+=s.amount;
    const before=paid;
    paid=Math.min(target,paid+s.amount);
    same(s.total,paid);same(s.credit,paid-before);
    if(paid>=target-1e-7)met??=s.t;
  }
  same(v.paid,paid);same(v.sum,total);same(v.left,target-paid);
  same(v.over,total-paid);assert.equal(met,v.met);
  same(r.lightning,lightning);same(total,r.all.reduce((n,x)=>n+x.sum,lightning));
  const g=M.boarding(m,p);
  if(met==null)assert.equal(g,null);
  else{
    assert.equal(p.end,met+1);
    assert.equal(g.gate,met+1);
    assert.equal(g.spawn,met+1+m.set.ctx.boats[0].spawn);
    assert.ok(g.finish>g.spawn);
    let last=g.spawn;
    for(const passenger of g.rows){
      assert.ok(passenger.t>last);
      last=passenger.t;
      if(passenger.selected)assert.equal(passenger.depart-passenger.t,3);
      assert.ok(p.build.issued.some(c=>c.name===passenger.name&&c.key===passenger.key));
      assert.ok(!p.deaths.some(c=>c.name===passenger.name));
    }
  }
  return r.strikes.length;
}
function shadows(m,p){
  if(!p.shades)return 0;
  const actor=p.build.moves.find(s=>s.name==='维什戴尔');
  const coverage=p.shades;
  const get=q=>T.cell(q.key);
  const order=(a,b)=>distance(a.pos,actor.pos)-distance(b.pos,actor.pos)||
    b.pos[1]-a.pos[1]||a.pos[0]-b.pos[0];
  const all=[...m.sites.values()].filter(s=>actor.idle.has(s.key)&&s.key!==actor.key).sort(order);
  assert.deepEqual(coverage.sites,all.map(s=>s.key));
  const seen=[];
  for(const token of coverage.deploy){
    const active=seen.filter(s=>s.end==null||s.end>token.t);
    assert.ok(active.length<3);
    const unavailable=p.build.issued.filter(s=>s.at<=token.t&&
      !p.deaths.some(d=>d.name===s.name&&d.t<token.t)).concat(active);
    const free=all.find(s=>!unavailable.some(x=>x.key===s.key));
    assert.equal(free?.key,token.key);
    same(distance(actor.pos,get(token))===1?1:0,+token.grants);
    const shots=coverage.shots.filter(x=>x.name===token.name);
    assert.equal(token.shots,shots.length);
    let last=token.ready;
    for(const h of shots){
      assert.ok(h.t>=last&&h.t<(token.end??Infinity));
      assert.ok(h.earned>=0&&h.earned<=2);
      assert.ok(actor.idle.has(h.key));
      last=h.t+(5-h.earned)*30;
    }
    assert.ok(!p.r.fires.cures.some(v=>v.who===token.name));
    seen.push(token);
  }
  for(const s of coverage.blast)assert.ok(s.ammo==null||s.ammo>=0);
  return coverage.count;
}
function verify(m,p){
  assert.ok(p.ok,p.reason);
  const positions=route(m,p);
  const hits=ledger(m,p,positions);
  const report=start.verify(m,p,positions);
  return {...report,exposed:positions.size,bossHits:hits,shadows:shadows(m,p)};
}
function compare(m,plan,seeds,options={weather:true}){
  const scores={n:seeds.length,ok:0,met:0,noLeak:0,safe:0,clear:0,bad:0,lapse:0,
    falls:{},leaks:{},later:{},lightning:0,alive:0};
  const inc=(d,k)=>{d[k]=(d[k]||0)+1;};
  for(const seed of seeds){
    const q=M.check(m,plan,options,seed);
    if(q.fault){scores.bad++;continue;}
    if(q.who)inc(scores.falls,q.who);
    if(q.why==='阵雷')scores.lightning++;
    if(q.code)inc(scores.leaks,q.code);
    if(q.ok&&q.left){scores.alive++;inc(scores.later,q.left);}
    scores.lapse+=+(q.lapse!=null);
    scores.met+=+(q.met!=null);
    scores.noLeak+=+(q.cost===0);
    scores.safe+=+(q.lost===0);
    scores.ok+=+q.ok;scores.clear+=+q.clear;
  }
  return scores;
}
const matrix=[
  [60,0],[60,4],[90,0],[90,1],[90,2],[90,3],[90,1,false],
  [90,1,true,'医者-妙手'],[90,1,true,'镶金骨骰'],[90,1,true,'“复仇者”'],
  [90,1,true,'光环'],[90,1,true,'“文明的存续”']
];
function run(row,n){
  const [ore,idx,weather=true,omit]=row;
  const relics=ore>=85?E.light.concat(E.plus).filter(r=>r!==omit):E.light;
  const m=scene(ore,relics);
  const {name,rows,missing}=M.select(m,idx);
  assert.deepEqual(missing,[]);
  const p=E.simulate(m,rows);
  const audit=verify(m,p);
  const result=compare(m,rows,E.samples(n,0xbee21407),{weather});
  return {ore,items:relics.length,omit,name,weather,audit,result};
}
module.exports={scene,verify,coord,compare,run,matrix};
if(require.main===module){
  const n=process.argv.includes('--full')?512:8;
  const only=process.argv.find(s=>s.startsWith('--row='));
  const rows=only?[matrix[+only.slice(6)]]:matrix;
  for(const row of rows)console.log(JSON.stringify(run(row,n)));
}
