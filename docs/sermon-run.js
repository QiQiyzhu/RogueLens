(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const U=node?require('./sermon'):root.LensSermon;
const L=node?require('./lotus'):root.LensLotus;
const V=node?require('./crown-truth'):root.LensCrownTruth;
const C=node?require('./combat'):root.LensCombat;
const T=node?require('./transit'):root.LensTransit;
const P=node?require('./planner'):root.LensPlanner;
const S=node?require('./schedule'):root.LensSchedule;
const {fr,FPS,D}=node?require('./ferry'):root.LensFerry;
const EPS=1e-8;
const val=(n,min,max,def)=>Number.isFinite(n)?Math.max(min,Math.min(max,n)):def;
const sec=x=>x/FPS;
const location=m=>S.coord(m.pos)+P.ARROW[m.dir]+(m.core?' / '+S.coord(m.core.pos):'');
const canHit=s=>s.powerKit||s.idle.attack||s.active.attack&&s.canPress;
const signature=q=>q.spec.u.name+'@'+q.key+'/'+q.dir+'/'+(q.core?.key??'')+'/'+(q.hold||0)+'/'+(q.after??'');
const tag=list=>list.map(signature).join('|');

function path(ctx,z,stall=0){
  const {k}=z;
  const route=ctx.last.routes[0];
  const hold=fr(val(stall,0,120,0)),start=fr(route.waits[0].start)-fr(route.enter);
  const n=k.goal-k.debut+hold;
  const mark={r:route,at:k.debut,eta:k.goal,stop:k.goal,shift:k.transfer};
  const active=[],dwell=new Map();
  for(let i=0;i<n;i++){
    const t=k.debut+i-Math.max(0,Math.min(hold,i-start));
    const [x,y]=U.where(mark,t);
    const key=T.tileKey([Math.floor(x+.5+EPS),Math.floor(y+.5+EPS)]);
    active.push({x,y,key,taken:1});
    dwell.set(key,(dwell.get(key)||0)+1);
  }
  return {hold,start,n,active,dwell};
}
function prepare(ctx,z,opts={}){
  const road=path(ctx,z,opts.stall);
  const crew=z.final;
  const base=z.plan.cfg.wallet;
  const rate=val(opts.rate,0,3,base.rate);
  const max=base.cap,dp=val(opts.dp,0,max,Math.min(max,z.plan.dp+rate*sec(z.k.transfer-z.k.ko)));
  const prelude=opts.wait?0:z.k.debut-z.k.transfer;
  const spacing=sec(fr(val(opts.spacing,.5,4,.8)));
  const slots=Math.max(0,ctx.view.cap-Math.floor(val(opts.reserve,0,ctx.view.cap,0)));
  const estimated=new Map(crew.map(u=>{
    const seat=z.plan.sent.find(p=>p.u===u);
    const prior=opts.fresh?0:Math.min(2,seat.prior+1);
    return [u.name,Math.floor(u.v.dp*(1+prior*.5)+EPS)];
  }));
  // Fees shown on a post-transfer card supersede inferred redeployment
  // multipliers. Only accept integer prices, never an empty input as zero.
  const prices=new Map([...estimated].map(([name,guess])=>{
    const observed=opts.card?.[name];
    return [name,Number.isInteger(observed)&&observed>=0&&observed<=999?observed:guess];
  }));
  const lines=ctx.last.spaces.filter(p=>!opts.busy?.includes(p.key));
  const places=lines.filter(p=>opts.allowLane||!road.dwell.has(p.key));
  const healers=U.mains(ctx,z.plan,2,{missing:z.plan.sent.filter(p=>!crew.includes(p.u)).map(p=>p.u.name)});
  const specs=crew.map(u=>V.describe(L.describe(u))).filter(s=>canHit(s)||healers.includes(s.u));
  const safe=specs.filter(spec=>!opts.skip?.includes(spec.u.name));
  const events=[];
  const flame=D.phases[2];
  for(let t=fr(flame.flame);t<road.n;t+=fr(flame.flame)){
    const group=(t/fr(flame.flame)-1)%flame.groups.length;
    for(const pos of flame.groups[group])events.push({t,pos,key:T.tileKey(pos),at:S.coord(pos)});
  }
  return {ctx,z,opts,crew,base,max,dp,rate,prelude,spacing,slots,estimated,prices,places,lines,healers,specs:safe,
    events,road,side:escorts(ctx,road),steps:road.n-1};
}
function menu(set,spec,flank=false){
  const {ctx,road}=set;
  const u=spec.u;
  const all=[];
  const weights=new Map(road.dwell);
  if(flank)for(const v of set.side)for(const pt of v.positions)if(pt)
    weights.set(pt.key,(weights.get(pt.key)||0)+1);
  const seen=new Set(),marks=[...weights.keys()];
  const other=set.healers.includes(u);
  const medicine=other&&(!V.medic(u)||set.opts.treatOnly);
  const listed=medicine?{...spec,powerKit:false,kind:'treat',canPress:false}:spec;
  function append(m){
    const isCore=!!m.core;
    const idle=marks.reduce((n,k)=>n+(m.idle.has(k)?weights.get(k):0),0);
    const active=marks.reduce((n,k)=>n+(m.active.has(k)?weights.get(k):0),0);
    const care=set.events.reduce((n,p)=>n+Number(m.idle.has(p.key)),0);
    if(medicine?!care:!(spec.idle.attack&&idle||spec.canPress&&spec.active.attack&&active))return;
    const code=[m.key,m.core?.key,...marks.map(k=>+m.idle.has(k)+2*m.active.has(k))];
    if(other)code.push(...Array.from(m.idle).sort((a,b)=>a-b));
    const id=code.join('/');
    if(seen.has(id))return;
    seen.add(id);
    const p={...m,med:medicine,span:idle,boost:active,care,lane:road.dwell.has(m.key)||isCore&&road.dwell.has(m.core.key)};
    p.name=u.name;p.label=location(p);
    p.score=medicine?care*FPS:(spec.idle.attack ? .35*idle : 0)+active+care*10;
    all.push(p);
  }
  for(const place of set.places){
    if(!!u.op.high!==(place.type==='high'))continue;
    for(let dir=0;dir<4;dir++){
      const m=P.shape(ctx.last,listed,place,dir);
      if(!V.medic(u)||medicine){append(m);continue;}
      for(const core of set.places){
        if(core.type!=='ground'||!m.idle.has(core.key))continue;
        const active=P.keys(ctx.board,u.active,core.pos,0);
        append({...m,core,active});
      }
    }
  }
  return all.sort((a,b)=>b.score-a.score||a.key-b.key||a.dir-b.dir);
}
function wallet(set){
  return C.budget(set.ctx.view,set.crew,{dp:set.dp,rate:set.rate});
}
function pay(set,bank,m){
  const u=m.spec.u,price=set.prices.get(u.name);
  const clock=sec(set.prelude);
  const after=m.after==null?0:m.after+clock;
  const cost=C.pay(bank,{u:{v:{dp:price}}},after,set.spacing);
  if(!cost||fr(cost.at)-set.prelude>(set.bookUntil??set.steps))return null;
  const at=cost.at-clock;
  const start=Math.max(0,at+Math.max(.33,u.freeze||0)),kit=m.spec;
  const cast=kit.canPress&&kit.ready!=null?Math.max(start,at+kit.ready):null;
  const gate=val(m.hold,0,155,0);
  const move={...m,at,price,bank:cost.dp,start,cast,notBefore:gate,
    chargeAt:cast,press:gate?[gate]:undefined};
  if(!m.core)return {move,wallet:cost};
  const token=C.pay(cost,{u:{v:{dp:V.cost}}},m.coreAfter==null?0:m.coreAfter+clock,set.spacing);
  if(!token||fr(token.at)-set.prelude>(set.bookUntil??set.steps))return null;
  return {move,wallet:token,core:{at:token.at-clock,bank:token.dp,price:V.cost}};
}
function conflict(list,m){
  return list.some(q=>q.spec.u===m.spec.u||V.conflict(q,m)||q.core&&q.core.key===m.core?.key);
}
function book(set,order,income=[]){
  const moves=[],dropped=[];
  let bank=wallet(set),core=null,cost=0;
  bank.credits=income.slice();
  for(const m of order){
    if(!set.specs.some(p=>p.u===m.spec.u)||moves.length>=set.slots||conflict(moves,m)){dropped.push(m);continue;}
    const p=pay(set,bank,m);
    if(!p){dropped.push(m);continue;}
    moves.push(p.move);bank=p.wallet;cost+=p.move.price;
    if(p.core){core=p.core;cost+=core.price;}
  }
  return {moves,wallet:bank,core,cost,dropped};
}


// A forecast has an impact frame relative to the reappearance of Quilon,
// and up to three distinct target cells. An empty list samples occupancy
// without assuming that a random roll is known. Keep the damage clock
// independent of deployed operators, attack buffs and ore conditions.
function covers(a,b){
  return Math.abs((a%64)-(b%64))+Math.abs((a>>6)-(b>>6))<=1;
}
function thunder(list,trace=false,onHit=null){
  const hits=new Map(),records=[];
  const weather={u:{name:'阵雷'},kills:0,damage:0};
  const {cnt,value}=D.storm;
  for(const row of list){
    const {t,cells}=row;
    if(!Number.isInteger(t)||t< -fr(3)||t>fr(150)||hits.has(t)||
        !Array.isArray(cells)||cells.length>cnt||new Set(cells).size!==cells.length||
        cells.some(k=>!Number.isInteger(k)||k<0||k>=8*64||k%64>=25))
      throw new RangeError('Invalid lightning event');
    hits.set(t,{t,cells,merge:!!row.merge});
  }
  function tick(t,all,direct,foes,strike){
    const row=hits.get(t);
    if(!row)return;
    const snapshot=[],affected=[];
    function collect(id,name,key,hp,type,p){
      if(key==null)return;
      const n=row.cells.reduce((r,k)=>r+Number(covers(key,k)),0);
      const v={id,name,key,hp,type,n};
      if(trace)snapshot.push(v);
      if(n)affected.push({v,p,count:row.merge?1:n});
    }
    // Capture everyone on the same frame. A forced return or a blade
    // spawned by the impact cannot make a second tile check this frame.
    for(const p of all)if(present(p)&&!p.isFire&&!p.isDevice&&!p.isolated)
      collect('p'+p.u.name,p.u.name,cellOf(p),p.hp,'ally',p);
    const summons=direct?.summons();
    if(summons?.token){
      const p=summons.token;
      collect('core','重构体',p.onTile,p.hp,'token',p);
    }
    for(const p of summons?.crowns||[])if(p.up)
      collect('o'+p.key,'黄金盟誓',p.key,p.hp,'token',p);
    for(const f of foes)if(f.pos&&f.life>EPS&&f.arrival==null&&!f.isolated)
      collect('e'+f.index,f.index?f.r.enemy.name:'奎隆',f.pos.key,f.life,f.index?'enemy':'boss',f);
    for(const {v,p,count} of affected){
      v.raw=value*count;
      if(v.type==='boss'||v.type==='enemy'){
        // A hit counter loses one unit per distinct damaging event.
        // Bypass operator scaling and still trigger the ordinary death path.
        for(let i=0;i<count&&p.life>EPS;i++)strike(weather,p,value,t);
        v.after=p.life;v.down=p.life<=EPS;
      }else{
        const form=p.kind==='melt'&&p.using;
        if(onHit&&v.type==='ally'){
          onHit(p,t,direct,v.raw,'阵雷');
        }else{
          p.hp-=v.raw;p.lost+=v.raw;
          if(v.type==='token')direct.hitSummon(p,t,'阵雷');
          else if(p.special)direct.hitThreshold(p,t,'阵雷');
          else if(p.hp<=EPS){
            p.up=false;p.dead=true;p.end=sec(t);p.fallsTo='阵雷';
            if(p.using&&p.casts.length)p.casts.at(-1).interrupted=true;
          }
        }
        v.returned=!!form&&!p.using&&!p.dead;
        v.after=Math.max(0,p.hp);v.down=p.hp<=EPS||!p.up;
      }
      v.lost=v.hp-v.after;
    }
    direct?.stop(t);
    if(trace)records.push({...row,snapshot});
  }
  return {records,tick};
}


// First pair of side lanes. Use their configured centre lines and stop
// their own path clocks while blocked. Aiming wind-up is a scenario
// parameter, not an extracted animation timestamp.
const units=(node?require('./lotus-data'):root.RLLotusData).direct;
const cellOf=p=>p.onTile??p.m?.key??p.key;
const spotOf=p=>p.anchor||p.m?.pos||T.cell(p.key);
const closeTo=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<=1);
const present=p=>p?.up&&!p.dead&&!p.withdrew;
function escorts(ctx,road,round=1){
  const trigger=ctx.branches[2][round-1],scene=ctx.sets[trigger];
  const shift=fr(D.phases[2].interval)*round;
  return scene.routes.flatMap(r=>{
    const id=r.event.unit.id;
    const seat=id==='2090_skzjbc';
    if(!seat&&![D.escort.envy,D.escort.anger,D.escort.blade].includes(id))return [];
    const at=fr(r.spawn)+shift,eta=fr(r.eta)+shift;
    const mark={r,at,shift,stop:eta,eta};
    const positions=[];
    for(let t=at;t<eta;t++){
      const pt=U.where(mark,t);
      if(!pt){positions.push(null);continue;}
      const [x,y]=pt;
      const key=T.tileKey(pt.map(v=>Math.floor(v+.5+EPS)));
      positions.push({x,y,key,taken:1});
    }
    return [{id,seat,round,trigger,shift,r:{...r,eta:sec(eta)},at,eta,positions,mage:id===D.escort.envy,blade:id===D.escort.blade}];
  });
}

