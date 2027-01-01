(function(root){
'use strict';
// A numerical schedule calculation for the two non-attacking aerial targets
// in 轻舟共渡. Input is a roster and public path data. No client state or art.
const common=typeof module==='object'&&module.exports;
const C=common?require('./combat.js'):root.LensCombat;
const T=common?require('./transit.js'):root.LensTransit;
const P=common?require('./planner.js'):root.LensPlanner;
const W=common?require('./pressure.js'):root.LensPressure;
const EPS=1e-7;
const step=(x,fps)=>Math.ceil(fps*x-EPS);
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const d2=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
const air=scene=>scene.board.id==='ro4_duel_b'&&scene.targets.length===2&&
  scene.targets.every(r=>r.air&&r.event.unit.id==='2090_skzjbc'&&r.event.unit.damage==='none');
const {talents,meleePower}=C;
function describe(u){
  const spec=C.descriptor(u),kit=talents(u);
  const kind=({'蕾缪安3':'salute','提丰3':'mark'})[spec.id]||spec.mode;
  if(u.name==='能天使'){
    // Angel's Blessing applies to the caster regardless of which other
    // operator receives it. Do not assign an unobserved ally buff.
    for(const mode of ['idle','active']){
      const form=spec[mode];
      form.atk+=u.v.atk*(kit.two.atk||0);
    }
  }
  const direct=kind==='salute'||kind==='mark';
  if(direct){
    spec.supports=true;
    spec.canPress=spec.ready!=null;
    spec.active={...spec.active,attack:true,air:true};
    if(kind==='mark'){
      spec.active.interval=(u.v.seconds+kit.ability.base_attack_time)*100/u.v.speed;
      spec.active.scale=kit.ability.s3_atk_scale;
    }
  }
  return {...spec,kit,kind};
}
function skillAmmo(s,elapsed){
  const {ability:a,two:b}=s.kit;
  if(s.kind==='salute')return a.trigger_time+(elapsed+EPS>=b.interval?b.add_count:0);
  if(s.kind==='mark')return a.s3_trigger_time;
  if(s.kind==='ammo')return a.trigger_time;
  return 0;
}
// A path is immutable until its first load. Store one shared frame series for
// the unloaded case, and a separate clock for each actual pickup time.
function trace(r,until,fps,loaded=null){
  const size=Math.floor(until*fps+EPS)+1,frames=new Array(size);
  let j=0;
  for(let t=0;t<size;t++){
    const now=t/fps;
    if(now<r.enter-EPS)continue;
    const delta=loaded==null||now<=loaded?0:W.rideDelay(r.segments,loaded,now);
    const time=now-delta;
    if(time+EPS>=r.eta)return {frames,arrival:t,delta};
    while(j+1<r.segments.length&&r.segments[j].end<time-EPS)j++;
    const s=r.segments[j],f=clamp((time-s.start)/(s.end-s.start),0,1);
    const x=s.a[0]+(s.b[0]-s.a[0])*f,y=s.a[1]+(s.b[1]-s.a[1])*f;
    const cx=Math.floor(x+.5+EPS),cy=Math.floor(y+.5+EPS);
    const near=(cx-x)**2+(cy-y)**2<=.09+EPS;
    frames[t]={x,y,key:cy*64+cx,near:near?cy*64+cx:-1,delta};
  }
  return {frames,arrival:Infinity,delta:0};
}
function prepare(scene,opts={}){
  if(!air(scene))throw Error('Only for the two selected lotus seats');
  const fps=clamp(Math.round(opts.fps||30),5,30);
  const until=P.demands(scene,opts.horizon).until,paths=scene.targets.map(r=>{
    const route=T.travel(scene.board,r.event,r.enemy,opts);
    for(const s of route.segments)s.speed=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1])/(s.end-s.start);
    const clean=trace(route,until,fps);
    const slowed=new Map();
    function loaded(t){
      if(!slowed.has(t)){
        if(slowed.size>90)slowed.clear();
        slowed.set(t,trace(route,until,fps,t/fps));
      }
      return slowed.get(t);
    }
    return {r:route,clean,loaded};
  });
  return {paths,scene,until,fps,steps:Math.floor(until*fps+EPS),
    output:opts.output??1,brand:new Set(opts.brand||[]),mod:scene.view.m,
    control:opts.control!==false,minimum:.1*scene.board.move,
    seed:opts.seed??null,aim:opts.aim||0,castDelay:opts.castDelay||0};
}
function foe(z,i){
  const hp=z.r.enemy.health;
  return {r:z.r,clock:z.clean,path:z,index:i,initial:hp,life:hp,death:null,arrival:null,
    loadedAt:null,hits:0,firstHitBy:null,firstHit:null,pos:null,lag:0,stamp:-1,wanted:false,
    armor:z.r.enemy.armor,hex:-1,resMod:0,flat:0,decay:0,decayEnd:-1,dot:0,ghost:false};
}
const alive=f=>f.life>EPS&&f.arrival==null;
function unit(m,order,h){
  const s=m.spec,{fps}=h;
  // The first reported cast may include bonus SP and a deliberate hold.
  // Replays start charging at deployment, independently of that decision.
  const charge=m.chargeAt??m.cast;
  const first=charge==null?Infinity:step(charge,fps);
  return {m,u:s.placed||s.u,order,kit:s.kit,kind:s.kind,at:step(m.at,fps),start:step(m.start,fps),
    dead:false,end:null,fallsTo:null,damage:0,first:null,attacks:0,kills:0,skillHits:0,
    perHitDP:0,ready:step(m.start,fps),cover:m.idle,form:s.idle,up:false,
    using:false,next:first,off:Infinity,casts:[],ammo:0,shots:0,locks:[],pending:null,
    stacks:0,last:-Infinity,contact:[0,0],mark:null,tally:0,placed:m.at,
    rounds:0};
}

// Use a local path clock after a controllable slow has first landed. The
// progress variable is measured along the original route's time axis.
// A single frame can straddle a corner or the start/end of the fixed wait.
function sluggish(f,seconds,t,h){
  if(h.wave?.sluggish)return h.wave.sluggish(f,seconds,t);
  if(!seconds||!h.control||!alive(f))return;
  if(f.progress==null){
    f.progress=t/h.fps-f.lag;
    f.segment=0;
    f.mobile={};
  }
  f.slowUntil=Math.max(f.slowUntil||0,t+step(seconds,h.fps));
  f.slows=(f.slows||0)+1;
}
function advance(f,t,h){
  const r=f.r,line=r.segments;
  let rest=1/h.fps,now=f.progress;
  const paused=t<=f.slowUntil;
  const factor=(paused?.2:1)*(f.loadedAt!=null?.5:1);
  while(rest>EPS&&f.segment<line.length){
    const s=line[f.segment];
    if(now>=s.end-EPS){f.segment++;continue;}
    const wait=now<s.start-EPS;
    const rate=wait?1:Math.max(factor,h.minimum/s.speed);
    const span=Math.min(rest,((wait?s.start:s.end)-now)/rate);
    if(paused&&!wait)f.slowMotion=(f.slowMotion||0)+span;
    now+=span*rate;rest-=span;
  }
  f.progress=now;
  f.lag=t/h.fps-now;
  if(now+EPS>=r.eta||f.segment>=line.length){
    f.arrival=t/h.fps;f.pos=null;return;
  }
  const seg=line[f.segment],p=f.mobile;
  const frac=clamp((now-seg.start)/(seg.end-seg.start),0,1);
  p.x=seg.a[0]+(seg.b[0]-seg.a[0])*frac;
  p.y=seg.a[1]+(seg.b[1]-seg.a[1])*frac;
  const x=Math.floor(p.x+.5+EPS),y=Math.floor(p.y+.5+EPS);
  p.key=y*64+x;p.near=(x-p.x)**2+(y-p.y)**2<=.09+EPS?p.key:-1;p.delta=f.lag;
  f.pos=p;
}
function move(f,t,h){
  if(!alive(f))return;
  if(f.progress!=null){advance(f,t,h);return;}
  if(t>=f.clock.arrival){
    f.arrival=t/h.fps;f.lag=f.clock.delta;f.pos=null;return;
  }
  f.pos=f.clock.frames[t];
  f.lag=f.pos?.delta||0;
}
function transport(p,foes,t,h){
  if(p.dead||t<p.at)return;
  p.up=true;
  if(!p.pending){
    const f=foes.find(f=>alive(f)&&f.pos?.near===p.m.key);
    if(f)p.pending={f,at:Math.max(p.start,t+step(.1,h.fps))};
  }
  if(!p.pending||t<p.pending.at)return;
  const {f}=p.pending;
  p.pending=null;
  if(!alive(f))return;
  if(f.loadedAt==null){
    f.loadedAt=t/h.fps;
    if(f.progress==null)f.clock=f.path.loaded(t);
  }
  p.dead=true;p.up=false;p.end=t/h.fps;p.fallsTo='托生莲座装载';p.carrier=f.index;
  if(p.using)p.casts.at(-1).interrupted=true;
  if(p.u.name==='蕾缪安')for(const foe of foes){foe.wanted=false;foe.stamp=-1;}
}
function watch(crew,foes,t,h){
  const lm=h.lm;
  if(!lm?.up||!lm.kit.one.interval)return;
  for(const f of foes){
    if(!alive(f)||f.wanted)continue;
    if(!f.pos){
      if(h.wave?.lowest)f.stamp=-1;
      continue;
    }
    let see=false;
    for(const p of crew)if(p.up&&p.kit.nation==='laterano'&&p.cover.has(f.pos.key)){see=true;break;}
    if(!see)f.stamp=-1;
    else if(f.stamp<0)f.stamp=t;
    else if(t-f.stamp>=step(lm.kit.one.interval,h.fps)){
      f.wanted=true;f.wantedAt=t/h.fps;
    }
  }
}

