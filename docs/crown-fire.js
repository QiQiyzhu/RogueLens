/* Compare reachable fire positions on the returned boss. No assumption
 * of a clear first phase, free deployment, protection from adds or healing. */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const Q=node?require('./crown'):root.LensCrown;
const L=node?require('./lotus'):root.LensLotus;
const V=node?require('./crown-truth'):root.LensCrownTruth;
const Y=node?require('./crown-relay'):root.LensCrownRelay;
const P=node?require('./planner'):root.LensPlanner;
const T=node?require('./transit'):root.LensTransit;
const {FPS}=Q;
const supported=new Set(['蕾缪安3','提丰2','提丰3','逻各斯3','维什戴尔3','玛恩纳3',
  '艾雅法拉3','银灰3','煌2','寒芒克洛丝2','能天使3','鸿雪3','风笛3','阿米娅1','乌尔比安2','阿斯卡纶2']);
const canUse=u=>!!V.who(u)||supported.has(u.name+u.c.skill);
const hasAngel=(ctx,path,opts)=>!!(path.loc&&opts.angel!==false&&(ctx.passive||ctx.seconds));
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const seconds=(t)=>t/FPS;


// Conservative: the party never fires at the seats in a boss-only drill.
// Move route clocks into the frame of the phase transition. Waiting does
// not count as movement, so leave moveFrom/moveTo unchanged.
function carriers(ctx,line,opts){
  if(!ctx.board.karma||opts.carriers===false)return [];
  const result=[];
  function add(rows,offset){
    for(const r of rows){
      const windows=[];
      for(const w of r.intervals){
        const start=w.start+offset,end=w.end+offset;
        if(end< -Q.targetFrames/FPS||start>seconds(line.until))continue;
        windows.push({...w,start,end});
      }
      if(windows.length)result.push({index:result.length,intervals:windows});
    }
  }
  add(ctx.scene.rides,-(opts.killed??80)-Q.targetFrames/FPS);
  for(const pulse of line.pulses)add(ctx.normal.rides,seconds(pulse.t));
  return result;
}

function setup(ctx,path,opts={}){
  const line=Q.timeline(ctx,path,opts),angel=hasAngel(ctx,path,opts);
  const reserve=clamp(Math.trunc(opts.reserve||0),0,ctx.scene.view.cap);
  const places=ctx.scene.spaces.filter(p=>p.key!==path.loc?.key);
  const changes=Y.breaks(path,opts);
  const count=Math.max(0,ctx.scene.view.cap-reserve-Number(angel)-Number(!!path.loc)+changes.length);
  const positions=path.path.map(pos=>({x:pos[0],y:pos[1],key:T.tileKey(pos),
    taken:Q.scaled(pos,ctx.map.sage,opts.margin||0).taken}));
  // Each target tile contributes its actual dwell time to angular pruning.
  const dwell=new Map();
  for(let j=0;j<line.spans.length;j++){
    const s=line.spans[j],n=line.spans[j+1]?.t??line.until;
    dwell.set(s.key,(dwell.get(s.key)||0)+(n-s.t)*s.taken);
  }
  const rides=carriers(ctx,line,opts),risk=opts.tactics?Y.arrival(rides):null;
  return {ctx,path,opts,line,positions,places,dwell,count,angel,reserve,changes,rides,risk};
}

