/* Single-target true-damage and healing rules for the Crown worksheet.
 * The boss cannot be blocked in this phase. Adjacent blockers never
 * extend Vina's range. A Reconstruction needs both a tile and 3 DP. */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const D=(node?require('./lotus-data'):root.RLLotusData).direct;
const C=node?require('./combat'):root.LensCombat;
const P=node?require('./planner'):root.LensPlanner;
const T=node?require('./transit'):root.LensTransit;
const FPS=30,EPS=1e-7,frame=t=>Math.ceil(t*FPS-EPS);
const near=(a,b)=>Math.abs(a[0]-b[0])<=1&&Math.abs(a[1]-b[1])<=1;
const names={'Mon3tr3':'melt','维娜·维多利亚3':'oath','阿米娅3':'chimera'};
const who=u=>names[u.name+u.c.skill];
const medic=u=>who(u)==='melt';
const conflict=(a,b)=>a.key===b.key||a.core?.key===b.key||b.core?.key===a.key;
const cap=p=>p.maxLife??p.u.v.hp;
const alive=p=>p.up&&!p.dead&&!p.withdrew;
const pos=p=>p.anchor??p.m?.pos??T.cell(p.key);
const local=p=>p.onTile??p.m?.key??p.key;
const cost=D.core.cost;
function describe(spec){
  const {u}=spec,kind=who(u);
  if(!kind)return spec;
  spec.kind=kind;
  spec.powerKit=true;
  spec.canPress=true;
  spec.active={...spec.active,range:u.active,attack:true,air:false,arts:false,
    atk:u.v.atk*(1+spec.kit.ability.atk)};
  return spec;
}

// Pick high-ground + ground pairs. Keep options with distinct routes
// into the medic's attack area even when skill reach is identical.
function pairTiles(set,spec){
  const result=[];
  const ground=set.places.filter(p=>p.type==='ground');
  const safe=k=>Math.min(1,Math.max(0,(set.risk?.get(k)??1e6)*FPS/set.line.until));
  for(const high of set.places){
    if(high.type!=='high')continue;
    const seen=new Set();
    for(let dir=0;dir<4;dir++){
      const m=P.shape(set.ctx.scene,spec,high,dir);
      for(const low of ground){
        if(!m.idle.has(low.key))continue;
        const active=P.keys(set.ctx.board,spec.u.active,low.pos,0);
        let coverage=0;
        for(const [k,t] of set.dwell)if(active.has(k))coverage+=t;
        if(!coverage)continue;
        const score=coverage*(1+.1*safe(high.key)+.18*safe(low.key));
        const cells=set.places.filter(p=>m.idle.has(p.key)).length;
        // Prefer wide base coverage. Only rotations sharing a pair
        // compete here, never collapse a high and low tile into one.
        const key=high.key+'/'+low.key;
        if(seen.has(key))continue;
        seen.add(key);
        let best={...m,core:low,active,score,cells,coverage};
        for(let d=dir+1;d<4;d++){
          const next=P.shape(set.ctx.scene,spec,high,d);
          if(!next.idle.has(low.key))continue;
          const n=set.places.filter(p=>next.idle.has(p.key)).length;
          if(n>best.cells)best={...next,core:low,active,score,cells:n,coverage};
        }
        result.push(best);
      }
    }
  }
  result.sort((a,b)=>b.score-a.score||b.cells-a.cells||a.key-b.key||a.core.key-b.core.key);
  const high=new Set(),low=new Set(),picked=[];
  for(const m of result){
    if(high.has(m.key)&&low.has(m.core.key))continue;
    high.add(m.key);low.add(m.core.key);picked.push(m);
    if(picked.length===10)return picked;
  }
  return picked.concat(result.filter(m=>!picked.includes(m))).slice(0,10);
}