// A defeated blade carrier drops at least one unattackable-until-born
// hit counter. Spawn offsets and delays follow the published bounds.
// Without a seed, place them all at the centre and use the middle delay.
function spearRoute(set,f,t,index,opts){
  const k=D.escort.shard;
  const {m}=set.ctx.view;
  const speed=Math.max(.1,k.speed*(1+m.faster/100)*(1-m.slow/100))*set.ctx.board.move;
  // Keep shard jitter independent of damage proc draws and search order.
  let z=(Math.imul(f.index+1,155921)+Math.imul(index+1,5381)+(opts.seed??0))>>>0;
  const rand=()=>{
    z=(Math.imul(z,1664525)+1013904223)>>>0;
    return opts.seed==null ? .5:z/4294967296;
  };
  const at=t+1+Math.floor(rand()*fr(.7));
  const start=[f.pos.x+rand()-.5,f.pos.y+rand()-.5];
  const segments=[];
  let a=start,spent=0;
  const parent=sec(f.step)+f.r.spawn;
  const wait=f.r.waits.find(q=>q.start<=parent&&parent<q.end);
  const hold=opts.inheritWait&&wait?wait.end-parent:0;
  for(const line of f.r.segments){
    if(line.end<=parent+EPS)continue;
    const b=line.b,d=Math.hypot(a[0]-b[0],a[1]-b[1]);
    if(d<EPS)continue;
    const seconds=d/speed;
    segments.push({a,b,start:spent+hold,end:spent+hold+seconds});
    a=b;spent+=seconds;
  }
  const eta=at+Math.max(1,fr(spent+hold));
  const r={start,segments,waits:hold?[{pos:start,start:0,end:hold}]:[],enter:0,eta:sec(eta),
    enemy:{name:k.name,rank:'普通',health:k.hp,lifeCost:k.cost,power:0,interval:1,move:speed,
      armor:0,armorStart:0,resistance:0,mitigation:1}};
  return {r,at,eta,counter:true,parent:f.index,route:{at,eta,shift:at,stop:eta,r}};
}
function spearAt(v,age){
  const pos=U.where(v.route,v.at+age);
  if(!pos)return null;
  return {x:pos[0],y:pos[1],key:T.tileKey(pos.map(v=>Math.floor(v+.5+EPS))),taken:1};
}