function scoreShot(set,m,over={}){
  const {ctx,opts,line,positions}=set;
  const picks=m.map(v=>v.spec.u);
  if(!opts.order)picks.sort(Q.priority);
  const deploy=Y.schedule(set,picks);
  const moves=m.map(p=>{
    const u=p.spec.u,slot=deploy.list.find(q=>q.u.name===u.name);
    const start=opts.charged===false?slot.at+Math.max(.33,u.freeze||0):0;
    const cast=p.spec.canPress?
      Math.max(slot.ready,opts.wait||0,p.hold||0)+(over.delay||0):null;
    const notBefore=Math.max(opts.wait||0,p.hold||0);
    return {...p,at:slot.at,start:Math.max(0,start),cast,notBefore};
  });
  const support=deploy.list.slice(0,set.path.order.team.length).map(({u,at})=>
    ({u,at,key:u.name===set.path.loc.u.name?set.path.loc.key:freeAngel(set,moves)?.key}));
  if(opts.tactics)Y.effects(set,support);
  const custom=moves.some(m=>m.spec.powerKit);
  const ground=custom?ctx.scene.spaces.filter(p=>p.type==='ground'):null;
  const shot=L.focus(moves,ctx.enemy,positions,line.pulses,{mod:ctx.scene.view.m,tactics:opts.tactics,
    rules:custom?V:null,ground,deploy,changes:set.changes,board:ctx.board,zone:ctx.scene.zone,
    castDelay:over.delay||0,second:opts.second!==false,land:T.center(set.path.pos),risk:set.risk,tokenDelay:over.delay||0,
    support,rides:set.rides,prelude:Q.targetFrames,cold:opts.charged===false,recover:opts.recover,steps:line.until,output:over.output,
    record:over.record,seed:over.seed});
  const lastPull=set.path.hooks.at(-1);
  const stop=lastPull?(lastPull.t+lastPull.path.length)/FPS:0;
  const cut=!!set.path.invalid||shot.support.some(p=>p.dead&&(p.end<stop||p.lateRetreat||p.leave!==Infinity&&p.end<seconds(p.leave)))||
    deploy.list.some(p=>!Number.isFinite(p.at))||deploy.core?.at===Infinity||
    (m.some(p=>p.leave!=null)&&(!Y.separated(set,deploy,m)||shot.party.some(p=>p.lateRetreat)));
  return {...shot,deploy,cut};
}

// Merge identical coverage at each tile. Keep distinct distance bands for
// range-dependent talents, and exact axial alignment for axial hits.
function choices(set,u){
  const spec=V.describe(L.describe(u)),all=new Map(),end=set.path.pos;
  if(V.medic(u))return V.pairTiles(set,spec);
  const distance=m=>Math.hypot(m.pos[0]-end[0],m.pos[1]-end[1]);
  for(const place of set.places){
    if((place.type==='high')!==u.op.high)continue;
    for(let dir=0;dir<4;dir++){
      const m=P.shape(set.ctx.scene,spec,place,dir);
      const code=[];
      let idle=0,active=0;
      for(const [k,frames] of set.dwell){
        const a=Number(m.idle.has(k)&&spec.idle.attack);
        const b=Number(m.active.has(k)&&spec.active.attack);
        idle+=a*frames;active+=b*frames;
        const [x,y]=T.cell(k);
        code.push(a+2*b+(spec.kind==='line'&&(x===m.pos[0]||y===m.pos[1])?4:0));
      }
      if(!idle&&!active)continue;
      const id=m.key+'/'+code.join(',');
      if(!all.has(id))all.set(id,{...m,coverage:active+.35*idle});
    }
  }
  const ordered=[...all.values()].sort((a,b)=>b.coverage-a.coverage||
    (spec.kit.gear.max_dist?distance(b)-distance(a):distance(a)-distance(b))||a.key-b.key);
  const seen=new Set(),keep=[];
  for(const m of ordered){
    if(!seen.has(m.key)){seen.add(m.key);keep.push(m);}
    if(keep.length===7)break;
  }
  return Y.diversions(set,ordered,keep);
}
const merit=(shot,set)=>shot.cut?-1:shot.damage/set.ctx.enemy.health+
  (shot.fall===null?0:.3*(1-shot.fall/seconds(set.line.until)));

