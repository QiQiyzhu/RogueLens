(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const S=node?require('./schedule'):root.LensSchedule;
const U=node?require('./sermon'):root.LensSermon;
const F=node?require('./ferry'):root.LensFerry;
const C=node?require('./combat'):root.LensCombat;
const L=node?require('./lotus'):root.LensLotus;
const {fr,FPS,D}=F;
const EPS=1e-8,rangeSquared=.49999037;
const clamp=(n,lo,hi,base)=>Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):base;
const sq=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
const inRange=(p,q)=>p&&!p.hidden&&sq(p.pos,q.pos)<=rangeSquared;
const actors=new Set(['幽灵鲨','归溟幽灵鲨']);
const autoProtect=u=>actors.has(u.name)&&u.c.skill===2&&u.skill?.duration>0&&u.skill.delay!=null;
const overhead=fr(.3);



// Calculate the clock when the boss reaches a point on the unblocked
// route. A contact exactly at a threshold belongs after the ferry.
function toClock(k,age){
  for(const {a,b} of k.portions){
    if(age<b-a)return a+age;
    age-=b-a;
  }
  return null;
}
function study(ctx,z,options={}){
  const params={...options,every:0,impacts:[]};
  const initial=U.fireTest(ctx,z.k,0,z.files[0].medic,params);
  const {need,k}=z;
  const path=Array.from({length:need.raw},(_,age)=>U.walk(ctx,age));
  const seats=ctx.base.spaces.filter(q=>q.type==='ground').flatMap(q=>{
    const age=path.findIndex(p=>inRange(p,q));
    if(age<0)return [];
    const first=toClock(k,age);
    if(first==null)return [];
    return [{...q,name:S.coord(q.pos),first,age,contacts:new Map(),pressure:[]}];
  }).sort((a,b)=>a.first-b.first);
  if(!seats.length)return {ctx,z,k,path,seats,params,initial};
  // A geometric pass is a possible contact, not evidence the enemy
  // survived to this spot. Only reserve a block after the user opts in.
  for(const s of k.spawns){
    if(s.phase===2||s.r.air||s.r.enemy.unblockable||s.eta<=k.open)continue;
    const until=Math.min(s.stop,s.eta,k.ko);
    const start=Math.max(k.open,s.at);
    const prev=new Map();
    for(let t=start;t<until;t++){
      const p=U.where(s,t);
      if(!p)continue;
      for(const seat of seats){
        const distance=sq(p,seat.pos);
        if(distance>rangeSquared)continue;
        let hit=prev.get(seat);
        if(!hit||hit.end!==t){
          hit={s,at:t,end:t};
          seat.pressure.push(hit);
          prev.set(seat,hit);
        }
        hit.end++;
        if(!seat.contacts.has(t))seat.contacts.set(t,[]);
        seat.contacts.get(t).push({hit,distance});
      }
    }
  }
  for(const seat of seats)seat.pressure.sort((a,b)=>a.at-b.at);
  return {ctx,z,k,path,seats,params,initial};
}
function panel(u,crew,board,seat,opts={}){
  const placed=C.atTile(u,board,seat.pos),spec=C.placeSpec(C.descriptor(u),board,seat.pos);
  const {one,two,gear}=L.talents(u),what=u.name;
  const nian=crew.find(o=>o.name==='年');
  const abyssal=crew.find(o=>o.name==='归溟幽灵鲨');
  const aura=abyssal&&actors.has(what)?L.talents(abyssal).two:{};
  const bonus=(what==='幽灵鲨'?one.max_hp||0:0)+(aura.max_hp||0)+
    (u.op.job==='重装'&&nian?L.talents(nian).one.max_hp||0:0);
  const cap=Math.round(placed.v.hp*(1+bonus));
  const hp=Math.min(cap,Math.max(1,Math.round((placed.start??placed.v.hp)*cap/placed.v.hp)));
  const sp=autoProtect(u)?u.skill:null;
  const delay=!sp?null:aura.sp_recovery_per_sec?
    C.recharge(sp.need,sp.rate+aura.sp_recovery_per_sec,sp.everySP):sp.delay;
  const duration=sp?fr(sp.duration):0;
  const gates=[];
  if(what==='煌'&&one.hp_ratio){
    const extra=gear['huang_e_003[lock].check_hp_ratio'];
    gates.push({threshold:one.hp_ratio,length:fr(one['huang_t_1[lock].duration'])});
    if(extra)gates.push({threshold:extra,length:fr(gear['huang_e_003[lock].duration'])});
  }
  const span=two['surtr_t_2[withdraw].interval'];
  const field=u.field||{};
  const mud=what==='泥岩'&&one.interval>0;
  const crops=what==='黍'&&one.born_range_id!=null;
  const cover=crops?one.damage_resistance:0;
  const regen=(field.regen||0)+cap*((field.regenPct||0)+(one.hp_recovery_per_sec_by_max_hp_ratio||0))+
    (crops?one.hp_recovery_per_sec:0);
  const guard=what==='年'?two.times||0:mud?one.times:0;
  return {u,placed,cap,hp,one,two,gear,spec,cover,bonus,regen,what,gates,doll:u.op.branch==='dollkeeper',
    fee:Math.floor(placed.v.dp*(1+.5*Math.floor(clamp(opts.prior,0,2,0)))+EPS),
    shield:guard,mud,barrier:what==='斥罪'?Math.round(cap*(one.born_hp_ratio||0)):0,
    life:span?fr(span):0,delay:delay==null?null:Math.max(10,fr(delay)),duration};
}