function threat(set,opts){
  const shocks=[],aux=[],events=[],log=!!opts.trace;
  const pending=[];
  let queen=null;
  const wind=fr(val(opts.wind,.1,3,1)),delay=fr(val(opts.delayWave,0,12,0));
  const enabled=opts.wave!==false;
  const active=f=>f.life>EPS&&f.arrival==null&&!!f.pos;
  const trace=(t,v)=>{if(log)events.push({t,...v});};
  const who=p=>p.u?.name||(p.isCore?'重构体':'黄金盟誓');
  const lane=f=>f.pos?S.coord(T.cell(f.pos.key)):'';
  const allied=p=>present(p)&&p.u;
  const bolts=opts.bolts?.length?thunder(opts.bolts,log):null;
  let create,strike;
  const release=fr(D.phases[2].interval);
  const track=!!opts.rear&&enabled;
  let launch=null;
  const riders=[],boarding=new Map();
  function add(v){
    const f=create(v,aux.length+1);
    f.spawn=v.at;f.step=-1;f.period=fr(v.r.enemy.interval);
    f.aim=0;f.block=null;f.blockAt=null;f.bindUntil=-1;f.disarm=-1;
    f.stopped=0;f.claim=0;f.hitsDealt=0;f.pauses=[];f.ledger=[];
    f.stock=v.blade?D.escort.blades:0;f.drift=0;f.slowFrames=0;f.snared=0;
    aux.push(f);
  }
  function attach(foe,settle){
    create=foe;strike=settle;
    if(enabled)for(const v of set.side)add(v);
  }
  function inRange(p,area){
    return aux.some(q=>active(q)&&(!q.path.seat||p.kind==='chimera')&&(q.block===p||area.has(q.pos.key)));
  }
  function unfinished(t){
    return t>=release&&aux.some(q=>q.life>EPS&&q.arrival==null);
  }
  function sort(p,list){
    return list.sort((a,b)=>+(b.block===p)- +(a.block===p)||
      a.r.eta+a.lag-b.r.eta-b.lag||a.index-b.index);
  }
  function targets(p,foe){
    const room=p.using?(p.kind==='melt'?p.kit.ability.block_cnt+p.u.v.block:
      p.kind==='oath'?p.kit.ability.max_target:1):1;
    const list=foe?.pos&&foe.life>EPS&&p.cover.has(foe.pos.key)?[foe]:[];
    for(const q of aux)if(active(q)&&(!q.path.seat||p.kind==='chimera')&&(q.block===p||p.cover.has(q.pos.key)||
        p.kind==='oath'&&p.using&&q.block&&closeTo(spotOf(p),spotOf(q.block))))list.push(q);
    return sort(p,list).slice(0,room);
  }
  function notify(t,p,type,n,f){
    if(p.kind==='agent'&&type==='phys'){
      if(!f.stolen&&p.kit.one.steal_atk){
        f.stolen=p.kit.one.steal_atk;
        p.steal=(p.steal||0)+f.stolen;
        if(f.index){
          f.bindUntil=t+fr(p.kit.one.duration*val(opts.bindScale,0,1,1));
          if(f.bindUntil>t)trace(t,{kind:'束缚',id:f.index,name:who(p),pos:lane(f),stop:f.bindUntil});
        }
      }
      if(p.using&&p.kit.ability.steal_atk_speed){
        const k=p.kit.ability;
        p.haste=Math.min(k.steal_atk_speed_max,(p.haste||0)+k.steal_atk_speed);
        f.hasteLost=Math.min(k.steal_atk_speed_max,(f.hasteLost||0)+k.steal_atk_speed);
      }
    }
    if(!f.index)return;
    if(p.kind==='oath'&&f.disarm<0)f.disarm=t+fr(p.kit.two.not_combat||0);
    if(log)f.ledger.push({t,by:who(p),n,type});
    if(f.life-n<=EPS){
      trace(t,{kind:'击倒',name:who(p),id:f.index,pos:lane(f)});
      if(f.path.blade){
        const count=Math.max(1,f.stock);
        trace(t,{kind:'断刃',name:who(p),id:f.index,pos:lane(f),count});
        for(let i=0;i<count;i++)add(spearRoute(set,f,t,i,opts));
      }
    }
  }
  function block(p){
    if(p.isCore)return 0;
    if(!p.u)return units.oath.block;
    if(p.kind==='melt')return p.using?p.u.v.block+p.kit.ability.block_cnt:0;
    if(p.u.op.high)return 0;
    return p.form.block;
  }
  function aim(f,team){
    const {x,y}=f.pos;
    if(f.block)return f.block;
    if(!f.path.mage)return null;
    let best=null,taunt=-Infinity;
    for(const p of team){
      if(!present(p)||p.isCore||p.kind==='agent'&&p.using&&!p.held)continue;
      const [a,b]=spotOf(p);
      if((a-x)**2+(b-y)**2>D.escort.envyRadius**2+EPS)continue;
      const aggro=p.kit?.two.taunt_level||0;
      if(!best||aggro>taunt||aggro===taunt&&p.at>best.at){best=p;taunt=aggro;}
    }
    return best;
  }
  function hit(t,shot,direct){
    const {f,p,key}=shot;
    if(!active(f)||!present(p)||cellOf(p)!==key||f.block&&t<f.disarm)return;
    if(!f.path.mage&&p!==f.block)return;
    const e=f.r.enemy,stat=p.u?.v||units.oath;
    const power=Math.max(0,e.power-(f.stolen||0))*(1+(f.stock?D.escort.boost:0));
    const guard=present(queen)&&closeTo(spotOf(queen),spotOf(p))?queen.kit.one.damage_resistance||0:0;
    const amount=f.path.mage?power*Math.max(.05,1-stat.res/100):
      Math.max(.05*power,power-(stat.def??stat.defense))*(1-guard);
    const damage=Math.ceil(amount-EPS);
    p.hp-=damage;p.lost+=damage;f.hitsDealt++;
    if(f.stock){f.stock--;if(!f.stock)f.aim=t;}
    if(p.special)direct.hitThreshold(p,t,e.name);
    else if(p.hp<=EPS){
      p.up=false;p.dead=true;p.end=sec(t);p.fallsTo=e.name;
      if(p.using)p.casts.at(-1).interrupted=true;
    }
    const rec={t,id:f.index,enemy:e.name,target:who(p),key,damage,killed:!present(p),hp:Math.max(0,p.hp)};
    shocks.push(rec);
    if(!present(p))direct?.stop(t);
  }
  function drift(f,agent){
    if(!agent||opts.slow===false||!f.pos||!agent.cover.has(f.pos.key))return false;
    const slow=-(agent.kit.two.move_speed||0);
    if(slow<=0)return false;
    const next=f.path.counter?spearAt(f.path,f.step+1):f.path.positions[f.step+1];
    if(!next||next.x===f.pos.x&&next.y===f.pos.y)return false;
    // Slow the walking segments only. Retain sub-frame fractions until
    // they add up to a full frame on the path's independent clock.
    f.drift+=slow;
    if(f.drift+EPS<1)return false;
    f.drift-=1;f.slowFrames++;
    return true;
  }
  // The second branch is released at +40 s, before this frame's damage
  // resolves. Its spawn animation is later. The seat can claim a real
  // operator at a moved position, never the medic's token or an oath.
  function summon(t,boss){
    if(!track||launch||t!==2*release||boss.life<=EPS)return;
    const v=escorts(set.ctx,set.road,2).find(v=>v.seat);
    if(!v)return;
    add(v);
    launch=aux.at(-1);
    launch.mark={...v,stop:v.eta};
    launch.stays=v.r.waits.map(w=>({a:w.start*FPS+v.shift-v.at,b:w.end*FPS+v.shift-v.at}));
    launch.motion=[];
    trace(t,{kind:'触发莲座',id:launch.index,name:v.r.enemy.name,pos:S.coord(v.r.start)});
  }
  function board(t,all,direct,foes){
    const f=launch;
    if(!f||!active(f)||riders.length>=D.boat.seats)return;
    for(const p of all){
      if(!allied(p)||boarding.has(p))continue;
      const [x,y]=spotOf(p);
      if((x-f.pos.x)**2+(y-f.pos.y)**2>.09+EPS)continue;
      const slot={name:who(p),key:cellOf(p),contact:t,when:Math.max(t+fr(.1),fr(p.protectUntil??sec(p.at)+.33))};
      boarding.set(p,slot);
      trace(t,{kind:'莲座接触',id:f.index,name:slot.name,pos:S.coord(T.cell(slot.key))});
    }
    for(const [p,slot] of boarding){
      if(riders.length>=D.boat.seats)break;
      if(t<slot.when&&present(p))continue;
      boarding.delete(p);
      riders.push({...slot,t,departed:!present(p)});
      f.loadedAt??=sec(t);
      if(present(p)){
        p.dead=true;p.up=false;p.end=sec(t);p.fallsTo='托生莲座装载';p.carrier=f.index;
        if(p.using&&p.casts.length)p.casts.at(-1).interrupted=true;
        if(p.u.name==='蕾缪安')for(const other of foes){other.wanted=false;other.stamp=-1;}
        direct?.stop(t);
      }
      trace(t,{kind:'装载',id:f.index,name:slot.name,pos:S.coord(T.cell(slot.key))});
    }
  }
  // Store the route clock in frames. Split a step at both ends of a
  // stationary interval: boarding or a shadow affects walking only.
  function moveSeat(f,t,agent){
    const prev=f.step,duration=f.path.eta-f.spawn;
    if(prev<0)f.step=0;
    else{
      const shadow=agent&&opts.slow!==false&&agent.cover.has(f.pos.key);
      const factor=shadow?1+(agent.kit.two.move_speed||0):1;
      const floor=.1*set.ctx.board.move/f.r.enemy.move;
      const speed=t<f.bindUntil?0:Math.min(1,Math.max(floor,factor*(f.loadedAt==null?1:.5)));
      let left=1;
      while(left>EPS&&f.step<duration-EPS){
        const wait=f.stays.find(v=>v.b>f.step+EPS);
        const still=wait&&f.step>=wait.a-EPS;
        const rate=still?1:speed;
        if(!rate){f.snared+=left;break;}
        const bound=still?wait.b:wait?.a??duration;
        const span=Math.min(left,(bound-f.step)/rate);
        f.step+=span*rate;left-=span;
      }
      if(f.step>=duration-EPS)f.step=duration;
    }
    f.stopped=t-f.spawn-f.step;
    f.slowFrames=Math.max(0,f.stopped-f.snared);
    if(log){
      const rate=prev<0?0:f.step-prev;
      if(!f.motion.length||Math.abs(f.motion.at(-1)[2]-rate)>EPS)f.motion.push([t,f.step,rate]);
    }
  }
  function seatSpot(f){
    const [x,y]=U.where(f.mark,f.spawn+f.step);
    return {x,y,key:T.tileKey([Math.floor(x+.5+EPS),Math.floor(y+.5+EPS)]),taken:1};
  }
  function advance(t,foes,all,direct){
    summon(t,foes[0]);
    if(!enabled||!aux.length||t<aux[0].spawn){
      bolts?.tick(t,all,direct,foes,strike);return;
    }
    foes.length=1;
    const friends=all.filter(allied);
    const agent=friends.find(p=>p.kind==='agent');
    if(agent){
      agent.steal=foes[0].life>EPS?foes[0].stolen||0:0;
      for(const q of aux)if(active(q))agent.steal+=q.stolen||0;
    }
    for(const q of aux){
      if(!agent)q.stolen=0;
      if(!agent?.using||t>=agent.off)q.hasteLost=0;
    }
    const summons=direct?.summons();
    queen=friends.find(p=>p.kind==='oath');
    if(summons)for(const q of summons.crowns)if(q.up)friends.push(q);
    for(const p of friends)p.held=0;
    // Occupied block slots belong to the previous frame's enemies.
    // Resolve those before lower-index newcomers try to take a slot.
    for(const f of aux)if(f.block){
      const p=f.block;
      if(!active(f)||!present(p)||cellOf(p)!==f.pos.key||p.held>=block(p))f.block=null;
      else p.held++;
    }
    for(const f of aux){
      if(t<f.spawn||f.life<=EPS||f.arrival!=null)continue;
      if(f.path.seat)moveSeat(f,t,agent);
      else if(f.block||t<f.bindUntil||drift(f,agent)){
        if(!f.block&&t<f.bindUntil)f.snared++;
        f.stopped++;
        if(log){
          if(f.pauses.at(-1)?.[1]===t)f.pauses.at(-1)[1]++;
          else f.pauses.push([t,t+1]);
        }
      }else f.step++;
      if(f.step>=f.path.eta-f.spawn){
        f.arrival=sec(t);f.pos=null;
        trace(t,{kind:'进入终点',id:f.index,name:f.r.enemy.name,pos:'G21'});
        continue;
      }
      f.pos=f.path.seat?seatSpot(f):f.path.counter?spearAt(f.path,f.step):f.path.positions[f.step];
      if(!f.pos)continue;
      f.lastPos=f.pos;f.lag=sec(f.stopped);
      if(!f.block&&!f.path.counter&&!f.path.seat){
        const p=friends.find(a=>cellOf(a)===f.pos.key&&a.held<block(a));
        if(p){p.held++;f.block=p;f.blockAt=t;trace(t,{kind:'阻挡',id:f.index,name:who(p),pos:lane(f)});}
      }
      foes.push(f);
    }
    if(launch)board(t,all,direct,foes);
    bolts?.tick(t,all,direct,foes,strike);
    for(let i=pending.length-1;i>=0;i--){
      if(pending[i].t<=t)hit(t,pending.splice(i,1)[0],direct);
    }
    for(const f of aux){
      if(f.path.seat||f.path.counter||!active(f)||t<f.aim||t<f.spawn+delay||f.block&&t<f.disarm)continue;
      const p=aim(f,friends);
      if(!p)continue;
      pending.push({t:t+wind,p,f,key:cellOf(p)});
      const aspd=f.r.enemy.attackSpeed??(f.r.event?.unit.aspd||100)+set.ctx.view.m.faster;
      const period=f.hasteLost?fr(f.r.enemy.interval*aspd/Math.max(20,aspd-f.hasteLost)):f.period;
      f.aim=t+period;f.claim++;
    }
  }
  function report(){
    const ride=launch?{id:launch.index,trigger:2*release,spawn:launch.spawn,eta:launch.path.eta,
      motion:launch.motion,loaded:launch.loadedAt,riders,branch:launch.path.trigger,at:launch.step}:null;
    return {ride,shocks,events,bolts:bolts?.records||[],units:aux.map(f=>({seat:!!f.path.seat,id:f.index,name:f.r.enemy.name,start:S.coord(f.r.start.map(Math.round)),
      lifeCost:f.r.enemy.lifeCost,eta:f.path.eta,stock:f.stock,ledger:f.ledger,
      parent:f.path.parent,route:f.path.route,
      at:f.spawn,first:f.firstHit,death:f.death,arrival:f.arrival,remaining:f.life,initial:f.initial,
      blockAt:f.blockAt,shots:f.claim,landed:f.hitsDealt,lag:f.stopped,pauses:f.pauses,
      snared:f.snared,slow:f.slowFrames}))};
  }
  return {attach,advance,targets,sort,notify,report,inRange,pending:unfinished,
    prelude:bolts?(t,all,direct)=>bolts.tick(t,all,direct,[],null):null};
}


