(function(root){
'use strict';
// Resolve the opening, bind retiming and both Amiya deployments under
// the same competing targets. A failed gate ends the credible horizon.
const node=typeof module==='object'&&module.exports;
const W=node?require('./sermon-front'):root.LensSermonFront;
const B=node?require('./sermon-block'):root.LensSermonBlock;
const A=node?require('./sermon-bind'):root.LensSermonBind;
const C=node?require('./sermon-chain'):root.LensSermonChain;
const P=node?require('./planner'):root.LensPlanner;
const S=node?require('./schedule'):root.LensSchedule;
const {fr,FPS}=node?require('./ferry'):root.LensFerry;
const fail=reason=>({ok:false,reason});
const label=p=>S.coord(p.pos)+P.ARROW[p.dir];
const supported=['能天使','提丰','鸿雪'];
function choices(set,order){
  const medic=set.road.file.medic;
  const options=set.z.medics?.[0]?.trials||[];
  const meds=medic?options.filter(q=>q.medic.key===medic.key&&q.medic.u.name===medic.u.name)
    .map(q=>({id:q.medic.id,label:label(q.medic)})):[];
  const who=order.find(q=>q.name==='逻各斯'&&!q.help);
  const logos=who&&set.specs.find(q=>q.u.name===who.name);
  const facing=logos?W.menu(set,logos).map(q=>q.label).filter(q=>q.slice(0,-1)===who.label.slice(0,-1)):[];
  const left=set.places.find(q=>q.type==='high'&&S.coord(q.pos)==='E2');
  const spare=order.some(q=>q.name==='伊桑'&&!q.help)&&left?
    set.specs.filter(q=>supported.includes(q.u.name)&&q.u.op.high&&q.idle.air&&
      !order.some(m=>m.name===q.u.name)&&!set.opts.skip?.includes(q.u.name)&&
      (q.u.name!=='提丰'||q.kind==='arrows')).map(q=>q.u.name):[];
  return {meds,med:medic?.id,logo:who?.label,facing,spare,left:left?.key};
}
// Keep the chosen medic and tile. A rotation needs a fresh fire log
// and, if present, the same blocking instructions with the new log.
function rotate(set,med){
  if(!med||med===set.road.file.medic?.id)return set;
  const chart=set.z.medics[0].trials.find(q=>q.medic.id===med);
  if(!chart)return null;
  const {ctx,guard,opts}=set;
  const z={...set.z,files:[chart,set.z.files[1]]};
  let hold=null;
  if(guard){
    const model=B.study(ctx,z,opts);
    const target=model.seats.find(p=>p.key===guard.seat.key);
    if(!target)return null;
    hold=B.test(model,guard.data,target,guard.inputs,guard.scenario,true);
  }
  return W.prepare(ctx,z,hold,opts);
}
function start(set,order,cfg,opts){
  const menu=choices(set,order);
  if(cfg.med&&!menu.meds.some(q=>q.id===cfg.med))return fail('这次不能调整医疗朝向');
  if(cfg.logo&&!menu.facing.includes(cfg.logo))return fail('逻各斯无法使用该朝向');
  if(cfg.wing&&!menu.spare.includes(cfg.wing))return fail('E2 缺少高台或可用狙击');
  const lane=rotate(set,cfg.med);
  if(!lane)return fail('无法匹配原阻挡格');
  const stack=order.map(q=>cfg.logo&&q.name==='逻各斯'?{...q,label:cfg.logo}:q);
  const spend=cfg.wing?[cfg.wing]:[];
  const sky={spend,slow:cfg.slow!==false,wing:cfg.wing?{name:cfg.wing,key:menu.left,dir:0}:null};
  const tapFrom={};
  if(Number.isFinite(cfg.at)){
    spend.push('逻各斯');
    tapFrom['逻各斯']=[fr(Math.max(0,cfg.at))];
  }
  const settings={...opts,sky,tapFrom,trace:opts.trace!==false,frames:opts.trace!==false,cups:{}};
  const paths=new WeakMap();
  function early(s,items,options){
    const path=A.route(s,W.book(s,items),{...options,last:0});
    const r=W.trial(s,items,options,path);
    paths.set(r,path);
    return r;
  }
  const first=W.follow({...lane,opts:{...lane.opts,sky}},stack,settings,early);
  if(!first)return fail('未能复现这组站位');
  first.path=paths.get(first.result);
  first.last=0;
  const head=A.opening(first,settings);
  if(!head.ok)return {ok:true,view:first,reason:head.reason};
  const advice=A.recommend(head);
  if(!advice.ok)return {ok:true,view:first,reason:advice.reason};
  const {seat,pair}=advice.d;
  const half=A.finish(head,seat,pair,{...settings,avoid:true});
  half.last=1;
  if(!half.ok)return {ok:true,view:half,reason:half.path.failed||'前后两次出手不同'};
  return {ok:true,view:half,settings};
}

function close(head,cfg){
  if(!head.ok||!head.settings)return head;
  const half=head.view;
  const wait=Math.max(0,Math.min(90,cfg.delay||0));
  const tapFrom={...head.settings.tapFrom,'阿米娅':[half.set.z.k.trips[1].stop+fr(wait)]};
  const scene=C.prepare(half,{...head.settings,tapFrom});
  if(!scene.ok)return {...head,reason:scene.reason};
  const plan=C.clock(scene,scene.limit,scene.limit);
  const sites=C.positions(scene,plan).map(q=>q.label);
  if(cfg.site&&!sites.includes(cfg.site))return {...head,reason:'该高台无法覆盖后续路线',sites};
  const view=C.close({...scene,rules:{...scene.rules,firstSite:cfg.site}});
  if(!view.result)return {...head,reason:view.reason,sites};
  return {ok:true,view,sites,through:view.ok,reason:view.reason};
}
function read(plan,cfg){
  if(!plan.ok)return {...plan,cfg};
  const {view,sites=[],through=false}=plan;
  const {set,result:r}=view,{shield}=r;
  if(!shield?.air)return fail('这条路线没有可分析的飞行圣杯');
  const {until:cap,cost,damage,hits}=shield.air;
  const valid=r.build.ok&&(view.stable!==false||view.path?.failed==='观察期结束'||view.path?.failed==='进门');
  const reached=r.rows.filter(q=>q.met!=null).length;
  const row=r.rows[Math.min(view.last,r.first??view.last)];
  const left=Math.ceil(Math.max(0,row.left-1e-7));
  const reason=r.build.faults[0]?.why||plan.reason||view.path?.failed||'';
  const group=shield.group.filter(q=>q.slot.at<=cap);
  const sky=group.filter(q=>q.death!=null);
  const leaked=group.filter(q=>q.arrival!=null).sort((a,b)=>a.arrival-b.arrival);
  const rest=group.length-sky.length-leaked.length;
  const time=r.rows.map(q=>q.met);
  const horizon=view.set.z.need.raw;
  const margin=horizon-(view.path?.age??0);
  const frame={ok:true,cfg,sites,valid,through,reason,reached,left,i:row.i,cap,time,
    total:group.length,down:sky.length,leaks:leaked.length,cost,rest,damage,hits,margin,
    firstLeak:leaked[0]?.arrival??null,spent:shield.due};
  if(!r.trace)return frame;
  view.air=true;
  view.cap=cap;
  view.events=r.build.ok?W.actions(view).filter(q=>q.t<=cap):[];
  const actors=[];
  for(const u of r.all){
    if(u.at>cap)continue;
    const fire=shield.air.rows.filter(h=>h.name===u.name&&h.t>=u.at&&h.t<=(u.off??cap));
    const amount=fire.reduce((n,q)=>n+q.amount,0);
    if(fire.length||u.sum)actors.push({name:u.name,label:u.label,key:u.key,at:u.at,casts:u.casts,
      death:u.death,amount,hits:fire.length,boss:u.sum,first:fire[0]?.t,last:fire.at(-1)?.t});
  }
  const transfer=through?C.transfer(view):null;
  return {...frame,view,shield,group,actors,transfer};
}
function run(set,order,cfg={},opts={}){
  return read(close(start(set,order,cfg,opts),cfg),cfg);
}
function index(set,order){
  const menu=choices(set,order);
  const logo=menu.facing.find(q=>q.endsWith('→'));
  const med=menu.meds.find(q=>q.label.endsWith('→'))?.id;
  const wing=supported.find(q=>menu.spare.includes(q));
  const a={};
  const list=[{name:'按原站位',cfg:a}];
  if(logo)list.push({name:'转向右路',cfg:{logo}});
  if(logo&&med){
    list.push({name:'医疗同向',cfg:{logo,med}});
    list.push({name:'提前开技',cfg:{logo,med,at:80}});
    list.push({name:'延后奇美拉',cfg:{logo,med,at:96,delay:27,site:'D11←'}});
  }
  if(wing)list.push({name:'左右分守',cfg:{logo,med,wing,at:80}});
  return {menu,list};
}
// A reproducible pre-battle template. A real roster must pass the same
// readiness, occupancy and passenger checks as a user-chosen order.
const example=Object.freeze([
  {name:'逻各斯',label:'E8↑',help:false},{name:'伊桑',label:'F11←',help:false},
  {name:'玛恩纳',label:'C6→',help:true},{name:'蕾缪安',label:'D5→',help:true},
  {name:'Mon3tr',label:'D7↑ / C8',help:true}
].map(Object.freeze));
function eligible(set){
  if((set.opts.helpers??2)<3||example.some(m=>set.opts.skip?.includes(m.name)))return false;
  return !!W.restore(set,example);
}
function pack(result){
  if(!result.view)return result;
  const {view}=result,{path}=view;
  const {steps,changes,leak,age,stop,failed,windows,rolls}=path;
  return {...result,view:{...view,path:{steps,changes,leak,age,stop,failed,windows,rolls}}};
}
function report(job,data,progress=()=>{}){
  const {set,order,cfg,opts={}}=job;
  if(job.compare){
    const {list}=index(set,order);
    const rows=list.map(({name,cfg},i)=>{
      progress({index:i,total:list.length,name});
      return {name,...run(set,order,cfg,{...opts,trace:false})};
    });
    return {ok:true,rows};
  }
  progress({index:0,total:2,name:'重新校准每条血线'});
  const q=run(set,order,cfg,{...opts,trace:true,frames:true});
  if(q.transfer?.ok&&data){
    progress({index:1,total:2,name:'过岸费用与决战'});
    q.answer=C.report(q.transfer,data);
  }
  return pack(q);
}
function balance(q,t){
  if(q.arrival!=null&&t>=q.arrival)return '进门';
  if(t<q.slot.at)return '未出场';
  if(q.death!=null&&t>=q.death)return '已清';
  return '';
}
function diary(frame,q){
  if(!frame.shield||!q)return [];
  const rows=frame.shield.air.rows.filter(h=>h.code===q.code);
  const moved=frame.shield.events.filter(h=>h.code===q.code);
  return rows.concat(moved).sort((a,b)=>a.t-b.t||b.left-a.left);
}
const api={choices,rotate,start,close,read,run,index,example,eligible,pack,report,balance,diary};
if(node)module.exports=api;
else root.LensSermonFlight=api;
})(globalThis);