// A guard is local to one trial. Charge times and protections are
// absolute battle frames even while the boss is invulnerable.
function createGuard(data,drop,first,opts={}){
  const d=data,off=Infinity;
  const start=drop+fr(d.u.freeze||0);
  const skill=d.duration&&opts.skill!==false?Math.max(drop+d.delay,start,first-overhead):off;
  const lost=!!opts.spent;
  return {d,drop,start,hp:d.hp*clamp(opts.health,.01,1,1),shield:lost?0:d.shield,barrier:lost?0:d.barrier,
    duration:d.duration,skill,off:skill+d.duration,immune:-1,exit:off,death:null,reason:'',
    triggers:lost?d.gates.length:0,spent:lost,breaks:0,rawDef:d.placed.v.def,
    anim:fr(clamp(opts.animation,0,4,.5)),alt:null,swaps:[],changed:false,interrupted:false,
    last:drop,nextShield:d.mud?drop+fr(d.one.interval):off,blocked:0};
}
function changeForm(g,t,fromSkill){
  // A switch keeps the tile and the deployment slot. If it interrupted
  // charging, the planned activation can no longer be guaranteed.
  if(Number.isFinite(g.skill)&&g.skill>=t){g.skill=g.off=Infinity;g.interrupted=true;}
  const a={t,fromSkill,start:t+g.anim};
  a.back=a.start+fr(20);
  a.end=a.back+g.anim;
  g.swaps.push(a);
  g.alt=a;
  g.hp=g.d.cap;
  g.blocked=0;
}
function formAt(g,t){
  if(g.death!=null&&t>=g.death)return '';
  const a=g.swaps.find(q=>q.t<=t&&t<q.end);
  if(a)return t<a.start||t>=a.back?'切换中':'替身';
  return !g.d.doll&&t>=g.off&&t<g.off+fr(10)?'晕眩':'';
}
function advanceGuard(g,t){
  if(g.death!=null||t<g.drop)return;
  if(t>=g.exit){g.death=g.exit;g.reason='余烬退场';return;}
  const {d}=g;
  if(d.doll){
    if(t>=g.off&&!g.changed){
      g.changed=true;
      changeForm(g,g.off,true);
    }
    if(g.alt&&t>=g.alt.end){
      g.last=g.alt.end;
      g.hp=d.cap;
      g.alt=null;
    }
    if(g.alt){g.last=t;return;}
  }
  const gain=d.regen*(t-g.last)/FPS+C.pulseHP(d.placed,(g.last-g.drop)/FPS,(t-g.drop)/FPS,d.cap);
  g.hp=Math.min(d.cap,g.hp+gain);
  g.last=t;
  if(t>=g.nextShield){
    const stride=fr(d.one.interval),ticks=1+Math.floor((t-g.nextShield)/stride);
    g.shield=Math.min(d.one.max_times,g.shield+ticks);
    g.nextShield+=ticks*stride;
  }
}
function armor(g,t){
  const {d}=g,age=t-g.drop;
  const mode=d.spec.mode;
  let def=g.rawDef;
  if(['permanent','stance','guard','lance'].includes(mode)&&d.spec.canPress&&d.u.skill?.type==='auto'&&
    age>=fr(d.spec.ready)&&age<fr(d.spec.ready+d.spec.length))def=d.spec.active.def;
  if(d.what==='年'){
    const stacks=Math.min(g.breaks,d.two.max_stack_cnt||0);
    def+=g.rawDef*((g.blocked?d.gear.def||0:0)+stacks*(d.two.def||0));
  }
  if(d.what==='塞雷娅'&&d.one.interval)def+=g.rawDef*d.one.def*Math.min(d.one.max_stack_cnt,Math.floor(age/fr(d.one.interval)));
  return def;
}
function strike(g,t,source,power,kind='physical',held=false,sarkaz=false){
  advanceGuard(g,t);
  if(g.death!=null||t<g.drop)return null;
  const {d}=g,old=g.hp;
  const ratio=old/d.cap,def=armor(g,t);
  if(g.alt&&(t<g.alt.start||t>=g.alt.back))return {t,source,kind,action:'切换中',power,def,amount:0,
    blocked:0,before:old,hp:old,shield:g.shield,barrier:g.barrier,death:false};
  const raw=kind==='arts'?power*Math.max(.05,1-d.placed.v.res/100):
    kind==='physical'?Math.max(power*.05,power-def):power;
  let scale=1;
  if(kind!=='true'){
    let shelter=d.cover;
    if(d.what==='森蚺'&&ratio<=d.one.hp_ratio)shelter=Math.max(shelter,d.one.damage_resistance||0);
    if(d.what==='泥岩'&&sarkaz)scale*=1-(d.two.damage_resistance||0);
    if(['塞雷娅','黍'].includes(d.what))shelter=Math.max(shelter,d.gear.damage_resistance||0);
    if(d.what==='煌'&&kind==='physical'&&ratio>d.gear.hp_ratio)scale*=1-(d.gear.damage_resistance||0);
    if(held&&['泥岩','斥罪'].includes(d.what))scale*=d.gear.damage_scale??1;
    scale*=1-shelter;
  }
  const amount=Math.max(0,Math.ceil(raw*scale-EPS));
  let action='',blocked=0;
  if(g.shield&&amount>0){
    g.shield--;g.breaks++;
    action='护盾';blocked=amount;
    if(d.mud)g.hp=Math.min(d.cap,g.hp+d.one.hp_ratio*d.cap);
  }else{
    blocked=Math.min(g.barrier,amount);
    if(blocked)action='屏障';
    g.barrier-=blocked;
    g.hp-=amount-blocked;
    const gate=d.gates[g.triggers];
    const active=g.skill<=t&&t<g.off;
    if(t<g.immune){
      g.hp=Math.max(g.hp,d.cap*d.one['huang_t_1[lock].min_hp_ratio']);
      action='锁血';
    }else if(gate&&g.hp<=gate.threshold*d.cap+EPS){
      g.triggers++;g.immune=t+gate.length;
      g.hp=Math.min(d.cap,Math.max(1,g.hp)+d.cap*d.one['huang_t_1[heal].hp_ratio']);
      action='紧急除颤';
    }else if(active&&g.hp<1){
      g.hp=1;action=d.u.skill.name;
    }else if(g.hp<=EPS&&d.life&&!g.spent){
      g.exit=t+d.life;g.hp=1;g.spent=true;
      action='余烬';
    }else if(t<g.exit&&Number.isFinite(g.exit)&&g.hp<1){
      g.hp=1;action='余烬';
    }else if(g.hp<=EPS&&d.doll&&!g.alt){
      changeForm(g,t,false);action='切换替身';
    }else if(g.hp<=EPS){
      g.hp=0;g.death=t;g.reason=source;
    }
  }
  return {t,source,kind,action,power,def,amount,blocked,before:old,hp:g.hp,shield:g.shield,
    barrier:g.barrier,death:g.death!=null};
}