// Deployment times are fixed in this pass. Reserve a gap on either
// side of each placement and serialize simultaneous manual requests.
// A failed request waits for the next legal frame, not a free cast.
function timeline(deploy,opts={}){
  const gap=fr(val(opts.tap,0,1.5,.3)),delay=fr(val(opts.delay,0,3,0));
  const fixed=deploy.moves.map(m=>fr(m.at));
  if(deploy.core)fixed.push(fr(deploy.core.at));
  const events=[];
  let last=-Infinity;
  function press(p,t){
    if(!p.m.spec.manual)return true;
    p.requestAt??=t;
    if(opts.tapFrom){
      const times=opts.tapFrom[p.u.name];
      const index=events.reduce((n,e)=>n+Number(e.name===p.u.name),0);
      if(times&&t<(times[index]??times.at(-1)))return false;
    }
    if(t-p.requestAt<delay||t-last<gap||fixed.some(k=>Math.abs(t-k)<gap))return false;
    events.push({name:p.u.name,t,wanted:p.requestAt,key:p.m.key});
    p.requestAt=null;
    last=t;
    return true;
  }
  return {gap,delay,fixed,events,press};
}


// Fire patients are separate from friendly deployment slots. They
// participate in the same healing chain as the active party and Core.
// A heal and enemy impact on one frame resolve before ordinary shots.
function wards(set,slots,over={}){
  const def=D.fire,opts={...set.opts,...over};
  const extra=[],times=[],harm=[];
  const fraction=val(opts.uptime,0,1,1);
  const post=fr(val(opts.every,0,30,0));
  const patients=set.events.map((v,id)=>({...v,id,hp:1,heals:0,healed:0,hits:0,up:false,anchor:v.pos,
    onTile:v.key,isFire:true,fraction,u:{op:{branch:'trap'},v:{hp:def.hp}},reached:false,
    born:v.t,at:v.t,saved:false,splash:false,until:v.t+fr(def.time),stop:opts.sweepUntil!=null?opts.sweepUntil+1:set.road.n}));
  const support=slots.moves.filter(v=>v.med).map(m=>{
    const medic={...U.healing(m.spec.u,{uptime:fraction,chain:opts.chain}),shape:m.idle};
    return {m,medic,ready:fr(m.start)};
  });
  const every=opts.flurry?fr(D.lastFlurry.cooldown):0;
  let ptr=0,peak=0,clear=0,expire=0,previous=-1,weighted=0;
  function area(source,power,t,kind,all,direct,count){
    const within=pos=>U.touches(source,pos);
    const amount=res=>count*Math.ceil(power*Math.max(.05,1-res/100)-EPS);
    for(const fire of extra)if(within(fire.pos)){
      fire.hits+=count;
      fire.hp=Math.max(1,fire.hp-amount(def.res));
    }
    for(const p of all)if(p.up&&within(p.anchor||p.m.pos)){
      const damage=amount(p.u.v.res);
      p.hp-=damage;p.lost+=damage;
      harm.push({t,source:source.id,kind,damage,name:p.u.name});
      if(p.special)direct.hitThreshold(p,t,kind);
      else if(p.hp<=EPS){
        p.up=false;p.dead=true;p.end=sec(t);p.fallsTo=kind;
        if(p.using)p.casts.at(-1).interrupted=true;
      }
    }
    direct?.shock(t,power*count,within,kind);
  }
  function finish(t){
    for(let j=extra.length-1;j>=0;j--){
      const p=extra[j];
      if(p.hp<def.hp-EPS)continue;
      p.up=false;p.hp=def.hp;p.saved=true;p.stop=t;clear++;
      extra.splice(j,1);
    }
  }
  function tick(t,all,direct,foe){
    if(foe.pos)foe.pos.taken=1;
    while(foe.pos&&ptr<patients.length&&patients[ptr].born<=t){
      const v=patients[ptr++];v.up=true;extra.push(v);
    }
    if(!extra.length)return;
    const end=[];
    for(let i=extra.length-1;i>=0;i--)if(extra[i].until===t){
      const v=extra.splice(i,1)[0];
      v.up=false;v.splash=true;v.stop=t;expire++;end.push(v);
    }
    for(const v of end)area(v,def.expiry,t,'尼卢火到期',all,direct,1);
    const barrage=every&&t>=fr(D.lastFlurry.first)&&(t-fr(D.lastFlurry.first))%every===0;
    if(foe.pos&&(barrage||post&&t&&t%post===0)){
      const count=barrage?5:2;
      for(const v of extra)if(t-v.born>=fr(def.shield))area(v,set.ctx.enemy.power,t,'怒目',all,direct,count);
      direct?.stop(t);
    }
    for(const a of support){
      if(t<a.ready||!a.medic.amount)continue;
      const p=all.find(p=>p.m===a.m);
      if(!p?.up)continue;
      for(const q of extra)q.reached=p.m.idle.has(q.key);
      const targets=U.healTargets(a.medic,extra);
      if(targets.length){
        for(const [q,gain] of targets){
          q.heals++;
          const n=Math.min(def.hp-q.hp,gain);
          q.hp+=n;q.healed+=n;
        }
        finish(t);a.ready=t+a.medic.period;
      }
    }
    if(foe.pos)foe.pos.taken=def.resistance**extra.length;
  }
  function update(t,foe){
    if(extra.length)finish(t);
    const n=extra.length;
    if(foe.pos){foe.pos.taken=def.resistance**n;weighted+=foe.pos.taken;}
    peak=Math.max(peak,n);
    if(n!==previous){times.push({t,n});previous=n;}
  }
  return {tick,update,extra,report:()=>({patients,times,harm,peak,weighted,clear,expire})};
}

