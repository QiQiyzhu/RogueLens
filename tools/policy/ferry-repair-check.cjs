'use strict';
// Reintegrate from the first threshold on the first board of 授法.
// Does not call sail(), priceTime(), paths() or the scheduler during
// replay. Extra cash observations are applied between specific hands,
// including corrections on the same frame as a deployment.
const assert=require('node:assert/strict');
const A=require('./sermon-check.cjs'),H=require('./sermon-run-check.cjs');
const U=require('../../docs/sermon'),R=require('../../docs/ferry-repair');
const EPS=1e-8;
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

function replay(plan,history=[]){
  const cfg=plan.cfg,{rate,cap}=cfg.wallet;
  let dp=cfg.wallet.dp,bill=0,cursor=0,frames=0,pauses=0,late=0;
  const seen=new Set();
  const tick=()=>{dp=Math.min(cap,dp+rate/30);};
  for(const [i,w] of plan.waves.entries()){
    const {lane,people}=w,records=history.filter(e=>e.i===i);
    assert.equal(w.start,cursor);
    eq(dp,w.money);
    const speed=lane.speed*(1-.05*cfg.stacks),shade=cfg.shadow[i]||[];
    const seenHere=new Map(),assigned=new Map();
    for(const a of people){
      assert.equal(a.u,cfg.crew[a.j]);
      assert.equal(a.boat,i);
      assert.ok(!seen.has(a.j));seen.add(a.j);
      assert.ok(!assigned.has(a.name));assigned.set(a.name,a);
      const lock=cfg.pins[a.j];
      assert.ok(!lock||lock.boat===i&&(!lock.at||lock.at===a.name));
      assert.ok(!cfg.locked[i].includes(a.name));
      assert.ok(a.at>=cfg.ready[a.j]);
      assert.equal(a.at,cursor+a.time);
      assert.equal(a.carry,cursor+a.depart);
      assert.equal(a.price,cfg.prices[a.j]);
    }
    assert.ok(people.length<=3);
    let idx=0,next=0,limit=cfg.flex,wait=0,slow=false,stopped=false,x=0;
    let last=-Infinity;
    const active=[];
    const sites=lane.sites.map(q=>({x:q.x,name:q.name,high:q.type==='high'}));
    let t=0;
    for(;t<23000;t++){
      frames++;
      if(t)tick();
      for(let j=active.length-1;j>=0;j--)if(active[j].depart===t)active.splice(j,1);
      while(true){
        const e=records[next];
        if(e&&e.now===t&&e.index===idx){
          if(!e.custom)eq(e.money,dp);
          if(e.slots!=null)assert.equal(e.limit,Math.min(e.slots+active.length,cfg.flex));
          assert.equal(e.pending,active.length);
          dp=e.money;limit=e.limit;next++;
        }else if(people[idx]?.time===t){
          const a=people[idx++];
          if(next){
            const h=records[next-1];
            assert.ok(t>=h.go&&!h.blocked.has(a.name)&&!h.gone.includes(a.u.name));
          }
          assert.ok(t-last>=cfg.spacing);
          assert.ok(active.length<limit);
          dp-=a.price;bill+=a.price;
          assert.ok(dp>=cfg.reserve-EPS);eq(dp,a.bank);
          active.push(a);last=t;
        }else break;
      }
      if(t<lane.spawn)continue;
      const f=t-lane.spawn;
      eq(x,w.lo.trail[f]);
      if(x>=13-EPS)break;
      if(!stopped&&x>=1-EPS){wait=300;stopped=true;}
      for(const site of sites){
        const d=x-site.x;
        if(d>=-.5-EPS)site.entry??=t;
        if(d>=-.3-EPS)site.contact??=t;
        if(d>.3+EPS)site.out??=t;
        const a=assigned.get(site.name);
        if(!a||seenHere.has(site.name)||Math.abs(d)>.3+EPS||a.time>t)continue;
        const depart=Math.max(t+3,a.time+10);
        assert.equal(!!a.u.op.high,site.high);
        assert.equal(a.contact,t);
        assert.equal(a.depart,depart);
        assert.equal(a.entry,site.entry);
        if(a.time>site.contact)late++;
        seenHere.set(site.name,depart);
      }
      if(wait){wait--;pauses++;continue;}
      for(const done of seenHere.values())if(done<=t)slow=true;
      const ground=shade.includes(Math.round(x+EPS))?.7:1;
      x+=f<5?.01:Math.max(lane.minimum,speed*ground)*(slow?.5:1)/30;
    }
    assert.equal(idx,people.length);
    assert.equal(seenHere.size,people.length);
    assert.equal(next,records.length);
    assert.equal(t,w.shift-cursor);
    for(const s of sites){
      const ref=w.lo.sites.find(q=>q.name===s.name);
      assert.equal(s.contact,ref.contact+lane.spawn);
      assert.equal(s.out,ref.out+lane.spawn);
    }
    eq(dp,w.left);
    for(let j=0;j<cfg.extra[i];j++)tick();
    cursor+=t+cfg.extra[i];
    assert.equal(w.next,cursor);
  }
  assert.equal(pauses,900);
  assert.equal(seen.size,plan.count);
  assert.equal(seen.size,plan.sent.length);
  assert.equal(cursor,plan.ko);eq(dp,plan.dp);eq(bill,plan.cost);
  for(const q of plan.missed)assert.ok(!seen.has(cfg.crew.indexOf(q.u)));
  assert.equal(plan.missed.length+seen.size,cfg.crew.length);
  return {frames,late};
}