// This is a counterfactual ledger. Start after the latest observation,
// keep passenger actions fixed, charge the guard once and never count a
// refund for death or withdrawal. No adjustment to the user's plan.
function ledger(caseFile,data,drop,off,opts={}){
  const {k,z,ctx}=caseFile,{cfg,receipt}=z.plan,{cap,rate}=cfg.wallet;
  const spare=Math.floor(clamp(opts.slots,0,ctx.view.cap,
    Math.min(ctx.view.cap,Math.max(1,cfg.flex+1))));
  const start=receipt?k.trips[receipt.i].start+receipt.now:k.first;
  const before=drop<start,prepaid=!!opts.prepaid;
  let failure=null,when=null,short=0;
  function fail(why,t,n=0){
    if(!failure||t<when){failure=why;when=t;short=n;}
  }
  if(before&&receipt)fail('已过校准时刻',drop);
  else if(before&&!prepaid)fail('首船前需另备费用',drop,data.fee);
  if(!opts.available&&receipt?.gone.includes(data.u.name))fail('已排除上船，状态待核',drop);
  const j=cfg.crew.indexOf(data.u);
  if(!opts.available&&j>=0&&k.first+cfg.ready[j]>drop&&cfg.ready[j]>0)fail('再部署冷却中',drop);
  const events=[];
  for(const w of k.trips)for(const [i,p] of w.people.entries()){
    const t=w.start+p.time,end=w.start+p.depart;
    if(end>drop&&t<off){
      const busy=w.people.filter(q=>w.start+q.time<=Math.max(t,drop)&&w.start+q.depart>Math.max(t,drop)).length;
      if(busy>=spare)fail('与登船的人抢空位',Math.max(t,drop));
    }
    if(Math.abs(t-drop)<cfg.spacing)fail('操作间隔不够',Math.min(t,drop));
    if(receipt&&(w.i<receipt.i||w.i===receipt.i&&i<receipt.length))continue;
    events.push({t,fee:p.price,name:p.u.name});
  }
  if(!spare)fail('没有可用空位',drop);
  if(!prepaid&&!before)events.push({t:drop,fee:data.fee,self:true});
  const reserve=cfg.reserve;
  let money=receipt?receipt.money:cfg.wallet.dp,last=start,bank=null;
  for(const e of events.sort((a,b)=>a.t-b.t)){
    money=Math.min(cap,money+rate*(e.t-last)/FPS)-e.fee;
    if(e.self)bank=money;
    if(money+EPS<reserve)fail(e.self?'阻挡时费用不足':e.name+' 的登船费用不足',e.t,Math.ceil(reserve-money-EPS));
    last=e.t;
  }
  const finish=Math.min(cap,money+rate*(k.ko-last)/FPS);
  return {fee:data.fee,prepaid,bank,finish,spare,failure,when,short,ok:!failure};
}