// Only the focus worksheet can attach a hit ledger. Omit talents
// without a modelled trigger and leave the independent duel path alone.
function settle(p,f,amount,t,h,type){
  // Hit counters (such as Iron Spearheads) lose a single unit even to
  // a lethal-looking hit. The damage ledger records actual life lost.
  if(f.mob&&h.wave?.absorb)amount=h.wave.absorb(t,p,type,amount,f);
  const n=f.path?.counter&&amount>0?Math.min(1,f.life):clamp(amount,0,f.life);
  if(n<=EPS)return;
  if(f.firstHit==null){f.firstHit=t/h.fps;f.firstHitBy=p.u.name;}
  if(p.first==null)p.first=t/h.fps;
  p.damage+=n;
  if(h.log)h.log(t,p,type,n,f);
  f.life-=n;
  if(f.life<EPS){
    f.life=0;f.death=t/h.fps;p.kills++;
  }
  return n;
}
function punch(p,f,rawAtk,type,t,h,pen=0,bonus=1,fixed=false){
  if(!alive(f)||rawAtk<=0||h.visibleOnly&&!f.pos)return 0;
  const e=f.r.enemy,arts=type==='arts';
  if(p.weakenUntil>t&&!p.special&&!fixed){
    rawAtk*=Math.max(0,1+p.weaken*p.u.v.atk/Math.max(1,strength(p,t,h)));
  }
  if(h.boost&&!p.special&&type!=='element'){
    const boost=h.boost(p);
    if(boost)rawAtk*=1+boost*p.u.v.atk/Math.max(1,strength(p,t,h));
  }
  if(type==='true'||type==='element'){
    return settle(p,f,rawAtk*h.output*(type==='true'?h.mod.true:1),t,h,type)||0;
  }
  if(p.u.name==='逻各斯'&&p.kit.two.duration&&arts){
    f.hex=t+step(p.kit.two.duration,h.fps);
    f.resMod=p.kit.two.magic_resistance;
    f.flat=p.kit.two.atk_addition;
  }
  const marked=f.hex>t;
  const resist=clamp(e.resistance+(marked?f.resMod:0),0,95);
  const angel=p.u.name==='能天使';
  let pierce=0;
  if(angel&&p.kit.one.def_penetrate_fixed){
    const k=p.kit.one;
    if(t-p.last>=step(k.duration,h.fps))p.stacks=0;
    pierce=p.stacks*k.def_penetrate_fixed;
    p.last=t;p.stacks=Math.min(k.max_stack_cnt,p.stacks+1);
  }
  if(angel&&(e.flying||f.path?.airborne||f.path?.seat))rawAtk*=p.kit.gear.atk_scale||1;
  const def=Math.max(0,f.armor-Math.min(e.armorStart||0,100*f.hits)-pierce)*
    (1-clamp(pen+(p.u.field?.pen||0),0,1));
  if(arts){
    rawAtk+=(marked?f.flat:0);
  }
  const rawHit=arts?rawAtk*(1-resist/100):Math.max(rawAtk*.05,rawAtk-def);
  let mul=h.output*(arts?h.mod.arts:h.mod.phys)*e.mitigation*bonus*(f.pos.taken??1);
  if(f.wanted&&h.lm?.up&&p.kit.nation==='laterano'){
    const z=h.lm.kit.one;
    mul*=(z.damage_scale??1)+(p===h.lm?z.damage_scale_add||0:0);
  }
  if(h.brand.has(f.pos.key)||T.shaded(h.zone??f.r.zone,f.pos.key,t/h.fps))mul*=.5;
  f.hits++;
  const n=settle(p,f,rawHit*mul,t,h,type)||0;
  if(arts&&p.kit.gear.ep_damage_ratio&&f.decayEnd<=t&&alive(f)){
    f.decay+=n*p.kit.gear.ep_damage_ratio;
    if(f.decay>=(e.rank==='领袖'?2000:1000)){
      f.decay=0;f.decayEnd=t+15*h.fps;f.dot=t+h.fps;
      f.decaySource=p;
    }
  }
  return n;
}
function distance(p,f){
  return Math.hypot(p.m.pos[0]-f.pos.x,p.m.pos[1]-f.pos.y);
}
function damageDistance(p,f){
  const z=p.kit.gear;
  if(!z.max_dist)return 1;
  return 1+z.damage_scale*clamp((distance(p,f)-z.min_dist)/(z.max_dist-z.min_dist),0,1);
}
function strength(p,t,h){
  const extra=p.u.field?.startAtkPct?C.castBonus(p.u,t/h.fps,p.casts?.at(-1)?.at):0;
  if(p.kind==='salute'){
    const b=p.kit.two;
    return p.u.v.atk*(t/h.fps-p.m.at+EPS>=b.interval?1+b.atk:1)+extra;
  }
  if(p.kind==='liberator'&&p.using){
    return meleePower(p.m.spec,p.charge,p.casts.length===1,p.reduced)+extra;
  }
  return p.form.atk+(h.wave&&p.kind==='agent'?p.steal||0:0)+extra;
}
function acceleration(p,t,h){
  const v=p.u.v;
  const bump=(t/h.fps-p.m.at<10?(p.u.field?.haste||0):0)+(h.haste||0)+(p.buffUntil>t?p.buffSpeed:0);
  const extra=p.using?p.m.spec.a.speed||0:0;
  const speed=clamp(v.speed+extra,10,600);
  const stolen=h.wave&&p.using&&p.kind==='agent'?p.haste||0:0;
  const angel=p.u.name==='能天使'?(p.kit.one.attack_speed||0)+(p.groundSpeed||0):0;
  return p.form.interval*speed/clamp(speed+bump+stolen+angel,10,600);
}
function canReach(p,f,skill){
  if(!alive(f)||!f.pos)return false;
  if((f.path?.seat||f.path?.airborne)&&!(skill?p.m.spec.active:p.m.spec.idle).air)return false;
  if(f.bound===p||p.u.name==='蕾缪安'&&f.wanted)return true;
  return (skill?p.m.active:p.m.idle).has(f.pos.key);
}
function priority(f){
  return f.r.eta+f.lag;
}
function earlier(a,b){
  return priority(a)<=priority(b)?a:b;
}
// Model an unhealed operator standing on a stationary imprint. Exposure
// accumulates on (t-1,t], then the lock blocks even a newly-ready skill.
// No overlap stacking. The 15th damage tick precedes the unlock.
function necrosis(p,t,h){
  const z=h.zone,k=p.m.key,s=p.u.skill,fps=h.fps;
  if(!z?.intervals.has(k))return true;
  const state=p.injury??={frames:0,bursts:[],until:-1,sp:s?.initial??0,shots:0};
  const since=t-p.at;
  const applies=s?.source==='time'&&s.rate>0&&s.type!=='passive'&&p.m.cast!=null&&!p.m.spec.grant;
  if(t<=state.until){
    if(since>0&&(state.until-t)%fps===0){
      const hit=100*Math.max(.05,1-p.u.v.res/100);
      p.hp-=hit;p.lost+=hit;state.sp=Math.max(0,state.sp-1);
      if(p.hp<=EPS){
        p.dead=true;p.up=false;p.end=t/fps;p.fallsTo='凋亡损伤';
        if(p.using)p.casts.at(-1).interrupted=true;
        return false;
      }
    }
    if(t<state.until){state.shots=p.attacks;return false;}
  }else if(since>0){
    if(!p.using&&applies){
      // Finishing a main skill is neither a recharge tick nor a new pulse.
      const ended=p.casts.at(-1)?.end;
      if(ended!=null&&Math.abs(ended*fps-t)<=1+EPS&&ended*fps<=t)state.sp=0;
      if(ended==null||Math.abs(ended*fps-t)>EPS){
        const pulse=s.everySP&&since%step(s.everySP,fps)===0?1:0;
        const extra=p.attacks>state.shots&&['逻各斯','蕾缪安'].includes(p.u.name)?p.kit.gear.sp||0:0;
        state.sp=Math.min(s.sp,state.sp+s.rate/fps+pulse+extra);
      }
    }else if(p.using)state.sp=0;
    state.frames+=T.coveredFor(z,k,(t-1)/fps,t/fps)*fps;
    if(state.frames+EPS>=10*fps){
      state.frames=0;state.until=t+15*fps;state.bursts.push(t/fps);
      state.shots=p.attacks;p.next=Infinity;
      return false;
    }
  }
  // Returning early on an imprint burst consumes a coincident grant.
  // Do not replay it when the 15-second lock ends.
  const end=p.casts[0]?.end;
  if(applies&&!p.using&&s.firstSP&&p.casts.length===1&&end!=null&&
     t===step(end,fps)+step(C.refundDelay,fps))state.sp=Math.min(s.sp,state.sp+s.firstSP);
  state.shots=p.attacks;
  if(state.bursts.length&&applies&&!p.using)p.next=state.sp+EPS>=s.sp?t:Infinity;
  return true;
}
function skillReady(p,foes,t,h){
  const s=p.m.spec;
  if(p.using||!s.canPress||t<p.next)return false;
  const gate=p.m.press?.[p.casts.length];
  if(gate!=null&&t<step(gate+h.castDelay,h.fps))return false;
  if(s.grant)return true;
  if(t<p.start)return false;
  if(s.manual&&(s.active.air||h.ground)&&s.active.attack&&(gate==null||p.kind==='mark'))return foes.some(f=>canReach(p,f,true));
  return true;
}
function activate(p,foes,t,h){
  const s=p.m.spec,at=t/h.fps;
  p.using=true;p.form=s.active;p.cover=p.m.active;p.shots=0;
  if(h.wave&&p.kind==='agent')p.haste=0;
  p.ammo=skillAmmo(s,at-p.m.at);
  p.charge=at-p.placed;p.reduced=0;p.contact=[0,0];
  p.off=p.ammo||p.kind==='arrows'&&p.casts.length?Infinity:t+step(s.length,h.fps);
  p.casts.push({at,ammo:p.ammo,hits:0,damage:0,...(p.u.skill?.firstSP&&p.casts.length?{ready:p.next/h.fps}:{})});
  p.locks=[];p.mark=null;
  if(p.kind==='salute')p.ready=t+step(p.kit.ability.aim_interval,h.fps);
  if(['liberator','rain','slash'].includes(p.kind))p.ready=t;
  if(p.kind==='mark'){
    const list=foes.filter(f=>canReach(p,f,true));
    if(list.length)p.mark=list.reduce(earlier);
  }
}
function finish(p,t,h){
  p.casts.at(-1).end=t/h.fps;
  p.using=false;p.cover=p.m.idle;p.form=p.m.spec.idle;p.placed=t/h.fps;
  p.extraSP=0;
  const s=p.u.skill;
  p.next=s?.source==='time'&&s.rate>0&&!p.m.spec.grant?
    t+step(C.rearm(s,(t-p.at)/h.fps,p.casts.length,h.fps)??Infinity,h.fps):Infinity;
}
function activeHit(p,t,h){
  if(!p.using)return;
  const c=p.casts.at(-1);
  c.hits++;c.last=t/h.fps;
  if(p.kind!=='salute'&&p.kind!=='mark'&&C.castBonus(p.u,t/h.fps,c.at))c.burstShots=(c.burstShots||0)+1;
  p.skillHits++;
}
// The launch points follow a marked target until the last lock. Once shells
// have been released, moving the target no longer moves the impact point.
function lock(p,targets,t,h){
  const fired=new Set(p.locks.slice(p.rounds));
  let fresh=targets.filter(f=>!fired.has(f));
  if(!fresh.length){p.rounds=p.locks.length;fresh=targets;}
  p.locks.push(h.wave?.lowest?fresh[0]:fresh.reduce(earlier));
  activeHit(p,t,h);
  const a=p.kit.ability;
  if(p.locks.length<p.ammo){p.ready=t+step(a.aim_interval,h.fps);return;}
  const atk=strength(p,t,h),cast=p.casts.at(-1);
  for(let i=0;i<p.locks.length;i++){
    const f=p.locks[i],point=f.pos||f.lastPos;
    if(!point)continue;
    const x=point.x+(h.rand?h.rand()*2-1:0)*a.emit_offset;
    const y=point.y+(h.rand?h.rand()*2-1:0)*a.emit_offset;
    h.queue.push({p,t:t+step(.3*i+h.aim,h.fps),x,y,atk,cast});
  }
  p.rounds=0;
  finish(p,t,h);
  p.ready=t+step(acceleration(p,t,h),h.fps);
}
function land(foes,t,h){
  if(!h.queue.length)return;
  for(let i=0;i<h.queue.length;){
    const q=h.queue[i];
    if(q.t>t){i++;continue;}
    h.queue.splice(i,1);
    const {p,atk}=q,a=p.kit.ability;
    const impact=h.events?{at:t,x:q.x,y:q.y,inner:a.dist_1,outer:a.dist_2,hits:[0,0]}:null;
    if(impact)h.events.push(impact);
    for(const f of foes){
      if(!alive(f)||!f.pos)continue;
      const d=d2(q,f.pos);
      const scale=d<=a.dist_1**2+EPS?a.proj_atk_scale_1:d<=a.dist_2**2+EPS?a.proj_atk_scale_2:0;
      if(!scale)continue;
      const dealt=punch(p,f,atk*scale,'phys',t,h);
      q.cast.damage+=dealt;
      if(impact)impact.hits[f.index]=d<=a.dist_1**2+EPS?2:1;
      if(d<=a.dist_1**2+EPS)q.cast.center=(q.cast.center||0)+1;
      else q.cast.outer=(q.cast.outer||0)+1;
    }
  }
}