function tokenHealth(u){
  const k=D.core;
  return Math.round(k.low+(u.c.level-1)*(k.high-k.low)/(k.level-1));
}
function interval(p,seconds,t,h){
  const u=p.u,v=u.v;
  const initial=t-p.at<10*FPS?(u.field?.haste||0):0;
  const chain=p.buffUntil>t?p.buffSpeed:0;
  const extra=p.kind==='oath'?p.kit.gear.attack_speed||0:0;
  const speed=Math.max(10,Math.min(600,v.speed+initial+chain+extra+(h.haste||0)));
  return Math.max(1,(h.frameTime||Math.round)(Math.max(.1,seconds)*100/speed*FPS));
}
function firstInterval(p,seconds,h,healing){
  // Charge through one complete attack interval before the first SP or
  // hit. While healing, Tactical Coordination refreshes every jump.
  const own=healing?p.kit.two.attack_speed||0:0;
  const speed=Math.max(10,Math.min(600,p.u.v.speed+own+(h.haste||0)));
  return Math.max(1,(h.frameTime||Math.round)(seconds*100/speed*FPS));
}
function related(p,q){return p!==q&&alive(q)&&near(pos(p),pos(q));}
function hurt(p,amount){p.hp-=amount;p.lost+=amount;}
function heal(p,amount){
  if(p.isFire){p.heals++;amount*=p.fraction;}
  const actual=Math.max(0,Math.min(cap(p)-p.hp,amount));
  p.hp+=actual;
  p.healed=(p.healed||0)+actual;
  return actual;
}
function scale(p,max){
  p.hp=p.hp/cap(p)*max;
  p.maxLife=max;
}
function stats(p){
  const talent=p.kit.two;
  return {speed:talent.attack_speed,duration:frame(talent.buff_duration)};
}
function charge(p,value){
  p.sp=Math.min(p.u.skill.sp,p.sp+value);
}
function summonSlot(p,at,low){
  return {isCore:true,hp:tokenHealth(p.u),maxLife:tokenHealth(p.u),
    at,anchor:low.pos,onTile:low.key,low,lost:0,up:true};
}
function buff(q,source,t){
  const {speed,duration}=stats(source);
  q.buffSpeed=speed;
  q.buffUntil=t+duration;
}

function jump(source,initial,party,core,amount,t){
  const k=source.kit;
  let left=(k.gear['chain.max_target']??D.chain['chain.max_target']);
  const decay=k.gear['chain.atk_scale']??D.chain['chain.atk_scale'];
  const used=new Set();
  let q=initial,constant=0;
  while(q&&left>0){
    used.add(q);
    const gain=heal(q,amount);
    if(!q.isCore)source.teamHealing+=gain;
    buff(source,source,t);buff(q,source,t);
    if(q.isCore||q===source&&source.using)
      constant=Math.max(constant,1+(q.isCore?k.one['chain.extra_cnt']||0:0));
    else left--;
    if(left<=0)break;
    if(constant)constant--;
    else amount*=decay;
    const at=pos(q);
    q=select(party,core,used,r=>near(at,pos(r)),false);
  }
}
const excluded=new Set(['juggernaut','reaper','musha','geek']);
function select(party,core,used,inside,wounded=true){
  let best=null;
  const consider=q=>{
    if(!alive(q)||used?.has(q)||wounded&&q.hp>=cap(q)-EPS)return;
    if(!q.isCore&&excluded.has(q.u.op.branch)||!inside(q))return;
    if(!best){best=q;return;}
    const gap=q.hp/cap(q)-best.hp/cap(best);
    if(gap< -EPS||Math.abs(gap)<EPS&&q.at>best.at)best=q;
  };
  for(const p of party)consider(p);
  if(core)consider(core);
  return best;
}