function battle(set,deploy,over={}){
  const {ctx,prelude,steps,road}=set;
  const {moves}=deploy;
  const calls=timeline(deploy,{...set.opts,...over});
  const ground=ctx.last.spaces.filter(q=>q.type==='ground');
  const rules=moves.some(p=>p.spec.powerKit)?V:null;
  const sweepUntil=over.sweep?Math.max(steps,fr(val(over.limit,45,150,95))):null;
  const scene=wards(set,{moves},{...over,sweepUntil});
  const wave=threat(set,{...set.opts,...over});
  const income=[],hits=[],ledger={};
  const trace=!!over.trace;
  let withhold=Math.floor(val(over.withhold??set.opts.withhold,0,99,0));
  const bankLag=fr(val(over.bankLag??set.opts.bankLag,0,5,0));
  function earn(t,p,amount){
    // Credit only on the following frame. Never fund an operator
    // from an attack that the deployed agent has not yet made.
    const reserve=Math.min(withhold,amount);
    withhold-=reserve;
    if(amount>reserve)income.push({name:p.u.name,at:sec(t+prelude+1+bankLag),amount:amount-reserve,hit:t});
  }
  function log(t,p,type,amount,f){
    wave.notify(t,p,type,amount,f);
    if(f.index){
      if(f.path.counter)p.counterHits=(p.counterHits||0)+1;
      p.sideDamage=(p.sideDamage||0)+amount;
      return;
    }
    p.focusDamage=(p.focusDamage||0)+amount;
    const n=p.u.name;
    const record=ledger[n]??={phys:0,arts:0,true:0,element:0,hits:0};
    record[type]+=amount;record.hits++;
    if(trace)hits.push({t,n,type,amount});
  }
  const shot=L.focus(moves,ctx.enemy,road.active,[],{
    board:ctx.board,zone:ctx.last.zone,mod:ctx.view.m,tactics:true,deploy,changes:[],support:[],ground,rules,
    prelude,cold:true,record:trace,steps,sweepUntil,output:over.output??1,seed:over.seed,
    frameTime:over.roundUp||set.opts.roundUp?x=>Math.ceil(x-EPS):null,
    command:calls.press,castDelay:0,second:false,once:true,wards:scene,wave,earn,log
  });
  const lights=scene.report();
  if(shot.fall!=null)lights.patients=lights.patients.filter(p=>p.born<=fr(shot.fall));
  return {...shot,deploy,income,hits,ledger,commands:calls.events,lights,threat:wave.report(),trace};
}
function sameTiming(a,b){
  return a.moves.length===b.moves.length&&a.moves.every((q,i)=>
    q.spec.u===b.moves[i].spec.u&&Math.abs(q.at-b.moves[i].at)<EPS)&&a.core?.at===b.core?.at;
}
function validPayments(set,deploy,income){
  const bills=deploy.moves.map(m=>({at:m.at,price:m.price}));
  if(deploy.core)bills.push(deploy.core);
  bills.sort((a,b)=>a.at-b.at);
  let i=0,at=0,bank=set.dp,avail=0;
  function roll(t){
    bank=Math.min(set.max,bank+set.rate*(t-at));at=t;
  }
  for(const b of bills){
    const t=b.at+sec(set.prelude);
    if(t+EPS<avail)return false;
    while(i<income.length&&income[i].at<=t+EPS){
      roll(income[i].at);
      bank=Math.min(set.max,bank+income[i++].amount);
    }
    roll(t);
    bank-=b.price;
    if(bank< -EPS)return false;
    avail=t+set.spacing;
  }
  return true;
}