// One shot may affect both lanes. Secondary victims need not be within the
// operator's own attack range if their centres are inside the splash.
function wisdel(p,main,foes,t,h){
  const s=p.m.spec,kit=p.kit,atk=strength(p,t,h);
  const echo=kit.gear.append_atk_scale??.5;
  const targets=foes.filter(f=>f.pos&&alive(f)&&d2(f.pos,main.pos)<=6.25+EPS);
  main.ghost=true;
  function blast(scale){
    for(const f of targets){
      const primary=f===main?(kit.one.main_atk_scale||1):1;
      punch(p,f,atk*s.active.scale*primary*scale,'phys',t,h);
    }
  }
  blast(1);
  const count=1+(kit.gear.enable_third_attack||0);
  for(let n=0;n<count;n++){
    const marks=targets.filter(f=>alive(f)&&f.ghost);
    blast(echo);
    for(const origin of marks){
      for(const f of foes)if(alive(f)&&f.pos&&d2(f.pos,origin.pos)<=kit.one.range_radius**2+EPS){
        punch(p,f,atk*kit.one.bomb_atk_scale,'phys',t,h);
      }
    }
  }
}

function arrow(p,f,t,h){
  const z=p.kit.one,m=p.kit.two,g=p.kit.gear;
  if(t-p.last>=step(z.duration||0,h.fps))p.stacks=0;
  p.last=t;
  p.stacks=Math.min(p.stacks+1,z.max_stack_cnt||0);
  p.contact[f.index]??=0;
  const boost=p.using&&p.contact[f.index]++<(m.max_stack_cnt??1);
  if(boost)sluggish(f,m.sluggish,t,h);
  const raw=strength(p,t,h)*p.form.scale*(boost?m.atk_scale||1:1)*(g.atk_scale||1);
  const bonus=g.value?g.damage_scale||1:damageDistance(p,f);
  return punch(p,f,raw,'phys',t,h,p.stacks*(z.def_penetrate||0),bonus);
}
function typhon(p,targets,t,h){
  if(p.using&&p.kind==='mark'){
    const count=p.kit.ability.s3_max_hit_num;
    for(let i=0;i<count;i++)h.rain.push({p,t:t+step(.1*i,h.fps)});
    return;
  }
  const times=p.using&&p.kind==='arrows'?2:1;
  for(let i=0;i<times;i++){
    const choices=targets.filter(alive);
    if(!choices.length)break;
    arrow(p,choices[i%choices.length],t,h);
  }
}
function rain(foes,t,h){
  for(let i=0;i<h.rain.length;){
    const hit=h.rain[i];
    if(hit.t>t){i++;continue;}
    h.rain.splice(i,1);
    const p=hit.p,point=p.mark?.pos||p.mark?.lastPos;
    if(!p.up||!point||!p.using)continue;
    const choices=foes.filter(f=>alive(f)&&f.pos&&d2(point,f.pos)<=1.3**2+EPS);
    if(!choices.length)continue;
    const idx=h.rand?Math.floor(h.rand()*choices.length):p.rounds++%choices.length;
    const c=p.casts.at(-1);
    c.damage+=arrow(p,choices[idx],t,h);
    c.arrows=(c.arrows||0)+1;
  }
}
function extraWord(p,targets,t,h){
  const z=p.kit.one;
  if(!z.prob)return;
  // A fixed fractional accumulator is used for the centre estimate. Optional
  // seeded draws for the sensitivity checks never feed back into the search.
  for(let j=0;j<(z.emit_count||1);j++){
    if(h.rand){if(h.rand()>=z.prob)continue;}
    else{
      p.tally+=z.prob;
      if(p.tally<1-EPS)continue;
      p.tally-=1;
    }
    const choices=targets.filter(alive);
    if(!choices.length)break;
    const f=choices[h.rand?Math.floor(h.rand()*choices.length):p.rounds++%choices.length];
    punch(p,f,strength(p,t,h)*z.atk_scale,'arts',t,h);
    sluggish(f,z.sluggish,t,h);
    if(z.element_atk_scale&&t<f.decayEnd)punch(p,f,strength(p,t,h)*z.element_atk_scale,'element',t,h);
  }
}
function defaultHit(p,targets,t,h){
  const s=p.m.spec,form=p.form,primary=targets[0],mode=p.using?p.kind:'plain';
  const radius=s.u.op.branch==='aoesniper'?1:s.u.op.branch==='reaperrange'?Infinity:0;
  const firstRain=mode==='rain'&&p.shots===0;
  let n=0,reduction=0;
  for(const f of targets){
    if(n>=form.targets&&!firstRain&&!(radius&&d2(f.pos,primary.pos)<=radius**2+EPS))continue;
    const hits=firstRain?2:form.hits;
    let scale=firstRain?form.first:form.scale;
    if(mode==='slash'&&p.shots>=10)scale=form.last;
    if(mode==='line'&&distance(p,f)<=3&&
       (p.m.pos[0]===Math.round(f.pos.x)||p.m.pos[1]===Math.round(f.pos.y)))scale=s.a.front;
    if(mode==='liberator')scale*=(p.ranger?p.kit.one.atk_scale_up:p.kit.one.atk_scale_base)||1;
    const atk=strength(p,t,h)*scale;
    for(let i=0;i<hits;i++){
      if(!alive(f))break;
      punch(p,f,atk,form.arts?'arts':'phys',t,h,0,damageDistance(p,f));
      if(h.knight?.up&&h.knight.using&&p.kit.nation==='kazimierz'&&h.knight.cover.has(f.pos.key)){
        punch(h.knight,f,strength(h.knight,t,h)*h.knight.kit.ability.atk_scale,'true',t,h);
      }
    }
    if(mode==='liberator'&&!alive(f))reduction++;
    if(p.u.name==='逻各斯')extraWord(p,targets,t,h);
    n++;
  }
  // Trait reduction occurs after the entire strike and excludes assists.
  if(reduction)p.reduced+=reduction;
  if(mode==='agent'){
    const earned=s.a.perHit||1;
    p.perHitDP+=earned;
    if(h.earn)h.earn(t,p,earned);
  }
}
function act(p,foes,t,h){
  if(!p.up||t<p.start||p.ready>t||!p.form.attack||!h.ground&&!p.form.air)return;
  const aiming=p.using&&p.kind==='mark';
  const targets=[];
  if(aiming&&!p.mark){
    for(const f of foes)if(canReach(p,f,true))p.mark=p.mark?earlier(p.mark,f):f;
  }
  for(const f of foes){
    if(!alive(f)||!f.pos)continue;
    if(aiming){
      const centre=p.mark?.pos||p.mark?.lastPos;
      if(!centre||d2(centre,f.pos)>1.3**2+EPS)continue;
    }else if(!canReach(p,f,p.using))continue;
    targets.push(f);
  }
  if(!targets.length)return;
  if(p.u.name==='能天使'&&p.kit.gear.cnt){
    p.groundSpeed=targets.some(f=>!f.path?.seat&&!f.path?.airborne&&!f.r.enemy.flying)?p.kit.gear.attack_speed:0;
  }
  if(h.wave&&targets.length>1)h.wave.sort(p,targets);
  else if(targets.length===2&&priority(targets[1])+EPS<priority(targets[0]))targets.reverse();
  if(p.kind==='salute'&&p.using){lock(p,targets,t,h);return;}
  const before=p.damage;
  const dt=Math.max(1,(h.frameTime||Math.round)(acceleration(p,t,h)*h.fps));
  if(p.kind==='ammo'&&h.wave?.spirits&&p.u.name==='维什戴尔')h.wave.spirits.shot(p,targets[0],foes,t,h,punch);
  else if(p.kind==='ammo'&&p.using)wisdel(p,targets[0],foes,t,h);
  else if(p.u.name==='提丰')typhon(p,targets,t,h);
  else defaultHit(p,targets,t,h);
  p.attacks++;p.ready=t+dt;
  if(p.using){
    activeHit(p,t,h);p.shots++;
    p.casts.at(-1).damage+=p.damage-before;
    if(p.ammo&&p.shots>=p.ammo){
      if(p.kind==='mark')p.off=t+step(.1*(p.kit.ability.s3_max_hit_num-1),h.fps)+1;
      else finish(p,t,h);
    }
  }else if(p.kit.gear.sp&&p.next<Infinity&&t<p.next&&
           (p.u.name==='逻各斯'||p.u.name==='蕾缪安'&&alive(targets[0]))){
    const s=p.u.skill;
    if((s?.everySP||C.refund(s,p.casts.length))&&s.rate>0){
      p.extraSP=(p.extraSP||0)+p.kit.gear.sp;
      const base=step(p.placed,h.fps),elapsed=(base-p.at)/h.fps;
      const dt=p.casts.length?C.rearm(s,elapsed,p.casts.length,h.fps,p.extraSP):
        C.recharge(s.need-p.extraSP,s.rate,s.everySP,elapsed,h.fps);
      p.next=Math.max(t+1,Math.min(p.next,base+step(dt,h.fps)));
    }else p.next=Math.max(t+1,p.next-step(p.kit.gear.sp/(s?.rate||1),h.fps));
  }
}
function rng(seed){
  let s=seed>>>0;
  return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
}

