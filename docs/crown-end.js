/* Route forecasts for the Crown reinforcements. Keep an uncertain
 * activation separate from an observed or predicted clear time. */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const Q=node?require('./crown'):root.LensCrown;
const T=node?require('./transit'):root.LensTransit;
const P=node?require('./planner'):root.LensPlanner;
const S=node?require('./schedule'):root.LensSchedule;
const E=node?require('./engine'):root.Engine;
const C=node?require('./combat'):root.LensCombat;
const D=Q.D.cleanup;
const EPS=1e-7,FPS=Q.FPS;
const frame=t=>Math.ceil(t*FPS-EPS);
const point=(p,t)=>[p.a[0]+(t-p.start)*p.dx,p.a[1]+(t-p.start)*p.dy];
const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const close=(a,b)=>Math.abs(a-b)<EPS;
function track(r){
  const parts=r.segments.map(s=>({...s}));
  for(const w of r.waits)if(!w.hidden)parts.push({a:w.pos,b:w.pos,start:w.start,end:w.end});
  const motion=parts.filter(p=>p.end-p.start>EPS).sort((a,b)=>a.start-b.start);
  let leg=0,last;
  for(const p of motion){
    if(last&&(!close(p.start,last.end)||near(last.b,p.a)>EPS))leg++;
    p.dx=(p.b[0]-p.a[0])/(p.end-p.start);
    p.dy=(p.b[1]-p.a[1])/(p.end-p.start);
    p.leg=leg;
    last=p;
  }
  return motion;
}
function where(r,t){
  if(t<r.enter-EPS||t>=r.out-EPS)return null;
  const seg=r.track.find(q=>q.start<=t+EPS&&t<q.end-EPS);
  return seg?point(seg,t):null;
}
// Solve relative motion piece by piece. A wait is a stationary segment;
// never interpolate across hidden intervals or teleport checkpoints.
function overlap(a,b,radius){
  const spans=[];
  for(const l of a.track)for(const r of b.track){
    const start=Math.max(l.start,r.start),end=Math.min(l.end,r.end,a.out,b.out);
    if(start>=end-EPS)continue;
    const [x,y]=point(l,start),[u,v]=point(r,start);
    const dx=l.dx-r.dx,dy=l.dy-r.dy,d=dx*dx+dy*dy;
    const z=(x-u)**2+(y-v)**2-radius**2;
    let lo=start,hi=end;
    if(d<EPS*EPS){
      if(z>EPS)continue;
    }else{
      const c=(x-u)*dx+(y-v)*dy,det=c*c-d*z;
      if(det<-EPS*d)continue;
      const w=Math.sqrt(Math.max(0,det));
      lo=Math.max(start,start+(-c-w)/d);hi=Math.min(end,start+(-c+w)/d);
    }
    if(hi<lo-EPS||lo>=Math.min(a.out,b.out)-EPS)continue;
    if(close(lo,hi)&&close(lo,end))continue;
    const last=spans.at(-1);
    if(last&&close(last.end,lo)&&last.l===l.leg&&last.r===r.leg){
      last.end=hi;
    }else spans.push({start:lo,end:Math.max(lo,hi),l:l.leg,r:r.leg});
  }
  return spans;
}
const kinds={
  '仁慈之触':'touch','萨卡兹子裔补给车':'cart','魂灵涡流':'wisp',
  '棱镜魂灵残迹':'laser','粹影魂灵法骸':'caster','殉亡魂灵圣杯':'vessel',
  '裹骸死士':'assassin','萨卡兹枯朽吸纳者':'maw','萨卡兹枯朽吞噬者':'maw',
  '托生莲座':'seat','萨卡兹王庭军精锐战士':'soldier'
};
const family=r=>r.kind==='caster'||r.kind==='laser';
const protectedAt=(r,t)=>r.zones.some(w=>w.start<=t+EPS&&t<=w.end+EPS);
// Only the first three charges. No assumed casts, and no slots freed by
// them. Count a contact only if it covers at least one game frame.
function collect(rows,enabled){
  const possible=[],taken=[];
  const free=rows.filter(r=>r.kind==='wisp');
  for(const a of rows.filter(family))for(const b of free){
    for(const w of overlap(a,b,.25)){
      const t=frame(w.start)/FPS;
      if(t>w.end+EPS||!where(a,t)||!where(b,t))continue;
      if(near(where(a,t),where(b,t))>.25+EPS)continue;
      possible.push({a:a.id,b:b.id,t,at:where(b,t),until:w.end});
    }
  }
  possible.sort((a,b)=>a.t-b.t||a.a-b.a||a.b-b.b);
  for(const c of possible){
    const a=rows[c.a],b=rows[c.b];
    if(b.pick||a.charges.length>=3)continue;
    a.charges.push(c);b.pick=c;taken.push(c);
    if(enabled)b.out=c.t;
  }
  return {possible,taken};
}
function bind(rows){
  const vessel=rows.find(r=>r.kind==='vessel');
  if(!vessel)return null;
  for(const r of rows)if(!r.air&&r!==vessel)r.zones=overlap(vessel,r,D.radius);
  return vessel;
}


