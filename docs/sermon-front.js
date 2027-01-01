(function(root){
'use strict';
// Audit an observed or proposed first-board clock without changing its
// gates. A later window is conditional on clearing earlier ones.
const node=typeof module==='object'&&module.exports;
const S=node?require('./schedule'):root.LensSchedule;
const T=node?require('./transit'):root.LensTransit;
const P=node?require('./planner'):root.LensPlanner;
const C=node?require('./combat'):root.LensCombat;
const U=node?require('./sermon'):root.LensSermon;
const B=node?require('./sermon-block'):root.LensSermonBlock;
const N=node?require('./sermon-run'):root.LensSermonRun;
const L=node?require('./lotus'):root.LensLotus;
const V=node?require('./crown-truth'):root.LensCrownTruth;
const G=node?require('./sermon-field'):root.LensSermonField;
const Sky=node?require('./sermon-sky'):root.LensSermonSky;
const Cup=node?require('./sermon-cup'):root.LensSermonCup;
const {D,fr,FPS}=node?require('./ferry'):root.LensFerry;

const eps=1e-8,sec=t=>t/FPS;
const num=(v,lo,hi,def)=>Number.isFinite(v)?Math.max(lo,Math.min(v,hi)):def;
const loss=(hp,i)=>Math.ceil((i+1)*hp/4)-Math.ceil(i*hp/4);
const zeros=()=>[0,0,0,0];
const keyOf=pos=>T.tileKey(pos.map(x=>Math.floor(x+.5+eps)));
const where=(q,d)=>S.coord(q.pos)+P.ARROW[d??q.dir];
const allDamage=()=>({phys:0,arts:0,true:0,element:0});

function course(ctx,z,guard=null){
  const {k,need}=z;
  const file=guard?.file||z.files[0];
  const rows=k.portions.map(({a,b},i)=>({a,b,i,target:loss(ctx.enemy.health,i),
    raw:b-a,frames:0,hidden:0,missed:0,peak:0,weights:0,hold:0}));
  const active=new Array(k.ko).fill(null);
  const dwell=new Map(),ticks=new Int8Array(k.ko).fill(-1);
  const events=[],shut=new Map(),stations=new Map();
  let age=0,leak=null;
  for(const w of k.trips){
    // Any undeclared occupier may board before the selected group is full.
    for(const p of w.lo.sites){
      if(!p.full||p.selected){
        if(!shut.has(p.key))shut.set(p.key,{name:p.name,waves:[]});
        shut.get(p.key).waves.push(w.i);
      }
    }
    for(const q of w.people)events.push({name:q.u.name,key:T.tileKey(q.pos),
      at:w.start+q.time,off:w.start+q.depart,price:q.price,boat:w.i});
  }
  for(const v of rows){
    for(let t=v.a;t<v.b;t++){
      ticks[t]=v.i;
      if(leak!=null){v.missed++;continue;}
      const p=U.walk(ctx,age);
      if(!p){v.missed++;leak=t;continue;}
      if(!p.hidden){
        const key=keyOf(p.pos),layers=U.countAt(file,t),taken=D.fire.resistance**layers;
        active[t]={x:p.pos[0],y:p.pos[1],key,layers,taken,i:v.i};
        dwell.set(key,(dwell.get(key)||0)+1);
        if(!stations.has(key))stations.set(key,zeros());
        stations.get(key)[v.i]++;
        v.peak=Math.max(v.peak,layers);v.frames++;v.weights+=taken;
      }else v.hidden++;
      if(guard?.holds.some(q=>q.t<=t&&t<q.end))v.hold++;
      else if(++age>=need.raw)leak=t+1;
    }
  }
  return {active,ticks,dwell,rows,stations,events,shut,age,leak,file};
}
function hardLocks(set){
  const {ctx,guard,road}=set;
  const blocked=new Map();
  const lock=(key,why)=>{if(!blocked.has(key))blocked.set(key,why);};
  for(const [key,a] of road.shut)lock(key,'第 '+a.waves.map(i=>i+1).join('、')+' 船经过');
  for(const q of ctx.base.spaces){
    if(q.type!=='ground')continue;
    for(const p of road.active)if(p&&(p.x-q.pos[0])**2+(p.y-q.pos[1])**2<=.49999037){
      lock(q.key,'会改变阻挡位置');break;
    }
  }
  const medic=road.file.medic;
  if(medic)blocked.set(medic.key,medic.u.name+' 在清火');
  if(guard)blocked.set(guard.seat.key,guard.data.what+' 在阻挡');
  for(const key of set.opts.busy||[])blocked.set(key,'另有安排');
  return blocked;
}


function directSpec(u){
  const spec=V.describe(L.describe(u));
  if(u.name==='伊桑'&&u.c.skill===2&&spec.kit.ability.atk){
    spec.active={...spec.active,attack:true,atk:u.v.atk*(1+spec.kit.ability.atk)};
    spec.supports=true;
    spec.canPress=spec.ready!=null;
  }
  return spec;
}
function prepare(ctx,z,guard=null,opts={}){
  const road=course(ctx,z,guard);
  const {k,plan}=z,{cfg}=plan;
  const bank=cfg.wallet;
  const reserve=Math.floor(num(opts.reserve,0,ctx.view.cap,0));
  const med=road.file.medic;
  const crew=z.left.filter(o=>o.name!==med?.u.name&&o.name!==guard?.data.what);
  const ready=q=>{
    const n=cfg.crew.indexOf(q);
    return n>=0&&cfg.ready[n]>0||plan.receipt?.gone.includes(q.name);
  };
  const prices=new Map(z.left.map(o=>{
    const prior=cfg.before[cfg.crew.indexOf(o)]||0;
    return [o.name,Math.floor(o.v.dp*(1+.5*prior)+eps)];
  }));
  const specs=crew.filter(u=>!ready(u)).map(directSpec).filter(s=>
    (s.powerKit||s.idle.attack||s.canPress&&s.active.attack)&&(!s.u.trait.healer||s.powerKit));
  const exclusions=crew.filter(u=>!specs.some(s=>s.u===u)).map(u=>({
    name:u.name,reason:ready(u)?'冷却或手牌待核':'非直接输出'}));
  const fixed=road.events.map(e=>({...e,kind:'boat'}));
  if(med)fixed.push({name:med.u.name,key:med.key,at:road.file.start,
    off:k.ko,price:prices.get(med.u.name),kind:'medic'});
  if(guard&&guard.drop<k.ko)fixed.push({name:guard.data.what,key:guard.seat.key,at:guard.drop,
    off:Math.max(guard.drop+1,guard.g.death??k.ko),price:guard.bill.prepaid?0:guard.bill.fee,kind:'guard'});
  fixed.sort((a,b)=>a.at-b.at);
  let peak=0;
  for(const q of fixed)peak=Math.max(peak,fixed.filter(o=>o.at<=q.at&&o.off>q.at).length);
  const seats=ctx.view.cap-reserve;
  const slots=Math.max(0,seats-peak);
  const set={ctx,z,road,guard,crew,prices,specs,opts,exclusions,seats,peak,slots,fixed,
    spacing:cfg.spacing,cap:bank.cap,rate:bank.rate,dp:num(opts.dp,0,bank.cap,ctx.view.dp??0)};
  set.blocked=hardLocks(set);
  set.places=ctx.base.spaces.filter(q=>!set.blocked.has(q.key));
  return set;
}
function menu(set,spec){
  const ctx={...set.ctx,last:set.ctx.base};
  return N.menu({...set,ctx,healers:[],events:[],side:[]},spec);
}


// A passenger used on the first HP quarter must leave the front and cool
// down before the booked placement. No DP refunds or incremental SP are
// borrowed from that future trip. The second deployment costs more.
function relief(set){
  const {ctx,z,road}=set,{k,plan}=z;
  const list=[];
  for(const p of plan.sent){
    const {u}=p;
    const slot=road.events.find(q=>q.name===u.name);
    if(!slot||!Number.isFinite(u.v.redeploy))continue;
    const last=slot.at-fr(u.v.redeploy);
    const spec=directSpec(u);
    if(!(spec.powerKit||spec.idle.attack||spec.canPress&&spec.active.attack))continue;
    let reason=null;
    if(last<k.open+10)reason='赶不上再部署';
    if(p.ready>0||plan.receipt?.gone.includes(u.name))reason='手牌待核';
    if(z.final.every(o=>o.name!==u.name))reason='没有送达';
    const price=Math.floor(u.v.dp*(1+.5*Math.min(2,p.prior+1))+eps);
    const fee=Math.floor(u.v.dp*(1+.5*p.prior)+eps);
    if(p.price!==fee)reason='已校准卡费';
    list.push({spec,last,slot,price,fee,reason,prior:p.prior});
  }
  return list;
}
function helpers(set,loan){
  if(loan.reason)return [];
  const {ctx,z,road}=set;
  const places=ctx.base.spaces.filter(p=>!set.blocked.has(p.key)||road.shut.has(p.key)&&
    !set.opts.busy?.includes(p.key)&&p.key!==road.file.medic?.key);
  const crew={...ctx,last:ctx.base};
  const dwell=new Map();
  for(const [key,times] of road.stations)if(times[0])dwell.set(key,times[0]);
  const group={...set,ctx:crew,places,healers:[],events:[],side:[],road:{dwell}};
  const returns=N.menu(group,loan.spec);
  return returns.map(p=>{
    const early=U.hazards(ctx,road.file,p.pos,loan.spec.u).events.filter(e=>e.t<z.k.open);
    const last=early.reduce((n,e)=>Math.max(n,e.t),-1);
    return {...p,loan,early:last<0?0:last+fr(.6)};
  });
}

// Book permanent positions before the first vulnerable frame. The latest
// HUD observation replaces any earlier estimate. An inferred ferry budget
// is shown as a comparison, never an injection of fresh DP.
function book(set,order=[]){
  const {ctx,z,guard,spacing}=set,{k,plan}=z,{cfg,receipt}=plan;
  const pulled=[],exits=[];
  const rows=set.fixed.map(q=>({...q})),moves=[],faults=[];
  let money=set.dp,last=0,next=0,peak=0,core=null;
  const miss=(t,why,short=0)=>faults.push({t,why,short});
  function roll(t){
    money=Math.min(set.cap,money+set.rate*sec(t-last));last=t;
  }
  function debit(e){
    const t=e.at;
    roll(t);
    if(t<next)miss(t,e.name+' 与前一步太近');
    money-=e.price;
    if(Math.abs(money)<eps)money=0;
    e.bank=money;
    const minimum=t>=k.first?cfg.reserve:0;
    if(money<minimum-eps)miss(t,e.name+' 费用不足',Math.ceil(minimum-money-eps));
    next=t+spacing;
  }
  const ahead=rows.filter(q=>q.at<k.open),latter=rows.filter(q=>q.at>=k.open);
  let index=0;

  function fits(at,price){
    let reserve=Math.min(set.cap,money+set.rate*sec(at-last))-price,clock=at;
    for(let i=index;i<ahead.length;i++){
      const q=ahead[i];
      if(q.at-clock<spacing)return false;
      reserve=Math.min(set.cap,reserve+set.rate*sec(q.at-clock))-q.price;
      if(reserve < -eps)return false;
      clock=q.at;
    }
    return true;
  }
  function add(q,earliest=0){
    while(true){
      let at=Math.max(last,next,earliest);
      if(q.price>money+eps)at=Math.max(at,set.rate>0&&q.price<=set.cap?
        last+fr((q.price-money)/set.rate):Infinity);
      if(index<ahead.length&&!fits(at,q.price)){debit(ahead[index++]);continue;}
      if(at>=k.open||latter.length&&at+spacing>latter[0].at){
        miss(k.open,q.name+' 来不及在解禁前部署');return null;
      }
      q.at=at;q.off=k.ko;
      rows.push(q);debit(q);return q;
    }
  }
  function arm(m,t,price,bank){
    const {spec}=m,u=spec.u;
    const at=sec(t),start=at+Math.max(.33,u.freeze||0);
    const cast=spec.canPress&&spec.ready!=null?Math.max(start,at+spec.ready):null;
    return {...m,at,price,bank,start,cast,chargeAt:cast,notBefore:0};
  }

  // The left-hand sniper can start charging early. Reuse Ethan's opening
  // slot only when he can wait until the first boat clears. Keep his
  // actual card, cost and cooldown in the ledger.
  const wing=set.opts.sky?.wing;
  const wait=wing&&order.find(m=>m.name==='伊桑'&&!m.loan);
  if(wing){
    const spec=set.specs.find(q=>q.u.name===wing.name);
    const site=set.places.find(q=>q.key===wing.key&&q.type==='high');
    if(!wait||!spec||!site||!spec.u.op.high||!spec.idle.air||
        order.some(q=>q.name===wing.name)||!Number.isInteger(wing.dir)||wing.dir<0||wing.dir>3){
      miss(0,'对空人选或高台冲突');
    }else{
      const m=P.shape(ctx.base,spec,site,wing.dir);
      order=order.map(q=>q===wait?{...m,label:where(m),name:wing.name}:q);
    }
  }
  for(const m of order){
    const u=m.spec.u;
    const loan=m.loan;
    const bad=key=>set.blocked.has(key)&&!(loan&&set.road.shut.has(key)&&!set.opts.busy?.includes(key));
    if(loan?(loan.reason||loan.spec.u!==u):!set.specs.some(s=>s.u===u)){
      miss(0,u.name+' 不在本次名单');continue;
    }
    if(bad(m.key)||m.core&&bad(m.core.key)||N.conflict(moves,m)||
       (!loan&&moves.filter(q=>!q.loan).length>=set.slots)){
      miss(0,u.name+' 与预留的人或位置冲突');continue;
    }
    const a=add({name:u.name,key:m.key,kind:loan?'help':'unit',price:loan?loan.fee:set.prices.get(u.name)},m.early||0);
    if(a){
      const x=arm(m,a.at,a.price,a.bank);
      if(loan)pulled.push({a,x,loan});
      moves.push(x);
    }
  }
  let withdrawal=-Infinity;
  for(const {a,x,loan} of pulled.sort((a,b)=>a.loan.last-b.loan.last)){
    const seat=latter.find(q=>q.kind==='boat'&&q.name===a.name);
    let off=Math.max(withdrawal+spacing,Math.min(k.first+spacing,loan.last));
    const collision=t=>rows.some(e=>Math.abs(t-e.at)<spacing);
    while(off<=loan.last&&collision(off))off++;
    if(!seat||off>loan.last||off<=a.at||
       (off>k.first+spacing*4&&set.road.shut.has(a.key))){
      miss(k.first,a.name+' 再部署会错过送船');continue;
    }
    exits.push({name:a.name,t:off,ready:off+fr(x.spec.u.v.redeploy),slot:seat.at,fee:loan.price,boat:seat.boat});
    withdrawal=a.off=off;x.leave=sec(off);
    seat.price=loan.price;
  }
  const owner=moves.find(m=>m.core);
  if(owner){
    const token=add({name:'重构体',key:owner.core.key,kind:'core',price:V.cost},k.open-fr(1));
    if(token){core={at:sec(token.at),price:token.price,bank:token.bank};
      if(owner.loan&&owner.leave!=null)token.off=fr(owner.leave);
    }
  }

  if(wait&&!faults.length){
    const at=k.trips[0].stop+spacing;
    const row={name:wait.name,key:wait.key,kind:'unit',price:set.prices.get(wait.name),at,off:k.ko};
    if(at>=k.trips[1].start||set.blocked.has(wait.key)||N.conflict(moves,wait)){
      miss(at,'伊桑无法延后部署');
    }
    rows.push(row);latter.push(row);latter.sort((a,b)=>a.at-b.at);
    moves.push(arm(wait,at,row.price,0));
    moves.sort((a,b)=>a.at-b.at);
  }
  while(index<ahead.length)debit(ahead[index++]);
  const mark=receipt?k.trips[receipt.i].start+receipt.now:null;
  let first=null,seen=null;
  function checkpoint(t){
    if(first==null&&t>=k.first){
      roll(k.first);first=money;
    }
    if(mark!=null&&seen==null&&t>=mark){
      roll(mark);seen=money;money=Math.min(money,receipt.money);
    }
  }
  for(const a of latter){
    // Actions in the prefix of a corrected plan have been paid already
    // if they coincide with the frame of the observation.
    const prior=a.kind==='boat'&&a.at===mark&&a.boat===receipt?.i&&
      k.trips[a.boat].people.slice(0,receipt.length).some(p=>p.u.name===a.name);
    checkpoint(a.at-(prior?1:0));debit(a);
  }
  checkpoint(k.ko);roll(k.ko);
  rows.sort((a,b)=>a.at-b.at);
  for(const q of rows){
    const all=rows.filter(x=>x.at<=q.at&&x.off>q.at&&x.kind!=='core');
    q.used=all.length;
    peak=Math.max(peak,q.used);
    if(q.used>set.seats)miss(q.at,q.name+' 没有空位');
    if(all.some(x=>x!==q&&x.key===q.key))miss(q.at,q.name+' 的格子被占');
  }
  if(guard&&guard.drop<k.ko){
    // The hold simulator owns the defender's health. Only use the
    // ordinary stance until withdrawal or a switch to zero block.
    const {u}=guard.data;
    const spec=L.describe(u);
    const dir=P.ARROW.indexOf(guard.seat.name==='F10'?'↑':'→');
    const m=P.shape(ctx.base,spec,guard.seat,dir);
    const a=rows.find(q=>q.kind==='guard');
    const g=guard.g;
    const until=Math.min(g.death??k.ko,g.swaps[0]?.t??k.ko,g.off,k.ko);
    const actor=arm({...m,name:u.name,label:where(m),guard:true},a.at,a.price,a.bank);
    if(guard.data.duration||spec.manual)actor.spec={...actor.spec,canPress:false};
    moves.push({...actor,leave:sec(until)});
    if(!guard.bill.ok&&guard.bill.failure&&!guard.bill.failure.includes('费用')&&!guard.bill.failure.includes('费')){
      miss(guard.bill.when,guard.bill.failure);
    }
    if(!guard.settled)miss(guard.drop,'清火与受击时刻未稳定');
  }
  faults.sort((a,b)=>a.t-b.t);
  return {moves,rows,exits,peak,first,mark,seen,finish:money,core,faults,ok:!faults.length,
    wallet:C.budget(ctx.view,ctx.crew,{dp:set.dp,rate:set.rate})};
}

// A continuous clock keeps ammunition, cooldowns and deployments alive on
// both sides of a boat. No new damage is accepted in a protected window,
// including delayed hits and necrosis. Excess in one bar cannot buy another.
function trial(set,order,over={},route=null){
  const {ctx,z,road}=set,{k}=z;
  const cfg={...set.opts,...over};
  const trace=cfg.trace===true;
  const build=route?.build??book(set,order);
  // When the exact fourth gate is known, flights have another 7.33 s
  // before the transition removes all actors. Only an explicit retreat
  // or a death can make an otherwise persistent operator leave early.
  const rising=!!(cfg.sky&&route&&cfg.last===3&&route.until===k.ko);
  const moves=rising?build.moves.map(m=>m.leave!=null&&fr(m.leave)===k.ko&&
    !build.exits.some(e=>e.t===k.ko&&e.name===m.name)?{...m,leave:sec(k.transfer)}:m):build.moves;
  const prayer=G.sanctuary(set,cfg);
  const timeline=N.timeline({moves:build.rows.map(q=>({at:sec(q.at)}))},cfg);
  function reserve(t){
    if(!Number.isFinite(t)||t>=k.ko)return;
    timeline.fixed.push(t);
  }
  reserve(set.guard?.g.skill);
  for(const e of build.exits)reserve(e.t);
  if(prayer&&prayer.at<k.ko){
    let at=prayer.at;
    while(at<k.ko&&timeline.fixed.some(t=>Math.abs(t-at)<timeline.gap))at++;
    cfg.prayer=at;
    reserve(at);
  }
  const command=(p,t)=>{
    if(sky&&!sky.command(p))return false;
    if(p.m.spec.manual){
      const band=cfg.wait?.[p.u.name];
      if(Number.isInteger(band)&&band>=0&&t<(k.portions[band]?.a??Infinity))return false;
    }
    return timeline.press(p,t);
  };
  const rows=road.rows.map(o=>({...o,sum:0,paid:0,over:0,first:null,met:null,count:0,
    weight:0,layers:0,span:0,types:allDamage()}));
  const ledger=new Map(moves.map(m=>[m,{sum:0,hits:0,phases:zeros(),types:allDamage(),
    first:null,last:null}]));
  const strikes=[];
  let lightning=0;
  const shield=(cfg.cups||cfg.sky)&&!ctx.enemy.flying?Cup.field(k,cfg.cups):null;
  const fire=G.wards(set,cfg,trace);
  const sky=cfg.sky&&shield?Sky.flight(shield,set,route,cfg,fire):null;
  function log(t,p,type,amount,foe){
    if(sky&&(foe.cup||foe.mob))return sky.hit(t,p,type,amount,foe);
    const part=rows[road.ticks[t]];
    const u=ledger.get(p.m||p.creator);
    const weather=!p.m&&p.u.name==='阵雷';
    if(!part||!foe.pos||(!u&&!weather))throw Error('Hit without an active attack window');
    if(shield)amount=(sky??shield).split(t,foe.pos,amount,p.u.name,type);
    const credit=Math.min(amount,Math.max(0,part.target-part.paid));
    part.sum+=amount;part.types[type]+=amount;part.count++;part.first??=t;
    part.paid+=credit;
    part.over+=amount-credit;
    if(weather)lightning+=amount;
    else{
      u.sum+=amount;u.hits++;u.phases[part.i]+=amount;u.types[type]+=amount;
      u.first??=t;u.last=t;
    }
    if(part.paid>=part.target-eps)part.met??=t;
    if(route)route.hit(t,p,type,foe);
    if(trace)strikes.push({t,name:p.u.name,type,amount,credit,i:part.i,
      layers:foe.pos.layers,direct:!!p.special&&type!=='element',key:foe.pos.key,total:part.paid});
  }
  // The path and phase split are immutable inputs shared by other trials.
  const positions=road.active;
  const vitals=trace&&cfg.street?Object.create(null):null;
  let units=null;
  function record(t){
    for(const p of units){
      if(t<p.at||!p.up&&!p.dead)continue;
      const events=vitals[p.u.name]??=[];
      const hp=Math.max(0,p.hp),cap=p.maxLife??p.u.v.hp;
      const prev=events.at(-1);
      if(!prev||prev.hp!==hp||prev.cap!==cap)events.push({t,hp,cap});
    }
  }
  const guards={extra:fire.extra,tick(t,all,direct,f){
    if(vitals&&!units)units=all;
    if(route){
      f.pos=rising&&t>=k.ko?null:route.position(t,all,rows);
      if(f.pos)f.lastPos=f.pos;
    }
    if(f.pos){
      if(rows[f.pos.i].met!=null)f.pos=null;
      else f.pos={...f.pos};
    }
    fire.tick(t,all,direct,f);
  },endFrame:route?((t,f)=>{
    if(rising&&t>=k.ko)return false;
    const stop=route.advance(t,f,rows);
    return stop&&!(rising&&t+1===k.ko&&rows[3].met===t&&!route.failed);
  }):null,update(t,f){
    fire.update(t,f);
    if(vitals)record(t);
    if(f.pos){
      const part=rows[f.pos.i];
      part.weight+=f.pos.taken;part.span++;
      part.layers=Math.max(part.layers,f.pos.layers);
    }
  }};
  const support=[];
  const med=road.file.medic;
  if(med)support.push({u:med.placed||med.u,key:med.key,at:sec(road.file.start)});
  const rules=moves.some(m=>m.spec.powerKit)?V:null;
  const ground=set.places.filter(q=>q.type==='ground');
  // Keep the life ledger open past a single hit, even for extreme setups.
  // The four quarter thresholds above are the only pass conditions.
  const enemy={...ctx.enemy,health:1e12};
  const shot=L.focus(moves,enemy,positions,[],{
    board:ctx.board,zone:ctx.base.zone,mod:ctx.view.m,deploy:build,changes:[],support,ground,rules,
    prelude:0,cold:true,steps:(rising?k.transfer:route?.until??(cfg.firstOnly?k.first:k.ko))-1,seed:cfg.seed,command,once:true,wards:guards,log,wave:sky,
    frameTime:cfg.roundUp?x=>Math.ceil(x-eps):null,visibleOnly:true
  });
  const all=shot.party.map(p=>{
    const u=p.u,m=p.m,entry=ledger.get(m);
    return {...entry,name:u.name,at:p.at,key:m.key,label:m.label,dir:m.dir,kind:p.kind,
      idleOnly:!m.spec.canPress&&!!u.skill,casts:p.casts.map(c=>({t:fr(c.at),
        end:c.end==null?null:fr(c.end),hits:c.hits,key:c.key,why:c.why,charged:c.charged})),
      lost:p.lost,hp:Math.max(0,p.hp),forced:!!p.forced,death:p.dead?fr(p.end):null,
      off:p.end==null?null:fr(p.end),fallsTo:p.fallsTo,guard:!!m.guard};
  });
  for(const v of rows){
    v.left=Math.max(0,v.target-v.paid);
    v.share=v.paid/v.target;
    v.direct=v.span?Math.max(0,Math.ceil(v.left*FPS/v.span-eps)):null;
    v.normal=v.weight?Math.max(0,Math.ceil(v.left*FPS/(v.weight*ctx.enemy.mitigation)-eps)):null;
  }
  const leak=route?route.leak:road.leak;
  const paid=rows.reduce((n,q)=>n+q.paid,0);
  const raw=rows.reduce((n,q)=>n+q.sum,0);
  const first=rows.find(v=>v.left>eps)?.i??null;
  const spent=build.rows.filter(e=>e.kind==='unit'||e.kind==='help'||e.kind==='core').reduce((n,e)=>n+e.price,0);
  const fires=fire.report();
  return {order,build,raw,paid,first,spent,rows,all,fires,strikes,lightning,vitals,events:timeline.events,
    shield:shield?.summary,
    present:shot.party.filter(p=>p.up).length,leak,trace,minimum:Math.min(...rows.map(v=>v.share)),
    ok:first==null&&build.ok&&leak==null&&!set.guard?.concealed.length};
}


// A compact, structured-clone-safe description of an order. Rebuilding
// against the current roster rechecks fees, shipping lanes and coverage.
const encode=order=>order.map(m=>({name:m.name,label:m.label,help:!!m.loan}));
const tag=order=>order.map(m=>m.name+' '+m.label+(m.loan?'*':'')).join('|');
function restore(set,stack,loans=relief(set)){
  const order=[];
  for(const p of stack){
    const h=loans.find(s=>s.spec.u.name===p.name);
    const spec=set.specs.find(s=>s.u.name===p.name);
    const list=p.help&&h?helpers(set,h):spec&&!p.help?menu(set,spec):[];
    const choice=list.find(m=>m.label===p.label);
    if(!choice)return null;
    order.push(choice);
  }
  return order;
}
function orient(list,limit=10){
  // Preserve both sides of the route and different summons. Tie-breaks
  // here only prune the candidate list. Rank the survivors by replay.
  const seen=new Set(),first=[],more=[];
  for(const m of list){
    const key=m.key+'/'+(m.core?.key??'');
    (seen.has(key)?more:first).push(m);seen.add(key);
  }
  return first.concat(more).slice(0,limit);
}
function arrange(set,base,guests){
  const keep=base.filter(m=>!N.conflict(guests,m));
  const room=Math.max(0,set.seats-set.fixed.filter(q=>q.at<=set.z.k.open&&q.off>set.z.k.open).length-guests.length);
  return keep.slice(0,room).concat(guests).sort((a,b)=>
    (a.early||0)-(b.early||0)||Number(!!a.loan)-Number(!!b.loan));
}
function brief(r){
  const phase=r.rows[0];
  return {order:encode(r.order),cost:r.spent,loans:r.order.filter(q=>q.loan).length,
    paid:phase.paid,met:phase.met,first:r.build.first,ok:r.build.ok,
    raw:r.paid,low:r.minimum,fault:r.build.faults[0]||null};
}
function better(a,b){
  return +b.ok- +a.ok||b.paid-a.paid||a.loans-b.loans||
    (a.met??Infinity)-(b.met??Infinity)||b.raw-a.raw||b.low-a.low||a.cost-b.cost;
}
function choose(set,notify=()=>{}){
  const limit=Math.floor(num(set.opts.helpers,0,3,2));
  const skip=new Set(set.opts.skip||[]);
  const log=[],cache=new Map();
  let calls=0,rejected=0;
  function run(order,firstOnly=false){
    const id=(firstOnly?'head/':'all/')+tag(order);
    if(cache.has(id))return cache.get(id);
    const build=book(set,order);
    if(!build.ok){rejected++;return null;}
    const r=brief(trial(set,order,{firstOnly}));
    cache.set(id,r);
    if(!(++calls%12))notify({calls});
    return r;
  }
  function best(list){
    return list.filter(Boolean).sort(better)[0];
  }
  const basic=brief(trial(set,[]));
  const rows=[],skipped=Array.from(set.exclusions);
  for(const spec of set.specs){
    if(skip.has(spec.u.name))continue;
    const options=orient(menu(set,spec),8);
    if(!options.length){skipped.push({name:spec.u.name,reason:'没有能覆盖的留守格'});continue;}
    const trials=options.map(m=>({m,r:run([m])})).filter(a=>a.r);
    trials.sort((a,b)=>better(a.r,b.r));
    if(!trials.length){skipped.push({name:spec.u.name,reason:'空位、时间或费用不足'});continue;}
    rows.push(trials);
  }
  rows.sort((a,b)=>better(a[0].r,b[0].r));
  let regular=basic,core=[];
  for(const positions of rows){
    if(core.length>=set.slots)break;
    const options=positions.filter(q=>!N.conflict(core,q.m)).slice(0,3);
    const candidate=best(options.map(o=>run([...core,o.m])));
    if(candidate&&better(candidate,regular)<0){
      core=restore(set,candidate.order);
      regular=candidate;
    }
  }
  const loans=relief(set);
  const considered=loans.map(h=>({name:h.spec.u.name,last:h.last,reason:h.reason,
    fee:h.fee,seat:h.slot.at,future:h.price,boat:h.slot.boat}));
  const output=winner=>({calls,rejected,regular,skipped,considered,variants:log,top:winner});
  if(!limit||regular.met!=null)return output(regular);
  const singles=[];
  for(const [i,h] of loans.entries()){
    const row=considered[i];
    if(row.reason||skip.has(row.name))continue;
    const variants=[];
    for(const move of orient(helpers(set,h),12)){
      const order=arrange(set,core,[move]);
      const r=run(order,true);
      if(r)variants.push({move,r});
    }
    variants.sort((a,b)=>better(a.r,b.r));
    if(!variants.length){row.reason='射程、空位或费用不合';continue;}
    const top=variants[0].r;
    row.best=top;
    log.push(top);
    const list=[],keys=new Set();
    for(const v of variants){
      const k=v.move.core?.key??v.move.key;
      if(keys.has(k))continue;
      keys.add(k);list.push(v);
      if(list.length===3)break;
    }
    singles.push(list);
  }
  singles.sort((a,b)=>better(a[0].r,b[0].r));
  if(limit>1&&!log.some(o=>o.met!=null)){
    const pairs=[];
    for(let i=1;i<singles.length;i++)for(let j=0;j<i;j++){
      const options=[];
      for(const a of singles[i])for(const b of singles[j]){
        if(N.conflict([a.move],b.move))continue;
        options.push({guests:[a.move,b.move],score:a.r.paid+b.r.paid});
      }
      options.sort((a,b)=>b.score-a.score);
      if(options.length)pairs.push(options.slice(0,3));
    }
    pairs.sort((a,b)=>b[0].score-a[0].score);
    for(const group of pairs.slice(0,16)){
      const proposals=group.map(p=>run(arrange(set,core,p.guests),true));
      const r=best(proposals);
      if(r)log.push(r);
    }
  }

  // If asked for a third early passenger, test extra coverage on the
  // strongest pairs before spending the last slot. Use exactly the same
  // five checks on the pair alone and on each viable extension.
  if(limit===3){
    const leaders=log.filter(o=>o.loans===2).sort(better).slice(0,2);
    for(const lead of leaders){
      const base=restore(set,lead.order,loans);
      if(!base)continue;
      const guards=base.filter(m=>m.loan);
      for(const h of loans){
        const name=h.spec.u.name;
        if(h.reason||skip.has(name)||base.some(m=>m.name===name))continue;
        const ord=[];
        for(const move of orient(helpers(set,h),12)){
          if(N.conflict(base,move))continue;
          const ready=arrange(set,core,[...guards,move]);
          if(ready.length<=base.length)continue;
          const a=run(ready,true);
          if(a)ord.push(a);
        }
        for(const item of ord.sort(better).slice(0,4))log.push(item);
      }
    }
  }
  log.sort(better);
  const winner=best([regular,...log]);
  return output(winner===regular?regular:run(restore(set,winner.order,loans)));
}


// On a successful opening, change only the first clock. The same ship
// manifests and assumed subsequent intervals still need separate checks.
// Index the hit as the final vulnerable frame; the boat follows on t + 1.
function follow(set,stack,over={},opening=trial){
  const options={...set.opts,...over};
  const original=restore(set,stack);
  if(!original)return null;
  const base=opening(set,original,options),a=base.rows[0],old=set.z.k;
  const keep=why=>({set,result:base,base,stable:!why,why,adjust:0});
  if(a.met==null||a.met+1===a.b||options.fixed)return keep('');
  if(a.met+1<a.a||a.met+1>a.b)return keep('血线超出时间轴');
  const {ctx,z,guard}=set;
  const first=sec(a.met+1-old.open);
  const cfg={...options,first,mainAt:sec(set.road.file.start-old.born)};
  const k=U.gates(ctx,z.plan,cfg);
  const need=U.limits(ctx,k);
  const file=U.fireTest(ctx,k,0,set.road.file.medic,cfg);
  const next={...z,k,need,files:[file,z.files[1]]};
  let hold=null;
  if(guard&&need.need){
    const model=B.study(ctx,next,cfg);
    const tile=model.seats.find(q=>q.key===guard.seat.key);
    if(!tile)return keep('新的血线不经过原阻挡格');
    const params={...guard.inputs,at:Math.max(0,tile.first-guard.seat.first+guard.drop),late:0};
    hold=B.test(model,guard.data,tile,params,guard.scenario,true);
  }
  const changed=prepare(ctx,next,hold,cfg);
  const replay=restore(changed,stack);
  if(!replay)return keep('时刻改变后，原站位不再适用');
  const result=opening(changed,replay,options);
  if(result.rows[0].met!==a.met)return keep('校时后首次命中血线的帧变化，保留原时间对照');
  return {set:changed,result,base,stable:true,why:'',adjust:old.first-k.first};
}

function audition(set,items){
  if(set.opts.helpers!==3)return;
  const checks=[[.4,.25,false],[1.1,.35,false],[1.85,.4,false],[.55,.3,true],[1.5,.4,true]];
  const floor=set.opts.delay||0;
  for(const q of items){
    if(q.met==null||!q.ok)continue;
    const order=restore(set,q.order);
    if(!order)continue;
    let reaches=0,paid=0;
    for(const [plus,tap,roundUp] of checks){
      const r=trial(set,order,{delay:Math.min(3,floor+plus),tap,roundUp,firstOnly:true});
      if(r.build.ok){
        reaches+=+(r.rows[0].met!=null);
        paid+=r.rows[0].paid;
      }
    }
    q.checks={reaches,paid,total:checks.length};
  }
}
function reliable(a,b){
  const d=better(a,b);
  if(!a.checks||!b.checks)return d;
  return b.checks.reaches-a.checks.reaches||b.checks.paid-a.checks.paid||d;
}
function report(set,notify){
  const search=choose(set,notify);
  const choices=[search.regular,search.top,...search.variants];
  const done=new Set(),items=[];
  for(const p of choices){
    if(!p)continue;
    const signature=JSON.stringify(p.order);
    if(done.has(signature))continue;
    done.add(signature);
    const q=follow(set,p.order);
    if(!q)continue;
    const {result:r}=q;
    items.push({...brief(r),ok:r.build.ok&&q.stable,why:q.why,adjust:q.adjust,
      name:p.order.filter(m=>m.help).map(m=>m.name).join(' + ')||'仅留守',
      next:r.rows[1].paid,budget:r.build.finish,after:r.first});
  }
  audition(set,items);
  if(set.opts.helpers===3)items.splice(1,items.length-1,...items.slice(1).sort(reliable));
  const bestIndex=items.reduce((j,q,i)=>reliable(q,items[j])<0?i:j,0);
  return {...search,items,bestIndex};
}
function actions(plan){
  const {result:r,set}=plan;
  const out=[];
  for(const q of r.build.rows){
    out.push({t:q.at,key:q.key,name:q.name,kind:q.kind,fee:q.price,bank:q.bank,boat:q.boat,
      used:q.used,label:q.kind==='medic'?where(set.road.file.medic):q.kind==='boat'||q.kind==='core'?
        S.coord(T.cell(q.key)):r.all.find(p=>p.name===q.name&&p.at===q.at)?.label});
  }
  for(const q of r.build.exits){
    const p=r.all.filter(p=>p.name===q.name&&p.at<q.t).at(-1);
    const removed=p.off!=null&&p.off<q.t;
    out.push({...q,t:removed?p.off:q.t,key:p.key,kind:removed?'removed':'leave'});
  }
  for(const q of r.events){
    const p=set.ctx.crew.find(a=>a.name===q.name);
    out.push({...q,kind:'skill',label:p?.skill?.name});
  }
  if(r.fires.cast!=null)out.push({t:r.fires.cast,name:'夜莺',key:set.road.file.medic.key,kind:'skill',label:'圣域'});
  if(set.guard&&Number.isFinite(set.guard.g.skill)&&set.guard.g.skill<Math.min(set.guard.g.death??Infinity,set.z.k.ko)){
    out.push({t:set.guard.g.skill,key:set.guard.seat.key,name:set.guard.data.what,
      kind:'skill',label:set.guard.data.u.skill?.name});
  }
  for(const v of r.rows)if(v.met!=null)out.push({t:v.met,kind:'gate',i:v.i});
  return out.sort((a,b)=>a.t-b.t);
}
function sensitivity(set,stack){
  const moves=restore(set,stack);
  if(!moves)return [];
  return [0,.25,.5,.8,1,1.5,2,2.5,3].map(delay=>{
    const r=trial(set,moves,{delay,firstOnly:true});
    return {delay,met:r.rows[0].met,paid:r.rows[0].paid,short:r.rows[0].left,ok:r.build.ok};
  });
}

const api={course,directSpec,prepare,menu,book,trial,relief,helpers,encode,restore,choose,arrange,brief,follow,report,actions,sensitivity};
if(node)module.exports=api;
else root.LensSermonFront=api;
})(globalThis);