// Retain only the selected trajectory. These are derived measurements for
// the chart, not screen contents, raw input, or a record of real play.
function recorder(ctx,list){
  const fps=ctx.fps,n=ctx.steps+1;
  const lanes=list.map(()=>({x:new Float32Array(n),y:new Float32Array(n),
    life:new Uint32Array(n),flags:new Uint8Array(n)}));
  const evidence={fps,lanes,events:[],last:0};
  function take(t){
    evidence.last=t;
    for(const f of list){
      const u=lanes[f.index];
      const point=f.pos||f.lastPos;
      u.x[t]=point?.x??f.r.start[0];u.y[t]=point?.y??f.r.start[1];
      u.life[t]=Math.ceil(f.life);
      u.flags[t]=(f.wanted?1:0)|(f.loadedAt==null?0:2)|(t<f.slowUntil?4:0)|
        (f.arrival!=null?8:0)|(f.death!=null?16:0)|(t<f.decayEnd?32:0);
    }
  }
  return {take,evidence};
}
function record(w,ctx){
  const replay=measure(w.trial,{...ctx,record:true});
  return replay.evidence;
}
function measure(trial,ctx){
  const h={...ctx,queue:[],rain:[],rand:ctx.seed==null?null:rng(ctx.seed)},fps=h.fps;
  const team=trial.moves.map((m,i)=>unit(m,i,h)),list=h.paths.map(foe);
  const log=ctx.record?recorder(ctx,list):null;
  if(log)h.events=log.evidence.events;
  h.lm=team.find(p=>p.u.name==='蕾缪安');
  h.knight=team.find(p=>p.kind==='liberator');
  const fund=W.cashier(team,trial.bank);
  for(let t=0;t<=h.steps;t++){
    const now=t/fps;
    fund(now);
    for(const f of list)move(f,t,h);
    if(list.every(f=>!alive(f))){if(log)log.take(t);break;}
    for(const f of list)if(alive(f)&&f.pos)f.lastPos=f.pos;
    for(const p of team){
      transport(p,list,t,h);
      if(!p.up)continue;
      if(p.using&&t>=p.off)finish(p,t,h);
      if(skillReady(p,list,t,h))activate(p,list,t,h);
    }
    watch(team,list,t,h);
    for(const p of team)act(p,list,t,h);
    land(list,t,h);
    if(h.rain.length)rain(list,t,h);
    for(const f of list)if(alive(f)&&t===f.dot&&t<=f.decayEnd){
      punch(f.decaySource,f,800,'element',t,h,0,1,true);
      f.dot+=fps;
    }
    if(log)log.take(t);
    if(list.every(f=>!alive(f)))break;
  }
  const gaps=list.filter(f=>f.arrival!=null).sort((a,b)=>a.arrival-b.arrival);
  const cleared=list.filter(f=>f.death!=null).length;
  const cnt=list.map(f=>f.life/f.initial);
  const deaths=team.filter(p=>p.dead).sort((a,b)=>a.end-b.end);
  const service=1-(cnt[0]+cnt[1])/2;
  const merit=service*.7+.3*(1-Math.max(...cnt));
  return {trial,team,list,gaps,service,merit,evidence:log?.evidence,
    missed:list.filter(f=>f.firstHit==null),cleared,unfinished:2-cleared-gaps.length,deaths,
    earliest:gaps[0]||null,until:h.until,short:team.filter(p=>p.short).length};
}

