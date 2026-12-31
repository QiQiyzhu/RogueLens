'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const H=require('../tools/policy/sermon-run-check.cjs');
const N=require('../docs/sermon-run');
const Y=require('../docs/sermon-sweep');
const R=require('../docs/sermon-rear');
const B=require('../docs/sermon-thunder');
const F=require('../docs/ferry');
const T=require('../docs/transit');
const S=require('../docs/schedule');
const {fr}=F;
const s=H.scene(90),a=R.seed(s);
const w=R.baseline(s,a);
const seat=x=>x.units.find(v=>v.seat);
const coord=k=>S.coord(T.cell(k));
const check=(v,x)=>assert.ok(Math.abs(v-x)<1e-6,`${v} vs ${x}`);
function ride(entries=[],options={}){
  // Suppress other combatants so movement and pickup are observable in
  // isolation. The same encounter code is called by the real replay.
  const wave=N.threat({...s,side:[]},{trace:true,rear:true});
  wave.attach((path,index)=>({path,index,r:path.r,initial:1000,life:1000,lag:0}));
  const foes=[{life:1}];
  const party=entries.map(([x,y,at=0],i)=>({
    m:{key:T.tileKey([x,y]),pos:[x,y]},at,u:{name:'p'+i,op:{}},form:{block:1},up:false,casts:[]
  }));
  for(let t=1198;t<=4500;t++){
    if(t===options.ko)foes[0].life=0;
    for(const p of party)if(!p.dead&&t>=p.at)p.up=true;
    if(t===options.remove){party[0].up=false;party[0].withdrew=true;}
    wave.advance(t,foes,party,null);
    if(t===options.hit){foes[1].life=0;foes[1].death=t/30;}
    if(t>1200&&!wave.pending(t))break;
  }
  return wave.report();
}
test('召唤判断在第 1200 帧。首领在触发后一帧倒下不取消队列，莲座无攻击与扣点',()=>{
  for(const ko of [1199,1200])assert.equal(ride([],{ko}).ride,null);
  const r=ride([],{ko:1201});
  const q=seat(r);
  assert.deepEqual([r.ride.trigger,q.at,q.eta,fr(q.arrival),q.lifeCost,q.shots,q.landed,q.blockAt],
    [1200,1292,2642,2642,0,0,0,null]);
  assert.equal(r.ride.branch,9);
  assert.equal(r.shocks.length,0);
  const chaos=H.scene(90,{},{confusion:true});
  const z=R.baseline(chaos,R.seed(chaos));
  assert.equal(z.threat.ride.branch,14);
  assert.equal(z.threat.units.filter(p=>p.seat).length,1);
  assert.ok(z.threat.units.some(p=>p.parent));
  assert.ok(!R.outcome(z,4).ok);
});

test('C20 暂停整十秒，装载后只减一次速，F21 两次接触不能合并',()=>{
  const r=ride([[19,2],[19,3],[19,4],[20,5]]),q=seat(r);
  assert.deepEqual(r.ride.riders.map(p=>[p.name,p.contact,p.t]),
    [['p0',1345,1348],['p1',1791,1794],['p2',1941,1944]]);
  assert.equal(fr(q.arrival),3636);
  assert.equal(q.slow,fr(q.arrival)-q.eta);
  const row={until:fr(q.arrival),threat:r};
  const pos=t=>R.seatPosition(s.ctx,row,t);
  assert.equal(pos(q.at-1),null);
  assert.deepEqual(pos(q.at),[19,1]);
  assert.equal(pos(row.until),null);
  const stay=[];
  for(let t=q.at;t<row.until;t++){
    const [x,y]=pos(t);
    if(Math.abs(x-19)<1e-6&&Math.abs(y-2)<1e-6)stay.push(t);
  }
  assert.equal(stay.at(-1)-stay[0],fr(10));
  const visits=R.emptyRoute(s).filter(p=>coord(p.key)==='F21');
  assert.deepEqual(visits.map(v=>v.start),[1945,2545]);
  for(const t of [1345,1791,1941]){
    const k=r.ride.riders.find(v=>v.contact===t).key;
    const [x,y]=T.cell(k);
    const d=pt=>Math.hypot(x-pt[0],y-pt[1]);
    assert.ok(d(pos(t))<=.300001&&d(pos(t-1))>.3);
  }
});
test('接触边界、部署保护和提前离场各自计时，未接触便被击倒不会装载',()=>{
  const entry=([x,y],o)=>ride([[x,y,1450]],o).ride.riders[0];
  const fresh=entry([19,2]);
  assert.deepEqual([fresh.contact,fresh.t,fresh.departed],[1450,1460,false]);
  const early=entry([19,2],{remove:1451});
  assert.deepEqual([early.contact,early.t,early.departed],[1450,1451,true]);
  assert.equal(entry([19.3,2]).contact,1450);
  assert.equal(entry([18.699,2]),undefined);
  assert.equal(entry([19,2],{hit:1342}),undefined);
  assert.equal(ride([[19,2]],{hit:1344}).ride.loaded,undefined);
});