const scenarios=[
  {key:'fast',name:'极快追击',wind:0,offsets:[0,2,4,6,9]},
  {key:'mid',name:'常规假设',wind:15,offsets:[0,10,20,30,45]},
  {key:'slow',name:'较慢追击',wind:30,offsets:[0,15,30,45,66]}
];
function run(model,data,seat,opts,scenario,file,record){
  const {ctx,z,k,path}=model,enemy=ctx.enemy;
  const step=fr(enemy.interval);
  const lead=fr(clamp(opts.lead,0,60,.8));
  const early=data.delay!=null&&opts.skill!==false&&opts.arm!==false?data.delay+overhead:0;
  const expected=Math.max(0,seat.first-Math.max(lead,early));
  const drop=Math.round(clamp(opts.at,0,k.ko,expected))+Math.round(clamp(opts.late,0,90,0));
  const g=createGuard(data,drop,seat.first,opts);
  const slots=Math.max(0,data.placed.block-Math.floor(clamp(opts.busy,0,99,0)));
  const target=enemy.minBlock??1,clear=fr(clamp(opts.clear,0,30,0));
  const strikes=[],holds=[],fallen=[],log=[],thunder=[],concealed=[];
  const pulses=file.lights.filter(q=>U.touches(q,seat.pos));
  const bursts=new Map();
  for(const q of pulses)if(q.splash)bursts.set(q.expiry,(bursts.get(q.expiry)||0)+1);
  const caught=new Set(),others=[];
  const storms=k.storms.filter(e=>e.hit>=drop&&e.hit<k.ko);
  const phases=k.portions;
  const note=(t,kind,title,values={})=>{if(record)log.push({t,kind,title,...values});};
  let walked=0,total=0,first=null,leak=null,phase=0,hold=null;
  let special=k.open+fr(D.flurry.first),attack=k.open,flurry=[];
  let peak=0,shielded=0,flashes=0,misses=0;
  function hit(t,name,power,kind,blocked=false,sarkaz=false){
    const event=strike(g,t,name,power,kind,blocked,sarkaz);
    if(!event)return;
    if(record)note(t,'damage',name,{...event,kind:'damage',type:kind});
    if(event.action==='护盾')shielded++;
    if(event.action==='切换替身'){
      others.length=0;release(t);
    }
    if(event.death)note(t,'dead',name+' 使干员退场');
  }
  function release(t){
    if(hold){
      hold.end=t;hold=null;flurry=[];
      note(t,'free','解除阻挡');
    }
  }
  function start(t){
    first??=t;
    hold={t,end:null,age:walked,phase};holds.push(hold);
    note(t,'catch','挡住奎隆');
    attack=Math.max(t,attack);
  }
  function scan(t,p){
    const options=clear?(seat.contacts.get(t)||[]).filter(o=>!caught.has(o.hit.s.id)):[];
    if(!hold&&inRange(p,seat))options.push({boss:true,distance:sq(p.pos,seat.pos)});
    let left=slots-(hold?target:0)-others.reduce((a,o)=>a+o.size,0);
    for(const item of options.sort((a,b)=>a.distance-b.distance)){
      if(item.boss){
        if(left>=target){start(t);left-=target;}
        else misses++;
        continue;
      }
      const {s}=item.hit,e=s.r.enemy,size=e.minBlock??1;
      if(size>left||size<=0||s.r.event.unit.damage==='none')continue;
      left-=size;caught.add(s.id);
      const other={e,size,t,end:t+clear,next:t+scenario.wind,kind:s.r.event.unit.damage||'physical'};
      others.push(other);fallen.push(other);
      note(t,'small','拦住 '+e.name);
    }
    peak=Math.max(peak,slots-left);
    g.blocked=slots-left;
  }
  function punch(t){
    if(!flurry.length&&t>=Math.min(attack,special)){
      const firstHit=t+scenario.wind;
      if(t>=special){
        special=t+fr(D.flurry.cooldown);
        flurry=scenario.offsets.map((v,i)=>({at:firstHit+v,n:i+1}));
        attack=Math.max(t+step,firstHit+scenario.offsets.at(-1)+1);
      }else{
        flurry=[{at:firstHit,n:0}];
        attack=t+step;
      }
    }
    if(!flurry.length||flurry[0].at>t)return;
    const {n}=flurry.shift();
    const fires=pulses.filter(q=>q.t+fr(D.fire.shield)<=t&&(t<q.stop||q.saved&&q.stop===t));
    strikes.push(t);
    hit(t,n?'惩五戒 '+n:'普攻',enemy.power,'physical',true,enemy.sarkaz);
    for(const q of fires){
      if(g.death!=null)break;
      flashes++;hit(t,'怒目 '+q.at,enemy.power,'arts',true,enemy.sarkaz);
    }
  }


  let storm=0,end=k.ko;
  const firstStep=Math.min(k.open,drop);
  for(let t=firstStep;t<k.ko;t++){
    if(t>=phases[phase].b){
      if(path[walked]?.hidden)concealed.push(phase);
      release(t);phase++;
    }
    const awake=t>=phases[phase].a;
    if(t===drop)note(t,'place','部署 '+data.what,{hp:g.hp,shield:g.shield});
    if(t>=drop&&g.death==null){
      advanceGuard(g,t);
      if(g.death!=null)note(t,'dead',g.reason);
      if(g.death==null&&t===g.skill)note(t,'skill','开启 '+data.u.skill.name);
      if(g.death==null&&t===g.off)note(t,'stop',data.doll?'技能结束，换替身':'技能结束，晕眩');
      if(data.doll&&g.death==null){
        const a=g.swaps.at(-1);
        if(t===a?.start)note(t,'doll','替身 · 阻挡 0',{hp:g.hp});
        if(t===a?.end)note(t,'body','本体返回',{hp:g.hp});
      }
      for(let j=others.length-1;j>=0;j--)if(t>=others[j].end)others.splice(j,1);
      const unable=data.doll?!!g.alt:t>=g.off&&t<g.off+fr(10);
      if(unable)others.length=0;
      g.blocked=(hold?target:0)+others.reduce((a,o)=>a+o.size,0);
      if(g.death!=null||unable)release(t);
      if(g.death==null&&!unable&&t>=g.start&&(t-drop)%3===0)scan(t,awake?path[walked]:null);
      if(storms[storm]?.hit===t){
        thunder.push(t);storm++;
        if(opts.bolt)hit(t,'假设命中一次阵雷',D.storm.value,'true');
        else note(t,'warning','阵雷 · 核对落点');
      }
      for(let j=bursts.get(t)||0;j>0;j--)hit(t,'尼卢火熄灭',D.fire.expiry,'arts');
      if(hold&&g.death==null&&!g.alt)punch(t);
      for(const o of others){
        if(g.death!=null)break;
        if(t===o.next){
          hit(t,o.e.name,o.e.power,o.kind,true,o.e.sarkaz);
          o.next+=Math.max(1,fr(o.e.interval));
        }
      }
      if(g.death!=null)release(t);
    }
    if(awake){
      if(hold)total++;
      else walked++;
      if(walked>=path.length){
        leak=t+1;end=leak;
        note(leak,'leak','奎隆到达蓝门');break;
      }
    }
  }
  if(leak==null&&path[walked]?.hidden)concealed.push(3);
  release(end);
  const left=Math.max(0,z.need.need-total);
  const bill=ledger(model,data,drop,g.death??k.ko,opts);
  const ok=leak==null&&!concealed.length&&bill.ok;
  return {seat,data,scenario,inputs:{...opts},drop,slots,first,holds,strikes,fallen,leak,log,thunder,g,peak,flashes,shielded,
    misses,total,left,bill,ok,concealed,end,walked,file};
}