function freeAngel(set,moves){
  return set.angel?Y.angle(set,moves):null;
}
function rightOf(moves,m){
  return moves.every(q=>!V.conflict(q,m)&&q.spec.u.name!==m.spec.u.name);
}
function build(set){
  const pool=[],solo=[],{ctx}=set;
  const holds=[0];
  const settle=seconds(set.path.path.length-1);
  if(settle>1&&settle<24)holds.push(settle);
  const units=ctx.crew.filter(canUse);
  for(const u of units){
    const options=choices(set,u),cache=new Map();
    const keys=[...set.dwell.keys()];
    const list=[];
    for(const m of options){
      let best=null;
      for(const hold of holds){
        const event={...m,hold};
        // Distance-sensitive launchers must be recomputed at each tile.
        const vary=m.spec.powerKit||set.rides.length||m.spec.kit.gear.max_dist||m.spec.kind==='line';
        const sig=keys.map(k=>+m.idle.has(k)+2*m.active.has(k)).join('')+'/'+hold+'/'+(vary?m.key:'')+'/'+(m.core?.key??'');
        if(!cache.has(sig))cache.set(sig,scoreShot(set,[event]));
        const shot=cache.get(sig),value=merit(shot,set);
        if(shot.damage&&(!best||value>best.value))best={event,shot,value};
      }
      if(best)list.push(best);
    }
    list.sort((a,b)=>b.value-a.value);
    if(list.length)solo.push(list[0]);
    pool.push(...list);
  }
  pool.sort((a,b)=>b.value-a.value);
  solo.sort((a,b)=>b.value-a.value);
  // Try starting from each independent favourite. Let each unit take an
  // alternate tile if a higher scoring ally already occupies its first.
  let best=null;
  if(set.count)for(const first of solo){
    const moves=[];
    for(const {event} of [first,...pool]){
      if(moves.length===set.count)break;
      if(!rightOf(moves,event))continue;
      if(set.angel&&!freeAngel(set,[...moves,event]))continue;
      moves.push(event);
    }
    if(!moves.length)continue;
    const shot=scoreShot(set,moves);
    const value=merit(shot,set);
    if(!best||value>best.value)best={moves,value};
  }
  return {set,solo,moves:best?.moves||[],units,pool};
}


function assess(set,moves,extras=false){
  const {ctx,line,opts}=set;
  if(moves.length>set.count)throw Error('部署位不足');
  for(let i=0;i<moves.length;i++){
    const m=moves[i];
    if(!rightOf(moves.slice(0,i),m)||!set.places.some(p=>p.key===m.key))throw Error('站位冲突');
    if(V.medic(m.spec.u)&&(!m.core||!m.idle.has(m.core.key)||
      !set.places.some(p=>p.type==='ground'&&p.key===m.core.key)))throw Error('重构体落点无效');
  }
  const angel=freeAngel(set,moves);
  const shot=scoreShot(set,moves,{record:true});
  const samples=[{name:'按当前条件',shot}];
  if(extras&&moves.length){
    const cases=[
      ['本轮输出少 10%',set,{output:.9}],
      ['首技能晚 5 秒',set,{delay:5}]
    ];
    if(set.path.loc){
      const opts2={...opts,missFirst:true,margin:.10};
      cases.push(['首钩落空且少拉 0.1 格',
        setup(ctx,Q.displacement(ctx,set.path.loc,opts2),opts2),{}]);
    }
    for(const [name,s,change] of cases)samples.push({name,shot:scoreShot(s,moves,change)});
  }
  const finish=shot.fall!=null?shot.fall:seconds(line.until);
  const final=shot.fall==null?[]:[...shot.party,...shot.support].filter(p=>p.up&&p.at<=shot.fall*FPS).map(p=>{
    const hit=Q.D.pulse.atk*Q.D.pulse.final*Math.max(.05,1-p.u.v.res/100)*(1-(p.shield||0));
    const recovered=p.dead?0:opts.tactics?p.hp:Math.min(p.u.v.hp,p.hp+(opts.recover||0)*
      (finish-seconds(Math.max(p.at,line.pulses[shot.count-1]?.t||0))));
    const returns=p.kind==='melt'&&(p.using||p.shieldUntil>finish*FPS);
    return {name:p.u.name,hit,returns:!!returns&&recovered<=hit,live:recovered>hit||!!returns,need:Math.max(0,Math.floor(hit-recovered)+1)};
  });
  const cores=shot.party.find(p=>p.kind==='melt')?.tokens.length||0;
  const cost=cores*V.cost+moves.reduce((z,m)=>z+m.spec.u.v.dp,0)+(set.path.loc?.u.v.dp||0)+(angel?ctx.angel.v.dp:0);
  return {shot,samples,final,angel,cost};
}
function search(ctx,path,opts={}){
  const set=setup(ctx,path,opts);
  const {pool,...b}=build(set);
  const seed={...b,...assess(set,b.moves,true)};
  return opts.tactics&&pool.length?Y.improve(api,seed,pool):seed;
}


