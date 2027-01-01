/* Placement search over cells, rotations, skill windows and a shared DP
 * account. It produces ranked hypotheses, not a claim of optimal play. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const M=common?require('./operators.js'):root.LensOps;
const C=common?require('./combat.js'):root.LensCombat;
const T=common?require('./transit.js'):root.LensTransit;
const DIR=['右','下','左','上'],ARROW=['→','↓','←','↑'];
const overlap=(l,r,a,b)=>Math.max(0,Math.min(r,b)-Math.max(l,a));
const clip=(n,min,max)=>Math.max(min,Math.min(max,n));
const grade=(a,b)=>b.score-a.score;
function keys(board,range,pos,dir){
  const list=new Set();
  for(const [dx,dy] of M.rotate(range,dir)){
    const x=pos[0]+dx,y=pos[1]+dy;
    if(board.grid[y]?.[x]&&board.grid[y][x]!=='#')list.add(T.tileKey([x,y]));
  }
  return list;
}
function shape(scene,spec,place,dir){
  const {pos,key,type}=place,board=scene.board;
  spec=C.placeSpec(spec,board,pos);
  const idle=keys(board,spec.idle.range,pos,dir);
  const active=spec.active.range===spec.idle.range?idle:keys(board,spec.active.range,pos,dir);
  return {spec,key,pos,type,dir,idle,active,spans:scene.zone?.intervals.get(key),danger:scene.danger?.get(key)};
}
function demands(scene,limit){
  const first=scene.first?.eta||30;
  const stop=scene.board.duel?.limit;
  const until=clip(limit??stop??Math.max(100,first+60),20,stop??600);
  const separate=T.twin(scene.board)&&!scene.clock.branch&&!scene.clock.waves[1]?.marked;
  const keep=scene.targets.filter(r=>r.enter<until&&(!separate||!r.event.conditional)).sort((a,b)=>a.eta-b.eta);
  const rows=keep.map((r,i)=>{
    const label=r.enemy.rank;
    const value=(label==='领袖'?2.7:label==='精英'?1.4:1)*(r.objective?1.8:1);
    const weight=value*(i<2?1.8:i<5?1.3:1)/(1+Math.max(0,r.eta-first)/55);
    return {...r,lit:T.light(r,until),twin:T.twin(scene.board)&&r.enemy.name==='特雷西斯，黑冠尊主'?scene.board:null,index:i,weight:weight*(r.eta>until ? .48:1),phys:scene.view.m.phys,arts:scene.view.m.arts,truth:scene.view.m.true};
  });
  return {rows,until,rides:scene.rides,total:rows.reduce((z,r)=>z+r.weight,0),last:Math.min(until,Math.max(0,...rows.map(r=>r.eta)))};
}
function pass(row,loc,until){
  const {spec,key,idle,active}=loc;
  const {enemy,air}=row;
  const body=!air&&!enemy.unblockable;
  const need=enemy.minBlock||1;
  const canIdle=spec.idle.attack&&(!air||spec.idle.air);
  const canActive=spec.canPress&&spec.active.attack&&(!air||spec.active.air);
  const canBlock=body&&spec.idle.block>=need;
  const canHold=body&&spec.canPress&&spec.active.block>=need;
  const windows=[];
  let at=-1,hitTime=0,boostTime=0;
  for(const seg of row.lit||row.visits){
    if(seg.start>=until)break;
    const onTile=key===seg.key;
    const one=canIdle&&idle.has(seg.key);
    const two=canActive&&active.has(seg.key);
    if(!one&&!two&&!(onTile&&(canBlock||canHold)))continue;
    const end=Math.min(until,seg.end);
    if(one)hitTime+=end-seg.start;
    if(two)boostTime+=end-seg.start;
    if(onTile&&at===-1&&(canBlock||canHold))at=seg.start;
    const far=!!enemy.rangeGuard&&Math.hypot(loc.pos[0]-seg.pos[0],loc.pos[1]-seg.pos[1])>2;
    const taken=(row.twin?T.sisters(row.twin,seg.pos).taken:1)*(seg.branded ? .5:1);
    const prev=windows.at(-1);
    if(prev&&prev.end===seg.start&&prev.one===one&&prev.two===two&&prev.far===far&&prev.taken===taken)prev.end=end;
    else windows.push({start:seg.start,end,one,two,far,taken});
  }
  if(!windows.length)return null;
  const loose=(hitTime+Math.max(0,boostTime-hitTime)*.75);
  const value=row.weight*(Math.min(1,loose/5)+(at<0?0:.5));
  return {row,windows,at,canBlock,canHold,value};
}
function alternatives(scene,spec,request){
  const slots=[],leaders=new Map(),seen=new Set();
  const care=spec.idle.heal||spec.active.heal;
  const ground=new Set(scene.spaces.filter(x=>x.type==='ground').map(x=>x.key));
  for(const place of scene.spaces){
    if((place.type==='high')!==spec.u.op.high)continue;
    for(let dir=0;dir<4;dir++){
      const loc=shape(scene,spec,place,dir);
      const sig=[loc.key,[...loc.idle].sort().join(','),[...loc.active].sort().join(',')].join('/');
      if(seen.has(sig))continue;
      seen.add(sig);
      const tracks=[];
      let score=0;
      for(const row of request.rows){
        const p=pass(row,loc,request.until);
        if(!p)continue;
        score+=p.value;tracks.push(p);
      }
      let heals=0;
      if(care)for(const cell of loc.active)if(ground.has(cell)&&cell!==loc.key)heals++;
      if(!tracks.length&&!care&&!spec.grant)continue;
      const aoe=T.aoeRisk(scene,loc);
      const risk=T.pickupWindow(loc.danger,0,request.until);
      const pick={...loc,tracks,score:(score+.2*heals)*(aoe.length ? .72:1)*(risk==null?1:.54),heals,aoe};
      slots.push(pick);
      const best=leaders.get(loc.key);
      if(!best||best.score<pick.score)leaders.set(loc.key,pick);
    }
  }
  slots.sort(grade);
  return {spec,slots,unique:[...leaders.values()].sort(grade)};
}
// Exact maximum of the moving-window overlap with a weighted union of
// exposure intervals. The objective is piecewise linear in the start time.
function bestWindow(terms,ready,length){
  if(!terms.length||length<=0||!Number.isFinite(length))return ready;
  let here=ready,amount=0,slope=0,peak=0,best=ready;
  const changes=[];
  function add(t,w){
    if(t<=ready)slope+=w;
    else changes.push([t,w]);
  }
  for(const [a,b,w] of terms){
    amount+=w*overlap(a,b,ready,ready+length);
    add(a-length,w);add(b-length,-w);add(a,-w);add(b,w);
  }
  peak=amount;
  changes.sort((a,b)=>a[0]-b[0]);
  for(const [at,delta] of changes){
    amount+=slope*(at-here);
    if(amount>peak+1e-7){peak=amount;best=at;}
    slope+=delta;here=at;
  }
  return C.tick(best);
}
function pressAt(loc,deploy,rem,until,manual){
  const {spec}=loc;
  if(!spec.canPress)return null;
  const ready=C.tick(deploy+spec.ready);
  if(!spec.manual||spec.grant||spec.mode==='stance'||!Number.isFinite(spec.length))return ready;
  if(ready>=until)return ready;
  if(Number.isFinite(manual))return Math.max(ready,C.tick(manual));
  const terms=[];
  for(const t of loc.tracks){
    const r=t.row,w=r.weight*(.15+rem[r.index])*(r.air&&!spec.idle.air?1.55:1);
    for(const v of t.windows)if(v.two)terms.push([v.start,v.end,w]);
    if(t.at>=0&&t.canHold)terms.push([t.at,t.at+2,w*.6]);
  }
  if(!terms.length)return ready;
  // For ammo, waiting without firing does not spend a round. Favour the
  // first plausible target rather than borrowing ammunition from the future.
  if(spec.mode==='ammo')return C.tick(Math.max(ready,Math.min(...terms.filter(x=>x[1]>ready).map(x=>x[0]),until)));
  return bestWindow(terms,ready,spec.length);
}
function survival(u,r,form,elapsed){
  const dmg=Math.max(1,Math.max(r.enemy.power*.05,r.enemy.power-form.def));
  const period=r.enemy.interval||2;
  const regen=(u.field?.regen||0)+(form.regen+(u.field?.regenPct||0))*u.v.hp;
  const rate=dmg/period-regen;
  const every=u.field?.everyHP;
  let health=u.start??u.v.hp;
  if(every)health=Math.min(u.v.hp,health+C.pulseHP(u,0,elapsed));
  if(health<dmg)return Math.min(1,period*.5);
  // The beam uses a mean damage rate. Do not spend a regeneration
  // pulse before the unit has survived until the corresponding tick.
  if(rate<=0)return 18;
  if(every){
    let now=0;
    const first=(Math.floor(elapsed/every+1e-8)+1)*every-elapsed;
    for(let due=first;due<18;due+=every){
      health-=rate*(due-now);
      if(health<=0)return Math.max(now,due+health/rate);
      health=Math.min(u.v.hp,health+u.field.hpTick*u.v.hp);
      now=due;
    }
    return Math.min(18,now+health/rate);
  }
  return Math.min(18,health/rate);
}
function mark(loc,wallet,prev,request,manual){
  const {spec,tracks}=loc,u=spec.placed||spec.u,at=wallet.at;
  const pickup=T.pickupWindow(loc.danger,at,request.until);
  const until=pickup==null?request.until:Math.min(request.until,pickup+.1);
  const start=at+Math.max(u.freeze||0,.33);
  const planned=pressAt(loc,at,prev.rem,until,manual);
  const bursts=loc.spans?T.burstTimes(loc.spans,at,until):null;
  const cast=C.delayed(u.skill,at,planned,bursts,until);
  // Keep the original credit calendar for local replays. Moving a
  // vanguard off a hazardous tile must restore its unadjusted income.
  const issued=spec.grant?wallet:null;
  if(spec.grant&&planned!=null&&cast!==planned){
    wallet={...wallet,credits:wallet.credits.flatMap(c=>c.name!==u.name?[c]:
      cast==null?[]:[{...c,at:C.tick(c.at+cast-planned)}]).sort((a,b)=>a.at-b.at)};
  }
  const on=cast??Infinity,off=cast==null?Infinity:on+spec.length;
  const form=C.power(spec,cast==null?0:cast-at),idle=spec.idle;
  const bonus=cast==null?0:C.castBonus(u,on,on);
  const opening=bonus?{...form,atk:form.atk+bonus}:null;
  const indexes=[],chunks=[],chokes=[];
  let score=0,pressure=0,first=Infinity,held=0;
  for(const t of tracks){
    const r=t.row,j=r.index;
    const remaining=Math.max(.08,prev.rem[j]);
    const armor=Math.max(1,r.enemy.health||1);
    const basic=C.harm(idle,r),heavy=C.harm(form,r);
    const delta=opening?C.harm(opening,r)-heavy:0;
    let raw=0,work=0,boost=0,moment=Infinity,delay=0;
    for(const w of t.windows){
      const a=Math.max(w.start,start),b=Math.min(w.end,until);
      if(b<=a)continue;
      const special=overlap(a,b,on,off);
      const normal=t.windows.length&&w.one?Math.max(0,b-a-special):0;
      const ordinary=spec.mode==='twilight'&&b>off?Math.max(0,normal-(b-Math.max(a,off))):normal;
      const active=w.two?special:0;
      if(ordinary>0&&basic){
        raw+=ordinary*basic/idle.interval*w.taken*(w.far ? .2:1);
        moment=Math.min(moment,a>=on&&a<off?off:a);
        work+=ordinary;
      }
      if(active>0&&heavy){
        const first=delta?overlap(a,b,on,Math.min(off,on+1)):0;
        boost+=(active*heavy+first*delta)/form.interval*w.taken*(w.far ? .2:1);
        moment=Math.min(moment,Math.max(a,on));work+=active;
      }
    }
    if(t.at>=start&&t.at<until&&!prev.held.has(j)){
      const active=t.at>=on&&t.at<off;
      const holds=active?t.canHold:t.canBlock;
      if(holds){
        const stance=active?form:idle;
        delay=Math.min(survival(u,r,stance,t.at-at),until-t.at);
        if(!active&&spec.flag)delay=Math.min(delay,Math.max(0,on-t.at));
        if(active&&!t.canBlock)delay=Math.min(delay,Math.max(0,off-t.at));
        const dps=(active?heavy:basic)/stance.interval;
        const dim=r.zone?.halve?T.coveredFor(r.zone,loc.key,t.at,t.at+delay):0;
        const span=active&&delta?overlap(t.at,t.at+delay,on,Math.min(off,on+1)):0;
        const shade=span&&r.zone?.halve?T.coveredFor(r.zone,loc.key,t.at,t.at+span):0;
        raw+=((delay-dim*.5)*dps+(span-shade*.5)*delta/stance.interval)*(r.twin?T.sisters(r.twin,loc.pos).taken:1);
        moment=Math.min(moment,t.at);
        if(delay>.3)chokes.push(j);
        held++;
      }
    }
    if(!Number.isFinite(moment))continue;
    const startUp=work>0&&basic>0 ? .2*basic:0;
    const loss=Math.min(remaining,(raw+boost+startUp)/armor);
    const cover=Math.min(remaining,.13*Math.min(1,work/2.5));
    const stall=Math.min(1,delay/8)*.31;
    const reward=r.weight*(loss+cover+stall);
    first=Math.min(first,moment);
    pressure+=r.weight*loss;
    score+=reward;
    indexes.push(j);chunks.push(loss);
  }
  const care=idle.heal||form.heal;
  let links=0;
  for(const other of prev.moves){
    const healHere=care&&loc.active.has(other.key);
    const healer=other.spec.idle.heal||other.spec.active.heal;
    const healThere=healer&&other.active.has(loc.key);
    if(healHere&&other.held||healThere&&held)links+=1;
    else if(healHere||healThere)links+=.3;
  }
  const medics=prev.moves.filter(x=>x.spec.idle.heal).length;
  const aid=Math.min(links,2.5)*Math.min(1.25,request.total*.045)/(1+medics*2);
  const grantAt=spec.grant&&cast!=null?C.tick(at+spec.first+cast-planned):null;
  const income=grantAt==null?0:spec.grant*Math.max(0,1-grantAt/until);
  const benefit=income*clip((prev.leftCost-u.v.dp)/75,0,1)*Math.min(.075,request.total*.006);
  // Scores only compare candidate placements in this state. None of these
  // quantities is a probability. The selected alternatives are replayed.
  score+=aid+benefit;
  if(loc.aoe?.length)score*=.75;
  if(bursts?.length){
    const loss=100*Math.max(.05,1-u.v.res/100)*T.decayTicks(bursts,until);
    score*=1-.4*Math.min(1,loss/Math.max(1,u.start??u.v.hp));
  }
  if(pickup!=null){
    score*=.45;
    if(spec.grant)wallet={...wallet,credits:wallet.credits.filter(c=>c.name!==u.name||c.at<until)};
  }
  return {...loc,at,start,pickup,cast,planned,bursts,off,form,grantAt,issued,wallet,score,pressure,first,held,links,indexes,chunks,chokes};
}
function extend(prev,move,request){
  const rem=prev.rem.slice(),held=new Set(prev.held),busy=new Set(prev.busy),used=new Set(prev.used);
  for(let k=0;k<move.indexes.length;k++){
    const j=move.indexes[k];
    rem[j]=Math.max(0,rem[j]-move.chunks[k]);
  }
  for(const j of move.chokes)held.add(j);
  busy.add(move.key);used.add(move.spec.u.name);
  const moves=[...prev.moves,move];
  const leftCost=Math.max(0,prev.leftCost-move.spec.u.v.dp);
  const score=prev.score+move.score;
  return {moves,used,busy,rem,held,score,wallet:move.wallet,bank:prev.bank,leftCost};
}
function rank(scene,crew,settings={}){
  const v=scene.view;
  const transmission=new Set(settings.sent||[]);
  const declared=new Set(settings.declared||[]);
  const team=scene.part==='final'?crew.filter(u=>transmission.has(u.name)):
    scene.part==='duel'&&declared.size?crew.filter(u=>declared.has(u.name)):crew;
  const request=demands(scene,settings.horizon);
  const cap=clip(Math.trunc(T.slots(v,settings.slots??v.cap)),0,Math.min(12,team.length));
  const width=clip(Math.trunc(settings.width??5),1,20);
  const bank=C.budget(v,team,settings);
  const pulse=scene.navigation?.pulse;
  if(pulse)bank.credits.push({at:pulse.at,amount:-pulse.cost,reserve:true});
  const specs=team.map(C.descriptor);
  const pools=request.rows.length&&cap?specs.map(x=>alternatives(scene,x,request)):[];
  const first={moves:[],used:new Set(),busy:new Set(),rem:new Float64Array(request.rows.length).fill(1),
    held:new Set(),score:0,bank,wallet:bank,leftCost:team.reduce((n,u)=>n+u.v.dp,0)};
  let beam=[first],tests=0,stopped=[];
  let conflict='';
  for(let turn=0;turn<cap;turn++){
    const pinned=settings.pins?.[turn],buffer=[];
    for(const state of beam){
      const best=[];
      for(const group of pools){
        const {spec,slots,unique}=group;
        const name=spec.u.name;
        if(state.used.has(name)||pinned&&name!==pinned.name)continue;
        const wallet=C.pay(state.wallet,spec,pinned?.at||0,settings.spacing??.8);
        if(wallet==null||wallet.at>=request.last)continue;
        const fixed=Number.isInteger(pinned?.key);
        let list;
        if(fixed){
          const tile=scene.spaces.find(x=>x.key===pinned.key);
          if(!tile||(tile.type==='high')!==spec.u.op.high)continue;
          list=[0,1,2,3].filter(d=>pinned.dir==null||pinned.dir===d).map(dir=>{
            const loc=shape(scene,spec,tile,dir);
            return {...loc,tracks:request.rows.map(r=>pass(r,loc,request.until)).filter(Boolean)};
          });
        }else if(spec.idle.heal||spec.active.heal&&state.moves.length){
          list=slots;
        }else{
          const open=unique.filter(x=>!state.busy.has(x.key)).slice(0,12);
          const extra=slots.filter(x=>!state.busy.has(x.key)).slice(0,5);
          list=[...new Set([...open,...extra])];
        }
        const options=[];
        for(const loc of list){
          if(state.busy.has(loc.key))continue;
          const result=mark(loc,wallet,state,request,pinned?.cast);
          tests++;
          if(result.score>1e-6||pinned){
            if(settings.scorer&&!pinned)result.score=settings.scorer(result,state,request);
            options.push(result);
          }
        }
        options.sort(grade);
        const top=options[0];
        if(top){
          best.push(top);
          const second=options.find(p=>p.key!==top.key);
          if(second&&second.score>=.65*top.score)best.push(second);
        }
      }
      if(!best.length){stopped.push(state);continue;}
      best.sort(grade);
      for(const option of best.slice(0,width*2+1))buffer.push(extend(state,option,request));
    }
    if(!buffer.length){
      if(pinned)conflict='第 '+(turn+1)+' 步的人员、格子或费用不满足约束。';
      break;
    }
    // Prevent the entire beam from filling with rotations of a single team.
    const ordered=buffer.sort(grade),groups=new Map(),chosen=[],rest=[];
    for(const state of ordered){
      const id=state.moves.map(p=>p.spec.u.name).join('/');
      const n=groups.get(id)||0;
      if(n>=2)rest.push(state);
      else{chosen.push(state);groups.set(id,n+1);}
    }
    beam=[...chosen,...rest].slice(0,width);
    if(pinned)stopped=stopped.filter(s=>s.moves.length>turn);
  }
  const seen=new Set();
  if((settings.pins?.length||0)>cap&&!conflict)conflict='指定人数超过可上场人数。';
  const trials=[...beam,...stopped].sort(grade).filter(t=>{
    const id=t.moves.map(m=>m.spec.u.name+'-'+m.key+'-'+m.dir).join('|');
    if(seen.has(id))return false;
    seen.add(id);return true;
  }).slice(0,width);
  return {scene,request,bank,cap,team,pools,trials,pins:settings.pins||[],best:trials[0]||first,tests,conflict};
}
const api={DIR,ARROW,shape,keys,pass,demands,alternatives,bestWindow,pressAt,mark,extend,rank};
if(common)module.exports=api;
else root.LensPlanner=api;
})(globalThis);
