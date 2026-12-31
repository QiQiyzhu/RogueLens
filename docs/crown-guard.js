(function(root){

'use strict';
// Opening of Court Visit. Game seconds assume 1x. The cast-lock on
// Guardian is a scenario input. No animation or private client data.
const node=typeof module==='object'&&module.exports;
const Q=node?require('./crown'):root.LensCrown;
const T=node?require('./transit'):root.LensTransit;
const S=node?require('./schedule'):root.LensSchedule;
const P=node?require('./planner'):root.LensPlanner;
const C=node?require('./combat'):root.LensCombat;
const {sword,guard,pulse}=Q.D;
const EPS=1e-8,FPS=Q.FPS;
const fr=n=>Math.ceil(n*FPS-EPS);
const number=(v,lo,hi,base)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):base;
const addr=s=>[+s.slice(1)-1,s.charCodeAt(0)-65];
const diff=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const gap=(a,b)=>Math.hypot(...diff(a,b));
const dir=[[1,0],[0,1],[-1,0],[0,-1]];
const slow='“苦痛的快乐”';
const speedItems=['光环',slow,'滚动先祖'];
// Community observations from the regular map only, written with row A
// at the top. Do not transfer the table to Soul or a displaced caster.
const TABLE=[
  ['C7','C7 C8','E8'],
  ['C7','C7 C8','C8','E8'],
  ['C7','C7 C8','D9','E8'],
  ['C7','C7','C8','D9','E8']
];
function known(ctx,n){
  const view=ctx.scene.view;
  const has=name=>view.relics.some(o=>o.name===name);
  if(ctx.board.id!=='ro4_b_5'&&ctx.board.id!=='ro4_b_5_c'||has('滚动先祖'))return [];
  return TABLE[+has('光环')+2*has(slow)][n]?.split(' ')||[];
}
// Keep a separate moving clock. The raw route already contains the
// initial wait. The two cooldowns only start again after each action.
function along(line,sec){
  for(const seg of line.segments){
    if(sec<=seg.start)return seg.a;
    if(sec<seg.end)return seg.a.map((v,i)=>v+(seg.b[i]-v)*(sec-seg.start)/(seg.end-seg.start));
  }
  return line.end;
}
function opening(ctx,opts={}){
  const line=ctx.scene.routes.find(r=>r.enemy.index===ctx.enemy.index);
  if(!line?.segments.length||!Number.isFinite(line.eta))throw Error('缺少尊主路径');
  const stop=fr(number(opts.killed,0,500,80));
  const delay=fr(number(opts.delay,.5,5,2.5));
  const casts=[],cuts=[],orbs=[];
  let ready=fr(sword.ready),ball=fr(guard.ready),time=0,hold=0,exit=null;
  const last=fr(line.eta);
  while(time<stop){
    const start=Math.max(time,Math.min(ready,ball));
    if(last+hold<=Math.min(start,stop)){exit=last+hold;break;}
    if(start>=stop)break;
    const orb=ball<=start;
    const end=start+(orb?delay:fr(sword.charge));
    const list=orb?orbs:cuts,i=list.length;
    const pos=along(line,(start-hold)/FPS);
    const cast={orb,i,start,end,pos,walk:start-hold,dir:orb?null:(i+2)%4,
      index:casts.length,complete:end<stop};
    list.push(cast);casts.push(cast);
    if(orb)ball=end+fr(guard.cooldown);
    else ready=end+fr(sword.cooldown);
    hold+=end-start;time=end;
  }
  return {line,stop,exit,delay,casts,cuts,orbs,
    events:casts.filter(r=>r.orb||r.complete)};
}
// A shade triggered by the current charge has to exist before the
// charge starts. Later summons wait for another Brandish.
function shades(ctx,t,removed=[],offset=0){
  const seconds=t/FPS,period=sword.replace;
  const ghosts=ctx.map.ghosts,cycle=ghosts.filter(g=>g[3]);
  const rounds=Math.floor((seconds-offset+EPS)/period);
  return ghosts.flatMap(g=>{
    const [x,y,d,hidden]=g,pos=[x,y],at=S.coord(pos);
    if(removed.includes(at))return [];
    const j=cycle.indexOf(g)+1;
    const count=hidden?Math.floor((rounds-j)/cycle.length):0;
    const born=hidden?offset+period*(j+count*cycle.length):0;
    if(count<0||seconds>=born+sword.lifetime)return [];
    return [{pos,dir:d,born,at,hidden:!!hidden}];
  });
}


// First contact with a disc along a ray, clipped by the length of the
// segment to the Sage. Contact behind a launch point is not projected.
function hit(from,unit,pos,reach=Infinity,radius=.75){
  const q=diff(pos,from),mid=dot(q,unit);
  const perp2=Math.max(0,dot(q,q)-mid*mid);
  if(perp2>radius*radius+EPS)return null;
  const ds=Math.sqrt(Math.max(0,radius*radius-perp2)),span=mid-ds;
  if(mid+ds< -EPS||span>=reach-EPS)return null;
  return Math.max(0,span);
}
function intercept(pos,from,to,radius=.75){
  const v=diff(to,from),d=Math.hypot(...v);
  if(d<EPS)return null;
  return hit(from,v.map(n=>n/d),pos,d,radius);
}
function first(from,to,people,radius=.75){
  const hits=people.map(p=>({...p,contact:intercept(p.pos,from,to,radius)}))
    .filter(p=>p.contact!=null&&!p.immune).sort((a,b)=>a.contact-b.contact);
  return hits.filter(p=>p.contact<=hits[0].contact+EPS);
}
const art=(power,u)=>Math.ceil(power*Math.max(.05,1-u.v.res/100)-EPS);
const phys=(power,u,scale=1)=>Math.ceil(Math.max(.05*power,power-u.v.def)*scale-EPS);
function rays(ctx,r,options={}){
  const pos=options.pos||r.pos,d=options.dir??r.dir;
  const b=Q.bucket(pos,ctx.map.sage),power=ctx.enemy.power;
  const v=shades(ctx,r.start,options.removed,options.offset);
  const ghosts=v.map(g=>({...g,power:sword.shadow*sword.shadowScale,factor:1}));
  return [{pos,dir:d,boss:true,power:power*sword.scale,factor:b.outgoing},...ghosts];
}
function swordRisk(lines,pos,u){
  const hits=lines.filter(l=>hit(l.pos,dir[l.dir],pos)!=null);
  const tight=hits.filter(l=>hit(l.pos,dir[l.dir],pos,Infinity,.5)!=null);
  const damage=l=>u?phys(l.power,u,l.factor):Math.round(l.power*l.factor);
  const sum=rows=>rows.reduce((n,l)=>n+damage(l),0);
  return {hits,tight,damage:sum(hits),low:sum(tight),boss:hits.some(l=>l.boss)};
}
function places(ctx,removed=[]){
  const out=ctx.scene.spaces.slice();
  for(const [x,y,,hidden] of ctx.map.ghosts){
    const pos=[x,y],key=T.tileKey(pos),terrain=ctx.board.grid[y][x],type=T.surface(terrain);
    if(!hidden&&type&&removed.includes(S.coord(pos))&&!out.some(q=>q.key===key))
      out.push({pos,key,type,terrain,cleared:true});
  }
  return out;
}
function conflict(line,r,pos){
  const begin=(r.walk-fr(1.2))/FPS;
  let nearest=gap(r.pos,pos);
  for(let j=0;j<=12;j++)nearest=Math.min(nearest,gap(pos,along(line,begin+j/10)));
  return nearest<.55;
}

// A fitted vertical offset of the *effective* segment. Do not read it
// as a measured launch height. See tools/policy/guard-check.cjs.
const lift=.30;
function segment(p,s,h=lift){
  return [[p[0],p[1]-h],[s[0],s[1]-h]];
}
function distance(pos,a,b){
  const v=diff(b,a),n=dot(v,v);
  const f=n<EPS?0:number(dot(diff(pos,a),v)/n,0,1,0);
  return gap(pos,a.map((x,i)=>x+v[i]*f));
}
function geometry(pos,a,b,h=lift){
  const [from,to]=segment(a,b,h);
  const d=distance(pos,from,to),contact=intercept(pos,from,to);
  const direct=intercept(pos,from,to,.5);
  const centre=intercept(pos,a,b);
  const support=[-.15,0,.15].filter(z=>intercept(pos,...segment(a,b,h+z))!=null).length;
  return {contact,direct,centre,d,support};
}

// Observed coordinates and the centre-line estimate deliberately
// coexist. A right-hand launch can miss a geometric tangent.
function blocking(ctx,clock,r,opts={}){
  const p=opts.pos||r.pos,s=ctx.map.sage;
  const blocked=opts.blocked||[];
  const guide=opts.pos||opts.offGuide?[]:known(ctx,r.i);
  const active=places(ctx,opts.removed);
  const out=active.map(q=>{
    const {pos}=q,at=S.coord(pos);
    const test=geometry(pos,p,s,opts.lift);
    const listed=guide.includes(at),cross=opts.pos?gap(pos,p)<.55:conflict(clock.line,r,pos);
    const eligible=!blocked.includes(at)&&(guide.length?listed:test.support===3&&!cross);
    return {...q,at,cross,listed,...test,eligible,blocked:blocked.includes(at)};
  });
  const placesByName=Object.fromEntries(out.map(v=>[v.at,v]));
  const missing=guide.filter(c=>!placesByName[c]||placesByName[c].blocked);
  const options=out.filter(v=>v.eligible).sort((a,b)=>
    +a.cross- +b.cross||a.d-b.d||a.key-b.key);
  const k=Q.bucket(p,s);
  return {out,guide,missing,options,pos:p,k,
    power:ctx.enemy.power*guard.scale*k.outgoing,uncertain:!guide.length};
}

// Only rank tiles for one particular slash. A release counts all live
// sources, including sources an operator might be able to kill first.
function lanes(ctx,r,u,opts={}){
  const field=defence(ctx,r,u,opts);
  if(!u)return {...field,ranked:[]};
  const marked=(opts.friends||[]).map(o=>o.pos?o:{...o,pos:addr(o.at)});
  const idle=C.descriptor(u).idle;
  const attack=opts.skill?C.descriptor(u).active:idle;
  const boss=T.tileKey(opts.pos||r.pos);
  const ranked=[];
  for(const p of field.spots){
    if(!p.possible||marked.some(o=>o.at===p.at&&o.name!==u.name)||opts.blocked?.includes(p.at))continue;
    const body=p.type==='ground'&&gap(opts.pos||r.pos,p.pos)<.55;
    if(body)continue;
    const choices=[];
    for(let d=0;d<4;d++){
      const shape=P.keys(ctx.board,attack.range,p.pos,d);
      const covers=field.lines.filter(l=>!l.boss&&shape.has(T.tileKey(l.pos)));
      const team=marked.filter(o=>o.name!==u.name&&shape.has(T.tileKey(o.pos)));
      const aimed=attack.attack&&shape.has(boss);
      const value=attack.attack?(aimed?10:0)+Math.min(9,covers.length):attack.heal?team.length:0;
      choices.push({shape,dir:d,aimed,covers,team,value});
    }
    const best=choices.sort((a,b)=>b.value-a.value||a.dir-b.dir)[0];
    ranked.push({...p,...best});
  }
  ranked.sort((a,b)=>+b.alive- +a.alive||+!!a.damage- +!!b.damage||b.value-a.value||
    a.damage-b.damage||a.key-b.key);
  return {...field,ranked,attack};
}
function cutoff(ctx,clock,r,options){
  const removed=[];
  for(const g of ctx.map.ghosts){
    const at=S.coord(g),cut=options.cleared?.[at];
    if(cut==null||r.start<cut)continue;
    if(!g[3]||shades(ctx,r.start,[],options.offset).some(q=>q.at===at&&q.born*FPS<=cut))
      removed.push(at);
  }
  const fix=options.fixes?.[r.index];
  const after=Object.keys(options.fixes||{}).some(k=>+k<=r.index);
  const friends=(options.friends||[]).filter(f=>f.since==null||f.since<=r.start);
  return {...options,removed:removed.concat(options.removed||[]),pos:fix?.pos,
    dir:fix?.dir,offGuide:after||options.offGuide,friends,
    blocked:[...(options.blocked||[]),...friends.map(f=>f.at)]};
}

function defence(ctx,r,u,opts={}){
  const lines=r.orb?[]:rays(ctx,r,opts);
  const q=opts.pos||r.pos;
  const spots=places(ctx,opts.removed).map(p=>{
    const at=S.coord(p.pos),danger=swordRisk(lines,p.pos,u);
    return {...p,at,...danger,immune:false,
      alive:u?danger.damage<u.v.hp:null,possible:!u||!!u.op.high===(p.type==='high')};
  });
  return {lines,spots,k:Q.bucket(q,ctx.map.sage)};
}


// Search an independent, single flex slot. No DP on retreat credited.
// Do not borrow units from the second-bar deployment sheet: this would
// change its deployment prices even when they recover before the flash.
function assign(ctx,clock,opts={}){
  const limit=number(opts.budget,0,999,32);
  const names=new Set(opts.reserved||[]);
  const team=ctx.crew.filter(u=>!names.has(u.name));
  const lead=fr(number(opts.lead,1,4,1.2)),exit=fr(.5);
  const cases=clock.orbs.map(r=>blocking(ctx,clock,r,cutoff(ctx,clock,r,opts)));
  const start={wallet:C.budget(ctx.scene.view,ctx.crew),rows:[],spent:0,guarded:0,
    evidence:0,delay:0,used:{},due:{},loss:0};
  const rank=(a,b)=>b.evidence-a.evidence||b.guarded-a.guarded||a.spent-b.spent||
    a.loss-b.loss||a.delay-b.delay;
  const owner=p=>p.rows.map(v=>+!!v).join('');
  let paths=[start];
  for(const r of clock.orbs){
    const cast=cases[r.i],time=r.start-lead,depart=r.end+exit;
    const picks=[];
    for(const u of team){
      const space=cast.options.find(p=>!!u.op.high===(p.type==='high'));
      if(space)picks.push({space,u});
    }
    const next=[];
    for(const prev of paths){
      next.push({...prev,rows:[...prev.rows,null]});
      if(!r.complete||time<0||cast.uncertain&&!opts.estimate)continue;
      for(const {space,u} of picks){
        if((prev.due[u.name]||0)>time)continue;
        const n=prev.used[u.name]||0;
        const price=Math.floor(u.v.dp*(1+.5*Math.min(2,n))+EPS);
        if(prev.spent+price>limit)continue;
        const spec={u:{...u,v:{...u.v,dp:price}}};
        const paid=C.pay(prev.wallet,spec,time/FPS);
        if(!paid||paid.at>time/FPS+EPS)continue;
        const damage=art(cast.power,u),ko=u.v.hp<=damage;
        const ready=depart+fr(u.v.redeploy);
        const row={space,u,n,price,time,depart,ready,damage,ko,estimated:cast.uncertain};
        next.push({wallet:paid,rows:[...prev.rows,row],spent:prev.spent+price,
          guarded:prev.guarded+1,evidence:prev.evidence+ +!cast.uncertain,
          loss:prev.loss+ +ko,delay:prev.delay+ready-time,
          used:{...prev.used,[u.name]:n+1},due:{...prev.due,[u.name]:ready}});
      }
    }
    // A state's future depends only on DP, counts and cooldowns. Collapse
    // equivalent histories and keep a cap for large custom teams.
    next.sort(rank);
    paths=[];const seen=new Set();
    for(const p of next){
      const key=[opts.compare?owner(p):'',p.spent,p.wallet.at,p.wallet.dp,...team.map(u=>
        (p.used[u.name]||0)+'/'+Math.max(time,p.due[u.name]||0))].join(',');
      if(seen.has(key))continue;
      seen.add(key);paths.push(p);
      if(paths.length===160)break;
    }
    // A high-budget search can saturate the beam. Preserve the cheapest
    // surviving history for each block count, including the zero-cost one.
    if(opts.compare&&paths.length===160){
      const levels=new Set();
      for(const p of next){
        if(levels.has(p.guarded))continue;
        levels.add(p.guarded);if(!paths.includes(p))paths.push(p);
      }
    }
  }
  const list=opts.compare?alternatives(ctx,clock,paths,opts):[];
  const selected=list.find(a=>a.mask===opts.choice)?.plan||paths[0];
  return {...selected,cases,limit,team,list,mask:owner(selected)};
}

// Compare blocker cost with first-bar pulses and the unshifted second
// bar. Equal spend is broken by pulse count, then inherited SP. No
// assumed DP credit from the on-field team or from operator deaths.
function alternatives(ctx,clock,paths,opts){
  const masks=new Map();
  for(const p of paths){
    const mask=p.rows.map(v=>+!!v).join('');
    if(masks.has(mask)&&masks.get(mask).spent<=p.spent)continue;
    masks.set(mask,p);
  }
  const items=Array.from(masks,([mask,p])=>{
    const m=ledger(ctx,clock,p.rows,opts);
    const first=Q.awake+fr((pulse.sp-m.sp)/Q.D.rates[0]);
    return {mask,plan:p,spent:p.spent,sp:m.sp,previous:m.previous,first};
  });
  items.sort((a,b)=>a.spent-b.spent||a.previous-b.previous||a.sp-b.sp||b.plan.evidence-a.plan.evidence);
  const frontier=[];
  for(const a of items){
    if(frontier.some(b=>b.previous<=a.previous&&b.sp<=a.sp))continue;
    frontier.push(a);
  }
  return frontier;
}

// Phase I has no natural SP. Manual departures and, optionally, the
// regular adds from each pulse feed back into this queue. If multiple
// events land in a frame, accumulate before capping and reset on cast.
function ledger(ctx,clock,blocked=[],opts={}){
  const due=new Map(),moves=[],pulses=[];
  const landing=fr(number(opts.arrive,0,10,clock.delay/FPS));
  const lag=number(opts.clear,0,180,0);
  const account=(t,n,kind,i)=>{
    if(t>=clock.stop||t<0)return;
    if(!due.has(t))due.set(t,[]);
    due.get(t).push({kind,n,i});
  };
  let hit=0,pending=0,total=0;
  for(const r of clock.orbs){
    if(blocked[r.i]){hit++;continue;}
    if(r.start+landing>=clock.stop)pending++;
    else account(r.start+landing,guard.sp,'orb',r.i);
  }
  for(const [at,n] of opts.exits||[]){
    if(Number.isFinite(at)&&Number.isInteger(n)&&n>0&&n<=999)
      account(fr(at),n*pulse.gain,'exit',0);
  }
  let sp=0;const delivered=[];
  for(let t=0;t<clock.stop;t++){
    const inputs=due.get(t);
    if(!inputs)continue;
    const gain=inputs.reduce((sum,q)=>sum+q.n,0);
    const before=sp;
    total+=gain;sp+=gain;
    let pulseHit=null;
    if(sp>=pulse.sp){
      const damage=Math.round(pulse.atk*Math.min(pulse.cap,pulse.initial+pulses.length*pulse.step));
      pulseHit={t,damage,adds:ctx.normal.count,over:sp-pulse.sp};
      pulses.push(pulseHit);sp=0;
      if(lag>0)for(const start of ctx.normal.returns)
        account(t+start+fr(lag),pulse.gain,'return',pulses.length);
    }
    for(const x of inputs)if(x.kind==='orb')delivered.push(x.i);
    moves.push({inputs,t,before,gain,sp,pulse:pulseHit});
  }
  return {moves,pulses,sp,total,hit,pending,delivered,
    previous:pulses.length,adds:pulses.length*ctx.normal.count};
}

const api={lift,geometry,segment,distance,cutoff,lanes,speedItems,known,along,opening,shades,hit,intercept,first,rays,places,blocking,defence,swordRisk,assign,ledger,addr,art,phys};
if(node)module.exports=api;
else root.LensCrownGuard=api;
})(globalThis);