function tileOptions(scene,spec,pin){
  const list=[],seen=new Set();
  for(const space of scene.spaces){
    if(spec.u.op.high!==(space.type==='high')||pin?.key!=null&&space.key!==pin.key)continue;
    for(let dir=0;dir<4;dir++){
      if(pin?.dir!=null&&pin.dir!==dir)continue;
      const loc=P.shape(scene,spec,space,dir);
      const sig=space.key+'/'+[...loc.idle].sort()+'/'+[...loc.active].sort();
      if(seen.has(sig))continue;
      seen.add(sig);list.push(loc);
    }
  }
  return list;
}
function schedule(loc,previous,opts={},pin={}){
  const s=loc.spec;
  const wallet=C.pay(previous,s,pin.at??0,opts.spacing??.8);
  if(!wallet)return null;
  const at=wallet.at,start=at+Math.max(s.u.freeze||0,.33);
  const delay=s.canPress&&s.ready!=null&&
    (s.active.air&&s.active.attack||s.grant)?s.ready:null;
  if(pin.cast!=null&&delay==null)return null;
  const timed=s.manual&&!s.grant;
  const times=Array.isArray(pin.times)?pin.times.map(t=>Number.isFinite(t)?clamp(t,0,180):null):[];
  const fixedCast=timed&&(times.length>0||pin.cast!=null);
  const press=fixedCast?(times.length?times:[pin.cast]):pin.wait!=null?[pin.wait]:[];
  const cast=delay==null?null:at+delay;
  const grantAt=s.grant?at+s.first:null;
  return {...loc,at,start,wallet,cast,chargeAt:cast,grantAt,fixedCast,press,
    pickup:T.pickupWindow(loc.danger,at,180),form:s.active,off:Infinity};
}
function run(scene,crew,pins,opts={}){
  const ctx=prepare(scene,opts);
  const bank=C.budget(scene.view,crew,opts);
  const moves=[],used=new Set();
  if(pins.length>T.slots(scene.view,opts.slots??scene.view.cap))throw Error('超过可宣告人数');
  for(const pin of pins){
    const u=crew.find(u=>u.name===pin.name);
    if(!u||used.has(u.name)||moves.some(m=>m.key===pin.key))throw Error('缺少干员或重复站位');
    const loc=tileOptions(scene,describe(u),pin)[0];
    if(!loc)throw Error('指定格子不可用');
    const m=schedule(loc,moves.at(-1)?.wallet||bank,opts,pin);
    if(!m)throw Error('费用或技能不满足');
    moves.push(m);used.add(u.name);
  }
  return measure({moves,bank},ctx);
}

