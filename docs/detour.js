/* Only ground wayfinding changes here. Device occupancy, ordinary allied
 * blockers and the enemy's checkpoint sequence are independent inputs. */
(function(root){
'use strict';
const EPS=1e-7;
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const middle=p=>p.map(n=>Math.floor(n+.5));
const key=([x,y])=>64*y+x;
const point=n=>[n%64,Math.floor(n/64)];
const hard='#A^xTMX';
const layouts=new WeakMap();
const EMP={cost:10,ready:5,delay:.75,lifetime:1.5,stun:7,power:1000};
function prepare(board,clock,options={}){
  if(!board.barriers)return null;
  let mask=0,initial=0,present=0,pulse=null;
  for(const [i,b] of board.barriers.entries()){
    if(b.initial)initial|=1<<i;
    const occupied=clock?b.initial&&clock.mode.occupied.some(p=>same(p,b.pos))||
      clock.devices.some(d=>d.barrier&&d.lo===0&&same(d.cell,b.pos)):b.initial;
    if(occupied)present|=1<<i;
    if(!occupied||options.open?.some(p=>Array.isArray(p)&&same(p,b.pos)))continue;
    mask|=1<<i;
    const t=options.empAt;
    if(b.name==='震撼装置'&&Number.isFinite(t)&&t>=EMP.ready&&t<=7200){
      pulse={pos:b.pos,bit:1<<i,cost:EMP.cost,power:EMP.power,at:t,impact:t+EMP.delay,opened:t+EMP.lifetime,release:t+EMP.delay+EMP.stun};
    }
  }
  // This must remain structured-cloneable when sent to a planning worker.
  return {mask,initial,present,pulse};
}
function layout(board,mask){
  let byMask=layouts.get(board);
  if(!byMask){byMask=new Map();layouts.set(board,byMask);}
  if(!byMask.has(mask)){
    const grid=board.grid.map(s=>s.split(''));
    for(const [i,{pos:[x,y],mark}] of board.barriers.entries())if(mask&(1<<i))grid[y][x]=mark;
    byMask.set(mask,{grid,fields:new Map(),paths:new Map()});
  }
  return byMask.get(mask);
}
// Reverse SPFA, matching tools/paths.py. Queue order fixes ties. Obstacles
// use a finite cost even when an ordered checkpoint itself lies on one.
function field(space,goal){
  const id=key(goal);
  if(space.fields.has(id))return space.fields.get(id);
  const {grid}=space,total=grid.length*64;
  const scores=new Float64Array(total).fill(Infinity);
  const next=new Int32Array(total).fill(-1),waiting=new Uint8Array(total);
  const queue=[id];scores[id]=0;waiting[id]=1;
  for(let head=0;head<queue.length;head++){
    const pos=queue[head];waiting[pos]=0;
    const [x,y]=point(pos);
    for(const [c,r] of [[x,y-1],[x+1,y],[x,y+1],[x-1,y]]){
      const tile=grid[r]?.[c];
      if(tile==null||hard.includes(tile))continue;
      const adj=r*64+c,cost=scores[pos]+(tile==='O'?1e6:tile==='!'?1000:1);
      if(scores[adj]<=cost)continue;
      scores[adj]=cost;next[adj]=pos;
      if(!waiting[adj]){queue.push(adj);waiting[adj]=1;}
    }
  }
  space.fields.set(id,next);
  return next;
}
function visible(grid,[x,y],[u,v]){
  const nx=Math.abs(u-x),ny=Math.abs(v-y),sx=Math.sign(u-x),sy=Math.sign(v-y);
  const blocked=(c,r)=>grid[r]?.[c]==null||(hard+'!O').includes(grid[r][c]);
  for(let i=0,j=0;i<nx||j<ny;){
    const step=(1+2*i)*ny-(1+2*j)*nx;
    if(!step&&(blocked(x+sx,y)||blocked(x,y+sy)))return false;
    if(step<=0){x+=sx;i++;}
    if(step>=0){y+=sy;j++;}
    if(blocked(x,y))return false;
  }
  return true;
}
function walk(space,source,target){
  const goal=middle(target),finish=key(goal),start=middle(source);
  if(same(start,goal))return same(source,target)?[]:[target];
  const next=field(space,goal),cells=[start];
  for(let at=key(start);at!==finish;){
    at=next[at];
    if(!(at>=0)||cells.length>next.length)return null;
    cells.push(point(at));
  }
  const turns=[];
  for(let i=0;i+1<cells.length;){
    let j=i+1;
    while(j+1<cells.length&&visible(space.grid,cells[i],cells[j+1]))j++;
    turns.push(j===cells.length-1?target:cells[j]);i=j;
  }
  return turns;
}
function expand(space,line){
  if(!line.via||line.air||line.pen)return line;
  if(space.paths.has(line))return space.paths.get(line);
  const steps=[line.via[0]];
  let at=steps[0];
  for(const v of line.via.slice(1)){
    if(typeof v[0]==='string'){
      steps.push(v);
      if(v[0]==='A'||v[0]==='?')at=v.slice(1);
      continue;
    }
    steps.push(...(walk(space,at,v)||[['?',...v]]));at=v;
  }
  const path={...line,steps};space.paths.set(line,path);
  return path;
}
function inArea(p,pos){
  const c=middle(p);
  return Math.abs(c[0]-pos[0])<=1&&Math.abs(c[1]-pos[1])<=1;
}
// The single pre-placed EMP on 拆东补西 is the only timed removal. It
// affects ground targets BEFORE the terrain change. Fixed waits run
// concurrently with stun in this estimate. No destination is skipped.
function timed(board,line,nav,enter,speed,event){
  const p=nav.pulse,closed=layout(board,nav.mask),open=layout(board,nav.mask&~p.bit);
  const until=p.release;
  const steps=[line.via[0]];
  let here=steps[0],time=enter,seen=enter>p.impact+EPS,hit=null;
  const move=(pos,end)=>{
    if(!same(here,pos))steps.push(pos);
    here=pos;time=end;
  };
  const stop=end=>{
    if(end>time+EPS){steps.push(['E',end-time]);time=end;}
  };
  function blast(pos,waiting){
    seen=true;
    if(!inArea(pos,p.pos)||event.friendly)return false;
    const immune=!!event.unit?.stun;
    hit={pos,waiting,impact:p.impact,release:immune?p.impact:until,immune,delay:0};
    return !immune;
  }
  for(const target of line.via.slice(1)){
    const [kind,arg]=target;
    if(typeof kind==='string'){
      if(!['S','F','W'].includes(kind))throw Error('Unexpected EMP checkpoint');
      const end=Math.max(time,(kind==='S'?time:kind==='F'?event.fragment:event.since)+arg);
      steps.push(target);time=end;
      if(!seen&&p.impact<=end+EPS&&blast(here,true)){
        hit.delay=Math.max(0,until-end);stop(until);
      }
      continue;
    }
    while(!same(here,target)){
      const active=time<p.opened-EPS;
      const chain=walk(active?closed:open,here,target);
      if(!chain)return {line:{...line,steps:[...steps,['?',...target]]},hit};
      // A moving target stays at its interpolated position. Return to
      // the centre only when a new turn would otherwise cut a corner.
      const mid=middle(here),lead=chain[0];
      if(!same(mid,here)&&(Math.abs((here[0]-mid[0])*(lead[1]-mid[1])-
          (here[1]-mid[1])*(lead[0]-mid[0]))>EPS))chain.unshift(mid);
      for(const pos of chain){
        const length=Math.hypot(here[0]-pos[0],here[1]-pos[1]);
        const end=time+length/speed;
        const part=at=>here.map((x,k)=>x+(pos[k]-x)*Math.max(0,Math.min(1,(at-time)/(end-time))));
        if(!seen&&p.impact<end-EPS){
          const at=part(p.impact);
          if(blast(at,false)){
            move(at,p.impact);hit.delay=EMP.stun;stop(until);break;
          }
        }
        if(active&&p.opened<end-EPS){
          move(part(p.opened),p.opened);break;
        }
        move(pos,end);
        if(active&&time>=p.opened-EPS)break;
      }
    }
  }
  return {line:{...line,steps},hit};
}
function resolve(board,line,nav,enter,speed,event){
  if(!nav||!line.via||line.air||line.pen)return {line};
  const pulse=nav.pulse;
  let mask=nav.mask;
  if(pulse&&enter>=pulse.opened)mask&=~pulse.bit;
  else if(pulse&&speed>0&&Number.isFinite(speed)){
    return timed(board,line,nav,enter,speed,event);
  }
  return {line:mask===nav.initial?line:expand(layout(board,mask),line)};
}
const api={EMP,prepare,resolve,layout,walk,expand,inArea};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensDetour=api;
})(globalThis);