// The first new hand may slow its own path. Validate its deadline
// against the path that actually preceded that hand.
function checkRevision(c,plan,r,history=[]){
  const {after,cp,due}=r,i=cp.i;
  const w=after.waves[i];
  assert.equal(w.start,cp.w.start);
  assert.deepEqual(w.people.slice(0,cp.index),cp.fixed);
  for(let j=0;j<i;j++)assert.equal(after.waves[j],plan.waves[j]);
  for(const [n,q] of due.entries()){
    const flight=!cp.index&&!n?cp.flight:w.lo;
    const p=flight.sites.find(o=>o.name===q.name);
    assert.equal(q.deadline,p.out+w.lane.spawn-1);
    assert.ok(q.time+cp.margin<=q.deadline);
  }
  for(const q of after.sent)assert.ok(!cp.gone.includes(q.u.name));
  const k=U.gates(c,after);
  for(const a of after.waves){
    assert.equal(k.trips[a.i].start,k.first+a.start);
    assert.equal(k.trips[a.i].stop,k.first+a.shift);
  }
  assert.equal(k.transfer-U.gates(c,plan).transfer,r.delay);
  return replay(after,history.concat(cp));
}

function scenarios(limit=24){
  let n=0,again=0,frames=0,late=0,all=0,branches=0,empty=0;
  const account=r=>{
    n++;frames+=r.frames;late+=r.late;
  };
  for(let j=0;j<limit;j++){
    const c=A.context({ore:45+j,relics:['《大静谧》','锈刃-久居',...(j%2?[]:['阿纳萨羯磨'])]});
    const base=j%2?A.initial:H.seat;
    const opts={...base,flex:1+j%3,stacks:j%5,spacing:[.5,1,2,4][j%4],lead:[1.5,3,6,.5][j%4],
      ready:{'伊内丝':j%5*38,'维什戴尔':j%3*90},prior:{'玛恩纳':j%3,'阿米娅':j%2},
      shadow:j%4?[[],[2,6,7],[7,8,10]]:[[],[],[]],locked:j%3?[[],['C6'],[]]:[['D5'],[],['D11']],
      gaps:[j,10,2],funds:[99,40,5,28,66,45][j%6],rate:[0,1,.8,.5,2,1][j%6],reserve:j%6};
    const plan=U.schedule(c,opts);
    replay(plan);
    for(const w of plan.waves){
      for(const [index,a] of w.people.entries()){
        const p=R.point(plan,w.i,index);
        const cases=[
          {now:p.close+1,wait:24},
          {now:Math.max(p.close-9,a.time),wait:8,margin:0},
          {dp:(3*j+index)%25,slots:1,wait:60,margin:15,card:{[a.u.name]:10+j%10}},
          {now:a.time,wait:0,margin:0,slots:0,priority:['伊内丝']},
          {wait:150,blocked:['D12','C8'],excluded:[a.u.name],priority:['维什戴尔']}
        ];
        for(const params of cases){
          const r=R.repair(c,plan,w.i,index,params);
          account(checkRevision(c,plan,r));
          branches+=r.visited;
          all+=Number(r.after.count===plan.cfg.crew.length);
          if(!r.due.length)empty++;
        }
        const first=R.repair(c,plan,w.i,index,{now:a.time,wait:2,dp:j+23,card:{[a.u.name]:12},slots:1});
        const next=first.due[1]||first.due[0]||first.after.waves.slice(w.i+1).flatMap(v=>v.people)[0];
        if(next){
          const wave=first.after.waves[next.boat];
          const second=R.repair(c,first.after,next.boat,wave.people.indexOf(next),{wait:9});
          account(checkRevision(c,first.after,second,[first.cp]));
          branches+=second.visited;again++;
        }
      }
    }
  }
  return {settings:limit,replays:n,second:again,frames,late,branches,firstAll:all,firstEmpty:empty};
}
if(require.main===module)console.log(scenarios());
module.exports={replay,checkRevision,scenarios};