// Score physical separation and the party's ability to exploit that
// separation independently. Always simulate the all-damage alternative.
function grade(row){
  const scores=row.samples.map(s=>merit(s.shot,row.set));
  // A cut plan can never beat a feasible one. Among nominal clears,
  // count the worst stress run and speed when breaking ties.
  const clear=row.shot.fall!=null&&!row.shot.cut;
  return (row.set.opts.tactics&&!row.set.opts.legacyPriority&&clear?1:0)+
    .6*scores[0]+.4*Math.min(...scores);
}
function solve(ctx,options={}){
  const opts=Y.settings(ctx,{...options});
  const users=Q.pullers(ctx.crew);
  const u=users.find(u=>u.name===opts.pull)||users[0];
  const r=Q.rank(ctx,u,opts),table=r.table.map(q=>({
    id:q.id,pos:q.loc.pos,dir:q.loc.dir,d:q.path.landed.d,taken:q.path.landed.taken,
    short:q.short.final.taken,late:q.late.final.taken,first:q.central.pulses[0]?.t
  }));
  const idle=Q.displacement(ctx,null,opts);
  const base=search(ctx,idle,opts),best=r.suggested;
  let chosen=null,why='',list=[];
  if(!opts.actual&&u){
    const first=r.table.find(q=>q.id===opts.tile);
    list=first?[first]:r.table.filter(q=>q.improvement>1.01).slice(0,3);
    if(!list.length&&r.table[0])list.push(r.table[0]);
    for(const act of list){
      const row=search(ctx,act.path,opts);
      if(!chosen||grade(row)>grade(chosen))chosen=row;
    }
    if(!best)why='落点对误差敏感，未找到稳定提升。';
    if(!chosen)why='当前没有可用的拉位，请检查部署位、墙体和技能范围。';
    if(chosen?.shot.cut)why='负责减重或拉人的干员可能提前离场，请先保住功能位。';
    else if(chosen&&!first&&grade(base)>grade(chosen)+.005)
      why='当前火力更适合保留输出位。可切到拉位结果检查差距。';
  }
  const side=chosen&&(!best||grade(base)>grade(chosen)+.005)&&!opts.tile;
  const useBase=opts.noPull||!chosen||side;
  const guard=row=>{
    if(!row||!opts.protect)return row;
    const best=Y.shelter(api,row);
    if(!opts.showChoices||!row.variants)return best;
    const variants=row.variants.map(v=>{
      if(!v.row)return v;
      const q=v.active?best:Y.shelter(api,v.row);
      return {...v,row:q,fall:q.shot.fall,remaining:q.shot.remaining};
    });
    return {...best,variants};
  };
  return {base:guard(base),chosen:guard(chosen),prefer:useBase?'base':'chosen',why,table,compared:list.length};
}

const api={grade,merit,solve,canUse,setup,scoreShot,choices,build,assess,search};
if(node)module.exports=api;
else root.LensCrownFire=api;
})(globalThis);