function clocks(row){
  const {set,shot}=row;
  const hit=set.opts.killed??80;
  const flip=Math.min(set.ctx.map.waveLimit,hit+Q.blinkFrames/FPS);
  const start=hit+Q.targetFrames/FPS;
  const ok=!shot.cut&&shot.fall!=null;
  const end=ok?start+shot.fall:null;
  const pulses=set.line.pulses.slice(0,shot.count).map(p=>start+p.t/FPS);
  return {hit,flip,start,end,pulses,ok};
}
function groups(ctx,row,late=false){
  const view=ctx.scene.view;
  const absolute=row?clocks(row):{flip:null,pulses:[],end:null,ok:false};
  const fixed={...ctx.board,waves:ctx.board.waves.slice(1,2)};
  const route=e=>T.travel(ctx.board,e,E.unitStats(view,e.id),{late});
  const script=S.follow(fixed,{hard:view.hard,relics:view.relics.map(q=>q.name)});
  const events=script.events.filter(e=>!e.friendly&&!e.pen);
  const extra=trigger=>T.assemble(view,{trigger,late}).routes;
  const choices=[{key:'end',name:'收尾',when:absolute.end,list:extra(ctx.end.trigger)}];
  const list=extra(ctx.normal.trigger);
  for(const [i,when] of absolute.pulses.entries()){
    choices.push({key:'pulse'+i,name:'震荡 '+(i+1),when,list});
  }
  if(!absolute.pulses.length)choices.push({key:'pulse',name:'假设一次震荡',when:null,list});
  choices.push({key:'fixed',name:'转场固定波',when:absolute.flip,list:events.map(route)});
  return choices;
}
function rowOf(ctx,raw,id){
  const marked=ctx.map.marked.includes(raw.event.unit.id);
  const kind=kinds[raw.enemy.name]||'other';
  return {...raw,id,kind,marked,out:raw.finish,track:track(raw),zones:[],charges:[],pick:null};
}
function scene(ctx,row=null,opt={}){
  const batches=groups(ctx,row,!!opt.late);
  const batch=batches.find(q=>q.key===opt.key)||batches[0];
  return respace(ctx,batches,batch,opt);
}
function snapshot(scene,time){
  const visible=[];
  for(const r of scene.rows){
    const pos=where(r,time);
    if(!pos)continue;
    visible.push({r,pos,shield:protectedAt(r,time),charges:scene.picked?r.charges.filter(w=>time>=w.t-EPS).length:0});
  }
  const sheltered=visible.filter(v=>v.shield);
  const first=scene.arrivals.find(r=>r.eta>time+EPS);
  return {visible,sheltered,first,time,absolute:scene.batch.when==null?null:time+scene.batch.when};
}
function peaks(scene){
  const marks=new Set([0]);
  for(const r of scene.rows){
    marks.add(frame(r.enter));
    for(const w of r.zones)marks.add(frame(w.start));
    for(const t of r.track)marks.add(frame(t.start));
  }
  let covered=0,at=0,loaded=0,crowd=0;
  for(const t of [...marks].sort((a,b)=>a-b)){
    const shot=snapshot(scene,t/FPS);
    if(shot.sheltered.length>covered){at=t/FPS;covered=shot.sheltered.length;}
    if(shot.visible.length>loaded){crowd=t/FPS;loaded=shot.visible.length;}
  }
  return {at,covered,crowd,loaded};
}
function damage(hit,active=true){
  const raw=Math.max(0,hit),taken=active?raw*D.through:raw;
  return {ground:taken,redirected:raw-taken};
}