function utility(w){
  const cost=w.team.reduce((n,p)=>n+p.u.v.dp,0);
  const end=Math.max(...w.list.map(f=>f.death??w.until));
  return Number(w.cleared===2)*1.4+w.merit+.02*w.cleared-.016*w.deaths.length-
    .2*w.short-.00007*cost-.002*w.team.length-.0002*end;
}
function compact(w){
  return {left:w.list.map(f=>Math.ceil(f.life)),at:w.list.map(f=>f.death??f.arrival),
    kills:w.cleared,removed:w.deaths.length,score:utility(w)};
}
function expose(w){
  // Remove local functions and trajectory caches before structured cloning.
  for(const f of w.list){delete f.path;delete f.clock;delete f.decaySource;}
  const moves=w.team.map(p=>{
    p.m={...p.m,cast:p.casts[0]?.at??null};
    delete p.pending;delete p.locks;delete p.mark;
    return p.m;
  });
  w.trial={...w.trial,moves};
  return w;
}
const order=(a,b)=>b.score-a.score;
function signature(m){
  return [m.spec.u.name,m.key,m.dir,m.at,...m.press.map(t=>t==null?'':+t.toFixed(3))].join('/');
}
function different(rows,n,key){
  const seen=new Set(),out=[];
  for(const r of rows){
    const k=key(r);
    if(seen.has(k))continue;
    out.push(r);seen.add(k);
    if(out.length===n)break;
  }
  return out;
}
function variable(m){return m.cast!=null&&!m.fixedCast&&m.spec.manual&&!m.spec.grant;}
function pickTimes(m,base){
  const min=m.at+m.spec.ready,kind=m.spec.kind;
  if(kind==='salute'){
    const a=m.spec.kit.ability,b=m.spec.kit.two;
    // Give the last lock a chance to precede the two closest approaches.
    const warm=m.at+b.interval;
    const gap=a.aim_interval*skillAmmo(m.spec,warm-m.at);
    return [warm,warm-gap,23.75-gap-.5,38.75-gap-.5,53.5-gap-.5];
  }
  if(kind==='liberator')return [m.at+30,m.at+40,base+5];
  return [min+3,min+8];
}
function phaseTry(trial,index,j,t){
  const moves=trial.moves.slice(),m=moves[index];
  const press=m.press.slice();
  press[j]=Math.max(0,t);
  moves[index]={...m,press};
  return {...trial,moves};
}
// Side-by-side candidates are scored from scratch with the same wallet.
// Limit the coarse phase, then rescore and adjust real legal pairs at 30 Hz.

// Re-evaluate a valid plan from the general planner with the very same
// multi-cycle rules as all challengers. Do not compare dissimilar scores.
function reuse(scene,roster,opts,previous){
  const ref=previous.team.map(p=>({name:p.u.name,key:p.m.key,dir:p.m.dir,at:p.m.at,wait:p.m.cast}));
  return run(scene,roster,ref,opts);
}
function guard(test,base){
  if(test.short>base.short||test.cleared<base.cleared)return false;
  if(test.cleared===base.cleared&&test.deaths.length>base.deaths.length&&test.cleared<2)return false;
  return test.list.reduce((v,f,i)=>v+f.life-base.list[i].life,0)<=EPS;
}
function solve(scene,roster,opts={},previous=null){
  if(!air(scene))return null;
  const allowed=new Set(opts.declared||[]);
  const team=roster.filter(u=>!allowed.size||allowed.has(u.name));
  const pins=opts.pins||[];
  const cap=Math.min(team.length,T.slots(scene.view,opts.slots??scene.view.cap),
    opts.fixedCrew&&pins.length?pins.length:Infinity);
  if(!cap||pins.length>cap||pins.some(p=>!team.some(u=>u.name===p.name)))return null;
  const bank=C.budget(scene.view,team,opts);
  const context=prepare(scene,{...opts,fps:10}),fine=prepare(scene,{...opts,fps:30});
  const pool=team.map(describe);
  let checks=0,probes=0;
  const sampled=new Set(),pool1=[],candidates=[];
  function score(trial,h=context){
    const w=measure(trial,h);
    if(h===context)checks++;else probes++;
    return {trial,w,score:utility(w)};
  }
  function coarse(moves){
    const sig=moves.map(signature).join('|');
    if(sampled.has(sig))return;
    sampled.add(sig);
    const r=score({moves,bank});
    if(!r.w.short&&moves.length>=pins.length)candidates.push(r);
    return r;
  }
  const bestGround=pool.filter(s=>!s.u.op.high).sort((a,b)=>a.u.v.dp-b.u.v.dp)[0];
  for(const spec of pool){
    const first=pins[0];
    if(first&&first.name!==spec.u.name)continue;
    if(!first&&!spec.idle.air&&!spec.active.air&&!spec.grant)continue;
    const local=[];
    for(const loc of tileOptions(scene,spec,first)){
      const m=schedule(loc,bank,opts,first);
      if(!m||m.at>=fine.until)continue;
      const r=coarse([m]);
      if(r)local.push(r);
    }
    local.sort(order);
    const byPose=m=>m.key*4+m.dir;
    const picks=new Set([...different(local,4,z=>z.trial.moves[0].key),...local.slice(0,5)]);
    for(const r of picks){
      const m=r.trial.moves[0];
      if(!variable(m))continue;
      for(const t of pickTimes(m,m.cast)){
        if(t<=m.at||t>=fine.until)continue;
        const z=coarse([{...m,press:[t]}]);
        if(z)local.push(z);
      }
    }
    local.sort(order);
    if(!first&&!local.some(z=>z.w.team[0].damage>0)&&!spec.grant)continue;
    pool1.push(...different(local,3,z=>byPose(z.trial.moves[0])));
  }
  if(cap>1){
    pool1.sort(order);
    const starters=different(pool1,6,r=>r.w.team[0].u.name);
    const leading=pool1.slice(0,3);
    const seconds=pins[1]?pool.filter(s=>s.u.name===pins[1].name):
      pool.filter(s=>s===bestGround||s.idle.attack&&s.idle.air||s.active.attack&&s.active.air&&s.canPress);
    const pool2=[];
    for(const spec of seconds){
      const locs=tileOptions(scene,spec,pins[1]);
      const records=[];
      for(const loc of locs){
        const m=schedule(loc,bank,opts,pins[1]);
        if(!m)continue;
        const z=score({bank,moves:[m]});
        records.push({loc,score:z.score});
      }
      records.sort(order);
      const good=[...new Set([...different(records,4,r=>r.loc.key),...records.slice(0,4)])];
      if(!spec.u.op.high&&pins[1]?.key==null){
        // A declaration may be used to slow a seat. Evaluate only a real
        // eligible operator at legal deployment times, never a free token.
        const feed=different(records.filter(r=>r.loc.danger?.length),8,r=>r.loc.key);
        for(const q of feed)if(!good.includes(q))good.push(q);
      }
      if(good.length)pool2.push({spec,good});
    }
    pool2.sort((a,b)=>b.good[0].score-a.good[0].score);
    const shortlist=pool2.filter((g,i)=>i<6||g.spec===bestGround||pins[1]);
    for(const entry of new Set([...leading,...starters])){
      const a=entry.trial.moves[0];
      for(const group of shortlist){
        if(a.spec.u.name===group.spec.u.name)continue;
        for(const {loc} of group.good){
          if(loc.key===a.key)continue;
          const b=schedule(loc,a.wallet,opts,pins[1]);
          if(!b||b.at>=fine.until)continue;
          coarse([a,b]);
        }
      }
    }
  }
  candidates.sort(order);
  let control;
  if(previous&&!pins.length&&previous.team.length&&previous.team.length<=cap){
    const checked=reuse(scene,team,opts,previous);
    if(!checked.short)control={w:checked,trial:checked.trial,score:utility(checked),baseline:true};
    probes++;
  }
  if(!candidates.length&&!control)return null;
  const firstChoices=different(candidates,16,r=>r.trial.moves.map(m=>m.spec.u.name).join(' '));
  const shortlist=[...new Set([...candidates.slice(0,22),...firstChoices])];
  const seen=new Set(),verified=[];
  function inspect(trial){
    const sig=trial.moves.map(signature).join('|');
    if(seen.has(sig))return;
    seen.add(sig);
    const r=score(trial,fine);
    if(!r.w.short)verified.push(r);
  }
  if(control){
    verified.push(control);
    seen.add(control.trial.moves.map(signature).join('|'));
  }
  for(const row of shortlist)inspect(row.trial);
  verified.sort(order);
  if(!verified.length)return null;
  for(const r of verified.slice(0,5)){
    for(const [i,m] of r.trial.moves.entries()){
      if(!variable(m))continue;
      const ts=r.w.team[i].casts;
      for(let j=0;j<Math.min(ts.length,3);j++){
        for(const dt of j===0?[-3,-1,-.4,.4,1,2,4,6]:[.4,1,2,4]){
          if(ts[j].at+dt>m.at)inspect(phaseTry(r.trial,i,j,ts[j].at+dt));
        }
      }
      for(const q of pickTimes(m,m.cast))if(q>m.at)inspect(phaseTry(r.trial,i,0,q));
    }
  }
  verified.sort(order);

  // When both seats could realistically overlap, sample different firing
  // phases, including ones that finish later than the fastest nominal kill.
  // Keep manual schedules untouched.
  if(verified[0].w.service>.78){
    const leaders=different(verified,3,r=>r.w.team.map(p=>p.u.name+'/'+p.m.key+'/'+p.m.dir).join('|'));
    for(const r of leaders){
      for(const [i,p] of r.w.team.entries()){
        if(!variable(p.m)||!p.casts.length)continue;
        for(const delta of [-2.4,-1.8,-1.2,-.6,-.2,.2,.6,1.2,1.8,2.4]){
          const q=p.casts[0].at+delta;
          if(q<=p.m.at)continue;
          const trial=phaseTry(r.trial,i,0,q);
          // Also test holding only the second cast after the first.
          inspect(trial);
          if(p.kind==='salute'&&p.casts[1])inspect(phaseTry(trial,i,1,p.casts[1].at+delta+.6));
        }
      }
    }
    verified.sort(order);
  }
  const safe=control?verified.filter(r=>r===control||guard(r.w,control.w)):verified;
  const z=adjust(scene,opts,safe,control),w=z.selected.w;
  const recordView=opts.frames?record(w,fine):null;
  return {answer:expose(w),checks,probes:probes+z.extra,accepted:0,conflict:'',
    lotus:{main:compact(w),record:recordView,draws:opts.frames?spread(w,fine):null,baseline:control?compact(control.w):null,
      reused:!!z.selected.baseline,choices:verified.length,stress:z.selected.stress,shift:z.shift,
      protocols:protocolCheck(w,opts,team,fine)}};
}

