(function(root){
'use strict';
// A manual checkpoint on the first board of 授法. Times in this file
// are integer frames from this boat's HP threshold, including spawn.
const node=typeof module==='object'&&module.exports;
const U=node?require('./sermon'):root.LensSermon;
const F=node?require('./ferry'):root.LensFerry;
const {fr,FPS}=F,EPS=1e-8;
const bits=j=>1<<j,priority=j=>1<<(9-j);
const frame=(n,lo,hi)=>{
  if(!Number.isInteger(n)||n<lo||n>hi)throw RangeError('时刻超出本趟范围');
  return n;
};
const deposit=(cfg,money,frames)=>Math.min(cfg.wallet.cap,money+cfg.wallet.rate*frames/FPS);
const sailing=(cfg,i)=>({stacks:cfg.stacks,shadow:cfg.shadow[i]||[]});
const launch=(w,people,opts)=>F.sail(w.lane,people.map(p=>({at:p.name,deployed:p.time-w.lane.spawn})),opts);
function point(plan,i,index,options={}){
  const w=plan.waves[i];
  let cfg=plan.cfg;
  const missed=w?.people[index];
  if(!missed||!Number.isInteger(index)||!Number.isInteger(i))throw RangeError('找不到这一步');
  const receipt=plan.receipt;
  if(receipt&&(i<receipt.i||i===receipt.i&&index<receipt.length))throw RangeError('不能修改已确认的操作');
  const past=plan.waves.slice(0,i),fixed=w.people.slice(0,index);
  const paid=new Set(fixed.concat(past.flatMap(v=>v.people)).map(p=>p.j));
  if(options.card!=null){
    const prices=cfg.prices.slice();
    for(const [name,price] of Object.entries(options.card)){
      const j=cfg.crew.findIndex(u=>u.name===name);
      if(j<0||paid.has(j)||receipt?.gone.includes(name))throw RangeError('请核对待上船的干员');
      if(!Number.isInteger(price)||price<0||price>999)throw RangeError('请核对卡片费用');
      prices[j]=price;
    }
    cfg={...cfg,prices};
  }
  const flight=launch(w,fixed,{...sailing(cfg,i),record:true});
  const spot=flight.sites.find(p=>p.name===missed.name);
  const close=w.lane.spawn+spot.out-1;
  const now=frame(options.now??close+1,missed.time,flight.finish);
  const wait=frame(options.wait??fr(.8),0,fr(10));
  const margin=frame(options.margin??fr(.3),0,fr(1.5));
  const last=fixed.at(-1);
  const resume=receipt?.i===i&&receipt.length===fixed.length;
  const estimate=resume?deposit(cfg,receipt.money,now-receipt.now):
    deposit(cfg,last?.bank??w.money,now-(last?.time||0));
  const custom=options.dp!=null;
  const money=custom?options.dp:estimate;
  if(!Number.isFinite(money)||money<0||money>cfg.wallet.cap)throw RangeError('请核对当前费用');
  const expected=w.people.slice(index+1);
  const go=now+wait;
  const unchanged=launch(w,fixed.concat(expected.filter(p=>p.time>=go)),sailing(cfg,i));
  const old=expected.map(p=>{
    const stop=unchanged.sites.find(q=>q.name===p.name);
    return {u:p.u.name,j:p.j,site:p.name,time:p.time,late:p.time<go,
      closes:w.lane.spawn+stop.out-1,boarded:stop.selected};
  });
  const gone=[...new Set([...(receipt?.gone||[]),...(options.excluded||[])])];
  const blocked=new Set([...(cfg.locked[i]||[]),...(receipt?.i===i?receipt.blocked:[]),...(options.blocked||[])]);
  // Slots visible now exclude operators already deployed who have yet
  // to leave the board. Their slots return on embarkation. Keep other
  // unobserved occupations fixed for this trip only.
  const pending=fixed.filter(p=>p.depart>now).length;
  const slots=options.slots;
  if(slots!=null&&(!Number.isInteger(slots)||slots<0||slots+pending>cfg.cap))
    throw RangeError('请核对空位数和已部署人数');
  const ceiling=options.limit==null?cfg.flex:frame(options.limit,0,cfg.flex);
  const limit=Math.min(ceiling,slots==null?(receipt?.i===i?receipt.limit:cfg.flex):slots+pending);
  const guards=[...(receipt?.i===i?receipt.guards:[]),...(options.guards||[])];
  for(const h of guards)if(!w.lane.sites.some(q=>q.name===h.site)||!Number.isInteger(h.at)||h.at<0)
    throw RangeError('请核对需要避开的格子和时刻');
  guards.sort((a,b)=>a.at-b.at);
  return {i,index,w,missed,cfg,fixed,past,flight,now,close,old,wait,margin,go,guards,
    money,estimate,custom,gone,blocked,limit,slots,pending,paid};
}
function eligible(cfg,p,j,i){
  const pin=cfg.pins[j];
  return !!cfg.crew[j].op.high===(p.type==='high')&&(!pin||pin.boat===i&&(!pin.at||pin.at===p.name));
}
function priceTime(cfg,bank,cost){
  const gap=cost+cfg.reserve-bank;
  if(gap<=EPS)return 0;
  if(cost+cfg.reserve>cfg.wallet.cap+EPS||!cfg.wallet.rate)return Infinity;
  return fr(gap/cfg.wallet.rate);
}
function preference(a,b){
  return b.pinned-a.pinned||b.count-a.count||b.priority-a.priority||b.rank-a.rank||b.stable-a.stable||a.at-b.at||b.dp-a.dp;
}
// Keep labels for previously paid slots exactly as recorded. For a new
// first passenger only, a late placement can change the rest of the
// trajectory. Subsequent pickups do not change speed a second time.
function available(cp,offer){
  const {w,i,cfg,fixed,now,margin,go,limit,blocked}=cp;
  const lane=w.lane,spawn=lane.spawn;
  const earlier=cp.past.flatMap(v=>v.people);
  const mask=list=>list.reduce((m,o)=>m|bits(o.j),0);
  const root={at:w.start,mask:mask(earlier),count:earlier.length,
    dp:w.money,cost:earlier.reduce((a,p)=>a+p.price,0),
    rank:earlier.reduce((a,p)=>a+priority(p.j),0),pinned:earlier.filter(p=>cfg.pins[p.j]).length};
  const locked=cp.gone.reduce((m,name)=>{
    const j=cfg.crew.findIndex(u=>u.name===name);
    return j<0?m:m|bits(j);
  },0);
  const stays=new Map(),opts=sailing(cfg,i);
  function visit(people,flight,bank,t,used){
    const finish=flight.finish;
    const left=deposit(cfg,bank,finish-t);
    const choice={i,orders:people,finish,reset:{now,money:cp.money,length:fixed.length}};
    const row={parent:root,choice,at:w.start+finish+cfg.extra[i],
      mask:used,count:root.count+people.length,
      dp:deposit(cfg,left,cfg.extra[i]),
      cost:people.reduce((n,p)=>n+p.price,root.cost),
      pinned:root.pinned+people.filter(p=>cfg.pins[p.j]).length,
      rank:people.reduce((n,p)=>n+priority(p.j),root.rank)};
    offer(row);
    if(!limit||people.length>=F.D.boat.seats)return;
    const last=people.at(-1),tail=last?.pos[0]??-1;
    const busy=people.filter(p=>p.depart>t).map(p=>p.depart).sort((a,b)=>a-b);
    const slot=busy.length<limit?t:busy[busy.length-limit];
    const earliest=Math.max(go,slot,last?last.time+cfg.spacing:0);
    for(const p of flight.sites){
      if(p.x<=tail||blocked.has(p.name))continue;
      // A deployment on the last contact frame still qualifies. Never
      // use the slower trajectory caused by the very action being tested.
      const deadline=spawn+p.out-1;
      if(earliest+margin>deadline)continue;
      for(let j=0;j<cfg.crew.length;j++){
        if((locked|used)&bits(j)||!eligible(cfg,p,j,i))continue;
        const u=cfg.crew[j],price=cfg.prices[j],ready=cfg.ready[j];
        const possible=Math.max(earliest,ready-w.start,t+priceTime(cfg,bank,price));
        if(possible+margin>deadline)continue;
        let time=Math.max(possible,Math.min(deadline-margin,spawn+p.contact-cfg.lead));
        // Only a late first pick changes the remainder of the route.
        // At the instant of contact the mark has already started. Move
        // the actual deployment beyond the hazard plus nine frames.
        for(const h of cp.guards){
          if(h.site!==p.name||time>h.at)continue;
          if(Math.max(spawn+p.contact+3,time+10)>h.at)time=h.at+fr(.3);
        }
        if(time+margin>deadline)continue;
        const balance=deposit(cfg,bank,time-t)-price;
        if(balance+EPS<cfg.reserve)continue;
        let next=flight;
        if(!people.length){
          const key=p.name+'/'+time;
          if(!stays.has(key))stays.set(key,launch(w,[{name:p.name,time}],opts));
          next=stays.get(key);
        }
        const contact=Math.max(time,spawn+p.contact);
        const depart=Math.max(contact+3,time+10);
        const action={j,u,name:p.name,pos:p.pos,high:p.type==='high',price,ready,prior:cfg.before[j],
          time,entry:spawn+p.entry,contact,depart,deadline};
        visit(people.concat(action),next,balance,time,used|bits(j));
      }
    }
  }
  visit(fixed,cp.flight,cp.money,now,mask(fixed)|root.mask);
  return locked;
}

function repair(ctx,plan,i,index,opts={}){
  const cp=point(plan,i,index,opts),{cfg}=cp;
  const ready=Math.max(0,...cfg.ready);
  const chosen=plan.sent.map(p=>[p.j,p.boat+'/'+p.name]);
  const seats=new Map(chosen);
  const same=q=>q.orders.filter(p=>seats.get(p.j)===q.i+'/'+p.name).length;
  const initial=new Map();
  let visited=0;
  const locked=available(cp,row=>{
    visited++;
    row.stable=same(row.choice);
    U.keep(initial,row,ready);
  });
  let rows=Array.from(initial.values()).flat();
  for(let k=i+1;k<3;k++){
    const next=new Map(),{masks}=U.loads(ctx,cfg,k);
    for(const prev of rows){
      for(const [bits,choices] of masks){
        if((locked|prev.mask)&bits)continue;
        for(const choice of choices){
          visited++;
          const add=U.combine(prev,choice,cfg);
          if(!add)continue;
          add.stable=prev.stable+same(choice);
          U.keep(next,add,ready);
        }
      }
    }
    rows=Array.from(next.values()).flat();
  }
  const wants=new Set(opts.priority||[]);
  for(const row of rows){
    row.priority=cfg.crew.reduce((count,u,j)=>count+Number(wants.has(u.name)&&!!(row.mask&bits(j))),0);
  }
  const best=rows.sort(preference)[0];
  const after=U.materialize(ctx,cfg,best,visited,cp.past);
  after.receipt={i,length:index,money:cp.money,now:cp.now,limit:cp.limit,guards:cp.guards,blocked:[...cp.blocked],gone:cp.gone};
  const wave=after.waves[i],due=wave.people.slice(index);
  const moves=cfg.crew.flatMap((u,j)=>{
    const a=plan.sent.find(o=>o.j===j),b=after.sent.find(o=>o.j===j);
    if(!a&&!b||a&&b&&a.boat===b.boat&&a.name===b.name&&a.time===b.time)return [];
    return [{u:u.name,j,a,b}];
  });
  const delay=after.ko-plan.ko;
  const end=wave.shift-wave.start;
  return {cp,after,due,moves,delay,end,visited};
}
function compare(ctx,plan,i,index,opts={},grid=[0,.5,.8,1,2,3,4,5,6,8]){
  return grid.map(value=>{
    const r=repair(ctx,plan,i,index,{...opts,wait:fr(value)});
    const next=r.due[0];
    return {wait:fr(value),count:r.after.count,well:r.after.pinned,next:next?{name:next.u.name,at:next.name,time:next.time}:null,
      missed:r.after.missed.map(v=>v.u.name),delay:r.delay};
  });
}

// The lightning point is unknowable before the warning. Report an
// overlapping timestamp only, without assigning hit probabilities. Fire
// accounts use the selected medic/attack assumptions on the first board.
function risks(ctx,z){
  const rows=[];
  for(const wave of z.k.trips){
    for(const [index,q] of wave.people.entries()){
      const events=U.hazards(ctx,z.files[0],q.pos,q.u).events;
      const hp=U.atTile(q.u,ctx.board,q.pos).v.hp;
      const times=new Map();
      const add=(t,kind,value)=>{
        const at=t-wave.start;
        if(at<q.time||at>=q.depart)return;
        if(!times.has(t))times.set(t,{t,at,site:q.name,index,boat:wave.i,q,hp,fire:0,storm:false,kinds:[]});
        const e=times.get(t);
        if(!e.kinds.includes(kind))e.kinds.push(kind);
        if(value==null)e.storm=true;
        else e.fire+=value;
      };
      for(const e of events)add(e.t,e.kind,e.damage);
      for(const e of z.k.storms)add(e.hit,'阵雷');
      rows.push(...times.values());
    }
  }
  return rows.sort((a,b)=>a.t-b.t);
}

const api={point,available,repair,compare,risks};
if(node)module.exports=api;
else root.LensFerryRepair=api;
})(globalThis);
