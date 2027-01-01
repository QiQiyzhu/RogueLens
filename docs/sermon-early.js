(function(root){
'use strict';
// Front-board defence from the opening through the last concealed frame.
// Ship reservations belong to the later encounter. A temporary occupant
// is legal now but must be recalled in time to avoid boarding by mistake.
const node=typeof module==='object'&&module.exports;
const W=node?require('./sermon-front'):root.LensSermonFront;
const U=node?require('./sermon'):root.LensSermon;
const P=node?require('./planner'):root.LensPlanner;
const S=node?require('./schedule'):root.LensSchedule;
const {fr,FPS}=node?require('./ferry'):root.LensFerry;
const sec=t=>t/FPS;
const eps=1e-7;
const bound=(n,min,max,def)=>Number.isFinite(n)?Math.max(min,Math.min(max,n)):def;
const label=m=>S.coord(m.pos)+P.ARROW[m.dir];
function desk(input){
  const {ctx,z}=input;
  const set=W.prepare(ctx,z,null,input.opts);
  const sites=new Map(ctx.base.spaces.map(p=>[S.coord(p.pos),p]));
  const cards=new Map();
  for(const u of ctx.crew){
    const medic=u.trait.healer&&u.op.high&&['physician','healer','ringhealer','chainhealer','wandermedic'].includes(u.op.branch);
    const spec=W.directSpec(u);
    if(spec.powerKit||!medic&&!spec.idle.attack&&!spec.active.attack)continue;
    if(u.op.branch==='stalker'){
      spec.idle={...spec.idle,targets:Infinity};spec.active={...spec.active,targets:Infinity};
    }
    const places=new Map();
    for(const site of sites.values()){
      if(u.op.high!==(site.type==='high')||input.opts.busy?.includes(site.key))continue;
      for(let dir=0;dir<4;dir++){
        const name=u.name;
        const m=medic?{...site,dir,u,placed:U.atTile(u,ctx.board,site.pos),
          shape:P.keys(ctx.board,u.base,site.pos,dir),id:[name,site.key,dir].join('/'),...U.healing(u,{})}
          :P.shape(ctx.base,spec,site,dir);
        const id=label(m);
        places.set(id,{...m,name,label:id});
      }
    }
    if(places.size)cards.set(u.name,{u,spec,medic,places});
  }
  return {set,sites,cards,end:z.k.open};
}
function book(model,plan,opts={}){
  const {cards,set,end}=model;
  let money=set.dp,last=0,medic=null,prayer=Infinity,start=0;
  const used=new Set(),taken=new Set(),rows=[],moves=[],tapFrom={},faults=[];
  const step=Math.max(set.spacing,fr(bound(opts.tap,0,1.5,.3)));
  for(const line of plan){
    const {name,label:where,at,press}=line;
    const entry=cards.get(name),m=entry?.places.get(where);
    const fail=why=>faults.push({name,t:last,why});
    if(!m){fail('没有对应干员或位置');break;}
    if(used.has(name)||taken.has(m.key)){fail('干员或格子重复');break;}
    if(rows.length>=set.seats){fail('没有部署位');break;}
    const {u,spec,medic:care}=entry,price=u.v.dp;
    if(care&&medic){fail('仅计算一位医疗');break;}
    let t=Math.max(fr(bound(at,0,300,0)),rows.length?last+step:0);
    if(money+eps<price)t=Math.max(t,set.rate>0?last+fr((price-money)/set.rate):Infinity);
    if(!Number.isFinite(t)||t>=end||price>set.cap){fail(model.engage?'本段费用不足或来不及部署':'现身前费用不足或来不及部署');break;}
    const late=opts.late?.[name]??opts.lag;
    t+=fr(bound(late,0,5,0));
    if(t>=end){fail(model.engage?'部署晚于观察期':'部署晚于现身');break;}
    money=Math.min(set.cap,money+set.rate*sec(t-last))-price;
    last=t;used.add(name);taken.add(m.key);
    const depart=set.road.shut.has(m.key);
    const stamp=fr(bound(press,0,500,0));
    const again=fr(bound(line.again,0,500,0));
    rows.push({name,at:t,key:m.key,off:end,label:where,price,bank:money,used:rows.length+1,
      kind:care?'medic':'unit',depart,press:stamp});
    if(care){
      medic=m;start=t;
      prayer=Math.max(t+step,stamp)+fr(bound(opts.delay,0,3,0));
    }else{
      const begin=sec(t)+Math.max(.33,u.freeze||0);
      const cast=spec.canPress&&spec.ready!=null?Math.max(begin,sec(t)+spec.ready):null;
      const manual=spec.manual&&stamp&&['liberator','multi','plain','ammo','agent'].includes(spec.kind);
      moves.push({...m,at:sec(t),start:begin,cast,chargeAt:cast,price,bank:money,notBefore:0,
        press:manual?(again?[sec(stamp),sec(again)]:[sec(stamp)]):undefined});
      tapFrom[name]=again?[stamp,again]:[stamp];
    }
  }
  return {rows,moves,exits:[],faults,ok:!faults.length,medic,start,prayer,tapFrom,
    finish:Math.min(set.cap,money+set.rate*sec(end-last))};
}
function simulate(model,plan,opts={}){
  const {set,end}=model;
  const build=book(model,plan,opts);
  if(!build.ok)return {ok:false,reason:build.faults[0].why,build};
  const {medic,start,prayer,tapFrom,moves}=build;
  const file={...set.road.file,medic,start};
  const current={...set,road:{...set.road,file}};
  const path={build,age:0,until:end,position:()=>null,advance:()=>false,leak:null};
  const sky={spend:moves.map(m=>m.name)};
  const settings={...opts,trace:opts.trace!==false,street:opts.street||{},sky,cups:{},prayer,tapFrom};
  // The extended exercise is the same battle, including all projectiles
  // already in flight, spent ammo, charges, HP, and existing blocks.
  const encounter=model.engage?.(model,build,settings);
  const r=W.trial(current,moves,settings,encounter?.path||path);
  const {shield}=r,e=shield.street;
  if(encounter){
    const issued=build.rows.filter(q=>q.at<=e.until);
    const last=issued.at(-1);
    build.issued=issued;
    build.finish=Math.min(set.cap,(last?.bank??set.dp)+set.rate*sec(e.until+1-(last?.at??0)));
    // The damage kernel uses a very large internal boss HP so that only
    // the quarter gate can stop a run. Never expose that sentinel in a replay.
    for(const w of e.bolts)for(const a of w.snapshot)if(a.type==='boss'){
      const prior=r.strikes.findLast(s=>s.t<w.t)?.total??0;
      const after=r.strikes.findLast(s=>s.t===w.t&&s.name==='阵雷')?.total??prior;
      a.hp=set.ctx.enemy.health-prior;a.after=set.ctx.enemy.health-after;
      a.lost=after-prior;
    }
  }
  if(settings.spirits){
    encounter.shades=settings.spirits.finish(e.until+1);
    const busy=encounter.shades.conflict;
    if(busy)return {ok:false,reason:busy.who+' 的位置已被'+busy.token+'占用',build,busy};
  }
  const active=e.group.filter(q=>q.slot.at<=e.until);
  const left=active.filter(q=>q.death==null&&q.arrival==null);
  const deaths=r.all.filter(p=>p.death!=null).map(p=>({name:p.name,t:p.death,why:p.fallsTo}));
  if(r.fires.death!=null)deaths.push({name:medic.u.name,t:r.fires.death,
    why:r.fires.cause||'尼卢火'});
  deaths.sort((a,b)=>a.t-b.t);
  return {ok:true,r,e,build,end:encounter?e.until+1:end,plan,deaths,left:left.length,total:active.length,
    ...(encounter||{}),
    cost:e.cost+shield.air.cost,remain:left.reduce((n,q)=>n+q.life,0)};
}
const order=['玛恩纳','夜莺','逻各斯','能天使','伊桑'];

function times(model){
  return model.set.z.k.storms.filter(h=>h.hit<model.end);
}
function bolts(model,cells=[],merge=false){
  const list=times(model);
  if(!Array.isArray(cells)||cells.length>list.length)throw new RangeError('Unknown warning');
  return list.map(({t,hit},i)=>({warning:t,t:hit,cells:[...(cells[i]||[])],merge}));
}
// These are reproducible engineering perturbations. They are not player
// frequencies. No true random-position distribution is assumed.
function trial(seed,options={}){
  let s=seed>>>0;
  const int=(a,b)=>{
    s=(Math.imul(s,1664525)+1013904223)>>>0;
    return a+Math.floor(s/4294967296*(b-a+1));
  };
  const draw={seed:int(1,1e7),dodgeSeed:int(1,1e7),bindSeed:int(1,4294967295),
    roundUp:!!int(0,1),delay:sec(int(0,24)),tap:sec(int(6,18)),late:{},
    street:{wind:int(6,24),flight:int(3,21),rest:int(0,9)}};
  // Draw all five offsets even for a shorter line. A given operator and
  // weather warning see identical inputs on both sides of a comparison.
  for(const name of order)draw.late[name]=sec(int(0,20));
  const storms=[];
  for(let i=0;i<(options.extended?4:3);i++){
    const centres=new Set();
    while(centres.size<3){
      const u=int(0,199);
      centres.add(Math.floor(u/25)*64+u%25);
    }
    storms.push([...centres]);
  }
  if(options.extended){
    for(const name of ['维什戴尔','蕾缪安','煌','伊内丝'])draw.late[name]=sec(int(0,20));
    draw.pattern=int(0,2);
    draw.shadeSeed=int(1,4294967295);
    draw.swapSP=!!int(0,1);
  }
  const real=options.cells||[];
  const cells=storms.map((v,j)=>real[j]?.length?[...real[j]]:options.weather?v:[]);
  return {...draw,cells,merge:!!options.merge};
}
function draw(model,seed,options={}){
  const batch=trial(seed,model.engage?{...options,extended:true}:options);
  batch.bolts=bolts(model,batch.cells.slice(0,times(model).length),batch.merge);
  return batch;
}
function metric(p){
  if(!p.ok)return {ok:false,fault:p.reason};
  const {cost,deaths,e,remain,left}=p;
  const cups=p.r.shield.group.filter(q=>q.slot.phase===0&&q.slot.at<=e.until);
  return {ok:!cost&&!deaths.length,cost,lost:deaths.length,down:e.down,left,remain,
    opening:cups.filter(q=>q.slot.at<FPS&&q.death!=null).length,
    until:e.until,first:e.first?.t,code:e.first?.code,who:deaths[0]?.name,when:deaths[0]?.t,
    why:deaths[0]?.why};
}
function samples(n,salt=0x3d6197ab){
  const list=[];
  let s=salt>>>0;
  for(let i=0;i<n;i++){
    s=(Math.imul(s,22695477)+1)>>>0;
    list.push(s);
  }
  return list;
}
function check(model,plan,options,seed){
  const p=simulate(model,plan,{...draw(model,seed,options),trace:false});
  return {seed,...metric(p)};
}
function report(data,progress=()=>{}){
  const {ctx,z,opts,plan,options,seeds}=data;
  const model=desk({ctx,z,opts});
  const rows=[];
  for(const seed of seeds){
    rows.push(check(model,plan,options,seed));
    if(rows.length%4===0)progress({at:rows.length,total:seeds.length});
  }
  return {rows};
}


const light=['金酒之杯','骑士戒律·新编','阿纳萨羯磨','老蒲扇','《第二经济改革法》','《大静谧》'];
const plus=['医者-妙手','镶金骨骰','“复仇者”','光环','“文明的存续”'];
const skill=n=>n==='伊桑'?2:3;
function plans(){
  const row=(i,label,at,press=0)=>({name:order[i],label,at,press});
  const base=(a,b,wait=35.5)=>[row(0,'F8←',0,a),row(1,'D7↓',16,36),
    row(2,'E6→',wait,b),row(3,'E8←',47)];
  const extra=row(4,'F6→',64,71);
  return [
    {name:'稳住两路',rows:base(18,46).concat({...extra})},
    {name:'提前开技',rows:base(14,42).concat({...extra})},
    {name:'仅用四人',rows:base(13,43)},
    {name:'对空开局',rows:[row(1,'E6→',22.06,150),row(2,'E8→',25,80),
      row(3,'E2→',37),row(0,'C6→',47,95.07)]}
  ];
}
function select(model,idx=0){
  const base=plans()[idx]||plans()[0];
  const missing=[];
  const rows=base.rows.filter(row=>{
    const card=model.cards.get(row.name);
    if(card?.u.c.skill===skill(row.name)&&card.places.has(row.label))return true;
    missing.push(row.name);
    return false;
  });
  return {name:base.name,rows,missing};
}
function actions(p){
  if(!p?.ok)return [];
  const {r,build}=p;
  const at=build.rows.filter(k=>k.at<p.end).map(k=>({...k,t:k.at,type:'drop'}));
  for(const c of r.events)at.push({...c,type:'cast'});
  if(r.fires.cast!=null&&r.fires.cast<p.end){
    at.push({name:build.medic.u.name,t:r.fires.cast,type:'cast',key:build.medic.key});
  }
  for(const x of r.all)for(const c of x.casts){
    if(!at.some(q=>q.t===c.t&&q.type==='cast'&&q.name===x.name)){
      at.push({name:x.name,t:c.t,type:'auto',key:x.key});
    }
  }
  return at.sort((a,b)=>a.t-b.t);
}
function agenda(p){
  if(!p?.ok)return [];
  const events=[];
  for(const s of p.e.spells)if(s.damage!=null)events.push({...s,t:s.land,source:s.kind,from:s.code});
  if(p.duel)events.push(...p.duel.hits);
  for(const s of p.r.fires.harm)events.push({...s,source:s.kind});
  for(const e of p.e.bolts)for(const a of e.snapshot)if(a.type==='ally'&&a.n){
    events.push({t:e.t,name:a.name,key:a.key,source:'阵雷',hp:a.after,damage:a.raw,before:a.hp,died:a.down});
  }
  for(const v of events)v.key??=p.build.rows.find(q=>q.name===v.name)?.key;
  return events.sort((a,b)=>a.t-b.t);
}
// Never move a card already played at the moment the centre was revealed.
function repair(model,plan,options,current,t){
  if(!current.ok)return null;
  const q=options.bolts?.find(p=>p.t===t),warning=times(model).find(k=>k.hit===t);
  if(!q||!warning)return null;
  const snapshot=current.e.bolts.find(m=>m.t===t)?.snapshot||[];
  const candidates=current.build.rows.filter(x=>x.at>warning.t&&x.at<=t&&
    snapshot.some(a=>a.type==='ally'&&a.name===x.name&&a.n));
  if(!candidates.length)return null;
  const at=sec(t)+.5;
  const revised=plan.map(p=>candidates.some(o=>o.name===p.name)?{...p,at}:p);
  const next=simulate(model,revised,options);
  if(!next.ok)return null;
  const prefix=p=>JSON.stringify(actions(p).filter(v=>v.t<=warning.t).map(v=>[v.t,v.type,v.name,v.key]));
  if(prefix(current)!==prefix(next))return null;
  return {rows:revised,next,changed:candidates.map(p=>next.build.rows.find(x=>x.name===p.name))};
}

const api={light,plus,skill,plans,select,actions,agenda,repair,desk,book,simulate,order,times,bolts,trial,draw,metric,samples,check,report};
if(node)module.exports=api;
else root.LensSermonEarly=api;
})(globalThis);
