/* Deterministic service-capacity check, not a game client. Discrete exposure
 * and attack budgets deliberately use a different model than the beam search.
 * All numbers describe a scenario. No wins, probabilities or run records. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const C=common?require('./combat.js'):root.LensCombat;
const T=common?require('./transit.js'):root.LensTransit;
const P=common?require('./planner.js'):root.LensPlanner;
const L=common?require('./shackle.js'):root.LensShackle;
const EPS=1e-6;
function ally(m,order){
  const u=m.spec.placed||m.spec.u,life=u.start??u.v.hp;
  return {m,u,order,life,cap:u.v.hp,initial:life,ready:m.start,up:false,dead:false,
    form:m.spec.idle,cover:m.idle,used:0,held:0,healed:0,kills:0,attacks:0,
    skillHits:0,perHitDP:0,damage:0,taken:0,first:null,end:null,fallsTo:null};
}
function foe(r){
  const life=Math.max(1,r.enemy.health||1);
  return {r,life,initial:life,credit:0,hits:0,lag:0,pause:0,k:0,pos:null,holder:null,
    ready:0,blockedAt:null,death:null,arrival:null,firstHit:null,firstHitBy:null};
}
function linked(p){return p.up&&!p.dead;}

// Time-recovery skills with supported damage or healing functions.
// Income, one-use/passive modes, stances and contact-based SP
// stay on their original single-use ledger. No future DP is anticipated.
const repeatable=new Set(['multi','ammo','agent','liberator','slash','arrows','line',
  'volley','lance','salvo','boost','medic']);
// Independent streams keep changing one operator's timing from shifting
// unrelated rolls. Deterministic reviews grant no random benefits.
function draws(seed){
  let n=seed>>>0;
  return probability=>{
    n=(n+0x6d2b79f5)>>>0;
    let z=n;
    z=Math.imul(z^z>>>15,z|1);
    z^=z+Math.imul(z^z>>>7,z|61);
    return ((z^z>>>14)>>>0)/4294967296<probability;
  };
}
function talents(team,seed){
  const enabled=Number.isInteger(seed);
  for(const p of team){
    if(p.u.name==='山'){
      const {one,two}=C.talents(p.u);
      p.defense=(two.def||0)*p.u.v.def;
      if(enabled){p.fist=one;p.dodge=two.prob||0;}
    }
    if(!enabled)continue;
    if(p.u.name==='安赛尔')p.secondHeal=C.talents(p.u).one.prob;
    if(p.u.name==='斑点')p.smoke=C.talents(p.u).one;
    let key=seed;
    for(const ch of p.u.name)key=Math.imul(31,key)+ch.codePointAt(0)|0;
    p.rollStrike=draws(key);p.rollAvoid=draws(key^0xd43c31);p.rollHeal=draws(key^0x1ac48);
    p.crits=p.evades=p.pairs=0;
  }
}
// Functions must not leak into a worker's structured-clone payload.
function detach(p){
  delete p.rollStrike;delete p.rollAvoid;delete p.rollHeal;
}
function avoid(p,now){
  if(!p.rollAvoid)return false;
  const mist=now+EPS<p.smokeUntil?p.smokeRate:0;
  const chance=1-(1-(p.dodge||0))*(1-mist);
  if(chance>0&&p.rollAvoid(chance)){p.evades++;return true;}
  return false;
}
// Full S3 rotations share the charge/kill calculation used by the Lotus
// solver. Talent hits get their own ledger and cannot spend more charge.
function knightStats(team){
  const p=team.find(p=>p.m.spec.id==='玛恩纳3'&&p.cycle);
  if(!p)return null;
  const kit=C.talents(p.u);
  if(!Number.isFinite(kit.ability.per_kill_reduce))return null;
  p.knight={kit,a:p.m.spec.a,u:p.u};
  p.ranger=false;p.reduced=0;p.reflected=0;p.extra=0;p.talentKills=0;
  for(const v of team)v.fromKazimierz=C.talents(v.u).nation==='kazimierz';
  return p;
}
function knightAttack(p,now){
  if(p.using)return C.meleePower(p.knight,p.charge,p.rounds.length===1,p.reduced);
  const init=p.rounds.length?0:p.knight.kit.gear.init_atk||0;
  return p.u.v.atk*(1+Math.min(2,init+Math.floor(Math.max(0,now-p.cycle.from)+EPS)*.05));
}
function nearby(p,flow){
  const [x,y]=p.m.pos,limit=p.knight.kit.one.cnt;
  let n=0;
  for(const f of flow){
    if(!f.pos||f.life<=0||f.arrival!=null||f.pos.key===p.m.key)continue;
    const [u,v]=f.pos.pos;
    if(Math.abs(u-x)<=1&&Math.abs(v-y)<=1&&++n>=limit)return true;
  }
  return false;
}
function bonus(p,f,now,params,source=null){
  if(f.life<=0)return;
  const reflect=!source;
  const kit=p.knight.kit,rate=reflect?kit.two.atk_scale:kit.ability.atk_scale;
  if(!rate)return;
  const hit=(knightAttack(p,now)+C.castBonus(p.u,now,p.rounds.at(-1)?.at))*rate*(f.r.truth??1)*params.output;
  const n=Math.min(f.life,hit);
  if(n<=0)return;
  if(f.firstHit==null){f.firstHit=now;f.firstHitBy=p.u.name;}
  f.life-=n;
  if(reflect)p.reflected+=n;
  else p.extra+=n;
  p.damage+=n;
  if(f.life<=0){
    f.death=now;p.kills++;
    if(reflect||source!==p)p.talentKills++;
  }
}
function dynamic(s){
  return s.u.name==='山'||s.supports&&s.canPress&&repeatable.has(s.mode)&&!s.grant;
}
function rotation(p){
  const m=p.m,s=m.spec,skill=p.u.skill;
  if(!s.supports||!s.canPress||(!s.active.attack&&s.mode!=='medic')||!repeatable.has(s.mode)||
    !skill||skill.source!=='time'||!(skill.sp>0&&skill.rate>0)||skill.max!==1||
    !(s.length>0)||!Number.isFinite(s.length)||s.grant||m.cast==null)return;
  p.rounds=[];
  p.cycle={started:false,live:false,off:0,sp:0,held:0,from:m.at};
}
function release(p,now,reason){
  const a=p.cycle,q=p.rounds.at(-1);
  q.end=now;q.reason=reason;
  q.damage=p.damage-q.baseline;
  delete q.baseline;
  a.live=false;a.from=now;a.sp=0;
  if(reason!=='out'&&C.refund(p.u.skill,p.rounds.length))a.grant=now+C.refundDelay;
}
// During a skill SP cannot regenerate. During decay the lock also applies
// to timed pulses. Recheck every frame because a charged, manually held
// skill may be drained again before a valid target comes into range.
function recover(p,now,dt){
  const a=p.cycle,s=p.u.skill,m=p.m;
  let from=Math.max(now-dt,a.from,a.held);
  const count=t=>s.everySP?Math.floor((t-m.at)/s.everySP+EPS):0;
  function gain(to,lock=false){
    if(a.grant!=null&&a.grant<=to+EPS){
      const q=p.rounds[0],t=a.grant;
      delete a.grant;
      q.refundAt=t;
      // A delayed grant inside a decay lock is lost, never deferred.
      if(t+EPS<a.held||lock&&t+EPS>=to)q.refund=0;
      else{
        if(from+EPS<t){
          a.sp=Math.min(s.sp,a.sp+(t-from)*s.rate+count(t)-count(from));
          from=t;
        }
        q.refund=Math.min(s.sp-a.sp,s.firstSP);
        a.sp+=q.refund;
      }
    }
    if(from+EPS>=to)return;
    a.sp=Math.min(s.sp,a.sp+(to-from)*s.rate+count(to)-count(from));
  }
  if(m.bursts)for(const b of m.bursts){
    if(b>now+EPS)break;
    if(b+15<=now-dt+EPS)continue;
    if(b>now-dt+EPS){
      gain(b,true);
      a.sp=Math.max(0,a.sp-15);
    }
    a.held=b+15;
    from=Math.max(from,a.held);
  }
  gain(now);
  if(a.ready==null&&a.sp+EPS>=s.sp&&now+EPS>=a.held)a.ready=now;
  if(a.sp+EPS<s.sp||now+EPS<a.held)a.ready=null;
}
function rotate(p,now,dt,flow,team){
  const a=p.cycle,m=p.m,s=m.spec;
  if(a.live){
    const spent=a.form.ammo&&p.used>=a.form.ammo;
    if(spent||now+EPS>=a.off)release(p,now,spent?'ammo':'time');
    else return true;
  }
  if(!a.started){
    if(now+EPS<m.cast+(p.stall||0))return false;
  }else{
    recover(p,now,dt);
    if(a.ready==null){a.tap=null;return false;}
    // Use only positions available on the preceding sample. Never trigger
    // a repeat manually for an enemy that has yet to enter the board.
    if(s.mode==='medic'){
      if(!team.some(v=>healable(v,m.active)))return false;
    }else if(s.manual&&!flow.some(f=>f.pos&&f.arrival==null&&f.death==null&&
        (!f.r.air||s.active.air)&&(m.active.has(f.pos.key)||f.holder===p)))return false;
    if(p.taps&&!p.locked){
      if(a.tap==null)a.tap=now+(p.taps[p.rounds.length]||0);
      if(now+EPS<a.tap)return false;
    }
  }
  if(p.locked)return false;
  a.tap=null;
  const when=a.started?a.ready:m.cast;
  a.live=a.started=true;
  a.form=C.power(s,now-a.from);
  if(p.knight){p.charge=now-a.from;p.reduced=0;}
  a.off=a.form.ammo||s.mode==='arrows'&&p.rounds.length?Infinity:now+s.length;
  a.kills=p.kills;a.ready=null;a.sp=0;
  p.used=0;
  p.rounds.push({at:now,ready:when,shots:0,damage:0,baseline:p.damage,ammo:a.form.ammo||0});
  return true;
}
function conclude(p){
  const q=p.rounds?.at(-1);
  if(!q||q.end!=null)return;
  if(p.dead)release(p,p.end,'out');
  else{q.damage=p.damage-q.baseline;delete q.baseline;}
}

function advance(p,now,dt,flow,team){
  const m=p.m,s=m.spec;
  if(p.dead||now+EPS<m.at)return;
  p.up=true;
  if(m.bursts?.length){
    const ticks=T.decayTicks(m.bursts,now),delta=ticks-(p.decayTicks||0);
    if(delta>0){
      p.decayTicks=ticks;
      injured(p,delta*100*Math.max(.05,1-p.u.v.res/100),now,'凋亡损伤');
      if(p.dead)return;
    }
  }
  const stall=p.stall||0;
  const live=p.cycle?rotate(p,now,dt,flow,team):m.cast!=null&&now+EPS>=m.cast+stall&&now<m.off+stall-EPS;
  if(!p.locked&&m.cast!=null&&now+EPS>=m.cast+stall)p.started=true;
  if(s.mode==='twilight'&&m.cast!=null&&now>=m.off+stall){
    p.dead=true;p.end=now;p.fallsTo='黄昏保守窗口结束';return;
  }
  const active=p.cycle?.form||m.form;
  const use=live&&(!active.ammo||p.used<active.ammo);
  if(use&&!p.using&&p.ready>now&&['slash','rain'].includes(s.mode))p.ready=now;
  p.using=use;
  p.form=use?active:s.idle;p.cover=use?m.active:m.idle;
  if(p.using&&p.knight){
    p.form={...active,atk:knightAttack(p,now)};
  }else if(p.using&&s.mode==='liberator'&&p.kills){
    const loss=p.kills-(p.cycle?.kills||0);
    p.form={...active,atk:Math.max(s.idle.atk,active.atk-.1*loss*active.stack)};
  }
  if(p.u.field?.startAtkPct&&p.started){
    const cast=p.cycle?p.rounds.at(-1)?.at:m.cast+stall;
    const extra=C.castBonus(p.u,now,cast);
    if(extra)p.form={...p.form,atk:p.form.atk+extra};
  }
  const recovery=(p.form.regen+(p.u.field?.regenPct||0))*p.cap+(p.u.field?.regen||0);
  const extra=p.u.field?.everyHP?C.pulseHP(p.u,now-dt-m.at,now-m.at,p.cap):0;
  if(recovery||extra)p.life=Math.min(p.cap,p.life+recovery*dt+extra);
  p.held=0;
}
function injured(p,n,now,by){
  p.taken+=Math.min(n,p.life);
  p.life=Math.max(0,p.life-n);
  if(!p.life){p.dead=true;p.end=now;p.fallsTo=by;}
}
// Half speed applies only on the remaining moving segments. A fixed wait
// after a pickup keeps its original duration, even if the seat loaded early.
function rideDelay(segments,loadedAt,now){
  let extra=0;
  for(const s of segments){
    if(s.end<=loadedAt)continue;
    const t=Math.max(s.start,loadedAt);
    if(now<=t+extra)break;
    extra+=Math.min(s.end-t,(now-t-extra)/2);
  }
  return extra;
}
// Convert the two wall-clock events to the target's movement clock. An
// earlier block may bring a different tile into range. Never carry the
// no-block hit over after a miss, or apply stun twice while still held.
function device(f,now,params){
  const r=f.r,{board,navigation,settings}=r.device;
  const p=navigation.pulse;
  const blast=!f.tested&&now+EPS>=p.impact;
  const opened=!f.replanned&&now+EPS>=p.opened;
  if(!blast&&!opened)return;
  if(blast)f.tested=true;
  if(opened)f.replanned=true;
  if(f.stunnedUntil!=null)return;
  let current=r;
  if(f.lag>EPS||opened&&!blast){
    const pulse={...p,impact:blast?p.impact-f.lag:-Infinity,opened:p.opened-f.lag,release:p.release-f.lag};
    const nav={...navigation,pulse};
    const delta=T.travel(board,r.event,r.enemy,{...settings,navigation:nav});
    current={...r,emp:null,...delta,device:r.device};
    f.k=0;f.r=current;
  }
  if(!blast||!current.emp)return;
  const target=T.tileKey(current.emp.pos);
  const shade=params.brand.has(target)||T.shaded(current.zone,target,p.impact);
  const out=C.harm({attack:true,atk:p.power,scale:1,arts:true,hits:1},{...current,arts:1},f.hits,false,shade);
  f.empDamage=Math.min(f.life,out);
  f.life=Math.max(0,f.life-out);
  if(!current.emp.immune)f.stunnedUntil=p.release;
  if(f.firstHit==null){f.firstHit=p.impact;f.firstHitBy='震撼装置';}
  if(!f.life)f.death=now;
}
function locate(f,now,dt,places){
  const r=f.r;
  if(f.loadedAt!=null)f.lag=rideDelay(r.segments,f.loadedAt,now);
  let walk=now-f.lag;
  if(f.pause>0){
    const hold=Math.min(f.pause,dt);
    f.pause-=hold;f.lag+=hold;walk-=hold;
  }
  if(f.aim||f.caster)f.walk=walk;
  if(walk+EPS>=r.eta){f.arrival=now;return;}
  let v=r.visits[f.k];
  while(v&&walk>=v.end-EPS)v=r.visits[++f.k];
  f.pos=v&&walk+EPS>=v.start?v:null;
  const old=f.holder;
  f.holder=null;
  if(!f.pos)return;
  const unit=r.event.unit;
  if(unit.regen)f.life=Math.min(f.initial,f.life+unit.regen*dt);
  if(r.air||r.enemy.unblockable)return;
  const p=places.get(v.key),need=r.enemy.minBlock||1;
  if(!p||!linked(p)||p.locked||now+EPS<p.m.start||p.form.block-p.held<need)return;
  f.holder=p;
  if(f.blockedAt==null)f.blockedAt=now;
  if(old!==p){
    f.heldSince=now;
    f.ready=Math.max(f.ready,now+Math.min(.8,(r.enemy.interval||2)/2));
  }
  p.held+=need;
  if(!(now+EPS<f.stunnedUntil))f.lag+=f.caster?L.delay(f,dt):dt;
}
function attack(f,team,now,params){
  if(now+EPS<f.stunnedUntil||f.channel&&f.channel.end==null)return;
  if(!f.pos||now+EPS<f.ready||f.life<=0||f.arrival!=null)return;
  const u=f.r.event.unit,e=f.r.enemy;
  if(!e.power||!e.interval||u.damage==='none')return;
  let target=f.holder;
  if(!target&&u.ranged&&u.radius>0){
    if(f.aim){
      const at=L.centre(f.r,f.walk);
      if(at)target=L.choose(team,at,u.radius,now,false);
    }else{
      // Other scenarios retain the coarse tile-distance check.
      for(const p of team)if(linked(p)&&dist(p,f)<=u.radius+.1)target=p;
    }
  }
  if(!target||!linked(target)||now+EPS<target.m.at+.33)return;
  const ratio=f.r.twin?T.sisters(f.r.twin,f.pos.pos).dealt:1;
  const weaken=now+EPS<f.weakUntil?1+f.weak:1;
  const raw=e.power*ratio*params.attack*weaken;
  const physical=Math.max(raw*.05,raw-target.form.def-(target.defense||0));
  const magical=raw*Math.max(.05,1-target.u.v.res/100);
  const value=u.damage==='arts'?magical:u.damage==='mixed'?Math.max(physical,magical):physical;
  const hits=u.id==='2089_skzjkl'&&f.r.start[0]>=16?2:1;
  const knight=params.knight;
  const reflect=knight&&linked(knight)&&target.fromKazimierz;
  const factor=target.ranger?1-(target.knight.kit.one.damage_resistance||0):1;
  for(let j=0;j<hits&&!target.dead&&f.life>0;j++){
    if((u.damage==null||u.damage==='physical')&&avoid(target,now))continue;
    injured(target,value*factor,now,e.name);
    if(reflect)bonus(knight,f,now,params);
  }
  if(f.caster)f.lastAttack=now;
  f.ready=now+e.interval;
}
const dist=(p,f)=>Math.hypot(p.m.pos[0]-f.pos.pos[0],p.m.pos[1]-f.pos.pos[1]);
function healable(other,cover){
  return linked(other)&&other.life<other.cap&&cover.has(other.m.key)&&
    !['juggernaut','reaper','musha','geek'].includes(other.u.op.branch);
}
function heal(p,team,now){
  let chosen=null,other=null;
  for(const v of team){
    if(!healable(v,p.cover))continue;
    if(!chosen||v.life/v.cap<chosen.life/chosen.cap){
      other=chosen;chosen=v;
    }else if(!other||v.life/v.cap<other.life/other.cap)other=v;
  }
  if(!chosen)return;
  function once(v){
    const value=Math.min(v.cap-v.life,p.form.atk*(1+(p.u.field?.healPct||0)));
    v.life+=value;p.healed+=value;
    if(p.smoke?.prob){
      v.smokeUntil=now+p.smoke.duration;
      v.smokeRate=p.smoke.prob;
    }
  }
  once(chosen);
  if(p.secondHeal&&other&&p.rollHeal(p.secondHeal)){once(other);p.pairs++;}
  p.ready=now+p.form.interval;
  if(p.using&&p.cycle){
    const q=p.rounds.at(-1);
    q.shots++;
    if(C.castBonus(p.u,now,q.at))q.burstShots=(q.burstShots||0)+1;
  }
}
function strike(p,flow,now,params){
  const form=p.form;
  if(!form.attack)return;
  const targets=[];
  for(const f of flow){
    if(!f.pos||f.arrival!=null||f.death!=null||f.life<=0||f.r.air&&!form.air)continue;
    if(f.holder===p||p.cover.has(f.pos.key))targets.push(f);
  }
  if(!targets.length)return;
  const priority=f=>(f.holder===p?-1e4:0)+(p.u.op.branch==='fastshot'&&f.r.air?-1e3:0)+f.r.eta+f.lag;
  targets.sort((a,b)=>priority(a)-priority(b));
  const s=p.m.spec,primary=targets[0],scaling=p.using?s.mode:'plain';
  const radius=scaling==='ammo'?2.5:s.u.trait?.splash?1.05:0;
  const firstRain=scaling==='rain'&&p.used===0;
  if(p.first==null)p.first=now;
  p.attacks++;
  if(p.using){
    p.used++;
    if(p.cycle){
      const q=p.rounds.at(-1);
      q.shots++;
      if(C.castBonus(p.u,now,q.at))q.burstShots=(q.burstShots||0)+1;
    }
  }
  if(scaling==='agent')p.perHitDP+=s.a.perHit||1;
  const critical=!!p.fist?.prob&&p.rollStrike(p.fist.prob);
  if(critical)p.crits++;
  let count=0,spent=0;
  for(const f of targets){
    const splash=radius&&Math.hypot(primary.pos.pos[0]-f.pos.pos[0],primary.pos.pos[1]-f.pos.pos[1])<=radius;
    if(count>=form.targets&&!splash&&!firstRain)continue;
    let scale=form.scale;
    if(critical){
      scale*=p.fist.atk_scale;
      f.weakUntil=now+p.fist.duration;
      f.weak=p.fist.atk;
    }
    if(scaling==='slash'&&p.used>10)scale=form.last;
    if(p.knight){
      const t=p.knight.kit.one;
      scale*=(p.ranger?t.atk_scale_up:t.atk_scale_base)||1;
    }
    if(scaling==='line'){
      const d=dist(p,f);
      if(d>0&&d<=3&&[0,1].some(k=>p.m.pos[k]===f.pos.pos[k]))scale=s.a.front;
    }
    const far=dist(p,f)>2;
    const hits=firstRain?{...form,hits:2,scale:form.first}:form;
    const shaded=params.brand.has(f.pos.key)||T.shaded(f.r.zone,f.pos.key,now);
    const base=C.harm(hits,f.r,f.hits,far,shaded,firstRain?form.first:scale);
    const reduction=f.r.twin?T.sisters(f.r.twin,f.pos.pos).taken:1;
    const flames=f.r.enemy.name==='奎隆，摩诃萨埵权化'?Math.pow(.8,params.fires):1;
    const n=base*reduction*flames*params.output;
    if(f.firstHit==null){f.firstHit=now;f.firstHitBy=p.u.name;}
    p.damage+=Math.min(n,f.life);
    if(p.using)p.skillHits++;
    f.hits+=hits.hits+Number(!!form.echo);
    f.life=Math.max(0,f.life-n);
    if(!f.life){f.death=now;p.kills++;}
    const knight=params.knight;
    if(knight&&linked(knight)&&knight.using&&p.fromKazimierz&&knight.cover.has(f.pos.key)){
      for(let j=0;j<hits.hits&&f.life>0;j++)bonus(knight,f,now,params,p);
    }
    if(p.knight&&f.life<=0)spent++;
    count++;
  }
  if(p.knight)p.reduced+=spent;
  p.ready=now+form.interval;
}
function cashier(team,bank){
  if(!bank)return ()=>{};
  const entries=(bank.credits||[]).filter(c=>c.reserve).map(c=>({t:c.at,n:c.amount}));
  for(const p of team){
    const m=p.m;
    entries.push({p,t:m.at,n:-p.u.v.dp,place:true});
    for(const c of m.wallet.credits)if(c.name===p.u.name)entries.push({p,t:c.at,planned:c.at,n:c.amount});
  }
  // Preserve deployment order at identical instants. Credits from an earlier
  // slot may pay a later one, but never fund the carrier's own deployment.
  entries.sort((a,b)=>a.t-b.t);
  let i=0,prev=0,value=bank.dp;
  return now=>{
    while(i<entries.length&&entries[i].t<=now+EPS){
      const entry=entries[i++],{p,t,n,place}=entry;
      // Fixed income follows the real first activation. A stunned flag
      // cannot pay for an ally before that activation is even possible.
      if(entry.planned!=null&&p.stall>0&&t+EPS<entry.planned+p.stall){
        entry.t=entry.planned+p.stall;
        let j=i;
        while(j<entries.length&&entries[j].t+EPS<entry.t)j++;
        for(let k=i-1;k<j-1;k++)entries[k]=entries[k+1];
        entries[j-1]=entry;
        i--;continue;
      }
      value=Math.min(bank.cap,value+(t-prev)*bank.rate);
      prev=t;
      if(!place&&p?.dead)continue;
      if(place&&value+n<-EPS){
        p.short=Math.ceil(-value-n-EPS);p.dead=true;p.end=now;p.fallsTo='前序回费未兑现';continue;
      }
      value=Math.min(bank.cap,Math.max(0,value+n));
    }
  };
}

// For an explicit defeat objective, track the exact carrier in the damage
// ledger. Otherwise assume it survives. Uncalibrated waves stay out.
function transportCheck(rides,places,foes=[]){
  if(!rides?.length)return null;
  const tracked=new Map(foes.map(f=>[f.r.event.key,f]));
  const gone=r=>r.foe?.death!=null||r.foe?.arrival!=null;
  const moving=rides.map(r=>({
    foe:tracked.get(r.key),
    index:r.index,windows:r.intervals.filter(c=>!c.uncertain&&places.has(c.key)),next:0,
    first:null,count:0
  })).filter(r=>r.windows.length);
  if(!moving.length)return null;
  const pending=[];
  return now=>{
    for(let j=pending.length-1;j>=0;j--){
      const {unit,ride,at,movement}=pending[j];
      // Once contact applies the delayed retreat, even leaving manually
      // before the delay expires can load the operator. A retreat before
      // contact never enters this queue.
      if(now+EPS<at&&linked(unit))continue;
      pending.splice(j,1);
      if(ride.count>=3||unit.carrier!=null||gone(ride))continue;
      if(ride.count===0){
        ride.first=movement;
        if(ride.foe){
          ride.foe.loadedAt=now;
          ride.first=ride.foe.r.segments.reduce((z,s)=>z+Math.max(0,Math.min(now,s.end)-s.start),0);
        }
      }
      ride.count++;
      if(unit.withdrew){unit.withdrew=false;unit.lateRetreat=true;}
      unit.dead=true;unit.end=Math.min(unit.end??Infinity,now);
      unit.fallsTo='托生莲座装载';unit.carrier=ride.index;
    }
    for(const ride of moving){
      if(ride.count>=3||gone(ride))continue;
      for(let j=ride.next;j<ride.windows.length;j++){
        const w=ride.windows[j],base=ride.first;
        const start=w.start+(base==null?0:Math.max(0,w.moveFrom-base));
        const end=w.end+(base==null?0:Math.max(0,w.moveTo-base));
        if(now+EPS<start)break;
        if(now>end+EPS){if(j===ride.next)ride.next++;continue;}
        const unit=places.get(w.key);
        if(!linked(unit)||unit.onTile!=null&&unit.onTile!==w.key||pending.some(p=>p.unit===unit))continue;
        const at=Math.max(now+.1,unit.protectUntil??-Infinity);
        const movement=Math.min(w.moveTo,w.moveFrom+Math.max(0,at-start));
        unit.touchedAt=now;
        pending.push({unit,ride,at,movement});
      }
    }
  };
}

function measure(trial,request,options={}){
  const fps=Math.max(1,Math.min(30,options.fps||10)),dt=1/fps;
  const params={attack:options.attack??1,output:options.output??1,
    fires:Math.min(30,Math.max(0,options.fires||0)),brand:new Set(options.brand||[])};
  const team=trial.moves.map(ally),places=new Map(team.map(p=>[p.m.key,p]));
  const list=request.rows.map(foe).sort((a,b)=>a.r.enter-b.r.enter);
  const carry=transportCheck(request.rides,places,list);
  const locks=L.replay(list,team,options,injured,dt);
  if(options.cycles){
    for(const p of team){
      rotation(p);
      const m=p.m,s=m.spec,taps=options.taps?.[p.u.name];
      // A delay on an income skill would require a new DP ledger. Such
      // rotations are outside the hand-timing experiment.
      if(taps&&m.cast!=null&&s.manual&&!s.grant){
        p.taps=taps;
        const next=C.delayed(p.u.skill,m.at,m.cast+(taps[0]||0),m.bursts,request.until);
        p.stall=(next??Infinity)-m.cast;
      }
    }
    talents(team,options.talentSeed);
    params.knight=knightStats(team);
  }
  const queue=[],holding=[],arriving=[],gaps=[],missed=[],fund=cashier(team,trial.bank);
  let idx=0;
  // Formation overlap, deaths, healing, shared attacks and arrivals. No
  // interactive units are spawned or drawn. All clocks are game seconds.
  for(let step=0;step<=request.until*fps;step++){
    const now=step*dt;
    while(idx<list.length&&list[idx].r.enter<=now+EPS)queue.push(list[idx++]);
    for(const f of queue)if(f.r.device&&!f.replanned)device(f,now,params);
    if(locks){
      locks.settle(now);
      for(const p of team)if(p.locked&&!p.started&&p.m.cast!=null&&now+EPS>=p.m.cast){
        const m=p.m;
        const next=C.delayed(p.u.skill,m.at,now+dt,m.bursts,request.until);
        p.stall=Math.max(p.stall||0,(next??Infinity)-m.cast);
      }
    }
    fund(now);
    for(const p of team)advance(p,now,dt,queue,team);
    if(carry)carry(now);
    if(!queue.length)continue;
    // A faster unit that spawned earlier can reach a full tile later.
    // Preserve existing blocks in acquisition order before admitting new
    // arrivals. Keep the original attack queue and advance each route once.
    holding.length=arriving.length=0;
    for(const f of queue)if(f.death==null)(f.holder?holding:arriving).push(f);
    if(holding.length>1)holding.sort((a,b)=>a.heldSince-b.heldSince);
    for(const f of holding)locate(f,now,dt,places);
    for(const f of arriving)locate(f,now,dt,places);
    if(params.knight&&linked(params.knight))params.knight.ranger=nearby(params.knight,queue);
    if(locks){
      locks.settle(now);
      if(locks.fire(now)){
        for(const f of queue)if(f.holder&&(f.holder.locked||f.holder.dead)){
          if(!(now+EPS<f.stunnedUntil))f.lag=Math.max(0,f.walk==null?f.lag-dt:now-f.walk);
          f.holder=null;
        }
      }
    }
    for(const p of team){
      if(!linked(p)||p.locked||now+EPS<p.ready)continue;
      if(p.form.heal)heal(p,team,now);
      else strike(p,queue,now,params);
    }
    if(locks)locks.settle(now);
    let len=0;
    for(const f of queue){
      if(f.death!=null)continue;
      if(f.arrival!=null){gaps.push(f);continue;}
      attack(f,team,now,params);
      if(f.death==null)queue[len++]=f;
    }
    queue.length=len;
    if(locks){locks.settle(now);locks.pause();}
  }
  let value=0,weight=0,unfinished=0,cleared=0,touched=0,stopped=0;
  for(const f of list){
    const w=f.r.weight,loss=1-f.life/f.initial;
    weight+=w;
    if(f.firstHit!=null)touched++;
    else if(f.r.eta<=request.until)missed.push(f);
    if(f.death!=null)cleared++;
    if(f.lag>.1)stopped++;
    if(f.death==null&&f.arrival==null)unfinished++;
    const margin=f.arrival==null ? .15:0;
    value+=w*(.53*loss+.32*Number(f.death!=null)+margin);
  }
  if(options.cycles)for(const p of team){
    conclude(p);
    if(p.rollStrike)detach(p);
  }
  const deaths=team.filter(p=>p.dead).sort((a,b)=>a.end-b.end);
  const service=weight?value/weight:0;
  const merit=service*(1-.025*deaths.length-.001*team.length);
  return {trial,team,list,binds:locks?.events,gaps,missed,unfinished,cleared,touched,stopped,deaths,service,merit,
    until:request.until,earliest:gaps[0]||null,agentDP:team.reduce((n,p)=>n+p.perHitDP,0)};
}
function harmBudget(q){
  let critical=0,life=0;
  for(const f of q.gaps){
    if(f.r.objective||f.r.enemy.rank==='领袖')critical++;
    life+=Math.max(1,f.r.enemy.lifeCost??1);
  }
  return {critical,life,short:q.team.filter(p=>p.short).length,first:q.earliest?.arrival??Infinity};
}
function safer(candidate,current){
  const a=harmBudget(candidate),b=harmBudget(current);
  if(a.short>b.short||a.critical>b.critical||a.life>b.life||a.first+EPS<b.first)return false;
  if(a.short<b.short||a.critical<b.critical||a.life<b.life)return true;
  return candidate.merit>current.merit+1e-6;
}
function choose(search,opts={}){
  if(!search.trials.length)return null;
  const checks=search.trials.map(t=>measure(t,search.request,opts));
  checks.sort((a,b)=>{
    const x=harmBudget(a),y=harmBudget(b);
    return x.short-y.short||x.critical-y.critical||x.life-y.life||b.merit-a.merit||y.first-x.first||b.trial.score-a.trial.score;
  });
  return {search,checks,best:checks[0]};
}
// Keep the winning deployment order and exact DP deductions. Perturb one
// location, orientation or activation at a time, retain changes only when a
// fresh replay at the final time resolution shows a strict improvement.
function improve(search,opts={}){
  const compared=choose(search,opts);
  if(!compared)return null;
  const baseline=compared.best,request=search.request;
  let best=baseline,probes=0,accepted=0;
  const neutral={rem:new Float64Array(request.rows.length).fill(1),held:new Set(),moves:[],leftCost:0};
  const count=Math.max(0,Math.min(30,opts.probes??12));
  if(count)for(let i=0;i<best.trial.moves.length;i++){
    const moves=best.trial.moves,p=moves[i],pin=search.pins[i];
    const group=search.pools.find(x=>x.spec===(p.spec.origin||p.spec));
    const occupied=new Set(moves.filter(x=>x!==p).map(x=>x.key));
    const choices=[],tried=new Set();
    const gap=best.earliest||best.missed[0];
    function add(loc,cast){
      if(!loc||occupied.has(loc.key))return;
      if(pin?.key!=null&&loc.key!==pin.key||pin?.dir!=null&&loc.dir!==pin.dir)return;
      const m=P.mark(loc,p.issued||p.wallet,neutral,request,pin?.cast??cast);
      const key=m.key+'/'+m.dir+'/'+m.cast;
      if(tried.has(key))return;
      tried.add(key);
      if(m.key===p.key&&m.dir===p.dir&&m.cast===p.cast)return;
      choices.push(m);
    }
    const sliding=p.spec.canPress&&p.spec.manual&&!p.spec.grant&&p.spec.length>0;
    if(sliding&&pin?.cast==null){
      add(p,p.at+p.spec.ready);
      if(gap){
        const entry=p.tracks.find(t=>t.row===gap.r)?.windows.find(w=>w.two&&w.end>=p.at);
        add(p,entry?.start??Math.max(0,gap.r.eta-p.spec.length));
      }
      add(p,p.cast-6);add(p,p.cast+6);
    }
    if(gap){
      const useful=group.slots.filter(o=>o.tracks.some(t=>t.row===gap.r&&t.windows.some(w=>w.end>=p.at)));
      for(const v of useful.slice(0,4))add(v);
    }
    for(const v of group.slots.filter(x=>x.key===p.key))add(v);
    for(const v of group.unique)add(v);
    for(const v of group.slots)add(v);
    let winner=best;
    for(const m of choices.slice(0,count)){
      const order=moves.slice();order[i]=m;
      const test={...best.trial,moves:order,busy:new Set(order.map(x=>x.key))};
      const attempt=measure(test,request,opts);
      probes++;
      if(safer(attempt,winner))winner=attempt;
    }
    if(winner!==best){best=winner;accepted++;}
  }
  return {best,baseline,accepted,probes};
}
const api={dynamic,rideDelay,transportCheck,measure,choose,improve,harmBudget,safer,cashier};
if(common)module.exports=api;
else root.LensPressure=api;
})(globalThis);
