/* Geometry for static route diagrams and exposure estimates. Coordinates
 * refer to tile centres in the viewer, with (0,0) at the upper left. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const S=common?require('./schedule.js'):root.LensSchedule;
const E=common?require('./engine.js'):root.Engine;
const GROUND='.xtdivbmX', HIGH='^TM', EPS=1e-7;
const tileKey=([x,y])=>Math.floor(y+.5)*64+Math.floor(x+.5);
const cell=k=>[k%64,Math.floor(k/64)];
const center=p=>p.map(v=>Math.floor(v+.5));
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const surface=letter=>GROUND.includes(letter)?'ground':HIGH.includes(letter)?'high':null;
const legend={
  '#':'区域外','_':'不可部署通道','.':'地面','^':'高台',S:'入口',G:'保护目标',A:'空中入口',
  I:'传送入口',U:'传送出口',O:'地穴',x:'围栏',t:'特殊地面',T:'特殊高台',p:'选敌区',
  d:'防御降低',i:'源石地面',v:'火山地面',z:'环境伤害',b:'力度增强',
  m:'烟雾地面',M:'烟雾高台',X:'烟雾围栏'
};
function split(a,b,from,until,visit){
  // Split a line exactly at every tile boundary. Using only checkpoint cells
  // would miss interior intersections, especially on long straight lanes.
  const cuts=[0,1];
  for(let k=0;k<2;k++){
    const d=b[k]-a[k];
    if(Math.abs(d)<EPS)continue;
    const first=Math.floor(Math.min(a[k],b[k])+.5)+.5;
    for(let p=first;p<Math.max(a[k],b[k])-EPS;p++){
      const u=(p-a[k])/d;
      if(u>EPS&&u<1-EPS)cuts.push(u);
    }
  }
  cuts.sort((a,b)=>a-b);
  for(let i=1;i<cuts.length;i++){
    const u=cuts[i-1],v=cuts[i];
    if(v-u<=EPS)continue;
    const pos=a.map((x,k)=>x+(b[k]-x)*(u+v)/2);
    visit(center(pos),from+(until-from)*u,from+(until-from)*v);
  }
}
function travel(board,e,enemy,{speedFactor=1,emerge=true,late=false}={}){
  const line=board.paths[e.path],spawn=late?e.latest:e.sec;
  const speed=enemy.move*Math.max(.01,speedFactor);
  const air=line.air||!!enemy.flying;
  // The 95-second stationary, invulnerable phase is not part of any
  // targetable visit. The final arena uses its own entry time instead.
  const immunity=board.id==='ro4_b_7'&&enemy.name==='奎隆，摩诃萨埵权化'&&line.steps[0][0]<14?95:0;
  const enter=spawn+immunity+(emerge?(e.unit.early||0)/30000:0);
  const visits=[],segments=[],points=[],waits=[];
  let at=line.steps[0],now=enter,hidden=false,incomplete=false,distance=0,leg=0;
  const start=at;
  const save=(pos,t0,t1)=>{
    const prev=visits.at(-1);
    if(prev&&same(pos,prev.pos)&&prev.leg===leg&&Math.abs(t0-prev.end)<EPS){
      prev.end=t1;return;
    }
    visits.push({pos,key:tileKey(pos),start:t0,end:t1,leg});
  };
  points.push({pos:at,time:now,leg});
  if(!line.pen)save(center(at),now,now);
  for(const step of line.steps.slice(1)){
    const [key,arg]=step;
    if(key==='D'){hidden=true;leg++;continue;}
    if(key==='A'){
      if(!hidden)leg++;
      at=step.slice(1);
      hidden=false;
      points.push({pos:at,time:now,leg});
      save(center(at),now,now);
      continue;
    }
    if(['S','F','W'].includes(key)){
      const end=Math.max(now,(key==='S'?now:key==='F'?e.fragment:e.since)+arg);
      if(end-now>EPS){
        waits.push({pos:at,start:now,end,hidden,kind:key});
        if(!hidden)save(center(at),now,end);
      }
      now=end;
      continue;
    }
    if(key==='?'||hidden||!(speed>0)){
      incomplete=true;
      break;
    }
    const d=Math.hypot(at[0]-step[0],at[1]-step[1]);
    const end=now+d/speed;
    split(at,step,now,end,save);
    distance+=d;
    segments.push({a:at,b:step,start:now,end,leg});
    points.push({pos:step,time:end,leg});
    now=end;at=step;
  }
  const goal=!!line.goal&&!hidden&&!incomplete&&!line.pen;
  const objective=!!e.duel&&goal&&!e.friendly;
  const threat=goal&&!e.friendly&&(enemy.lifeCost>0||objective);
  return {event:e,enemy,line,immunity,start,end:at,goal,threat,objective,spawn,enter,air,speed,
    eta:goal?now:null,finish:now,distance,visits,segments,points,waits,incomplete};
}
function routeTime(r,time){
  if(time==null)return '—';
  return (r.event.conditional?'≥ ':'')+S.title(time);
}
function classify(board,branch){
  if(board.id==='ro4_b_7'){
    if(!branch)return 'main';
    return /^skzjkl_(?:stage_2|m3_)/.test(branch[0])?'final':'main';
  }
  if(board.id.startsWith('ro4_duel_'))return 'duel';
  return 'field';
}
function bounds(board,part){
  const width=board.grid[0].length;
  const min=part==='final'?16:part==='duel'?10:0;
  const max=part==='main'?14:width;
  return {min,max,width:max-min,height:board.grid.length};
}

function duelGroups(board){
  if(!board?.id.startsWith('ro4_duel_'))return [];
  const width=board.extra.length,packs=new Map();
  for(const [,,sections] of board.waves)for(const [,rows] of sections){
    for(const [id,path,,,,,,,pack] of rows){
      const lane=board.paths[path];
      if(id<0||!lane?.pen)continue;
      const x=lane.steps[0][0]-1,column=Math.floor(x/3),side=x%3;
      const key=column+'/'+(pack??('solo-'+id));
      if(!packs.has(key))packs.set(key,{column,ids:Array(width).fill(-1)});
      packs.get(key).ids[side]=id;
    }
  }
  const choices=new Map();
  for(const g of packs.values()){
    if(g.ids.length!==width||g.ids.some(i=>i<0))continue;
    const key=g.ids.join(',');
    if(!choices.has(key))choices.set(key,{...g,key});
  }
  return [...choices.values()];
}
function slots(view,requested=view.cap){
  const cap=Math.max(0,requested??0);
  return view.entrants?Math.min(cap,view.entrants):cap;
}

function duelIds(board){
  const ids=new Set();
  for(const [,,sections] of board.waves)for(const [,rows] of sections)
    for(const [i,path] of rows)if(i>=0&&board.paths[path].pen)ids.add(i);
  return [...ids];
}
function duelQueue(board,config){
  // Branch action keys on the duel board are placeholders. Only substitute
  // identities explicitly chosen by the user, never all the display pens.
  const ids=duelIds(board),events=[];
  const base=S.follow(board,{...config,trigger:0});
  const record=duelGroups(board).find(g=>g.ids.length===config.duel?.length&&g.ids.every((id,i)=>config.duel[i]===id));
  for(const [i,id] of (record?.ids||[]).entries()){
    if(i>=board.extra.length||!ids.includes(id))continue;
    const q=i?S.follow(board,{...config,trigger:i}):base;
    for(const e of q.events)events.push({...e,id,duel:true,friendly:board.units[id].id==='3001_upeopl',key:'pair-'+i+'-'+e.key,unit:board.units[id]});
  }
  return {...base,events,waves:base.waves.map(w=>({...w,end:events.length})),duel:true};
}

// Intersect the path with the 0.3 tile pickup circle, not the full tile.
// Keep motion time separate from wait time: half speed doubles only travel.
function contacts(r,point,radius=.3){
  const spans=[];
  const timeMoving=t=>r.segments.reduce((z,s)=>z+Math.max(0,Math.min(t,s.end)-s.start),0);
  function span(start,end){
    spans.push({start,end,moveFrom:timeMoving(start),moveTo:timeMoving(end),key:tileKey(point)});
  }
  for(const {a,b,start,end} of r.segments){
    const dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy;
    if(l2<EPS)continue;
    const x=point[0]-a[0],y=point[1]-a[1];
    const mid=(x*dx+y*dy)/l2;
    const squared=radius*radius-((x-mid*dx)**2+(y-mid*dy)**2);
    if(squared< -EPS)continue;
    const w=Math.sqrt(Math.max(0,squared)/l2);
    const u=Math.max(0,mid-w),v=Math.min(1,mid+w);
    if(u<=v+EPS)span(start+u*(end-start),start+v*(end-start));
  }
  for(const s of r.waits)if(!s.hidden&&Math.hypot(point[0]-s.pos[0],point[1]-s.pos[1])<=radius+EPS)
    span(s.start,s.end);
  return spans.sort((a,b)=>a.start-b.start);
}
function carriers(board,routes,spaces){
  const rides=[],danger=new Map();
  // In 授法 boarding is intentional. In 轻舟共渡 a seat is both a
  // carrier and a target that can be destroyed before contact.
  if(board.karma||board.duel)for(const [index,r] of routes.entries()){
    if(r.enemy.name!=='托生莲座'||r.event.friendly||r.event.pen)continue;
    const intervals=[];
    for(const p of spaces){
      for(const raw of contacts(r,p.pos)){
        const s={...raw,index,uncertain:r.event.conditional||r.event.optional};
        if(!danger.has(p.key))danger.set(p.key,[]);
        danger.get(p.key).push(s);intervals.push(s);
      }
    }
    rides.push({index,key:r.event.key,intervals:intervals.sort((a,b)=>a.start-b.start)});
  }
  for(const list of danger.values())list.sort((a,b)=>a.start-b.start);
  return {rides,danger};
}
function pickupWindow(intervals,at,until){
  for(const w of intervals||[]){
    if(w.uncertain||w.end+EPS<at)continue;
    const contact=Math.max(w.start,at);
    if(contact<until)return contact;
  }
  return null;
}

function assemble(view,config={}){
  const board=view.board;
  if(!board)return null;
  const extra=[...new Set([...(config.extra||[]),...(view.fx.age==='天灾'?['calamity']:[])])];
  const args={...config,hard:view.hard,relics:view.relics.map(x=>x.name),extra};
  const clock=board.id.startsWith('ro4_duel_')?duelQueue(board,args):S.follow(board,args);
  const part=classify(board,clock.branch),region=bounds(board,part);
  const units=new Map();
  const routes=clock.events.map(e=>{
    if(!units.has(e.id))units.set(e.id,E.unitStats(view,e.id));
    return travel(board,e,units.get(e.id),config);
  });
  const targets=routes.filter(r=>r.threat);
  const first=targets.slice().sort((a,b)=>Number(a.event.conditional)-Number(b.event.conditional)||a.eta-b.eta)[0]||null;
  const blocked=new Set(clock.mode.occupied.map(tileKey));
  for(const {cell} of clock.devices)blocked.add(tileKey(cell));
  for(const p of config.locked||[])if(Array.isArray(p))blocked.add(tileKey(p));
  // "Open" is a manual override for a removed obstacle. Terrain restrictions
  // still apply, as does the area boundary after switching phases.
  for(const p of config.open||[])if(Array.isArray(p))blocked.delete(tileKey(p));
  const spaces=[];
  for(let y=0;y<region.height;y++)for(let x=region.min;x<region.max;x++){
    const terrain=board.grid[y][x],type=surface(terrain);
    const pos=[x,y],key=tileKey(pos);
    if(type&&!blocked.has(key))spaces.push({pos,key,terrain,type});
  }
  return {view,board,part,region,clock,routes,targets,first,blocked,spaces,units,...carriers(board,routes,spaces)};
}
function branchName(board,i){
  if(i<0)return board.title==='授法'?'正面战场 · 主序列':'主序列';
  const [code,k,[,items]]=board.extra[i];
  const foe=items.map(r=>board.units[r[0]]?.name).find(Boolean);
  const mark=code.endsWith('_hard')?' · 混乱':'';
  if(code==='skzjkl_stage_2')return '无忧觉 · 奎隆决战';
  if(code==='skzjkl_m1_summon_skzjbc')return '承三身 · '+[75,50,25][k]+'% · '+['D','C','D'][k]+' 行莲座';
  if(code==='skzjkl_m0_summon_enemy')return '入定 · 增援';
  if(code.startsWith('skzjkl_m1_'))return '自在 · 增援 '+(k+1)+mark;
  if(code.startsWith('skzjkl_m3_'))return '无忧觉 · 增援 '+(k+1)+mark;
  if(code.startsWith('branch_skztxy_'))return '黑冠圣贤 · '+(code.endsWith('normal')?'常规':'终局')+mark;
  return '分支 '+(i+1)+' · '+(foe||'触发事件');
}
function groupByPath(routes){
  const groups=new Map();
  for(const r of routes){
    const e=r.event;
    const id=[e.wave,e.frag,e.id,e.path,Number(!!e.friendly)].join(':');
    if(!groups.has(id))groups.set(id,{id,route:r,members:[]});
    groups.get(id).members.push(r);
  }
  return [...groups.values()];
}
function twin(board){
  return ['朝谒','魂灵朝谒'].includes(board.title);
}
function sisters(board,pos,anchor){
  const base=anchor||board.modes[0].occupied[0];
  const distance=Math.hypot(pos[0]-base[0],pos[1]-base[1]);
  const i=[1,1.5,2.5,3.5,Infinity].findIndex(limit=>distance<=limit);
  return {base,distance,dealt:[3,2.5,2,1.5,1][i],taken:[.1,.25,.4,.5,.65][i]};
}
function duoStep(board,enemy,point){
  if(!twin(board)||enemy.name!=='特雷西斯，黑冠尊主')return null;
  return sisters(board,point);
}
function seatStops(scene,picks=[]){
  if(scene?.board?.id!=='ro4_b_7')return [];
  const ferry=common?require('./ferry'):root.LensFerry;
  return ferry.stops(scene,picks);
}
function aoeRisk(scene,loc){
  // The saxophonist's orthogonal projectile is independent of melee contact.
  const lines=[];
  for(const r of scene.routes){
    if(r.enemy.name!=='残党萨克斯手')continue;
    for(const hold of r.waits){
      if(hold.hidden||hold.end-hold.start<10)continue;
      const delta=loc.pos.map((x,i)=>Math.abs(x-hold.pos[i]));
      if(Math.min(...delta)>.2)continue;
      const per=Math.max(r.enemy.power*1.5*.05,r.enemy.power*1.5-loc.spec.u.v.def);
      lines.push({source:r,start:r.enter+10,until:hold.end,per:Math.round(per)});
    }
  }
  return lines;
}
const api={branchName,contacts,carriers,pickupWindow,twin,sisters,duoStep,seatStops,aoeRisk,tileKey,cell,center,legend,surface,split,travel,routeTime,classify,bounds,slots,duelGroups,duelIds,assemble,groupByPath};
if(common)module.exports=api;
else root.LensTransit=api;
})(globalThis);