// Only reorder slots originally occupied by enemies in the same cue.
// Auxiliary actions still use their own frames.
function resolveTies(ctx,list,order='script',seed=171){
  if(order==='early')return list;
  let code=seed>>>0;
  function random(){
    code=(Math.imul(code,1664525)+1013904223)>>>0;
    return code/4294967296;
  }
  const groups=new Map();
  for(const r of list){
    const e=r.event,key=e.wave+'/'+e.frag+'/'+e.lo+'/'+e.hi;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(r);
  }
  const out=new Map();
  for(const tied of groups.values()){
    const slots=tied.map(r=>r.event.frame);
    if(order==='reverse')slots.reverse();
    if(order==='shuffle')for(let k=slots.length-1;k>0;k--){
      const j=Math.floor(random()*(k+1));
      [slots[j],slots[k]]=[slots[k],slots[j]];
    }
    tied.forEach((r,i)=>{
      const e=r.event;
      const sec=order==='late'?e.latest:slots[i]/FPS;
      const row=T.travel(ctx.board,{...e,sec,earliest:e.lo/FPS},r.enemy);
      out.set(r,row);
    });
  }
  return list.map(q=>out.get(q));
}
function respace(ctx,batches,batch,opt={}){
  const order=opt.order||(opt.late?'late':'script');
  const rows=resolveTies(ctx,batch.list,order,opt.seed).map((r,i)=>rowOf(ctx,r,i));
  const picked=opt.collect!==false;
  const {possible,taken}=collect(rows,picked);
  const vessel=bind(rows);
  const arrivals=rows.filter(r=>r.threat&&(!picked||!r.pick)).sort((a,b)=>a.eta-b.eta||a.id-b.id);
  const until=Math.max(1,...rows.map(r=>r.out));
  const total=rows.reduce((n,r)=>n+r.enemy.health,0);
  const summary={ctx,batch,batches,rows,possible,taken,picked,vessel,arrivals,until,total,order};
  return {...summary,...peaks(summary)};
}
function samples(x,n=48,seed=74587){
  const rows=[];
  for(let i=0;i<n;i++){
    const v=respace(x.ctx,x.batches,x.batch,{order:'shuffle',collect:x.picked,
      seed:(seed+Math.imul(i+1,2654435761))>>>0});
    rows.push({peak:v.covered,time:v.at,got:v.taken.length,first:v.arrivals[0]?.eta??null,
      late:v.vessel?.waits[0]?.end??null,count:v.rows.filter(r=>r.zones.length).length});
  }
  const bounds=k=>{
    const values=rows.map(v=>v[k]).filter(Number.isFinite);
    return values.length?[Math.min(...values),Math.max(...values)]:null;
  };
  return {n,seed,peaks:bounds('peak'),time:bounds('time'),got:bounds('got'),
    first:bounds('first'),count:bounds('count'),late:bounds('late')};
}


