/* Direct-damage, income and first-use rules, shared between the placement
 * search and its independent capacity check. See METHODS.md for limits. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const M=common?require('./operators.js'):root.LensOps;
const data=common?require('./tempo.js'):root.RLTempo;
const EPS=1e-7;
const tick=t=>Math.max(0,Math.ceil(t*30-EPS)/30);
const id=u=>u.name+u.c.skill;

// Only the eight neighbours of a real blue objective count. Two adjacent
// objectives are still one conditional bonus. Never mutate the roster
// object: subsequent candidates can place the same person elsewhere.
function nearGoal(board,[x,y]){
  const grid=board?.grid;
  if(!grid?.[y]?.[x]||grid[y][x]==='G')return false;
  for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++)
    if(grid[j]?.[i]==='G')return true;
  return false;
}
function atTile(u,board,pos){
  if(u?.homeBase)u=u.homeBase;
  const wall=u?.field?.endTile;
  if(!wall||!nearGoal(board,pos))return u;
  const v={...u.v,hp:wall.hp,block:u.v.block+(u.op.high?0:wall.block)};
  const zero=u.op.high||u.op.branch==='librator';
  return {...u,homeBase:u,v,start:wall.start,block:zero?0:u.block+wall.block};
}
function placeSpec(spec,board,pos){
  const base=spec.origin||spec;
  const placed=atTile(base.u,board,pos);
  if(placed===base.u)return base;
  const bonus=placed.field.endTile.block;
  function apply(form,on){
    if(placed.op.high||on&&base.flag||placed.op.branch==='librator'&&(!on||base.mode!=='liberator'))return form;
    const block=form.block+bonus;
    const targets=placed.op.branch==='centurion'||on&&base.mode==='stance'?Math.max(1,block):form.targets;
    return {...form,block,targets};
  }
  // spec.u remains the identity for payments, duplicate checks and pins.
  return {...base,origin:base,placed,idle:apply(base.idle,false),active:apply(base.active,true)};
}

function descriptor(u){
  const p=data.info[id(u)],income=data.gain[id(u)];
  const mode=p?.mode||'plain',a=p?.ranks[u.c.rank-1]||{};
  const s=u.skill,t=u.trait||M.trait(u);
  const amount=income?.amounts[u.c.rank-1]||0;
  const fixed=amount>0&&s?.source==='time'&&s.delay!=null;
  const grant=fixed?amount:0;
  const ready=s?.delay==null?null:Math.max(s.delay,u.freeze||0);
  const first=fixed?tick(ready+(income.timed?Math.max(0,s.duration):0)):null;
  const idle={atk:u.v.atk,def:u.v.def,interval:u.interval,air:t.aerial,attack:!t.noAttack,
    block:u.block,heal:t.healer,arts:t.arts,range:u.base,hits:u.op.branch==='sword'?2:1,
    targets:u.op.branch==='centurion'?Math.max(1,u.block):1,regen:0,scale:1,
    echo:u.op.branch==='bombarder' ? .5 :0};
  // Roguelike runes change base stats before a skill applies its percent.
  // baseValues holds the out-of-run panel solely for showing the delta.
  const trained=u.v;
  const active={...idle,air:t.aerial||t.burstAir,range:u.active,
    atk:Math.max(0,u.v.atk+trained.atk*(a.atk||0)),
    def:Math.max(0,u.v.def+trained.def*(a.def||0)),
    block:u.block+(a.block||0),regen:a.regen||0,
    interval:Math.max(.1,u.v.seconds+(a.interval||0))*100/Math.min(600,u.v.speed+(a.speed||0)),
    targets:a.targets||idle.targets,hits:a.hits||idle.hits,scale:a.scale||1};
  let length=s?.duration||0;
  if(mode==='medic'){
    // Extend each row from its own front edge. The base range changes
    // with promotion and may be asymmetric.
    const rows=new Map();
    for(const [x,y] of u.base)rows.set(y,Math.max(rows.get(y)??-Infinity,x));
    active.range=u.base.concat([...rows].flatMap(([y,x])=>
      Array.from({length:a.extend||0},(_,i)=>[x+i+1,y])));
  }
  if(mode==='twilight'){
    // The HP drain and immortality talent are not constant. Count only a
    // short opening window; do not assume permanent uptime or usual range.
    active.range=[...u.base,...Array.from({length:a.extend||0},(_,i)=>[2+i,0])];
    length=8;
  }
  if(mode==='ammo'){active.ammo=6;length=6*active.interval;}
  if(mode==='liberator'){
    active.attack=true;active.block=u.v.block;
  }
  if(mode==='slash'){
    active.hits=1;active.interval=a.step;active.last=a.last;
    length=10*a.step+.15;
  }
  if(mode==='rain'){
    active.arts=true;active.first=a.first;active.interval=1;
  }
  if(mode==='lance')active.hits=3;
  if(mode==='salvo')active.hits=2;
  if(mode==='arrows')active.targets=2;
  if(mode==='wolf'){active.arts=true;active.targets=2;}
  if(mode==='stance'){length=Infinity;active.targets=active.block;}
  if(mode==='permanent')length=Infinity;
  if(mode==='aid'){active.heal=true;active.attack=false;}
  if(mode==='guard')active.attack=false;
  const flag=u.op.branch==='bearer';
  if(flag){active.block=0;active.attack=false;}
  if(mode==='plain'&&!flag){active.range=idle.range;active.air=idle.air;}
  const supports=!!p||flag||fixed;
  return {u,mode,id:id(u),a,flag,grant,first,ready,idle,active,length:Math.max(0,length),
    supports,canPress:supports&&ready!=null,conditional:ready==null&&!!s,manual:s?.type==='manual'};
}
// Shared by the dedicated boss tools and full rotations on caster maps.
// Only the first charge gets the module's initial bonus. Reductions are
// in percentage points of base ATK, once per kill after a complete attack.
function talents(u){
  const raw=common?require('./lotus-data.js'):root.RLLotusData;
  const sets={0:{},1:{},gear:{}},c=u.c;
  for(const [mod,k,phase,level,pot,value] of raw.talents[u.name]||[]){
    if(mod&&mod!==c.module||phase>c.phase||phase===c.phase&&c.level<level||c.potential<pot)continue;
    Object.assign(sets[k],value);
  }
  return {one:sets[0],two:sets[1],gear:sets.gear,nation:raw.nations[u.name],
    ability:raw.skills[u.name+c.skill]?.[c.rank-1]||{}};
}
function meleePower(s,cast,initial=true,kills=0){
  const charge=Math.max(0,Math.min(2,(initial?s.kit.gear.init_atk||0:0)+Math.floor(cast+EPS)*.05));
  const trait=Math.max(0,charge*s.a.ramp+kills*s.kit.ability.per_kill_reduce);
  return s.u.v.atk*(1+trait);
}

// On-cast bonuses share the percentage pool with skill ATK. They use
// the in-run panel, not attack after the active skill or a damage scale.
function castBonus(u,now,start){
  return u?.field?.startAtkPct&&start!=null&&now+EPS>=start&&now+EPS<start+1?
    u.v.atk*u.field.startAtkPct:0;
}
function power(spec,time){
  const a=spec.active;
  if(spec.mode!=='liberator')return a;
  // Charge at the moment of activation. Use the opening strike multiplier,
  // with an explicit further reduction when kills are known in a replay.
  const up=2*Math.min(1,Math.max(0,time)/40);
  return {...a,atk:a.atk+up*spec.a.ramp*spec.u.v.atk,stack:up*spec.u.v.atk};
}
function harm(skill,r,hits=0,far=false,brand=false,scale=skill.scale){
  if(!skill.attack||r.air&&!skill.air)return 0;
  const e=r.enemy,atk=skill.atk*scale;
  const bonus=brand ? .5 :1,guard=e.rangeGuard&&far ? .2 :1;
  const mitigation=(e.mitigation??1)*bonus*guard;
  const typed=skill.arts?r.arts:r.phys;
  const damage=(a,n)=>skill.arts?a*Math.max(.05,1-(e.resistance||0)/100):
    Math.max(.05*a,a-Math.max(0,(e.armor||0)-Math.min((e.armorStart||0),n*100)));
  let sum=0;
  for(let j=0;j<skill.hits;j++)sum+=damage(atk,hits+j);
  if(skill.echo)sum+=damage(atk*skill.echo,hits+skill.hits);
  return Math.max(0,sum*mitigation*(typed??1));
}
function budget(view,team,options={}){
  const cap=view.board?.modes[+view.hard].dpLimit||team[0]?.capCost||99;
  const rate=options.rate??team[0]?.dpRate??1;
  const dp=Math.min(cap,Math.max(0,options.dp??view.dp??0));
  return {cap,dp,rate:Math.max(0,rate),spread:options.spread===true,at:0,available:0,credits:[]};
}
function pay(wallet,spec,after=0,spacing=.8){
  const cost=spec.u.v.dp;
  if(cost>wallet.cap)return null;
  let {dp,at}=wallet;
  const {cap,rate}=wallet;
  let i=0;
  const credits=wallet.credits.slice();
  function roll(t){
    while(i<credits.length&&credits[i].at<=t+EPS){
      dp=Math.min(cap,dp+Math.max(0,credits[i].at-at)*rate+credits[i].amount);
      at=credits[i++].at;
    }
    dp=Math.min(cap,dp+Math.max(0,t-at)*rate);at=t;
  }
  roll(tick(Math.max(wallet.available,after)));
  // A requested EMP must be payable even if a deployed generator dies.
  // Only count passive recovery after this purchase towards its reserve.
  const charge=credits.find(c=>c.reserve);
  const enough=()=>!charge||at>=charge.at-EPS||
    dp-cost+rate*(charge.at-at)+EPS>=-charge.amount;
  if(charge&&(cap<-charge.amount||wallet.at<charge.at-EPS&&
      wallet.dp+rate*(charge.at-wallet.at)+EPS<-charge.amount))return null;
  while(dp+EPS<cost||!enough()){
    const time=rate>0&&dp+EPS<cost?tick(at+(cost-dp)/rate):Infinity;
    const next=Math.min(time,credits[i]?.at??Infinity);
    if(!Number.isFinite(next)||next<=at+EPS)return null;
    roll(next);
  }
  const pending=credits.slice(i);
  if(spec.grant){
    if(wallet.spread&&spec.first>spec.ready+EPS){
      for(let k=1;k<=spec.grant;k++){
        pending.push({at:tick(at+spec.ready+(spec.first-spec.ready)*k/spec.grant),amount:1,name:spec.u.name});
      }
    }else pending.push({at:tick(at+spec.first),amount:spec.grant,name:spec.u.name});
    pending.sort((x,y)=>x.at-y.at);
  }
  return {cap,rate,spread:wallet.spread,dp:Math.max(0,dp-cost),at,available:at+spacing,credits:pending};
}
// Healing from 国王的延伸 arrives in discrete pulses, not every frame.
function pulseHP(u,from,to,cap=u.v.hp){
  const m=u.field;
  if(!m?.everyHP||to<=from)return 0;
  const count=t=>Math.floor(Math.max(0,t)/m.everyHP+1e-8);
  return (count(to)-count(from))*m.hpTick*cap;
}
// The shared placement model uses first casts only. A lock before a
// planned cast halts both charging mechanisms and drains SP, even at
// full charge. Only a known time-based skill can be projected forward.
function delayed(s,at,desired,bursts,until){
  if(desired==null||!bursts?.length||desired+EPS<bursts[0])return desired;
  if(!s||s.type==='passive')return desired;
  if(s.source!=='time'||!(s.rate>0))return null;
  let sp=Math.min(s.sp,s.initial),from=at,press=desired;
  const pulse=t=>s.everySP?Math.floor((t-at)/s.everySP+EPS):0;
  for(const b of bursts){
    if(press+EPS<b)break;
    if(b+15>until+EPS)return null;
    const gain=(b-from)*s.rate+pulse(b)-pulse(from);
    sp=Math.max(0,Math.min(s.sp,sp+gain)-15);
    from=b+15;
    const wait=M.recharge(s.sp-sp,s.rate,s.everySP,from-at);
    if(wait==null)return null;
    press=tick(Math.max(press,from+wait));
    if(press>until+EPS)return null;
  }
  return press;
}
const api={castBonus,refundDelay:M.refundDelay,refund:M.refund,rearm:M.rearm,talents,meleePower,nearGoal,atTile,placeSpec,delayed,recharge:M.recharge,pulseHP,descriptor,power,harm,budget,pay,tick};
if(common)module.exports=api;
else root.LensCombat=api;
})(globalThis);