test('90 锭原队不漏算盛怒。走入终点的莲座零扣点，40 秒前的原评估口径未改变',()=>{
  H.ledger(s,w);H.cash(s,w);
  const x=R.outcome(w,a.length),q=seat(w.threat);
  assert.deepEqual([x.fall,x.critical,x.lives,x.missed.hp,x.total,x.early,x.losses],
    [1290,1715,1,34784,2,0,0]);
  assert.equal(x.missed.name,'无羁的“盛怒”');
  assert.deepEqual(w.threat.ride.riders.map(v=>[v.name,coord(v.key),v.contact,v.t]),
    [['玛恩纳','E22',2095,2098],['维娜·维多利亚','C22',2391,2394]]);
  assert.equal(fr(q.arrival),3186);
  assert.equal(q.shots,0);
  assert.ok(q.ledger.length>0&&q.ledger.every(h=>h.by==='维什戴尔'));
  const first=Y.opening(s,a);
  assert.equal(first.threat.ride,null);
  assert.equal(R.prefix(w,x.fall),R.prefix(first,x.fall));
  const posted=R.snapshot(s,w,a.length);
  assert.equal(posted.possible,0);
  assert.ok(posted.stats.pending&&!posted.stats.clean);
  assert.equal(posted.stats.transport,1);
  assert.doesNotThrow(()=>structuredClone(posted));
  const old=N.show(s,null,first);
  assert.equal(old.possible,1);
});
test('补位不得回写倒下前的命中或利用未来费用，13 费 E21↓ 确实可付',()=>{
  const p=R.enumerate(s,a,w,{budget:13});
  assert.equal(p.visits,50);
  assert.ok(p.variants.length&&p.variants.every(v=>v.spent<=13));
  const v=p.variants[p.choice-1],m=v.w.deploy.moves.at(-1);
  assert.deepEqual([m.name,m.label,fr(m.at),v.spent,v.saved],['伊内丝','E21↓',1320,13,10]);
  check(m.bank,29);
  assert.equal(v.q.critical,1785);
  assert.equal(v.q.lives,0);
  assert.ok(v.q.ok&&v.q.second&&v.q.rideEnd>v.q.critical);
  assert.equal(v.w.commands.find(e=>e.name===m.name).t,1500);
  assert.equal(R.prefix(v.w,1290),R.prefix(w,1290));
  assert.ok(v.stress.every(q=>q.ok&&q.at>=1290+fr(q.t)));
  H.ledger(s,v.w);H.cash(s,v.w);
  assert.equal(R.attempt(s,a,w,[a[0]]),null);
  const full={...s,slots:4};
  assert.equal(R.enumerate(full,a,w).visits,0);
  const cheap=R.enumerate(s,a,w,{budget:12});
  assert.equal(cheap.variants.length,0);
  assert.equal(cheap.choice,0);
  assert.equal(cheap.rejected,cheap.visits);
});
test('提前击倒、未送达、未计增援、第三轮和部署失败不能用错误的收尾通过',()=>{
  const z=H.scene(95),g=R.seed(z);g[0].hold=30;
  const end=R.baseline(z,g),good=R.outcome(end,4);
  assert.deepEqual([good.ok,good.second,good.critical,good.lives,good.losses],[true,true,1597,0,0]);
  assert.equal(R.enumerate(z,g,end).visits,0);
  assert.equal(R.outcome({...end,fall:60},4).known,false);
  assert.equal(R.outcome({...end,threat:{...end.threat,ride:null}},4).ok,false);
  assert.equal(R.outcome(end,5).ok,false);
  g[0].hold=26;
  const earlier=R.baseline(z,g);
  assert.equal(earlier.threat.ride,null);
  assert.ok(R.outcome(earlier,4).ok);
  assert.equal(R.seatPosition(z.ctx,R.snapshot(z,earlier,4),2000),null);
  const poor=H.scene(90,{rate:0,dp:18}),b=R.seed(poor);
  assert.equal(R.outcome(R.baseline(poor,b),4).paid,false);
  const skip=H.scene(90,{skip:['玛恩纳']});
  assert.throws(()=>R.seed(skip));
  assert.throws(()=>R.review(s,[]));
  assert.throws(()=>R.retime(s,a,{extra:B.outline([a[0]])}));
});