// A skill and a paid deployment may compete for the same input frame.
// Greedily advancing every placement can oscillate between two schedules.
// Re-price a complete, already simulated schedule at its original frames.
// No receipt generated on a different timeline can pay for this one.
function lockPayments(set,deploy,income){
  if(deploy.dropped.length||!validPayments(set,deploy,income))return null;
  const bills=deploy.moves.concat(deploy.core?[deploy.core]:[]).sort((a,b)=>a.at-b.at);
  let walletNow=wallet(set);
  walletNow.credits=income.slice();
  const paid=new Map();
  for(const b of bills){
    const t=b.at+sec(set.prelude);
    const cost=C.pay(walletNow,{u:{v:{dp:b.price}}},t,set.spacing);
    if(!cost||Math.abs(cost.at-t)>EPS)return null;
    paid.set(b,cost.dp);
    walletNow=cost;
  }
  const settle=m=>({...m,bank:paid.get(m)});
  return {...deploy,moves:deploy.moves.map(settle),wallet:walletNow,
    core:deploy.core?settle(deploy.core):null};
}
function run(set,order,over={}){
  let deploy=book(set,order),first=null,fixed=null;
  const use=(over.credit??set.opts.credit)!==false;
  for(let i=0;i<5;i++){
    const shot=battle(set,deploy,over);
    first??=shot;
    if(!use||!shot.income.length&&i===0)return {...shot,loops:i+1};
    const next=book(set,order,shot.income);
    if(sameTiming(deploy,next)&&validPayments(set,deploy,shot.income))
      return {...shot,deploy:next,loops:i+1};
    if(i>0&&!fixed&&!set.opts.fastDraft&&shot.income.length){
      const locked=lockPayments(set,deploy,shot.income);
      if(locked)fixed={...shot,deploy:locked,settled:true};
    }
    deploy=next;
  }
  if(fixed)return {...fixed,loops:5};
  // A circular dependency without a paid replay has to use natural income.
  return {...first,conservative:true,loops:5};
}