// Reserve the DP and operation gap needed by already-planned allies
// before buying later Reconstructions. All times here are frames.
function create(party,all,places,h,plan){
  const heroes=party.filter(p=>p.m.spec.powerKit);
  const doctors=heroes.filter(p=>p.kind==='melt').sort((a,b)=>a.at-b.at);
  let doctor=doctors[0],index=0;
  for(let i=1;i<doctors.length;i++){
    if(!plan.once||!(doctors[i-1].leave<=doctors[i].at))
      throw Error('A repeat deployment needs a separate booked core and a withdrawal');
    delete doctors[i].protectUntil;
  }
  const queen=heroes.find(p=>p.kind==='oath');
  let wallet=plan.deploy.wallet,token=null,lastCore=-Infinity,pending=null;
  const crowns=[];
  const occupied=()=>new Set(all.filter(alive).map(local).concat(token?[token.onTile]:[]));
  const offset=plan.prelude/FPS;
  const blocked=plan.changes.map(q=>q.at).concat(party.filter(p=>p.m.leave!=null).map(p=>p.m.leave));
  const first=plan.cold?-plan.prelude:0;
  for(const p of heroes){
    const s=p.u.skill;
    p.special=true;p.teamHealing=0;p.ordinary=0;p.real=0;
    p.sp=plan.cold?Math.min(s.sp,s.initial):s.sp;
    p.maxLife=p.u.v.hp;
    p.wait=frame(p.m.notBefore||0);
    p.enter=plan.cold?frame(p.m.at+Math.max(.33,p.u.freeze||0)):0;
    p.ready=p.kind==='melt'&&plan.cold?Math.max(p.enter,p.at+firstInterval(p,p.u.v.seconds,h,true)):p.enter;
    p.anchor=p.m.pos;p.onTile=p.m.key;
    p.tokens=[];p.saves=0;p.manaEvents=0;
  }
  let extra=null;
  if(doctor){
    // S3 removes the initial deployment protection. A seat can load
    // the medic after the regular 0.1 s contact delay immediately.
    delete doctor.protectUntil;
    const core=doctor.m.core;
    places.set(core.key,doctor);
    // Both anchors must be reachable from the original tile. During a
    // cast the second one must be in the first one's 3x3 area as well.
    // Keep it distinct from every planned ally (even a later deployment).
    if(plan.second&&plan.land){
      const low=plan.ground.filter(q=>!places.has(q.key)&&doctor.m.idle.has(q.key)&&
        near(core.pos,q.pos)&&near(plan.land,q.pos));
      const risk=q=>plan.risk?.get(q.key)??Infinity;
      const allies=q=>all.filter(u=>near(pos(u),q.pos)).length;
      low.sort((a,b)=>risk(b)-risk(a)||allies(b)-allies(a)||a.key-b.key);
      if(low.length){
        const other=low[0];
        extra={...other,active:P.keys(plan.board,doctor.u.active,other.pos,0)};
        places.set(extra.key,doctor);
      }
    }
    const a=plan.deploy.core;
    pending=plan.cold?{at:frame(a?.at??Infinity),bank:a?.bank,low:core}:
      {at:first,bank:null,free:true,low:core};
  }
  function remind(t,low=null){
    if(plan.once||!doctor||!alive(doctor)||token||pending)return;
    const reserve=low||doctor.m.core;
    const after=Math.max(t+frame(.8),lastCore+frame(D.core.cool)+(low?frame(plan.tokenDelay||0):0));
    if(after>plan.steps)return;
    const spec={u:{v:{dp:cost}}};
    let time=after/FPS;
    for(let j=0;j<=blocked.length+1;j++){
      const pay=wallet?C.pay(wallet,spec,time+offset,.8):null;
      if(wallet&&!pay)return;
      const at=pay?pay.at-offset:time;
      const conflict=blocked.find(z=>Math.abs(at-z)<.8-EPS);
      if(conflict==null){
        if(low&&frame(at)>=doctor.off)return;
        if(crowns.some(q=>q.up&&q.key===reserve.key)&&queen.off>frame(at)){
          if(low)return;
          time=queen.off/FPS+.8;continue;
        }
        if(pay)wallet=pay;
        pending={at:frame(at),bank:pay?.dp??null,low:reserve};
        return;
      }
      time=conflict+.8;
    }
  }
  function remove(t,reason){
    if(!token)return;
    const log=doctor.tokens.at(-1);
    log.end=t/FPS;log.why=reason;
    token=null;lastCore=t;
  }
  function boost(p){
    if(!token||!alive(doctor)||!near(pos(p),token.anchor))return 0;
    return doctor.kit.one.atk||0;
  }
  function power(p,t){
    let extra=boost(p);
    if(p===queen){
      let n=0;
      for(const q of all)if(related(p,q))n++;
      if(token&&related(p,token))n++;
      for(const q of crowns)if(q.up)n++;
      extra+=n*(p.kit.one.atk||0);
    }
    const add=C.castBonus(p.u,t/FPS,p.casts.at(-1)?.at);
    return Math.max(0,p.u.v.atk*(1+extra+(p.using?p.kit.ability.atk:0)+(p.weaken||0))+add);
  }
  function conclude(p,t,reason){
    const cast=p.casts.at(-1);
    if(!p.using||!cast)return;
    const time=t/FPS;
    cast.end=time;cast.why=reason;
    p.using=false;p.off=Infinity;p.cover=p.m.idle;p.form=p.m.spec.idle;
    if(p.kind==='chimera'){
      p.withdrew=!p.dead;p.forced=true;p.up=false;p.end=time;
      return;
    }
    p.sp=0;
    if(p.up&&C.refund(p.u.skill,p.casts.length))p.refundAt=t+frame(C.refundDelay);
    if(p===queen){crowns.length=0;return;}
    if(p===doctor){
      p.anchor=p.m.pos;p.onTile=p.m.key;
      p.buffUntil=t;
      scale(p,p.u.v.hp);
      if(reason==='致命伤'){
        p.hp=1;p.saves++;
      }
      p.shieldUntil=t+FPS;
      p.ready=t+firstInterval(p,p.u.v.seconds,h,true);
      remind(t);
    }
  }
  function hitThreshold(p,t,cause='意志震荡'){
    if(p.hp>EPS)return;
    if(p===doctor&&p.using){conclude(p,t,'致命伤');return;}
    if(p===doctor&&p.shieldUntil>t){p.hp=1;return;}
    p.up=false;p.dead=true;p.end=t/FPS;p.fallsTo=cause;
    if(p.using)conclude(p,t,p.fallsTo);
  }
  function hitSummon(p,t,cause){
    if(p.hp>EPS)return;
    if(p===token){remove(t,cause);remind(t);}
    else p.up=false;
  }
  function shock(t,damage,within=null,cause='意志震荡'){
    if(token&&(!within||within(token.anchor))){
      hurt(token,damage*(1-D.core.res/100));
      hitSummon(token,t,cause);
    }
    for(const q of crowns)if(q.up&&(!within||within(T.cell(q.key)))){
      hurt(q,damage*(1-D.oath.res/100));
      hitSummon(q,t,cause);
    }
  }
  function stop(t){
    for(const p of heroes){
      if(!p.up&&p.using&&p.end!=null){
        const cast=p.casts.at(-1);
        cast.end=p.end;cast.why=p.withdrew?'提前撤回':p.fallsTo;
        p.using=false;
      }
    }
    if(doctor&&!alive(doctor))remove(t,'本体离场');
    if(queen&&!alive(queen))crowns.length=0;
  }
  function clock(t){
    if(t<first)return;
    stop(t);
    // A later deployment is a fresh body, with its own SP and manually
    // booked Reconstruction. Never carry a summon over a withdrawal.
    if(index+1<doctors.length&&t>=doctors[index+1].at){
      doctor=doctors[++index];
      extra=null;lastCore=-Infinity;
      pending=doctor.m.coreAt==null?null:{at:frame(doctor.m.coreAt),low:doctor.m.core};
    }
    for(const p of heroes){
      if(!alive(p))continue;
      if(p.using&&p.off<=t)conclude(p,t,'结束');
      if(!p.up)continue;
      if(!p.using&&t>p.at&&t>first&&p.casts.at(-1)?.end!==t/FPS){
        if(p!==doctor)charge(p,p.u.skill.rate/FPS);
        const every=p.u.field?.everySP;
        if(every&&(t-p.at)%frame(every)===0)charge(p,1);
      }
      if(p.refundAt===t&&!p.using){
        const before=p.sp;
        charge(p,p.u.skill.firstSP);
        p.casts[0].refund=p.sp-before;
        p.casts[0].refundAt=t/FPS;
      }
    }
    if(!doctor||!alive(doctor))return;
    if(pending&&pending.at<=t){
      token=summonSlot(doctor,t,pending.low);
      doctor.tokens.push({at:t/FPS,key:token.onTile,bank:pending.bank,free:!!pending.free,
        during:doctor.using});
      pending=null;
    }
    if(token&&t>token.at&&(t-token.at)%3===0){
      hurt(token,.1*D.core.damage_per_second);
      if(token.hp<=EPS){remove(t,'自然流失');remind(t);}
    }
    if(doctor.using&&t>doctor.began&&(t-doctor.began)%3===0){
      hurt(doctor,.1*doctor.kit.ability.damage_per_second);
      hitThreshold(doctor,t);
    }
  }


  // Hold until any imminent ground deployment completes. Oaths can only
  // appear on actually vacant ground cells and disappear with the skill.
  function oathReady(t){
    const end=t+frame(queen.u.skill.duration);
    for(const q of party){
      if(q.at>t&&q.at<end&&!q.u.op.high&&near(pos(queen),pos(q)))return false;
    }
    if(doctor&&pending&&pending.at<end&&near(pos(queen),pending.low.pos))return false;
    return true;
  }
  function start(p,t,foe){
    if(p.using||t<p.enter||t<0||p.sp+EPS<p.u.skill.sp||!foe||
      t<p.wait)return;
    const gate=p.m.gates?.[p.casts.length];
    if(gate!=null&&t<frame(gate))return;
    const area=p===doctor&&token?.low.active?token.low.active:p.m.active;
    if(foe.pos?!area.has(foe.pos.key):!plan.wave?.inRange(p,area))return;
    if(p===doctor&&!token||p===queen&&!oathReady(t))return;
    // Delaying a human command starts at the first legal opportunity,
    // not before the last SP tick or before the boss enters range.
    if(!p.casts.length&&plan.castDelay){
      p.pressAt??=t+frame(plan.castDelay);
      if(t<p.pressAt)return;
    }
    if(plan.command&&!plan.command(p,t))return;
    p.using=true;p.form=p.m.spec.active;p.cover=p.m.active;p.began=t;
    p.off=t+frame(p.u.skill.duration);
    const cast={at:t/FPS,hits:0,damage:0,charged:p.manaEvents};
    p.casts.push(cast);p.manaEvents=0;p.sp=0;
    if(p===doctor){
      p.anchor=token.anchor;p.onTile=token.onTile;
      cast.key=p.onTile;p.cover=area;
      remove(t,'熔毁');
      if(extra)remind(t,extra.key===p.onTile?p.m.core:extra);
      p.buffUntil=t;
      scale(p,p.u.v.hp+p.kit.ability.max_hp);
      // Charge a full attack after the move completes on the next frame.
      p.ready=t+1+firstInterval(p,p.u.v.seconds+p.kit.ability.base_attack_time,h,false);
    }else if(p===queen){
      const used=occupied();
      for(const tile of plan.ground){
        if(used.has(tile.key)||!near(tile.pos,pos(p)))continue;
        crowns.push({key:tile.key,hp:D.oath.high,lost:0,up:true,at:t});
      }
      cast.oaths=crowns.map(q=>q.key);
    }else scale(p,p.u.v.hp*(1+p.kit.ability.max_hp));
  }
  // Scenario-specific patients are valid healing targets only. They
  // never use a deployment slot or count as allies for Vina's talent.
  const patients=()=>plan.wards?.extra.length?all.concat(plan.wards.extra):all;
  function treat(p,t){
    if(t<p.ready||t<p.enter)return;
    const party=patients();
    const q=select(party,token,null,z=>p.m.idle.has(local(z)));
    if(!q)return;
    jump(p,q,party,token,power(p,t),t);
    p.ordinary++;
    if(p.sp<p.u.skill.sp){
      charge(p,1+(p.u.field?.spHit||0));
      p.manaEvents++;
    }
    p.ready=t+interval(p,p.u.v.seconds,t,h);
  }
  function strike(p,t,foe,deal){
    if(t<p.ready||t<p.enter||!foe||foe.life<=EPS&&foe.pos)return;
    const list=plan.wave?plan.wave.targets(p,foe):p.cover.has(foe.pos.key)?[foe]:[];
    if(!list.length)return;
    const a=power(p,t),s=p.u.skill;
    if(p.using){
      const cast=p.casts.at(-1);
      let amount=0;
      for(const target of list)amount+=deal(p,target,Math.round(a),'true',t,h);
      p.real+=amount;
      cast.hits++;cast.damage+=amount;cast.last=t/FPS;p.skillHits++;
      if(C.castBonus(p.u,t/FPS,cast.at))cast.burstShots=(cast.burstShots||0)+1;
      if(p===doctor)jump(p,p,patients(),token,a*p.kit.ability.heal_scale,t);
    }else{
      const hit=deal(p,list[0],a,'arts',t,h);
      p.ordinary++;
      if(p.kind==='chimera'&&p.sp+EPS<s.sp&&hit>0){
        const elite=['精英','领袖'].includes(list[0].r.enemy.rank);
        const kill=list[0].life<=EPS?p.kit.one['amiya_t_1[kill].sp']||0:0;
        charge(p,(p.kit.one['amiya_t_1[atk].sp']||0)+(elite?p.kit.gear.sp||0:0)+kill+(p.u.field?.spHit||0));
        p.manaEvents++;
      }
    }
    const seconds=p.u.v.seconds+(p.using?p.kit.ability.base_attack_time||0:0);
    p.ready=t+interval(p,seconds,t,h);
    p.attacks++;
  }
  function act(t,foe,deal){
    if(t<first)return;
    for(const p of heroes){
      if(!alive(p))continue;
      start(p,t,foe);
      if(p===doctor&&!p.using)treat(p,t);
      else strike(p,t,foe,deal);
    }
  }
  // The caller never transports these functions through a worker message.
  // Only scalar summaries and timed actions are kept on the actor records.
  function summons(){
    return {token,crowns};
  }
  return {hitThreshold,hitSummon,shock,clock,stop,act,boost,summons};
}

const api={who,cost,medic,conflict,describe,pairTiles,tokenHealth,create};
if(node)module.exports=api;
else root.LensCrownTruth=api;
})(globalThis);