// Compare exposure for a reserve slot. A candidate with a finite duration
// is scored on one contiguous cast, never an impossible sum of recasts.
function profiles(ctx){
  const strip=(n,front=false)=>{
    const range=[];
    for(let i=0;i<n;i++)for(let j=-1;j<=1;j++)if(!(front&&i===n-1&&j))range.push([i,j]);
    return range;
  };
  const options=[
    {id:'marks',name:'预备高台 · 3×4 对空',range:strip(4),air:true,high:true},
    {id:'arts',name:'预备高台 · 单体术师',range:strip(4,true),air:true,high:true},
    {id:'lane',name:'预备地面 · 自身及前两格',range:[[0,0],[1,0],[2,0]],air:false,high:false}
  ];
  for(const u of ctx.crew){
    const s=C.descriptor(u),id=u.name+u.c.skill;
    const opts={u,high:!!u.op.high};
    const slow=u.name==='安洁莉娜'&&u.c.skill>=2;
    if(s.idle.attack&&!slow&&u.base?.length){
      options.push({...opts,id:u.name+'/idle',name:u.name+' · 普攻',range:u.base,air:s.idle.air});
    }
    const extra=['阿米娅3','安洁莉娜2','安洁莉娜3'].includes(id);
    if((extra||s.supports&&s.active.attack)&&u.active?.length&&u.skill?.duration>0&&
      !u.skill.ammo&&Number.isFinite(u.skill.duration)&&u.skill.type==='manual'){
      const range=extra?u.active:s.active.range;
      options.push({...opts,id:u.name+'/skill',name:u.name+' · S'+u.c.skill+' 范围',
        range,air:extra||s.active.air,duration:u.skill.duration});
    }
  }
  return options;
}
function slots(scene,row){
  const fixed=new Map(),unavailable=new Set(),used=new Set();
  const valid=scene.batch.key==='end'&&scene.batch.when!=null&&row?.shot.fall!=null;
  if(!valid)return {valid:false,fixed,used,unavailable};
  const now=row.shot.fall;
  for(const p of [...row.shot.party,...row.shot.support]){
    const name=p.u.name;
    const survivor=row.final.find(z=>z.name===name&&z.live);
    if(p.carrier!=null)unavailable.add(name);
    if(!survivor)continue;
    const m=p.m||(name===row.set.path.loc?.u.name?row.set.path.loc:row.angel);
    if(m){
      used.add(m.key);
      fixed.set(name,m);
    }
    if(p.kind==='melt'){
      if(p.using&&!survivor.returns)used.add(p.onTile);
      for(const q of p.tokens)if(q.at<=now&&(q.end==null||q.end>now))used.add(q.key);
    }
  }
  return {valid:true,fixed,used,unavailable};
}
// Divide at vessel entries and exits. Within one part the share of an
// incoming hit attributed to the chosen target is constant.
function intervals(r,keys,ready){
  const spans=[];
  function add(start,end,taken){
    start=frame(start)/FPS;end=frame(end)/FPS;
    if(end-start<=EPS)return;
    const last=spans.at(-1);
    if(last&&close(last.end,start)&&last.taken===taken)last.end=end;
    else spans.push({start,end,taken});
  }
  for(const v of r.visits){
    if(!keys.has(v.key))continue;
    const until=Math.min(v.end,r.out);
    let t=Math.max(ready,v.start);
    if(t>=until)continue;
    for(const z of r.zones){
      if(z.start>=until||z.end<=t)continue;
      add(t,Math.min(until,z.start),1);
      add(Math.max(t,z.start),Math.min(until,z.end),D.through);
      t=Math.min(until,z.end);
    }
    add(t,until,1);
  }
  return spans;
}
function windowOf(spans,duration=Infinity){
  if(!spans.length)return null;
  // A piecewise-linear exposure integral only changes slope when one of
  // the window edges crosses a segment endpoint.
  const first=spans[0].start;
  const candidates=new Set([frame(first)/FPS]);
  if(Number.isFinite(duration)){
    for(const w of spans)for(const t of [w.start,w.end,w.start-duration,w.end-duration]){
      const a=frame(t);
      if(a/FPS>=first-EPS)candidates.add(a/FPS);
      if((a-1)/FPS>=first-EPS)candidates.add((a-1)/FPS);
    }
  }
  let best=null;
  for(const at of [...candidates].sort((a,b)=>a-b)){
    const inside=[];
    let active=0,effective=0;
    for(const w of spans){
      const start=Math.max(at,w.start),end=Math.min(at+duration,w.end);
      if(end-start<=EPS)continue;
      active+=end-start;effective+=(end-start)*w.taken;
      inside.push({start,end,taken:w.taken});
    }
    if(!inside.length||best&&best.effective>=effective-EPS)continue;
    best={at,active,effective,inside,until:inside.at(-1).end};
  }
  return best;
}
function placements(scene,row,target,form,options={}){
  const {ctx}=scene,{used,unavailable,fixed,valid}=slots(scene,row);
  const ready=Math.max(0,options.ready||0);
  const name=form.u?.name;
  const locked=fixed.get(name);
  const clock=valid&&name?timing(row,form,locked,ready,options.manual):{ready};
  function fail(reason){return {reason,items:[],locked,valid,clock};}
  if(target.air&&!form.air)return fail('该范围不能对空，请换能对空的干员。');
  if(target.kind==='assassin'&&!options.reveal)return fail('死士有隐匿。确认能反隐后，才计算未阻挡路线上的射程。');
  if(unavailable.has(name))return fail('该干员已被装载。本次按未解救处理。');
  if(valid&&!locked&&fixed.size+Math.max(0,row.set.reserve-1)>=scene.ctx.scene.view.cap)
    return fail('没有额外的部署位。先确认可以撤谁。');
  if(clock.ready>=target.out&&!(clock.ongoing>ready))return fail(!Number.isFinite(clock.ready)?
    '当前条件无法推算可用时间。':'预计就绪时目标已离场，请换人或核对实际状态。');
  const items=[];
  for(const tile of ctx.scene.spaces){
    if(locked?tile.key!==locked.key:used.has(tile.key)||form.high!==(tile.type==='high'))continue;
    let best=null;
    const dirs=locked?[locked.dir??0]:[0,1,2,3];
    for(const dir of dirs){
      const area=P.keys(ctx.board,form.range,tile.pos,dir);
      const spans=intervals(target,area,clock.ready);
      let timed=windowOf(spans,form.duration);
      if(clock.ongoing>ready){
        const open=intervals(target,area,ready).filter(w=>w.start<clock.ongoing-EPS)
          .map(w=>({...w,end:Math.min(w.end,clock.ongoing)}));
        const used=windowOf(open);
        if(used&&(!timed||used.effective>=timed.effective-EPS))timed={...used,ongoing:true};
      }
      if(!timed)continue;
      const exposed=target.marked?target.visits.some(w=>w.end>timed.at&&w.start<timed.until&&
        area.has(w.key)&&adjacent(tile.pos,w.pos)):false;
      const candidate={...tile,dir,area,exposed,...timed,need:Math.ceil(target.enemy.health/timed.effective-EPS)};
      if(!best||compare(candidate,best)<0)best=candidate;
    }
    if(best)items.push(best);
  }
  if(!items.length)return fail(locked?'当前站位够不到目标。':'未找到能覆盖目标的可用格。');
  return {items:items.sort(compare),locked,valid,clock,reason:''};
}
function compare(a,b){
  return (close(b.effective,a.effective)?0:b.effective-a.effective)||
    Number(a.exposed)-Number(b.exposed)||a.at-b.at||b.active-a.active||a.key-b.key||a.dir-b.dir;
}
function adjacent(p,q){return Math.abs(p[0]-q[0])<=1&&Math.abs(p[1]-q[1])<=1;}
function blast(scene,r,t,tile){
  const p=where(r,t);
  if(!r.marked||!p)return null;
  const pos=T.center(p),at=t+.95+.10;
  return {pos,spawn:t+.95,at,until:at+D.dread.duration,
    exposed:tile?adjacent(pos,tile.pos):null};
}