// The simulated hit times feed back into the first board's fire healing
// timeline. Replay only until that causal prefix agrees. Do not endorse
// a trial if the two timelines have not settled.
function test(model,data,seat,opts={},scenario=scenarios[1],record=false){
  const {ctx,z,k}=model;
  const medic=z.files[0].medic;
  let file=model.initial;
  let prior=[];
  for(let j=0;j<5;j++){
    const r=run(model,data,seat,opts,scenario,file,record);
    const same=r.strikes.length===prior.length&&r.strikes.every((x,i)=>x===prior[i]);
    if(same)return {...r,settled:true,passes:j+1};
    if(j===4)return {...r,settled:false,ok:false,passes:j+1};
    prior=r.strikes;
    file=U.fireTest(ctx,k,0,medic,{...model.params,impacts:prior});
  }
}
function compare(a,b){
  return b.pass-a.pass||Number(b.mid.ok)-Number(a.mid.ok)||Number(b.mid.bill.ok)-Number(a.mid.bill.ok)||
    a.worst-b.worst||a.mid.left-b.mid.left||b.low-a.low||a.mid.data.fee-b.mid.data.fee||
    a.mid.drop-b.mid.drop||a.mid.seat.key-b.mid.seat.key;
}
function solve(model,options={}){
  const rows=[];
  for(const seat of model.seats)for(const u of model.z.left){
    const opts=typeof options==='function'?options(u,seat):options;
    if(u.op.high||opts.excluded?.includes(u.name))continue;
    const data=panel(u,model.ctx.crew,model.ctx.board,seat,opts);
    if(data.placed.block<(model.ctx.enemy.minBlock||1))continue;
    const variations=scenarios.map(p=>test(model,data,seat,opts,p));
    rows.push({seat,u,data,id:u.name+'/'+seat.name,variations,mid:variations[1],
      low:Math.min(...variations.map(r=>r.total)),high:Math.max(...variations.map(r=>r.total)),
      worst:Math.max(...variations.map(r=>r.left)),pass:variations.filter(r=>r.ok).length});
  }
  return rows.sort(compare);
}
function position(model,r,t){
  if(t>=r.end)return null;
  const active=U.advance(model.k,t);
  const stop=r.holds.reduce((n,q)=>n+Math.max(0,Math.min(q.end,t)-q.t),0);
  return model.path[active-stop]??null;
}