const TESTS=[
  {castDelay:.3,seed:19,aim:.15},
  {castDelay:.65,seed:71,aim:.3,output:.95},
  {castDelay:.2,seed:109,aim:.15,speedFactor:1.035}
];
function replayable(w){
  // Keep the advised manual opening and recasts as lower time bounds. If a
  // skill is still charging (or there is no target) it may have to wait.
  const moves=w.team.map(p=>{
    const m=p.m;
    if(!m.spec.manual||m.spec.grant)return m;
    const press=m.press.slice();
    p.casts.forEach((c,i)=>{press[i]=c.at;});
    return {...m,press};
  });
  return {bank:w.trial.bank,moves};
}

// These seeds are set aside for reporting. Never consult the diagnostic
// draws to choose a deployment or to decide which times to show.
function spread(w,context,count=64,salt=987529){
  const trial=replayable(w);
  function tally(late){
    const left=[];
    const kills=[0,0,0];
    for(let i=0;i<count;i++){
      const seed=(salt+Math.imul(i,953))>>>0;
      const test=measure(trial,{...context,seed,aim:late?.2:0,castDelay:late?.5:0});
      kills[test.cleared]++;
      left.push(test.list.reduce((n,f)=>n+Math.ceil(f.life),0));
    }
    left.sort((a,b)=>a-b);
    return {kills,median:left[Math.ceil(count*.5)-1],p90:left[Math.ceil(count*.9)-1]};
  }
  const random=w.team.some(p=>p.kind==='salute'||p.kind==='mark'||p.u.name==='逻各斯'&&p.kit.one.prob);
  if(!random)return null;
  return {count,onTime:tally(false),late:tally(true)};
}
function sampleForSearch(plan,refs,samples){
  let total=0;
  for(let i=0;i<samples;i++){
    const seed=(73971+Math.imul(18313,i))>>>0;
    const wait=(i%4)*.22;
    const ctx=refs[i%refs.length];
    const check=measure(plan,{...ctx,seed,aim:(i%3)*.12,castDelay:wait,output:i%5===1?.95:1});
    total+=utility(check);
  }
  return total/samples;
}

function adjust(scene,opts,pool,control){
  const refs=TESTS.map(x=>prepare(scene,{...opts,...x,fps:30}));
  const variants=different(pool,14,r=>r.w.team.map(p=>p.u.name+'-'+p.m.key+'-'+
    p.m.dir+'-'+p.casts.map(c=>c.at).join(',')).join('|'));
  if(pool[0].w.cleared===2){
    const spread=different(pool.filter(r=>r.w.cleared===2),12,
      r=>r.w.team.map(p=>p.u.name+'-'+Math.floor((p.casts[0]?.at||0)*2)).join('|'));
    for(const row of spread)if(!variants.includes(row))variants.push(row);
  }
  if(control&&!variants.includes(control))variants.push(control);
  const candidates=[];
  const samples=variants.length>1&&pool[0].w.service>.78?(pool[0].w.cleared===2?20:10):0;
  for(const r of variants){
    const plan=replayable(r.w);
    const stress=refs.map(ctx=>compact(measure(plan,ctx)));
    const worst=Math.min(...stress.map(z=>z.score));
    const anchor=.48*r.score+.30*worst+.22*stress.reduce((n,w)=>n+w.score,0)/stress.length;
    const score=samples ? .30*anchor+.70*sampleForSearch(plan,refs,samples) : anchor;
    candidates.push({...r,stress,nominal:r.score,score});
  }
  const leader=candidates[0];
  const selected=candidates.filter(r=>r.w.cleared>=leader.w.cleared&&
    r.w.merit>=leader.w.merit-.04).sort(order)[0];
  return {selected,extra:candidates.length*(refs.length+samples),shift:selected!==leader};
}

// The roster may include people left off the actual combat squad. Repeat
// the estimate counting only declared operators for team-dependent relics.
function protocolCheck(w,opts,roster,context){
  const names=opts.declared?.length?new Set(opts.declared):new Set(w.team.map(p=>p.u.name));
  const used=roster.filter(u=>names.has(u.name));
  const records=new Map();
  const trial=replayable(w);
  const moves=trial.moves.map(m=>{
    const s=m.spec,u=s.u,f={...u.field},v={...u.v};
    if(!u.protocols?.length)return m;
    for(const {name,rule,count} of u.protocols){
      const actual=rule.stack==='jobs'?new Set(used.map(k=>k.op.job)).size:
        used.filter(k=>rule.jobs.includes(k.op.job)).length;
      records.set(name,{name,count,actual});
      for(const k of ['atkPct','defPct','speed'])if(rule[k])f[k]-=rule[k]*(count-actual);
    }
    v.atk=Math.round((u.baseValues.atk+(f.atk||0))*(1+(f.atkPct||0))*(u.collapse?.8:1));
    v.def=Math.round((u.baseValues.def+(f.def||0))*(1+(f.defPct||0)));
    v.speed=clamp(u.baseValues.speed+(f.speed||0),10,600);
    let spec=describe({...u,v,field:f,interval:v.seconds*100/v.speed});
    if(s.placed)spec=C.placeSpec(spec,context.board||context.scene?.board,m.pos);
    return {...m,spec,form:spec.active};
  });
  if(!records.size)return null;
  return {sources:[...records.values()],alt:compact(measure({...trial,moves},context))};
}

