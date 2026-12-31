(function(root){
'use strict';
// The Crown pair. All coordinates refer to tile centres. Zero in the
// second phase means the first targetable frame after immunity wears off.
const node=typeof module==='object'&&module.exports;
const D=node?require('./crown-data'):root.RLCrownData;
const P=node?require('./planner'):root.LensPlanner;
const S=node?require('./schedule'):root.LensSchedule;
const T=node?require('./transit'):root.LensTransit;
const C=node?require('./combat'):root.LensCombat;
const E=node?require('./engine'):root.Engine;
const FPS=30,EPS=1e-8;
const frames=t=>Math.ceil(t*FPS-EPS);
const bound=(n,a,b)=>Math.min(b,Math.max(a,n));
const dir=[[1,0],[0,1],[-1,0],[0,-1]];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function bucket(pos,sage){
  const d=dist(pos,sage);
  let z=0;
  while(z<D.distance.length&&d>D.distance[z]+EPS)z++;
  return {d,z,taken:D.taken[z],outgoing:D.dealt[z],rate:D.rates[z]};
}
const blinkFrames=frames(D.rebirth),targetFrames=blinkFrames+7*FPS;
const awake=frames(12.3)-targetFrames;
const legal=(grid,[x,y])=>{
  const c=grid[y]?.[x];
  return !!c&&!('#^TMO'.includes(c));
};
const skillId=u=>u.name+u.c.skill;
const profile=u=>D.skills[skillId(u)];
const pullers=crew=>crew.filter(u=>profile(u));
const forPair=scene=>!!D.boards[scene?.board?.id];

// A single unobstructed hook. Apply friction before the impulse. A tile
// bonus changes the strength table index but never the duration.
function pull(start,base,facing,ballistic,terrain,weight,grid){
  const grade=ballistic-weight,rank=grade+terrain;
  const force=[0,2,10,40,42,44,46][bound(rank,-3,3)+3];
  const tether=grade< -1?15:30;
  const aim=dir[facing].map((v,i)=>base[i]+.5*v);
  const distance=dist(aim,start);
  const dx=(aim[0]-start[0])/(distance||1),dy=(aim[1]-start[1])/(distance||1);
  const path=[];
  let s=0,v=0,stop='rest',pos=start;
  if(!force||distance<EPS||dist(start,base)<=.6708)stop=force?'near':'weak';
  else for(let i=0;i<120;i++){
    if(i>=tether&&Math.abs(v)<=.1+EPS)break;
    const x=distance-s;
    const acceleration=i<tether?force*Math.sign(x)*(x/distance)**4:0;
    v=Math.sign(v)*Math.max(0,Math.abs(v)-4.905/FPS)+acceleration/FPS;
    const next=s+v/FPS,p=[start[0]+next*dx,start[1]+next*dy];
    // Contact with a wall invalidates the landing, even if the first
    // part of the pull looks attractive. No sliding along corners.
    if(grid&&!legal(grid,T.center(p))){stop='wall';break;}
    pos=p;path.push(p);s=next;
    if(i<tether&&dist(pos,base)<=.6708){stop='near';break;}
  }
  return {path,pos,delta:dist(start,pos),force,weight,rank,tether,terrain,ballistic,stop};
}

function group(rows){
  const table=new Map();
  for(const q of rows){
    const n=q.enemy.name;
    if(!table.has(n))table.set(n,{name:n,count:0,first:q.spawn,last:q.spawn,arrival:null});
    const r=table.get(n);
    r.count++;
    r.first=Math.min(r.first,q.spawn);
    r.last=Math.max(r.last,q.spawn);
    if(q.goal&&Number.isFinite(q.eta))r.arrival=Math.min(r.arrival??Infinity,q.eta);
  }
  return Array.from(table.values()).sort((a,b)=>a.first-b.first);
}
function extras(view,name){
  const trigger=view.board.extra.findIndex(([id])=>id==='branch_skztxy_'+name);
  if(trigger<0)throw Error('找不到相应的双王增援');
  const {routes:rows,rides}=T.assemble(view,{trigger});
  return {trigger,rides,count:rows.length,groups:group(rows),
    returns:rows.filter(r=>r.enemy.sarkaz).map(r=>frames(r.spawn))};
}
function prepare(scene,crew=[],opts={}){
  if(!forPair(scene))throw Error('请先选择朝谒或魂灵朝谒');
  const {board,view}=scene,map=D.boards[board.id];
  const index=board.units.findIndex(e=>e.id==='2081_skztxs');
  const enemy=E.unitStats(view,index);
  const chaos=opts.confusion??(view.fx.burden>0||view.fx.details.some(s=>s.includes('思维混乱')));
  const normal=extras(view,'normal'),end=extras(view,chaos?'final_hard':'final');
  const angel=crew.find(u=>u.name==='安洁莉娜');
  const passive=angel?.gear?.code==='ISW-A'?1:0;
  const seconds=angel?.c.skill===3?Math.max(0,angel.skill?.duration||0):0;
  // Rebase the second wave on the flash rather than the table's
  // conditional wave-clear estimate.
  const second={...board,waves:board.waves.slice(1,2)};
  const wave=S.follow(second,{hard:view.hard,relics:view.relics.map(r=>r.name)});
  const onChange=wave.events.filter(e=>!e.friendly).map(e=>T.travel(board,e,E.unitStats(view,e.id),{}));
  return {scene,crew,board,map,enemy,normal,end,chaos,passive,seconds,angel,change:group(onChange)};
}


// Start from the actual DP remaining after the first kill. Use a single
// wallet from then on. Hook + gravity have a common deadline, so warm the
// slower skill first. Counters are in phase-2 seconds and may be negative.
function warm(u){
  return Math.max(u.freeze||0,u.skill?.delay??0);
}
function spend(ctx,team,options){
  let wallet=C.budget(ctx.scene.view,ctx.crew,{dp:options.dp??40,rate:options.rate});
  const list=[];
  const ready=options.charged!==false;
  for(const u of team){
    if(ready){list.push({u,at:-40,ready:0,bank:null});continue;}
    const pay=C.pay(wallet,{u},0,.8);
    if(!pay){
      list.push({u,at:Infinity,ready:Infinity,bank:0});
      continue;
    }
    wallet=pay;
    const at=pay.at-targetFrames/FPS;
    list.push({u,at,ready:at+warm(u),bank:pay.dp});
  }
  return {list,dp:wallet.dp,at:wallet.at,rate:wallet.rate};
}
function priority(u,v){
  return warm(v)-warm(u)||u.v.dp-v.v.dp||u.name.localeCompare(v.name,'zh-CN');
}
function support(ctx,loc,opts){
  const team=loc?[loc.u]:[];
  const angel=!!(loc&&opts.angel!==false&&(ctx.passive||ctx.seconds));
  if(angel)team.push(ctx.angel);
  const call=spend(ctx,team.sort(priority),opts);
  const earliest=Math.max(0,...call.list.map(p=>p.ready));
  const hit=opts.charged===false?Math.max(opts.hit??1,earliest+1):opts.hit??1;
  return {team,call,angel,hit,angelAt:Math.max(0,hit-1),insufficient:!Number.isFinite(hit)||
    team.length+(opts.reserve||0)>ctx.scene.view.cap};
}


// Hookmasters can stand on both low and high tiles.
function hooks(ctx,u){
  if(!u||!profile(u))return [];
  const {map,scene,board}=ctx,key=T.tileKey(map.blink),result=[];
  for(const p of scene.spaces){
    if(p.key===key||p.key===T.tileKey(map.sage))continue;
    for(let facing=0;facing<4;facing++){
      const shape=P.keys(board,u.active,p.pos,facing);
      if(!shape.has(key))continue;
      result.push({...p,u,dir:facing,shape,terrain:p.terrain==='b'?1:0});
    }
  }
  return result;
}
function barrage(loc,options={}){
  if(!loc)return [];
  const {u}=loc,skill=profile(u);
  const count=bound(Math.trunc(options.count??12),1,30);
  let interval=0,n=1;
  if(skill.base_attack_time!=null){
    interval=Math.max(1,Math.round((u.v.seconds+skill.base_attack_time)*100/Math.min(600,u.v.speed+(options.hookSpeed||0))*FPS));
    n=Math.ceil(Math.max(0,(u.skill.duration-.5)*FPS)/interval);
  }else if(skill.hit_interval){
    interval=frames(skill.hit_interval);
    n=Math.floor(skill.hit_duration/skill.hit_interval);
  }
  const first=frames(bound(options.hit??1,0,D.limit));
  return Array.from({length:Math.min(n,count)},(_,i)=>first+i*interval);
}
function nextPull(ctx,loc,pos,options,t){
  const {u}=loc,rank=u.c.rank,skill=profile(u);
  const mod=u.name==='歌蕾蒂娅'&&u.gear?.code==='HOK-Y'&&dist(pos,loc.pos)>2.5+EPS;
  const force=skill.force[rank-1]+(mod?1:0);
  const start=frames(options.angelAt??0),on=options.angel!==false;
  const active=on&&t>=start&&t<start+frames(ctx.seconds);
  const weight=bound(D.weight-(on?ctx.passive:0)-Number(active)-(options.lighter?1:0),0,D.weight);
  return {...pull(pos,loc.pos,loc.dir,force,loc.terrain,weight,ctx.board.grid),start:pos,t,mod,active};
}
function displacement(ctx,loc,opts={}){
  const {map}=ctx,order=support(ctx,loc,opts);
  const inputs={...opts,hit:order.hit,angelAt:order.angelAt};
  const attempts=order.insufficient?[]:barrage(loc,inputs);
  const hooks=[],skips=[],spans=[],path=[];
  let pos=opts.actual||map.blink,invalid=order.insufficient;
  if(!legal(ctx.board.grid,T.center(pos)))throw Error('落点不在可通行的地面');
  function take(t,p){
    path[t]=p;
    const x=bucket(p,map.sage),k=T.tileKey(p),last=spans.at(-1);
    if(!last||last.z!==x.z||last.key!==k)spans.push({...x,key:k,t});
  }
  take(0,pos);
  let until=0;
  for(const t of attempts){
    if(t<until){invalid=true;skips.push([t,'拖拽尚未结束']);continue;}
    if(!loc.shape.has(T.tileKey(pos))){skips.push([t,'已离开技能范围']);continue;}
    if(opts.missFirst&&!hooks.length&&!skips.length){skips.push([t,'首钩落空']);continue;}
    const p=nextPull(ctx,loc,pos,inputs,t);
    if(p.stop==='wall')invalid=true;
    hooks.push(p);
    if(!p.force||!p.path.length)break;
    let j=path.length;
    while(j<=t)path[j++]=pos;
    for(const z of p.path)take(j++,z);
    pos=p.pos;
    until=t+Math.max(p.path.length,p.tether);
    if(p.stop==='wall'||p.stop==='near')break;
  }
  return {loc,order,attempts,hooks,skips,pos,invalid,path,spans,landed:bucket(pos,map.sage)};
}


// Contract the displacement toward the anchor for a conservative sensitivity
// check. The underlying trajectory stays unchanged for range tests.
function scaled(pos,sage,margin){
  const d=dist(pos,sage);
  if(!margin||d<=1)return bucket(pos,sage);
  return bucket(pos.map((v,i)=>sage[i]+(v-sage[i])*Math.max(1,d-margin)/d),sage);
}
function timeline(ctx,path,options={}){
  const until=frames(bound(options.until??100,1,D.limit)),pulse=D.pulse;
  const lag=Number.isFinite(options.clear)?frames(bound(options.clear,.5,180)):null;
  const delay=frames(bound(options.wait??0,0,D.limit));
  const margin=bound(options.margin??0,0,.5);
  const previous=bound(Math.trunc(options.previous||0),0,30);
  const hp=ctx.enemy.health,base=ctx.enemy.mitigation;
  const dps=bound(options.dps??0,0,5000000),pure=bound(options.pure??0,0,5000000);
  const pulses=[],spans=[],schedule=new Map(),checkpoints=[];
  const account=(frame,count)=>schedule.set(frame,(schedule.get(frame)||0)+count);
  for(const [at,num] of options.returns||[]){
    if(at>=0&&at<=D.limit&&num>0)account(frames(at),Math.min(999,Math.floor(num)));
  }
  let at=0,p=path.path[0],k=scaled(p,ctx.map.sage,margin),meter=bound(options.sp??0,0,99.99)*FPS;
  let events=0,exposure=0,stock=0,fall=null,cap=null,back=0;
  const addSpan=t=>spans.push({...k,t,key:T.tileKey(p),exposure});
  addSpan(0);
  for(let t=0;t<=until;t++){
    if(t>0){
      if(t>awake)meter+=k.rate;
      if(t>delay){
        exposure+=k.taken*base*(T.shaded(ctx.scene.zone,T.tileKey(p),t/FPS) ? .5:1)/FPS;
        stock+=1/FPS;
      }
    }
    const more=schedule.get(t)||0;
    if(more){meter+=more*pulse.gain*FPS;back+=more;}
    if(t>=awake&&meter>=pulse.sp*FPS-EPS){
      const scale=Math.min(pulse.cap,pulse.initial+pulse.step*(previous+events));
      pulses.push({t,scale,damage:Math.round(scale*pulse.atk),exposure,stock,back,
        threshold:exposure>0?Math.ceil(Math.max(0,hp-stock*pure)/exposure):null});
      events++;meter=0;
      if(lag!==null)for(const spawn of ctx.normal.returns)account(t+spawn+lag,1);
    }
    if(fall===null&&exposure*dps+stock*pure>=hp-EPS)fall=t;
    if(!(t%FPS)||t===until||fall===t||pulses.at(-1)?.t===t)
      checkpoints.push({t,exposure,stock,sp:meter/FPS,life:Math.max(0,hp-exposure*dps-stock*pure)});
    const next=path.path[t];
    if(next&&next!==p){
      p=next;
      const z=scaled(p,ctx.map.sage,margin);
      if(z.z!==k.z||T.tileKey(p)!==spans.at(-1).key){k=z;addSpan(t);}
    }
    at=t;
  }
  if(at===frames(D.limit)&&fall===null)cap=D.penalty;
  const active=pulses.filter(r=>fall===null||r.t<=fall);
  const incoming=active.length*ctx.normal.count+(fall==null?0:ctx.end.count);
  return {path,pulses,active,spans,until,exposure,stock,fall,cap,incoming,back,
    required:exposure>0?Math.ceil(Math.max(0,hp-stock*pure)/exposure):null,
    checkpoints,final:scaled(path.path[Math.min(at,path.path.length-1)],ctx.map.sage,margin),
    hp,remaining:Math.max(0,hp-dps*exposure-stock*pure)};
}
function reportAt(line,time){
  const t=bound(frames(time),0,line.until);
  const pos=line.path.path[Math.min(line.path.path.length-1,t)];
  const snapshot=line.checkpoints.findLast(v=>v.t<=t);
  const span=line.spans.findLast(v=>v.t<=t);
  return {pos,span,snapshot};
}


// Never select a tile on the strength of a single threshold crossing. The
// secondary checks use a displacement shortfall and losing the first hook.
function rank(ctx,u,opts={}){
  const clock={...opts,until:Math.min(opts.until||100,150)};
  const base=timeline(ctx,displacement(ctx,null,opts),clock);
  const table=[];
  const score=r=>r.exposure/base.exposure;
  if(!u||!base.exposure)return {base,table,suggested:null};
  const control={...clock,margin:.10};
  for(const loc of hooks(ctx,u)){
    const path=displacement(ctx,loc,opts);
    if(path.invalid)continue;
    const central=timeline(ctx,path,clock),short=timeline(ctx,path,control);
    const late=timeline(ctx,displacement(ctx,loc,{...opts,missFirst:true}),control);
    const start=path.hooks[0];
    const improvement=score(short);
    const value=improvement*.6+score(central)*.2+score(late)*.2;
    const need=path.hooks.find(p=>p.delta>.01);
    const id=loc.key+'/'+loc.dir;
    table.push({loc,path,id,central,short,late,start,improvement,value,need});
  }
  table.sort((a,b)=>b.value-a.value||b.improvement-a.improvement||
    b.central.final.d-a.central.final.d||b.loc.terrain-a.loc.terrain||
    a.loc.key-b.loc.key||a.loc.dir-b.loc.dir);
  const suggested=table.find(q=>q.improvement>1.01&&q.need)||null;
  return {base,table,suggested};
}

const api={FPS,D,spend,priority,support,awake,blinkFrames,targetFrames,bucket,pull,profile,pullers,forPair,prepare,hooks,barrage,displacement,scaled,timeline,reportAt,rank};
if(node)module.exports=api;
else root.LensCrown=api;
})(globalThis);