// Cross four reaction delays, three attack patterns and three states
// of the local lane. These are scenario counts, never probabilities.
function stress(model,row,opts={},lead=opts.lead??.8){
  const grid=[],clear=[0,2,5],late=[0,15,30,60];
  for(const seconds of clear){
    for(const dt of late){
      const variants=scenarios.map(p=>{
        const r=test(model,row.data,row.seat,{...opts,lead,clear:seconds,late:dt},p);
        return {ok:r.ok,held:r.total,left:r.left,missed:r.misses,bill:r.bill.failure,
          step:r.drop,reason:r.g.reason,hidden:r.concealed.length};
      });
      const pass=variants.filter(p=>p.ok).length;
      grid.push({clear:seconds,late:dt,variants,pass,min:Math.min(...variants.map(p=>p.held))});
    }
  }
  return {grid,clear,late,lead,pass:grid.reduce((n,c)=>n+c.pass,0),total:grid.length*scenarios.length,
    full:grid.filter(c=>c.pass===scenarios.length).length,
    low:Math.min(...grid.map(q=>q.min))};
}
function tune(model,row,opts={}){
  const base=stress(model,row,opts);
  const rows=[base],times=new Set([base.grid[0].variants[0].step]);
  for(const lead of [0,.3,.8,1.5,2,3,5,8,12]){
    const trial={...opts,at:undefined,lead};
    const step=test(model,row.data,row.seat,trial).drop;
    if(times.has(step))continue;
    times.add(step);
    rows.push(stress(model,row,trial,lead));
  }
  const best=rows.slice().sort((a,b)=>b.pass-a.pass||b.full-a.full||b.low-a.low||
    +(a!==base)- +(b!==base)||a.lead-b.lead)[0];
  return {base,best,rows};
}

const api={formAt,stress,tune,toClock,inRange,study,panel,createGuard,advanceGuard,armor,strike,ledger,scenarios,run,test,solve,position};
if(node)module.exports=api;
else root.LensSermonBlock=api;

})(globalThis);
