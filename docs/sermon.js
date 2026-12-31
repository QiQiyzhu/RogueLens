(function(root){

'use strict';
const node=typeof module==='object'&&module.exports;
const S=node?require('./schedule'):root.LensSchedule;
const T=node?require('./transit'):root.LensTransit;
const P=node?require('./planner'):root.LensPlanner;
const C=node?require('./combat'):root.LensCombat;
const F=node?require('./ferry'):root.LensFerry;
const L=node?require('./lotus'):root.LensLotus;
const chain=(node?require('./lotus-data'):root.RLLotusData).direct.chain;
const {D,FPS,fr}=F;
const EPS=1e-8;
const valid=(n,a,b,base)=>Number.isFinite(n)?Math.min(b,Math.max(a,n)):base;
const seats=D.boat.seats;
const trim=(n,max)=>Math.min(n,max);
const part=(board,key)=>board.extra.flatMap(([id],i)=>id===key?[i]:[]);
function prepare(scene,crew=[],options={}){
  if(scene?.board?.id!=='ro4_b_7')throw Error('请先选择授法');
  const {board,view}=scene;
  const base=T.assemble(view),sets=board.extra.map((_,trigger)=>T.assemble(view,{trigger}));
  const last=sets[part(board,D.final)[0]];
  const streams=part(board,D.boat.branch).map(i=>sets[i]);
  const boats=streams.map(s=>F.route(s));
  const boss=base.routes.find(r=>r.event.unit.id==='2089_skzjkl');
  if(!boss||!last||boats.length!==3||boats.some(b=>!b))throw Error('关卡数据不完整');
  const chaos=options.chaos??(view.fx.burden>0||view.fx.details.some(x=>x.includes('思维混乱')));
  const branches=D.phases.map((d,i)=>part(board,d.branch+(chaos&&i?'_hard':'')));
  return {board,view,base,sets,last,streams,boats,boss,enemy:boss.enemy,branches,crew,chaos};
}
function formation(ctx){
  const high=ctx.crew.filter(u=>u.op.high);
  const ground=ctx.crew.filter(u=>!u.op.high);
  const chosen=high.slice(0,4).concat(ground.slice(0,3),high.slice(4,6),ground.slice(3,9));
  // Keep at least one operator (roughly a third of the group) for phase one.
  const limit=Math.min(seats*3,Math.floor(ctx.crew.length*2/3));
  return chosen.slice(0,limit).map(u=>u.name);
}
function settings(ctx,opts={}){
  const wanted=opts.wanted??formation(ctx);
  const crew=Array.from(new Set(wanted)).map(n=>ctx.crew.find(u=>u.name===n)).filter(Boolean).slice(0,seats*3);
  const cap=ctx.view.cap;
  const flex=Math.floor(valid(opts.flex,0,Math.min(cap,seats),Math.min(cap,1)));
  const lead=fr(valid(opts.lead,.5,6,1.5)),spacing=fr(valid(opts.spacing,.5,5,.8));
  const book=ctx.view.relics.some(p=>p.name==='锈刃-久居');
  const stacks=book?Math.floor(valid(opts.stacks,0,D.boat.stacks,0)):0;
  const wallet=C.budget(ctx.view,ctx.crew,{dp:valid(opts.funds,0,99,40),
    rate:Number.isFinite(opts.rate)?valid(opts.rate,0,3,1):undefined});
  const pins=crew.map(u=>opts.pins?.[u.name]||null);
  const before=crew.map(u=>Math.floor(valid(opts.prior?.[u.name],0,2,0)));
  const prices=crew.map((u,j)=>Math.floor(u.v.dp*(1+before[j]*.5)+EPS));
  const ready=crew.map(u=>fr(valid(opts.ready?.[u.name],0,300,0)));
  const extra=[0,1,2].map(i=>fr(valid(opts.gaps?.[i],0,180,10)));
  const locked=opts.locked||[[],[],[]];
  const shadow=opts.shadow||[[],[],[]];
  return {crew,pins,before,prices,ready,cap,flex,lead,spacing,stacks,wallet,extra,locked,shadow,
    reserve:valid(opts.reserve,0,wallet.cap,0)};
}
// Precompute the distinct trajectories for a boat. Only the position of
// its first passenger affects later timing. The boat's ten-second hold
// still elapses even if C2 is occupied.
function paths(lane,cfg,i){
  const sailing={stacks:cfg.stacks,shadow:cfg.shadow[i]||[]};
  const unavailable=new Set(cfg.locked[i]||[]);
  const open=p=>!unavailable.has(p.name);
  const empty=F.sail(lane,[],sailing);
  const patterns=[{tiles:[],occupied:0,finish:empty.finish}];
  if(!cfg.flex)return patterns;
  for(const first of lane.sites.filter(open)){
    const flight=F.sail(lane,[first.name],sailing);
    const sites=flight.sites.filter(p=>p.x>=first.x&&open(p));
    function add(j,tiles,held){
      const q=sites[j],time=lane.spawn+q.contact-cfg.lead;
      const active=held.filter(t=>t>time);
      if(active.length>=cfg.flex||time<0||tiles.length&&time-tiles.at(-1).time<cfg.spacing)return;
      const depart=lane.spawn+q.contact+3;
      const next=[...tiles,{name:q.name,pos:q.pos,high:q.type==='high',time,
        entry:lane.spawn+q.entry,contact:lane.spawn+q.contact,depart}];
      patterns.push({tiles:next,finish:flight.finish});
      if(next.length<seats)for(let k=j+1;k<sites.length;k++)add(k,next,[...active,depart]);
    }
    add(0,[],[]);
  }
  return patterns;
}


// Enumerate all compatible per-boat assignments before combining the
// three waves. Masks are at most nine bits. Orders encode actual
// deployment slots rather than interchangeable passenger counts.
function loads(ctx,cfg,i){
  const plans=[],masks=new Map();
  for(const outline of paths(ctx.boats[i],cfg,i)){
    const {tiles,finish}=outline;
    function visit(index,mask,orders,rank,pinned){
      if(index===tiles.length){
        const a={i,finish,mask,orders,rank,pinned};
        plans.push(a);
        if(!masks.has(mask))masks.set(mask,[]);
        masks.get(mask).push(a);
        return;
      }
      const p=tiles[index];
      for(let j=0;j<cfg.crew.length;j++){
        const u=cfg.crew[j],bit=1<<j,pin=cfg.pins[j];
        if(mask&bit||!!u.op.high!==p.high||pin&&(pin.boat!==i||pin.at&&pin.at!==p.name))continue;
        const o={...p,j,u,price:cfg.prices[j],prior:cfg.before[j],ready:cfg.ready[j]};
        visit(index+1,mask|bit,[...orders,o],rank+(1<<(9-j)),pinned+ +!!pin);
      }
    }
    visit(0,0,[],0,0);
  }
  return {plans,masks};
}
function combine(prev,choice,cfg){
  const {cap,rate}=cfg.wallet;
  let dp=prev.dp,last=0,cost=prev.cost;
  for(const o of choice.orders){
    if(prev.at+o.time<o.ready)return null;
    dp=trim(dp+rate*(o.time-last)/FPS,cap)-o.price;
    if(dp+EPS<cfg.reserve)return null;
    last=o.time;cost+=o.price;
  }
  const at=prev.at+choice.finish+cfg.extra[choice.i];
  const after=trim(dp+rate*(at-prev.at-last)/FPS,cap);
  return {dp:after,at,cost,mask:prev.mask|choice.mask,count:prev.count+choice.orders.length,
    rank:prev.rank+choice.rank,pinned:prev.pinned+choice.pinned,parent:prev,choice};
}
function compare(a,b){
  return b.pinned-a.pinned||b.count-a.count||b.rank-a.rank||a.at-b.at||b.dp-a.dp;
}
// With readiness constraints, later gates can be helpful. Retain
// different arrival times for the same mask until all operators are
// ready. From then on, an earlier gate with just as much DP dominates.
function keep(store,candidate,allReady){
  const rows=store.get(candidate.mask)||[];
  const covered=(a,b)=>a.dp+EPS>=b.dp&&
    (a.stable??0)>=(b.stable??0)&&(a.at===b.at||a.at<b.at&&a.at>=allReady);
  if(rows.some(b=>covered(b,candidate)))return;
  const list=rows.filter(b=>!covered(candidate,b));
  list.push(candidate);
  store.set(candidate.mask,list);
}
function schedule(ctx,opts={}){
  const cfg=settings(ctx,opts);
  const empty={mask:0,count:0,rank:0,at:0,cost:0,pinned:0,dp:cfg.wallet.dp};
  const allReady=Math.max(0,...cfg.ready);
  let rows=[empty],visited=0;
  for(let i=0;i<3;i++){
    const {masks}=loads(ctx,cfg,i);
    const store=new Map();
    for(const prev of rows){
      for(const [mask,choices] of masks){
        if(prev.mask&mask)continue;
        for(const choice of choices){
          visited++;
          const result=combine(prev,choice,cfg);
          if(result)keep(store,result,allReady);
        }
      }
    }
    rows=Array.from(store.values()).flat();
  }
  return materialize(ctx,cfg,rows.sort(compare)[0],visited);
}
function materialize(ctx,cfg,best,visited,past=[]){
  const waves=[],sent=[];
  for(let v=best;v.parent;v=v.parent){
    const {i,orders}=v.choice,lane=ctx.boats[i];
    const sailing={stacks:cfg.stacks,shadow:cfg.shadow[i]||[],record:true};
    const lo=F.sail(lane,orders.map(q=>({at:q.name,deployed:q.time-lane.spawn})),sailing);
    const start=v.parent.at;
    let bank=v.parent.dp,last=0;
    const reset=v.choice.reset;
    const people=orders.map((o,n)=>{
      if(n===reset?.length){bank=reset.money;last=reset.now;}
      bank=reset&&n<reset.length?o.bank:trim(bank+cfg.wallet.rate*(o.time-last)/FPS,cfg.wallet.cap)-o.price;
      last=o.time;
      return {...o,bank,at:start+o.time,carry:start+o.depart,boat:i};
    });
    if(reset?.length===orders.length){bank=reset.money;last=reset.now;}
    waves.unshift({i,lane,lo,start,shift:start+lo.finish,people,money:v.parent.dp,
      left:trim(bank+(lo.finish-last)/FPS*cfg.wallet.rate,cfg.wallet.cap),next:v.at});
    sent.unshift(...people);
  }
  waves.unshift(...past);sent.unshift(...past.flatMap(w=>w.people));
  const missed=cfg.crew.flatMap((u,j)=>best.mask&(1<<j)?[]:[{u,pin:cfg.pins[j]}]);
  return {cfg,waves,sent,missed,visited,count:best.count,pinned:best.pinned,ko:best.at,cost:best.cost,dp:best.dp};
}


// Map each local phase time to the battle clock. In the paused scenario
// the adds and flame timers do not advance while 承三身 is active.
function gates(ctx,plan,opts={}){
  const born=fr(ctx.boss.spawn),open=fr(ctx.boss.enter);
  const first=open+fr(valid(opts.first,0,300,10));
  const trips=plan.waves.map(w=>({...w,start:first+w.start,stop:first+w.shift}));
  const ko=first+plan.ko,transfer=ko+fr(D.rise);
  const last=ctx.last.routes[0];
  const debut=transfer+fr(last.enter);
  const goal=transfer+fr(last.eta);
  const end=goal+fr(valid(opts.extend,0,300,0));
  const portions=[{a:open,b:first}];
  for(const [i,w] of trips.entries())portions.push({a:w.stop,b:trips[i+1]?.start??ko});
  const periods=[{start:born,end:open},{start:open,end:ko},{start:debut,end}];
  function times(i,duration){
    const stride=fr(duration),list=[];
    const {start,end:limit}=periods[i];
    for(let raw=start+stride;raw<limit;raw+=stride){
      let t=raw;
      if(i===1&&opts.pause)for(const w of trips)if(t>=w.start)t+=w.stop-w.start;
      if(t<limit)list.push(t);
    }
    return list;
  }
  const flames=[],storms=[],checks=[],batches=[],spawns=[];
  const add=(rows,t,phase,key,trigger)=>{
    const cap=phase===2?end:transfer;
    const list=[];
    for(const r of rows){
      if(r.enemy.index===0)continue;
      const at=t+fr(r.spawn);
      if(at>=cap)continue;
      const z={r,key,shift:t,at,phase,stop:cap,eta:t+fr(r.eta),id:spawns.length};
      spawns.push(z);list.push(z);
    }
    if(list.length)batches.push({t,phase,key,trigger,list});
  };
  add(ctx.base.routes,0,0,'开局',-1);
  for(const [i,d] of D.phases.entries()){
    const parts=ctx.branches[i];
    let j=0;
    for(const t of times(i,d.flame)){
      const group=j%d.groups.length;
      for(const pos of d.groups[group]){
        flames.push({i,j,group,t,pos,at:S.coord(pos),key:T.tileKey(pos),id:flames.length,
          until:Math.min(t+fr(D.fire.time),i===2?end:transfer)});
      }
      j++;
    }
    j=0;
    for(const t of times(i,d.interval)){
      const trigger=parts[j%parts.length];
      add(ctx.sets[trigger].routes,t,i,['入定','自在','无忧觉'][i]+(++j),trigger);
    }
  }
  for(const w of trips){
    const trigger=part(ctx.board,D.boat.branch)[w.i];
    add(ctx.streams[w.i].routes,w.start,1,'莲座 '+Math.round(D.trigger[w.i]*100)+'%',trigger);
    const boat=spawns.find(z=>z.shift===w.start&&z.r.enemy.name==='托生莲座');
    if(boat){boat.eta=w.stop;boat.ride=w;}
  }
  for(let t=fr(D.storm.interval);t<end;t+=fr(D.storm.interval)){
    storms.push({t,hit:t+fr(D.storm.delay)});
  }
  for(let t=born+fr(D.charge.first);t<open;t+=fr(D.charge.cooldown))checks.push(t);
  spawns.sort((x,y)=>x.at-y.at||x.id-y.id);
  batches.sort((x,y)=>x.t-y.t);
  return {born,open,first,trips,ko,transfer,debut,goal,end,portions,periods,flames,storms,checks,batches,spawns};
}
function where(z,t){
  if(t<z.at||t>=Math.min(z.eta,z.stop))return null;
  if(z.ride){
    const {lane,lo}=z.ride;
    return [lo.trail[Math.min(t-z.at,lo.time)],lane.y];
  }
  const at=(t-z.shift)/FPS;
  for(const w of z.r.waits)if(at>=w.start&&at<w.end)return w.hidden?null:w.pos;
  for(const s of z.r.segments){
    if(at<s.start||at>=s.end)continue;
    const f=(at-s.start)/(s.end-s.start);
    return s.a.map((v,i)=>v+f*(s.b[i]-v));
  }
  return at<z.r.enter?z.r.start:null;
}


// Inverse of the ferry gates. Movement uses only the open intervals;
// invulnerability windows freeze the position and consume no movement.
function walk(ctx,time){
  const line=ctx.boss;
  const end=fr(line.eta)-fr(line.enter);
  if(time>=end)return null;
  const sec=(fr(line.enter)+time)/FPS;
  for(const v of line.waits)if(sec>=v.start-EPS&&sec<v.end-EPS)
    return {pos:v.pos,hidden:!!v.hidden};
  for(const v of line.segments)if(sec>=v.start-EPS&&sec<v.end-EPS)
    return {pos:v.a.map((x,i)=>x+(v.b[i]-x)*(sec-v.start)/(v.end-v.start)),hidden:false};
  return null;
}
function advance(k,t){
  let free=0;
  for(const {a,b} of k.portions){
    if(t<=a)break;
    free+=Math.min(t,b)-a;
  }
  return free;
}
function limits(ctx,k){
  const raw=fr(ctx.boss.eta)-fr(ctx.boss.enter);
  const moving=advance(k,k.ko);
  const target=ctx.boss.visits.find(p=>S.coord(p.pos)==='F10');
  const at=target?fr(target.start)-fr(ctx.boss.enter):null;
  const locks=k.portions.map(({b})=>walk(ctx,advance(k,b)));
  const hides=locks.flatMap((o,i)=>o?.hidden?[i]:[]);
  return {raw,moving,need:Math.max(0,moving-raw+1),at,locks,hides};
}
const touches=(light,pos)=>D.fire.reach.some(([x,y])=>pos[0]===light.pos[0]+x&&pos[1]===light.pos[1]+y);
function endCrew(plan,exclude=[]){
  return plan.sent.filter(p=>!exclude.includes(p.u.name)).map(p=>p.u);
}
function reserve(ctx,plan){
  return ctx.crew.filter(u=>!plan.sent.some(q=>q.u.name===u.name));
}
function mains(ctx,plan,zone,opts={}){
  return (zone===2?endCrew(plan,opts.missing):reserve(ctx,plan)).filter(u=>
    u.trait.healer&&u.op.high&&['physician','healer','ringhealer','chainhealer','wandermedic'].includes(u.op.branch));
}

function healing(u,opts){
  const period=Math.max(1,fr(u.interval)),count=u.op.branch==='ringhealer'?3:1;
  const amount=u.v.atk*valid(opts.uptime,0,1,1);
  const info={period,count,amount,base:period};
  if(u.op.branch==='chainhealer'&&opts.chain!==false){
    const traits=L.talents(u),d=chain;
    info.links=traits.gear['chain.max_target']??d['chain.max_target'];
    info.decay=traits.gear['chain.atk_scale']??d['chain.atk_scale'];
    const fast=traits.two.attack_speed||0;
    if(fast>0)info.period=fr(u.v.seconds*100/Math.min(600,u.v.speed+fast));
  }
  return info;
}
function healTargets(medic,live){
  // Model only fire-to-fire jumps. Other targets that can bridge the
  // gap are deliberately not assumed to be on the board.
  const targets=live.slice().sort((a,b)=>a.hp-b.hp||b.t-a.t||b.id-a.id);
  const direct=targets.filter(q=>q.reached);
  if(!direct.length)return [];
  if(!medic.links)return direct.slice(0,medic.count).map(q=>[q,medic.amount]);
  const used=new Set(),w=[];
  let p=direct[0],amount=medic.amount;
  while(p&&w.length<medic.links){
    used.add(p.id);
    w.push([p,amount]);amount*=medic.decay;
    p=targets.find(q=>!used.has(q.id)&&q.pos.every((x,i)=>Math.abs(x-p.pos[i])<=1));
  }
  return w;
}

function doctors(ctx,plan,zone,opts={}){
  const board=zone===2?ctx.last:ctx.base;
  const blocked=new Set(ctx.boats.flatMap(b=>b.sites.map(s=>s.key)));
  const places=board.spaces.filter(q=>q.type==='high'&&!blocked.has(q.key)&&!opts.busy?.includes(q.key));
  const out=[],seen=new Set();
  for(const u of mains(ctx,plan,zone,opts)){
    const info=healing(u,opts);
    for(const site of places)for(let dir=0;dir<4;dir++){
      const shape=P.keys(ctx.board,u.base,site.pos,dir);
      const id=u.name+'/'+site.key+'/'+dir;
      const signature=[u.name,site.key,...[...shape].sort((a,b)=>a-b)].join('.');
      if(seen.has(signature))continue;
      seen.add(signature);
      out.push({...site,u,placed:C.atTile(u,ctx.board,site.pos),dir,shape,id,...info});
    }
  }
  return out;
}


// Isolated healing budget for one medic. Consume a regular heal only
// while a target is reachable. Range and throughput come from the crew;
// no skills, non-fire targets, special target priority or attack wind-up.
function fireTest(ctx,k,zone,medic,opts={}){
  const def=D.fire;
  const begin=zone===2?k.debut:k.born,limit=zone===2?k.end:k.transfer;
  const lights=k.flames.filter(o=>zone===2?o.i===2:o.i!==2).map(q=>({...q,hp:1,
    stop:q.until,expiry:q.t+fr(def.time),heals:0,total:0,hits:0,
    reached:!!medic?.shape.has(q.key),splash:false,bursts:0,saved:false}));
  const loss=Math.ceil(ctx.enemy.power*Math.max(.05,1-def.res/100)-EPS);
  const days=zone===2?[]:k.checks.slice();
  if(zone!==2&&opts.impacts)days.push(...opts.impacts);
  const every=fr(valid(opts.every,0,30,0));
  if(every>0){
    // Optional incoming scenario: regular contact only while the caster
    // is free. Finish the first interval before applying a first strike.
    const spans=zone===2?[{a:k.debut,b:k.end}]:k.portions;
    for(const {a,b} of spans)for(let t=a+every;t<b;t+=every)days.push(t);
  }
  const events=new Set(days);
  const strikes=[];
  const range=zone===2?[{a:k.debut,b:k.end}]:k.portions;
  const start=begin+fr(zone===2?valid(opts.finalAt,0,300,0):valid(opts.mainAt,0,300,22));
  let next=start,p=0,live=[],cleared=0,expired=0,heals=0,peak=0,hazard=0,layerFrames=0;
  for(let t=begin;t<limit;){
    while(p<lights.length&&lights[p].t===t)live.push(lights[p++]);
    const ending=live.filter(q=>q.expiry===t);
    for(const q of ending){q.splash=true;expired++;}
    live=live.filter(q=>t<q.stop);
    if(ending.length){
      const burst=Math.ceil(def.expiry*Math.max(.05,1-def.res/100)-EPS);
      for(const q of live){
        const n=ending.filter(o=>touches(o,q.pos)).length;
        q.hp=Math.max(1,q.hp-n*burst);q.bursts+=n;
      }
    }
    if(events.has(t)){
      const sources=live.filter(q=>q.t+fr(def.shield)<=t);
      const times=zone===2?2:1;
      if(sources.length){
        strikes.push({t,sources:sources.map(q=>q.id),times});
        for(const q of live){
          const n=sources.filter(x=>touches(x,q.pos)).length*times;
          q.hits+=n;q.hp=Math.max(1,q.hp-n*loss);
        }
      }
    }
    peak=Math.max(peak,live.length);
    if(medic&&t>=next&&medic.amount>0){
      const targets=healTargets(medic,live);
      if(targets.length){
        for(const [q,gain] of targets){
          q.heals++;q.total+=Math.min(def.hp-q.hp,gain);q.hp+=gain;
          if(q.hp>=def.hp-EPS){q.stop=t;q.saved=true;q.hp=def.hp;cleared++;}
        }
        next=t+medic.period;heals++;live=live.filter(q=>t<q.stop);
      }
    }
    // Advance to the next state change, not every display frame.
    let stop=Math.min(lights[p]?.t??limit,limit);
    if(next>t&&medic)stop=Math.min(stop,next);
    for(const q of live)stop=Math.min(stop,q.stop);
    for(const d of days)if(d>t)stop=Math.min(stop,d);
    if(medic&&t>=start&&live.some(q=>touches(q,medic.pos)))hazard+=stop-t;
    for(const {a,b} of range)layerFrames+=Math.max(0,Math.min(b,stop)-Math.max(a,t))*
      Math.pow(def.resistance,live.length);
    t=stop;
  }
  return {medic,lights,strikes,heals,cleared,expired,peak,hazard,layerFrames,start,
    covered:lights.filter(q=>q.reached).length};
}
function clinic(ctx,k,plan,zone,opts={}){
  const off=fireTest(ctx,k,zone,null,opts);
  const trials=doctors(ctx,plan,zone,opts).map(m=>fireTest(ctx,k,zone,m,opts));
  trials.sort((a,b)=>a.expired-b.expired||b.layerFrames-a.layerFrames||
    b.cleared-a.cleared||a.hazard-b.hazard||b.covered-a.covered||
    a.medic.key-b.medic.key||a.medic.dir-b.medic.dir);
  return {off,trials,best:trials.find(o=>o.cleared>0)||off};
}


function countAt(caseFile,t){
  let n=0;
  for(const q of caseFile.lights)if(t>=q.t&&t<q.stop)n++;
  return n;
}
function ratio(caseFile,t){
  return D.fire.resistance**countAt(caseFile,t);
}
// Window damage is a requirement, not an assertion about the roster.
// Deduct only the portal's hidden frames, not the entire preceding tile.
function demand(ctx,k,files,opts={}){
  const hp=ctx.enemy.health,cut=ctx.enemy.mitigation;
  const direct=valid(opts.pure,0,5e6,0);
  const spans=k.portions.concat({a:k.debut,b:k.end});
  const hidden=ctx.boss.waits.filter(q=>q.hidden).map(q=>
    [fr(q.start)-k.open,fr(q.end)-k.open]);
  return spans.map(({a,b},i)=>{
    const active=files[+(i===4)];
    const target=i===4?hp:Math.ceil((i+1)*hp/4)-Math.ceil(i*hp/4);
    const points=[a,b];
    const offset=advance(k,a);
    const conceal=i===4?[]:hidden.map(pair=>pair.map(x=>x+a-offset));
    for(const q of active.lights)points.push(q.t,q.stop);
    for(const pair of conceal)points.push(...pair);
    const events=Array.from(new Set(points.filter(t=>t>=a&&t<=b))).sort((x,y)=>x-y);
    let useful=0,scale=0,peak=0;
    for(let j=0;j+1<events.length;j++){
      const t=events[j],span=events[j+1]-t;
      if(conceal.some(([from,until])=>t>=from&&t<until))continue;
      const layers=countAt(active,t);
      useful+=span;
      scale+=span*D.fire.resistance**layers;
      peak=Math.max(peak,layers);
    }
    const left=Math.max(0,target-direct*useful/FPS);
    const per=scale>0?Math.ceil(left*FPS/(scale*cut)):null;
    const clean=useful>0?Math.ceil(left*FPS/(useful*cut)):null;
    return {i,a,b,target,useful,peak,per,clean,scale,cut,direct};
  });
}
function hazards(ctx,clinic,pos,unit){
  const range=clinic.lights.filter(q=>touches(q,pos));
  const events=[],res=unit?.v.res||0;
  const arts=x=>Math.ceil(x*Math.max(.05,1-res/100)-EPS);
  for(const q of range)if(q.splash&&(clinic.medic?.u!==unit||q.expiry>=clinic.start))events.push({t:q.expiry,damage:arts(D.fire.expiry),kind:'熄灭'});
  for(const group of clinic.strikes){
    const n=range.filter(q=>group.sources.includes(q.id)).length;
    if(n&&(clinic.medic?.u!==unit||group.t>=clinic.start))events.push({t:group.t,damage:n*group.times*arts(ctx.enemy.power),kind:'怒目'});
  }
  const count=new Map();
  for(const e of events)count.set(e.t,(count.get(e.t)||0)+e.damage);
  return {range,events,largest:Math.max(0,...count.values()),total:events.reduce((n,e)=>n+e.damage,0)};
}
function pass(ctx,opts={},plan=schedule(ctx,opts)){
  const k=gates(ctx,plan,opts),need=limits(ctx,k);
  const medics=[0,2].map(z=>clinic(ctx,k,plan,z,opts));
  const files=medics.map((v,i)=>{
    const choice=opts.meds?.[i];
    if(choice==='off')return v.off;
    return v.trials.find(t=>t.medic.id===choice)||v.best;
  });
  const loads=demand(ctx,k,files,opts);
  return {plan,k,need,medics,files,loads,final:endCrew(plan,opts.missing),left:reserve(ctx,plan)};
}


// A reach comparison with the real route, excluding wind-up, ammo,
// targeting and hit checks. Use only the path before the unblocked exit.
function faces(ctx,result,unit,opts={}){
  const {k,files,final}=result;
  if(!unit||!final.includes(unit))return [];
  const site=files[1].medic;
  const ignore=new Set(opts.busy||[]);
  if(site&&unit!==site.u)ignore.add(site.key);
  const open=ctx.last.spaces.filter(q=>!ignore.has(q.key)&&!!unit.op.high===(q.type==='high'));
  const active=opts.active!==false;
  const setting=active?unit.active:unit.base;
  const offset=fr(valid(opts.offset,0,300,0));
  const t0=k.debut+offset;
  const t1=Math.min(k.goal,t0+(active&&unit.skill?.duration>0?fr(unit.skill.duration):k.goal));
  const file=files[1],changes=file.lights.flatMap(q=>[q.t,q.stop]);
  const route=ctx.last.routes[0];
  const visits=route.visits.map(p=>({...p,key:T.tileKey(p.pos),
    a:Math.max(t0,k.transfer+fr(p.start)),b:Math.min(t1,k.transfer+fr(p.end))}));
  const options=[];
  for(const place of open)for(let dir=0;dir<4;dir++){
    const shape=P.keys(ctx.board,setting,place.pos,dir);
    const parts=visits.filter(v=>v.a<v.b&&shape.has(v.key));
    let reaches=0,effective=0;
    for(const {a,b} of parts){
      const steps=[a,...changes.filter(x=>x>a&&x<b).sort((x,y)=>x-y),b];
      reaches+=b-a;
      for(let j=1;j<steps.length;j++)effective+=(steps[j]-steps[j-1])*ratio(file,steps[j-1]);
    }
    const hazard=hazards(ctx,file,place.pos,unit);
    const slow=route.visits.some(p=>T.tileKey(p.pos)===place.key)&&unit.block>0;
    const unsafe=file.lights.filter(q=>q.t<t1&&touches(q,place.pos)).length;
    options.push({...place,dir,shape,u:unit,parts,reaches,effective,slow,unsafe,hazard,active,t0,t1,
      id:place.key+'/'+dir});
  }
  return options.sort((a,b)=>b.effective-a.effective||b.reaches-a.reaches||
    a.hazard.largest-b.hazard.largest||a.unsafe-b.unsafe||a.slow-b.slow||a.key-b.key||a.dir-b.dir);
}
// Optional illustration if an operator can hold the boss at F10.
// No movement is inferred after the natural exit without that choice.
function position(ctx,k,t,hold=0){
  if(t<k.born||t>=k.goal)return null;
  if(t<k.open)return ctx.boss.start;
  if(t>=k.transfer)return where({r:ctx.last.routes[0],at:k.debut,shift:k.transfer,eta:k.goal,stop:k.end},t);
  if(t>=k.ko)return null;
  const free=advance(k,t);
  const at=hold>0?limits(ctx,k).at:null;
  const p=walk(ctx,at==null?free:free-Math.min(hold,Math.max(0,free-at)));
  return p&&!p.hidden?p.pos:null;
}


// Maximum-weight matching. Each step consumes a single legal tile;
// the mask identifies which delivered operators its prefix covers.
function assign(pools,cap){
  const tiles=new Map();
  for(const [j,choices] of pools.entries()){
    const seen=new Set();
    for(const p of choices){
      if(!p.reaches||seen.has(p.key))continue;
      seen.add(p.key);
      if(!tiles.has(p.key))tiles.set(p.key,[]);
      tiles.get(p.key).push({j,p});
    }
  }
  let states=new Map([[0,{mask:0,rows:[],sum:0,useful:0,exposure:0}]]);
  function compare(a,b){
    return Math.abs(b.sum-a.sum)>EPS?b.sum-a.sum:b.useful-a.useful||a.exposure-b.exposure;
  }
  for(const choices of tiles.values()){
    const next=new Map(states);
    for(const a of states.values()){
      if(a.rows.length>=cap)continue;
      for(const {p,j} of choices){
        const bit=1<<j;
        if(a.mask&bit)continue;
        const mask=a.mask|bit;
        const candidate={mask,rows:[...a.rows,p],sum:a.sum+p.effective,useful:a.useful+p.reaches,
          exposure:a.exposure+p.unsafe};
        if(!next.has(mask)||compare(candidate,next.get(mask))<0)next.set(mask,candidate);
      }
    }
    states=next;
  }
  return Array.from(states.values()).sort(compare)[0];
}
function deploy(ctx,result,opts={}){
  const medic=result.files[1].medic;
  const squad=result.final.filter(u=>!u.trait.healer&&u!==medic?.u);
  const cap=Math.max(0,ctx.view.cap- +!!medic);
  const list=squad.map(u=>{
    const active=opts.active!==false&&!!u.skill;
    const wait=active?u.skill?.delay??0:0;
    const offset=valid(opts.offsets?.[u.name],0,300,wait);
    const choices=faces(ctx,result,u,{active,offset,busy:opts.busy});
    return {u,choices,offset,active,wait};
  });
  const match=assign(list.map(({u,choices})=>{
    const pin=opts.land?.[u.name];
    return pin?choices.filter(p=>p.id===pin):choices;
  }),cap);
  for(const item of list){
    item.pick=match.rows.find(p=>p.u===item.u);
    item.pin=opts.land?.[item.u.name]||'';
    item.blocked=match.rows.filter(p=>p.u!==item.u).map(p=>p.key);
  }
  return {squad,cap,medic,list,match};
}

const api={D,atTile:C.atTile,prepare,formation,settings,paths,loads,combine,keep,materialize,schedule,gates,where,walk,advance,limits,endCrew,reserve,mains,healing,healTargets,doctors,fireTest,clinic,touches,countAt,ratio,demand,hazards,pass,faces,position,assign,deploy};
if(node)module.exports=api;
else root.LensSermon=api;
})(globalThis);