// A one-target drill after a phase change. Deployments follow a shared
// budget or a supplied prepared state. The supplied frame samples govern range and physical
// or arts mitigation. The only non-boss threats counted here are timed pulses and
// carriers. Ally losses are applied before same-frame attacks.
function focus(moves,enemy,positions,waves,opts){
  const fps=30,steps=opts.steps;
  const h={fps,ground:true,visibleOnly:!!opts.visibleOnly,zone:opts.zone,mod:opts.mod,queue:[],rain:[],aim:0,castDelay:0,control:false,
    rand:opts.seed==null?null:rng(opts.seed),output:opts.output??1,brand:new Set(),log:opts.log,earn:opts.earn,frameTime:opts.frameTime};
  const party=moves.map((m,i)=>{
    const p=unit(m,i,h);
    if(m.leave!=null)p.leave=step(m.leave,fps);
    p.up=p.at<=0;p.hp=opts.cold?Math.min(p.u.start??p.u.v.hp,p.u.v.hp):p.u.v.hp;p.lost=0;
    if(p.u.name==='能天使'&&p.kit.two.max_hp){
      p.maxLife=p.u.v.hp*(1+p.kit.two.max_hp);
      p.hp*=p.maxLife/p.u.v.hp;
    }
    return p;
  });
  const support=(opts.support||[]).map(({u,key,at,leave,speed,regen,begin,until,self,shield})=>({
    u,at:step(at,fps),up:at<=0,dead:false,key,lost:0,leave:step(leave??Infinity,fps),
    speed,regen,begin:step(begin||0,fps),until:step(until||0,fps),self,shield,
    hp:opts.cold?Math.min(u.start??u.v.hp,u.v.hp):u.v.hp
  }));
  const all=party.concat(support);
  const recover=opts.recover??0;
  const angel=support.find(p=>p.speed||p.regen);
  if(opts.tactics&&opts.cold)for(const p of all)p.protectUntil=p.at/fps+.33;
  // Integrate passive regeneration only over frames the support spent on
  // the field. During anti-gravity there is haste but no Part Time Job.
  function heal(p,t,last){
    const start=Math.max(p.at,last);
    const elapsed=Math.max(0,t-start);
    let amount=(recover+(p.self||0)*p.u.v.hp)*elapsed/fps;
    if(direct&&p.u.field?.everyHP)amount+=C.pulseHP(p.u,(start-p.at)/fps,(t-p.at)/fps,p.maxLife??p.u.v.hp);
    if(angel?.regen){
      const a=Math.max(start,angel.at);
      const b=Math.min(t,angel.leave,angel.end==null?Infinity:step(angel.end,fps));
      if(b>a){
        const off=Math.max(0,Math.min(b,angel.until)-Math.max(a,angel.begin));
        amount+=angel.regen*(b-a-off)/fps;
      }
    }
    p.hp=Math.min(p.maxLife??p.u.v.hp,p.hp+amount);
  }
  const places=new Map(all.map(p=>[p.m?.key??p.key,p]));
  const direct=opts.rules?.create(party,all,places,h,opts);
  if(direct)h.boost=direct.boost;
  const timed=direct?[]:all.filter(p=>p.u.field?.everyHP);
  const visit=W.transportCheck(opts.rides,places);
  function board(t){
    for(const p of all)if(!p.dead&&!p.withdrew){
      if(t>=p.leave){
        p.up=false;p.withdrew=true;p.end=t/fps;
      }else p.up=t>=p.at;
    }
    if(direct){
      for(const p of all)if(p.up)heal(p,t,t-1);
      direct.clock(t);
    }else if(timed.length){
      for(const p of timed)if(p.up&&(t-p.at)>0&&(t-p.at)%step(p.u.field.everyHP,fps)===0)
        p.hp=Math.min(p.u.v.hp,p.hp+p.u.field.hpTick*p.u.v.hp);
    }
    if(visit){
      visit(t/fps);
      for(const p of all)if(p.dead)p.up=false;
      if(direct)direct.stop(t);
    }
  }
  if(visit||direct||opts.wave?.prelude)for(let t=-(opts.prelude||0);t<0;t++){
    board(t);
    opts.wave?.prelude?.(t,all,direct);
    if(direct&&opts.cold){
      h.haste=angel?.up?angel.speed:0;
      direct.act(t,null,punch);
    }
  }
  const f=foe({r:{enemy,eta:opts.wave?(steps+1)/fps:Infinity}},0),foes=[f];
  if(opts.wave){
    h.wave=opts.wave;
    h.wave.attach(foe,(p,f,amount,t)=>settle(p,f,amount,t,h,'true'));
  }
  h.lm=party.find(p=>p.u.name==='蕾缪安');
  const snipers=h.wave?.lowest&&h.lm?party.filter(p=>p.u.name==='蕾缪安'):null;
  h.knight=party.find(p=>p.kind==='liberator');
  const life=opts.record?[]:null;
  let next=0,last=opts.tactics?-(opts.prelude||0):0,bursts=0;
  // Stop the boss clock at its own exit. Only after a confirmed KO can
  // the remaining group continue. Never grant extra time to hit a boss.
  const limit=Math.max(steps,opts.sweepUntil??steps);
  let ended=0;
  for(let t=0;t<=limit;t++){
    ended=t;
    f.pos=alive(f)?positions[Math.min(t,positions.length-1)]:null;
    if(f.pos)f.lastPos=f.pos;
    board(t);
    h.wave?.spirits?.frame(t,all);
    opts.wards?.tick(t,all,direct,f);
    if(h.wave)h.wave.advance(t,foes,all,direct);
    if(snipers){
      const current=snipers.find(p=>p.up);
      if(current!==h.lm){
        for(const e of foes){e.wanted=false;e.stamp=-1;}
        h.lm=current;
      }
    }
    while(waves[next]?.t===t){
      const pulse=waves[next++];
      for(const p of all)if(p.up){
        if(!direct)heal(p,t,last);
        const hit=pulse.damage*Math.max(.05,1-p.u.v.res/100)*(1-(p.shield||0));
        p.hp-=hit;p.lost+=hit;
        if(p.special)direct.hitThreshold(p,t);
        else if(p.hp<=EPS){
          p.up=false;p.dead=true;p.end=t/fps;p.fallsTo='意志震荡';
        }
      }
      if(direct)direct.shock(t,pulse.damage);
      last=t;
    }
    h.haste=angel?.up?angel.speed:0;
    if(direct)direct.act(t,opts.visibleOnly&&!f.pos&&!h.wave?null:f,punch);
    opts.wards?.update(t,f);
    for(const p of party)if(p.up&&!p.special){
      if(p.using&&t>=p.off)finish(p,t,h);
      if(opts.necrosis&&!necrosis(p,t,h))continue;
      if(skillReady(p,foes,t,h)&&(!opts.command||opts.command(p,t)))activate(p,foes,t,h);
    }
    h.wave?.spirits?.shoot(t,all,foes,(p,f,n,type,now)=>punch(p,f,n,type,now,h),h.wave.sluggish);
    watch(party,foes,t,h);
    for(const p of party)if(!p.special)act(p,foes,t,h);
    land(foes,t,h);
    if(h.rain.length)rain(foes,t,h);
    for(const enemy of foes)if(alive(enemy)&&t===enemy.dot&&t<=enemy.decayEnd&&enemy.decaySource){
      if(enemy===f&&t===f.decayEnd-14*fps)bursts++;
      punch(enemy.decaySource,enemy,800,'element',t,h,0,1,true);
      enemy.dot+=fps;
    }
    if(opts.wards?.endFrame?.(t,f))break;
    if(life&&(life.at(-1)?.remaining!==f.life||!(t%fps)||t===steps||waves[next-1]?.t===t))
      life.push({t,remaining:f.life,living:party.filter(p=>p.up).length});
    if(alive(f)?t>=steps:!opts.sweepUntil||!h.wave?.pending(t))break;
  }
  if(opts.tactics&&!direct)for(const p of all)if(p.up)heal(p,ended,last);
  return {party,support,remaining:f.life,damage:f.initial-f.life,fall:f.death,first:f.firstHit,bursts,ended,
    count:next,life,hits:f.hits};
}

const api={strength,necrosis,focus,spread,reuse,guard,protocolCheck,TESTS,replayable,solve,utility,compact,expose,air,describe,talents,skillAmmo,trace,prepare,measure,tileOptions,schedule,run,meleePower};
if(common)module.exports=api;
else root.LensLotus=api;
})(globalThis);