test('开技复算固定站位和补位顺序，锁定后才按相同的 24 组条件逐项比较',()=>{
  const help=B.outline([N.menu(Y.projected(s),s.specs.find(q=>q.u.name==='伊内丝'),true).find(v=>v.label==='E21↓')]);
  const old=B.outline(a);
  const t=R.review(s,a,{retune:true,extra:help});
  assert.deepEqual(B.outline(a),old);
  assert.ok(t.changed);
  assert.deepEqual(t.selected.map(v=>v.name),['玛恩纳','Mon3tr']);
  assert.deepEqual(t.before.taps,[720,95]);
  assert.deepEqual(t.after.taps,[690,270]);
  assert.equal(t.visits,195);
  assert.equal(t.rechecks,t.tested*R.tuneGrid.length);
  assert.equal(t.after.paired.ok-t.before.paired.ok,t.gain-t.loss);
  assert.deepEqual([t.gain,t.loss,t.after.paired.total],[14,0,24]);
  assert.equal(t.before.paired.down,0);
  assert.ok(t.before.row.rear.ok&&t.after.row.rear.ok);
  assert.deepEqual(t.after.row.added,['伊内丝']);
  const method=t.after.plan.map(({hold,...q})=>q);
  assert.deepEqual(method,t.before.plan.map(({hold,...q})=>q));
  assert.doesNotThrow(()=>structuredClone(t));
  const probes=N.probes().map(v=>v.seed);
  assert.ok(R.tuneGrid.every(v=>!probes.includes(v.seed)));
});
test('双人补位需两张卡实际落地。余额不足一个也不能计入成功方案',()=>{
  const z=H.scene(85),g=R.seed(z);g[0].hold=16;
  const base=R.baseline(z,g);
  const pair=R.enumerate(z,g,base);
  assert.equal(pair.singles,50);
  assert.equal(pair.visits,204);
  assert.equal(pair.rejected,24);
  assert.equal(pair.passed,13);
  const plan=pair.variants[pair.choice-1];
  assert.deepEqual([plan.spent,plan.saved],[40,8]);
  assert.deepEqual(plan.extra.map(q=>q.name+q.label),['阿米娅F18→','伊内丝E21↓']);
  assert.ok(plan.w.deploy.moves.slice(g.length).every(m=>fr(m.at)>1297));
  H.ledger(z,plan.w);H.cash(z,plan.w);
  for(const m of plan.extra)assert.ok(!R.attempt(z,g,base,[m])?.q.ok);
  const expensive={...z,prices:new Map(z.prices).set('伊内丝',999)};
  assert.equal(R.attempt(expensive,g,base,plan.extra),null);
});