// For displayed thresholds use post-defence damage. A single target is
// assumed to receive all the fire. Keep the halo pool separate: the
// vessel is assumed alive for every listed span, without HP depletion.
function requirement(item,target,rate){
  const supply=Math.max(0,rate);
  let left=target.enemy.health,redirected=0;
  for(const w of item.inside){
    if(!supply)break;
    const need=left/(supply*w.taken),available=w.end-w.start;
    redirected+=supply*Math.min(need,available)*(1-w.taken);
    if(need<=available+EPS){
      return {time:Math.min(w.end,w.start+need),left:0,redirected};
    }
    left-=supply*w.taken*available;
  }
  return {time:null,left:Math.max(0,left),redirected};
}
function info(scene,r){
  switch(r.kind){
    case 'assassin':return `有隐匿，物法闪避 ${D.dodge*100}%。低于 ${D.threshold*100}% 血被挡会向前闪现约 ${D.blink} 格。留第二道阻挡，并检查强击。`;
    case 'maw':return `首次阻挡会吞人，随后防御 +${D.armor}，移速降低 ${Math.abs(D.change*100)}%。图上为未阻挡轨迹。优先远程处理。`;
    case 'cart':return '存活时强化仁慈之触并附加凋亡损伤。先处理补给车可减轻阻挡压力。';
    case 'touch':return `物法减伤 ${D.touch*100}%。阻挡它可暂时加一阻挡，最多叠 ${D.cap} 次。留意补给车的加成。`;
    case 'seat':return '抵达不扣生命，但会装载干员。这里按空座速度画线，载人后的时刻请看部署页。';
    case 'vessel':return `飞行。${D.radius} 格内地面敌人只承受 ${D.through*100}% 伤害，圣杯承担其余部分。图上假设圣杯一直存活。`;
    case 'laser':return '可拾取涡流。带充能时警惕同行同列的持续法伤，别把多人排成一线。';
    case 'caster':return '可拾取涡流。充能后可能产生旋转法球，注意近身法伤。';
    case 'soldier':return '攻击会附带凋亡损伤。注意干员爆发后无法开技的时间。';
    case 'wisp':return r.pick&&scene.picked?'预计会被拾取，路线到拾取帧截止。':'可被残迹或法骸拾取。先清理涡流可以减少敌方充能。';
    default:return '';
  }
}


