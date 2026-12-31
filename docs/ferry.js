(function(root){

'use strict';
// The three left-to-right transports on the first board of 授法 only.
// All frame numbers here are relative to appearance of the lotus.
// The gate-to-spawn delay is kept separately from this clock.
const node=typeof module==='object'&&module.exports;
const D=node?require('./sermon-data'):root.RLSermonData;
const S=node?require('./schedule'):root.LensSchedule;
const B=D.boat,FPS=30,EPS=1e-8;
const fr=t=>Math.ceil(t*FPS-EPS);
const clamp=(n,l,h)=>Math.min(h,Math.max(l,n));
// Observational convention from IS Central, separate from the data
// tables. The published worked example gives 0.05 tiles at frame 5.
const drift={frames:5,perFrame:.01,advance:22,window:3};
function route(scene){
  if(scene?.board?.id!=='ro4_b_7')return null;
  const bus=scene.routes.find(r=>r.enemy.name==='托生莲座'&&r.start[0]===0&&r.end[0]===13);
  if(!bus?.speed)return null;
  const y=bus.start[1];
  const sites=scene.spaces.filter(p=>p.pos[1]===y&&p.pos[0]>0&&p.pos[0]<13)
    .sort((a,b)=>a.pos[0]-b.pos[0]).map(p=>({...p,name:S.coord(p.pos),x:p.pos[0]}));
  return {sites,y,spawn:fr(bus.enter),speed:bus.speed,minimum:.1*scene.board.move,
    last:bus.end[0],pause:fr(bus.waits[0].end-bus.waits[0].start),
    stop:bus.waits[0].pos[0],hp:bus.enemy.health};
}
function speed(lane,opts={}){
  const base=lane.speed*(1+B.per*clamp(Math.trunc(opts.stacks||0),0,B.stacks));
  const normal=Math.max(lane.minimum,base),slowed=Math.max(lane.minimum,base*(1+B.shadow));
  return {normal,slowed};
}
// The first three marks start a pending withdrawal. Speed changes
// once the first withdrawal completes, never once per passenger.
function sail(lane,selections=[],opts={}){
  const times=speed(lane,opts),shadow=new Set(opts.shadow||[]);
  const delay=opts.delay??3,protection=opts.protection??10;
  const radius=opts.radius??B.radius;
  const picks=new Map(selections.map(v=>[typeof v==='string'?v:v.at,v]));
  const sites=lane.sites.map(q=>{
    const pick=picks.get(q.name);
    return {...q,pick,selected:false,full:false,entry:null,contact:null,out:null,mark:null,leave:null};
  });
  const pause={start:null,end:null},trail=opts.record?[]:null;
  let x=0,count=0,first=opts.loadedAt??null,time=0;
  if(first!=null&&first<0)first=null;
  let j=0;
  // A 0.05 speed floor and the one half-speed multiplier put the
  // longest possible 13-tile leg well below this bound.
  for(;time<=22000;time++){
    if(trail)trail.push(x);
    if(x+EPS>=lane.last)break;
    if(x+EPS>=lane.stop&&pause.start==null){
      pause.start=time;pause.end=time+lane.pause;
    }
    while(j<sites.length&&x>sites[j].x+radius+EPS){
      sites[j].out=time;j++;
    }
    const q=sites[j];
    if(q){
      if(q.entry==null&&x+EPS>=q.x-.5)q.entry=time;
      if(x+EPS>=q.x-radius){
        if(q.contact==null){q.contact=time;q.full=count>=B.seats;}
        const deployed=q.pick?.deployed??-Infinity;
        if(q.pick&&!q.selected&&!q.full&&time>=deployed){
          q.mark=time;q.leave=Math.max(time+delay,deployed+protection);
          q.selected=true;count++;
          if(first==null||q.leave<first)first=q.leave;
        }
      }
    }
    if(time<pause.end)continue;
    const rate=shadow.has(Math.floor(x+.5+EPS))?times.slowed:times.normal;
    x+=time<drift.frames?drift.perFrame:rate*(first!=null&&time>=first?B.loaded:1)/FPS;
  }
  if(time>22000)throw Error('莲座超出计算范围');
  return {sites,pause,trail,first,count,time,spawn:lane.spawn,times,finish:lane.spawn+time};
}
function stops(scene,picks=[]){
  const lane=route(scene);
  if(!lane)return [];
  const pass=lane.sites.filter(p=>picks.includes(p.key)).map(p=>p.name);
  const shot=sail(lane,pass);
  return shot.sites.map(q=>({...q,entry:(lane.spawn+q.entry)/FPS,contact:(lane.spawn+q.contact)/FPS}));
}

// Read the tenths displayed by one unmodified redeployment timer.
// The next visible decrement resolves the missing 0..2 frames.
function stopwatch(seconds,change,target){
  if(!Number.isFinite(seconds)||seconds<0||![1,2,3].includes(change)||!Number.isInteger(target)||target<0)return null;
  const start=Math.round(10*seconds)*3+change-1,left=start-target;
  if(left<=0)return null;
  return {start,left,label:Math.floor(left/3)/10,advance:2-left%3};
}
function jump(lane,selected=[],opts={}){
  if(lane.y!==3)return null;
  const shot=sail(lane,selected,opts),place=shot.sites.find(p=>p.name==='D7');
  if(!place||place.full)return null;
  const entry=place.entry,press=entry-drift.advance;
  return {entry,press,last:press+drift.window-1,
    next:stopwatch(opts.seconds,opts.change,press),first:shot.first,times:shot.times};
}
const api={FPS,D,fr,drift,route,speed,sail,stops,stopwatch,jump};
if(node)module.exports=api;
else root.LensFerry=api;

})(globalThis);