// The order, cost and exact support chain are evaluated jointly. The
// shortlist is built with the same engine, one operator at a time.
// Keep the geometric worksheet as a fixed feasible comparator.
function compare(a,b){
  return a.remaining-b.remaining||(a.fall??Infinity)-(b.fall??Infinity)||
    a.cost-b.cost||a.order.length-b.order.length;
}
function geometric(set,pools){
  const worksheet=U.deploy(set.ctx,set.z,set.opts.sheet);
  const pick=[];
  const med=worksheet.medic;
  for(const p of [med,...worksheet.match.rows].filter(Boolean)){
    const list=pools.find(a=>a[0]?.spec.u===p.u);
    if(!list)continue;
    const m=list.find(q=>q.key===p.key&&q.dir===p.dir&&!conflict(pick,q))||
      list.find(q=>q.key===p.key&&!conflict(pick,q))||list.find(q=>!conflict(pick,q));
    if(m)pick.push(m);
  }
  return pick.slice(0,set.slots);
}
function brief(set,order,over={}){
  const shot=run(set,order,over);
  return {order,damage:shot.damage,remaining:shot.remaining,fall:shot.fall,cost:shot.deploy.cost,
    income:shot.income.reduce((n,q)=>n+q.amount,0),fired:shot.party.length,
    medical:shot.lights.weighted,late:shot.deploy.dropped.length};
}
function alternate(list,n){
  const high=new Set(),low=new Set(),pick=[];
  for(const m of list){
    if(high.has(m.key)&&(!m.core||low.has(m.core.key)))continue;
    high.add(m.key);if(m.core)low.add(m.core.key);
    pick.push(m);
    if(pick.length===n)return pick;
  }
  return pick.concat(list.filter(q=>!pick.includes(q))).slice(0,n);
}
function select(rows,n){
  const groups=new Set(),pool=[];
  for(const trial of rows){
    const key=trial.order.map(q=>q.name).sort().join(' ');
    if(groups.has(key))continue;
    groups.add(key);pool.push(trial);
    if(pool.length>=Math.ceil(n*.6))break;
  }
  return pool.concat(rows.filter(q=>!pool.includes(q))).slice(0,n);
}
function revised(order,i,m){
  const a=order.slice();a[i]=m;
  return a;
}
function solve(set,settings={},progress=()=>{}){
  const size=val(settings.width,1,20,5),tiles=val(settings.tiles,1,8,4);
  const passes=val(settings.passes,0,5,2);
  const pools=set.specs.map(spec=>menu(set,spec)).filter(a=>a.length);
  const cache=new Map();
  let best=null;
  function check(order){
    const id=tag(order);
    if(cache.has(id))return cache.get(id);
    const r=brief(set,order);
    cache.set(id,r);
    if(!best||compare(r,best)<0)best=r;
    return r;
  }
  const basic=check(geometric(set,pools));
  const start=check([]);
  if(!set.slots||!pools.length)return {basic,best,visits:cache.size,changes:[]};
  const mass=Math.max(set.ctx.enemy.health,100000)/1709322;
  const changes=[];
  function report(stage){
    const item={stage,damage:best.damage,visits:cache.size};
    changes.push(item);progress(item);
  }
  const singles=pools.map(pool=>{
    const weights=new Map();
    for(const m of pool){
      const r=check([m]);
      const value=r.damage+(set.opts.credit===false?0:950*r.income)+
        r.medical*mass*30;
      weights.set(m,value);
    }
    return pool.slice().sort((a,b)=>weights.get(b)-weights.get(a)||b.score-a.score);
  });
  report('单人射程');
  let beam=[start];
  for(let depth=0;depth<Math.min(set.slots,pools.length);depth++){
    const rows=[];
    for(const b of beam)for(const list of singles){
      if(b.order.some(q=>q.name===list[0].name))continue;
      for(const q of alternate(list.filter(m=>!conflict(b.order,m)),depth?Math.max(1,tiles-1):tiles)){
        const r=check([...b.order,q]);
        if(r.late)continue;
        rows.push(r);
      }
    }
    if(!rows.length)break;
    const value=v=>v.damage+(depth+1===set.slots||set.opts.credit===false?0:v.income*1450)
      -v.cost*45+v.medical*mass*12;
    rows.sort((a,b)=>value(b)-value(a)||compare(a,b));
    beam=select(rows,size);
    report(`联排 ${depth+1} 人`);
    if(!best.remaining)break;
  }
  // Exact evaluations of local moves. No surrogate score is used
  // here, including when two people want the same firing position.
  for(let pass=0;pass<passes;pass++){
    const prev=best;
    const order=prev.order;
    for(let i=0;i<order.length;i++){
      const rest=order.filter((_,j)=>j!==i);
      check(rest);
      for(const pool of singles){
        if(rest.some(q=>q.name===pool[0].name))continue;
        const alternatives=pool.filter(m=>!conflict(rest,m));
        for(const q of alternatives.slice(0,pool[0].name===order[i].name?10:3))
          check(revised(order,i,q));
      }
      for(let j=0;j<=rest.length;j++){
        if(i===j)continue;
        const a=rest.slice();a.splice(j,0,order[i]);check(a);
      }
      for(let j=i+1;j<order.length;j++){
        const a=order.slice();
        [a[i],a[j]]=[a[j],a[i]];check(a);
      }
    }
    if(order.length<set.slots){
      for(const pool of singles)for(const m of pool.filter(v=>!conflict(order,v)).slice(0,2))
        for(let j=0;j<=order.length;j++)check([...order.slice(0,j),m,...order.slice(j)]);
    }
    // Consider distinct turn-on times and charging to the next burst.
    const cast=best.order;
    for(const [i,m] of cast.entries()){
      if(!m.spec.canPress)continue;
      for(const hold of [0,4,7,10,13,16,19,21,23,25,28,31,35,40]){
        if(fr(hold)>=set.steps)continue;
        check(revised(cast,i,{...m,hold}));
      }
    }
    report(`换位与开技 ${pass+1}`);
    if(prev===best)break;
  }
  if(best.late){
    const keep=run(set,best.order).deploy.moves.map(m=>m.spec.u);
    const clean=check(best.order.filter(q=>keep.includes(q.spec.u)));
    if(compare(clean,best)<=0)best=clean;
  }
  const nominal=best;
  let tested=0;
  if(settings.robust&&best.order.length){
    const samples=[...cache.values()].sort(compare);
    const pick=robust(set,samples,best,val(settings.robust,1,80,22));
    best=pick.line;tested=pick.trials;
    report('扰动复核');
  }
  return {basic,best,nominal,tested,changes,visits:cache.size};
}