// Rebuild the wallet up to the last hit, not to the end of the proposed
// deployment list. Ignore unscheduled credits, including early DPS exits.
function balance(row){
  const {set,shot}=row;
  if(shot.cut||shot.fall==null||set.opts.charged!==false)return null;
  const start=-Q.targetFrames/FPS,end=shot.fall;
  const wallet=C.budget(set.ctx.scene.view,set.ctx.crew,{dp:set.opts.dp??40,rate:shot.deploy.rate});
  const ops=shot.deploy.list.map(p=>({at:p.at,cost:p.u.v.dp}));
  for(const a of set.changes)ops.push({at:a.at,cost:-a.refund});
  for(const p of shot.party){
    for(const q of p.tokens||[])if(!q.free)ops.push({at:q.at,cost:3});
  }
  let last=start,dp=wallet.dp;
  const {rate,cap}=wallet;
  const actions=ops.filter(a=>a.at<=end+EPS).sort((a,b)=>a.at-b.at);
  for(const a of actions){
    dp=Math.min(cap,Math.min(cap,dp+Math.max(0,a.at-last)*rate)-a.cost);
    last=a.at;
  }
  dp=Math.min(cap,dp+(end-last)*rate);
  return {dp,cap,rate,free:Math.max(0,last+.8-end),actions};
}
// A drill only knows about prior deployments it actually scheduled. A
// normal redeployment is estimated at 1.5x, with no specialist exceptions.
function timing(row,form,lock,ready,manual=false){
  const u=form.u,bar=row.shot.fall;
  const actor=[...row.shot.party,...row.shot.support].find(p=>p.u.name===u.name&&p.at<=bar*FPS+EPS);
  const active=!!form.duration;
  const bank=balance(row);
  const plan={bank,ready,locked:!!lock,prior:!!actor,manual:false};
  if(lock){
    const again=(cost,begin,number=0)=>{
      const s=u.skill,elapsed=begin-actor.at/FPS;
      if(C.refund(s,number)&&s.source==='time')return C.rearm(s,elapsed,number,FPS,s.sp-cost)??Infinity;
      const wait=need=>s.everySP?C.recharge(need,s.rate,s.everySP,elapsed,FPS)??Infinity:
        Math.max(0,need)/Math.max(.01,s.rate);
      const left=wait(cost);
      const pending=actor.refundAt/FPS-begin;
      if(pending>EPS&&s.firstSP&&!number)return Math.min(left,Math.max(pending,wait(cost-s.firstSP)));
      return left;
    };
    const remain=actor.using?Math.max(0,actor.off/FPS-bar):0;
    if(active){
      if(remain>0)plan.ongoing=remain;
      if(manual){plan.manual=true;return plan;}
      if(actor.kind==='chimera'&&remain){
        plan.ready=Infinity;
      }else if(actor.special){
        plan.ready=Math.max(ready,remain+again(u.skill.sp-(actor.sp||0),bar+remain,remain?actor.casts.length:0));
      }else if(actor.casts){
        plan.ready=Math.max(ready,remain?remain+again(u.skill.sp,bar+remain,actor.casts.length):
          (actor.next??0)/FPS-bar);
      }else{
        // The puller and Angelina have only one modelled cast.
        const path=row.set.path;
        const begin=u.name==='安洁莉娜'?path.order.angelAt:path.order.hit-1;
        plan.ready=Math.max(ready,begin+u.skill.duration+again(u.skill.sp,begin+u.skill.duration,1)-bar);
      }
    }else{
      plan.ready=Math.max(ready,remain);
      if(actor.kind==='chimera'&&remain)plan.ready=Infinity;
    }
  }else{
    plan.cool=actor?Math.max(0,(actor.end??bar)+u.v.redeploy-bar):0;
    plan.price=Math.floor(u.v.dp*(actor?1.5:1)+EPS);
    let pay=0;
    if(bank&&plan.price>bank.dp+EPS)
      pay=bank.rate>0&&plan.price<=bank.cap?(plan.price-bank.dp)/bank.rate:Infinity;
    plan.deploy=frame(Math.max(plan.cool,pay,bank?.free||0))/FPS;
    plan.manual=manual&&active;
    plan.ready=Math.max(ready,plan.deploy+Math.max(.33,u.freeze||0,
      active&&!manual?(u.skill.delay??Infinity):0));
  }
  plan.ready=frame(plan.ready)/FPS;
  return plan;
}


const api={track,where,overlap,family,protectedAt,clocks,groups,scene,snapshot,damage,resolveTies,samples,profiles,slots,intervals,windowOf,placements,adjacent,blast,requirement,info,balance,timing,D};
if(node)module.exports=api;
else root.LensCrownEnd=api;
})(globalThis);