// These are adverse timing and budget assumptions. They deliberately
// make no statement about how often a player encounters them.
function scenario(set,order,vars={}){
  const dp=Math.max(0,set.dp-(vars.loss||0));
  const prelude=vars.wait?0:set.prelude;
  const spacing=sec(fr(Math.max(.5,set.spacing+(vars.space||0))));
  const alt={...set,dp,prelude,spacing};
  return run(alt,order,vars);
}
function compactTrial(r){
  return {damage:r.damage,left:r.remaining,fall:r.fall,cost:r.deploy.cost,earned:r.income.length,
    deaths:r.party.filter(p=>p.dead).map(p=>p.u.name),dropped:r.deploy.dropped.map(m=>m.name),
    clear:r.lights.clear};
}
function compareRisk(a,b){
  return b.wins-a.wins||a.mean-b.mean||a.max-b.max||compare(a.line,b.line);
}
function risk(set,line){
  const vars=[{loss:9,wind:.7,seed:48331},{delay:.5,wind:1.25,seed:17623},{wait:true,seed:449331},
    {roundUp:true,tap:.4,seed:56107}];
  const rows=vars.map(v=>scenario(set,line.order,v));
  const rem=rows.map(r=>r.remaining);
  const count=rows.filter(r=>!r.remaining).length;
  // Nominal result must stay visible. Rank within the same nominal
  // success class and keep nominal kills if there is one.
  return {line,wins:count+(!line.remaining?vars.length+1:0),
    max:Math.max(...rem),mean:(line.remaining+rem.reduce((n,x)=>n+x,0))/(1+rem.length)};
}
function robust(set,samples,leader,size){
  const test=new Map();
  const different=new Set();
  function put(q){
    if(test.size>=size||q.late||!!q.remaining!==!!leader.remaining)return;
    const key=tag(q.order);
    if(!test.has(key))test.set(key,risk(set,q));
  }
  put(leader);
  for(const row of samples){
    const key=row.order.map(q=>q.name).join('/');
    if(different.has(key))continue;
    different.add(key);put(row);
    if(test.size>=Math.floor(size*.5))break;
  }
  for(const row of samples){
    put(row);
    if(test.size>=size)break;
  }
  const a=[...test.values()].sort(compareRisk);
  return {line:a[0]?.line||leader,trials:a.length};
}
// A disjoint set of fixed perturbations for paired evaluation. The
// search never sees their scores. Do not treat the count as a win rate.
function probes(){
  return Array.from({length:24},(_,i)=>{
    const bit=(n)=>Math.floor(i/n);
    return {loss:[0,5,12][i%3],delay:[.1,.6][bit(3)%2],space:[0,.2][bit(6)%2],
      wind:[.55,1.45][bit(12)],seed:998861+1237*i};
  });
}
function paired(set,left,right){
  const rows=probes().map((v,i)=>{
    const a=scenario(set,left,v),b=scenario(set,right,v);
    return {i,a:Math.round(a.remaining),b:Math.round(b.remaining),before:a.fall,after:b.fall};
  });
  function summary(k,flag){
    const values=rows.map(q=>q[k]).sort((a,b)=>a-b);
    return {clears:rows.filter(q=>q[flag]!=null).length,
      middle:(values[11]+values[12])/2,worst:values.at(-1),p90:values[21]};
  }
  return {count:rows.length,rows,before:summary('a','before'),after:summary('b','after'),
    gain:rows.filter(q=>q.before==null&&q.after!=null).length,loss:rows.filter(q=>q.before!=null&&q.after==null).length};
}
function variations(set,order){
  const probes=[['plan','当前设定',{}],['short','开局少 9 费',{loss:9}],['wait','现身后部署',{wait:true}],
    ['slow','手动开技晚 0.5 秒',{delay:.5}],['rate','命中伤害按 95%',{output:.95}],
    ['cadence','攻击间隔逐次向上取帧',{roundUp:true}],['credit','不提前花回费',{credit:false}],['wave',set.opts.wave===false?'加入首批增援':'去掉首批增援',{wave:set.opts.wave===false}],
    ['fury','每 5 秒额外两次怒目',{every:5}]];
  return probes.map(([id,title,opt])=>({id,title,...compactTrial(scenario(set,order,opt))}));
}


// Keep worker output small and structured-cloneable. Every shot is
// replayed from its selected, ordered deployment plan before display.
function show(set,line,raw){
  const w=raw||run(set,line.order,{trace:true});
  const rows=w.party.map(p=>{
    const m=w.deploy.moves.find(m=>m.spec.u.name===p.u.name);
    const {at,bank,price,name,label,pos,dir,key,idle,active}=m;
    const core=m.core?{...w.deploy.core,key:m.core.key,pos:m.core.pos}:null;
    const casts=p.casts.map(q=>{
      const start=fr(q.at),hits=w.hits.filter(hit=>hit.n===name&&hit.t>=start&&hit.t<fr(q.end??Infinity));
      return {start,stop:q.end!=null?fr(q.end):q.ammo&&q.last!=null?fr(q.last)+1:
        start+fr(m.spec.u.skill?.duration>0?m.spec.u.skill.duration:Infinity),
        hits:q.hits,ammo:q.ammo,first:hits[0]?.t,why:q.why};
    });
    return {at:fr(at),price,bank,name,label,pos,dir,key,idle:[...idle],active:[...active],
      core,casts,kind:m.spec.kind,hold:m.hold??0,level:p.u.c.level,skill:m.med?'清火普攻':p.u.skill?.name,
      supported:m.spec.canPress||m.med,end:p.end!=null?fr(p.end):null,
      dropped:p.dead,falls:p.fallsTo,first:w.hits.find(a=>a.n===name)?.t,
      damage:p.focusDamage||0,side:p.sideDamage||0,types:w.ledger[name]||{},
      earned:w.income.filter(c=>c.name===name).reduce((v,x)=>v+x.amount,0)};
  });
  const moves=rows.map((q,i)=>({t:q.at,i,name:q.name,label:q.label,cost:q.price,bank:q.bank,key:q.key}));
  for(const [i,p] of rows.entries())if(p.core)moves.push({t:fr(p.core.at),i,name:'重构体',
    label:S.coord(p.core.pos),cost:p.core.price,bank:p.core.bank,key:p.core.key});
  const commands=w.commands.map(e=>{
    const i=rows.findIndex(m=>m.name===e.name);
    return {...e,i,skill:rows[i].skill,manual:true};
  });
  const actions=moves.concat(commands).sort((a,b)=>a.t-b.t);
  const until=w.ended,fall=w.fall==null?null:fr(w.fall);
  const stopsAt=fall??until;
  const patients=w.lights.patients.filter(p=>p.born<=stopsAt).map(p=>({t:p.t,pos:p.pos,key:p.key,stop:p.stop,
    healed:p.healed,heals:p.heals,saved:p.saved,splash:p.splash}));
  const interval=fr(D.phases[2].interval);
  const released=stopsAt>=interval;
  const rest=w.threat.units.filter(q=>q.remaining>EPS&&q.at<=until);
  // A carrier is queued at +40 even when the spawn animation starts
  // later. Count the whole triggered group, including its pending units.
  const sequence=set.ctx.branches[2];
  let possible=0;
  for(let n=w.threat.ride?3:w.threat.units.length?2:1;n*interval<=stopsAt;n++)
    possible+=set.ctx.sets[sequence[(n-1)%sequence.length]].routes.length;
  const waiting=released?w.threat.units.filter(q=>q.at>until).length:0;
  return {rows,actions,life:w.life.map(v=>[v.t,v.remaining]),cost:w.deploy.cost,
    income:w.income.map(o=>({t:fr(o.at)-set.prelude,amount:o.amount,name:o.name})),
    left:w.remaining,damage:w.damage,fall,until,patients,released,waiting,
    times:w.lights.times,harm:w.lights.harm,clear:w.lights.clear,threat:w.threat,rest:rest.length,possible,
    ignored:w.deploy.dropped.map(m=>m.name),conservative:!!w.conservative,settled:!!w.settled};
}
function report(set,opts={},progress=()=>{}){
  const plan=solve(set,{robust:24,...opts},progress);
  const rows=[show(set,plan.best),show(set,plan.basic)];
  const labels=['联合排位','射程顺序'];
  if(plan.nominal&&tag(plan.nominal.order)!==tag(plan.best.order)){
    rows.push(show(set,plan.nominal));labels.push('原条件优先');
  }
  progress({stage:'24 组独立复测',damage:plan.best.damage,visits:plan.visits});
  const scenarios=variations(set,plan.best.order);
  const pairs=paired(set,plan.basic.order,plan.best.order);
  const outline=plan.best.order.map(q=>({name:q.name,key:q.key,dir:q.dir,core:q.core?.key,hold:q.hold||0}));
  return {rows,labels,pairs,scenarios,outline,visits:plan.visits,tested:plan.tested||0,
    initial:set.dp,seconds:sec(set.steps+1),prelude:set.prelude,slots:set.slots,rate:set.rate};
}

const api={path,prepare,menu,thunder,covers,escorts,spearRoute,spearAt,threat,timeline,location,signature,tag,wallet,pay,conflict,book,wards,battle,validPayments,lockPayments,run,geometric,brief,solve,scenario,paired,variations,probes,compactTrial,show,report};
if(node)module.exports=api;
else root.LensSermonRun=api;
})(globalThis);
