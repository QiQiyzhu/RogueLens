/* Exhaustive cross-checks for the two boards of 授法.
 * Fixed synthetic rosters and branches. No screenshots, RNG outcomes or
 * battle results are included. See METHODS.md for scope and sources. */
'use strict';
global.window=global.window||{};
for(const f of ['facts','profiles','unit-effects'])require('../../docs/'+f);
const F=require('../../docs/field'),M=require('../../docs/operators'),E=require('../../docs/engine');
const T=require('../../docs/transit'),U=require('../../docs/sermon'),B=require('../../docs/ferry');
const assert=require('node:assert/strict');
const example={'Mon3tr':[3,'XAH-X'],'逻各斯':[3,'CCR-D'],'维什戴尔':[3,'BOM-X'],
  '蕾缪安':[3,'DEA-Y'],'玛恩纳':[3,'LIB-X'],'伊内丝':[2,''],'伊桑':[2,''],
  '阿米娅':[3,'CCR-Y'],'维娜·维多利亚':[3,'AFT-X'],'夜莺':[3,''],'煌':[2,''],'黍':[3,'']};
const initial={wanted:['Mon3tr','蕾缪安','逻各斯','维什戴尔','伊内丝','玛恩纳','伊桑'],
  pins:{'Mon3tr':{boat:2,at:'D7'}}};
function context(changes={},actors=example){
  const squad=Object.keys(actors),details=Object.fromEntries(squad.map(n=>{
    const [skill,module]=actors[n];
    return [n,{phase:2,level:90,rank:10,skill,module:module?module+'/3':'',potential:6,trust:100,known:true}];
  }));
  const state={d:18,depth:6,tech:true,ore:40,roles:{},field:{band:'spear20',growth:{atk:30,def:30,hp:30}},
    relics:['金酒之杯','《大静谧》','阿纳萨羯磨'],squad,details,...changes};
  const view=E.advise(window.FACTS.stages.find(s=>s.name==='授法'),null,state,window.FACTS,[]);
  return U.prepare(T.assemble(view),F.roster(M,window.RLProfiles,window.RLEffects,state,view));
}
const f=t=>Math.ceil(t*30-1e-8);
const same=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`);

// Independent per-frame integrator. Check all seats every frame,
// including stops over the boarding circle and the three-frame lag.
function trace(lane,chosen=[],stacks=0,shade=[]){
  const r=lane.sites.map(v=>({x:v.x,name:v.name}));
  let end=null,delay=0,hold=false,scale=1,slots=0;
  let x=0;
  const speed=lane.speed*(1-.05*stacks);
  for(let t=0;t<22000;t++){
    if(x>=13-1e-8){end=t;break;}
    if(!hold&&x>=1-1e-8){delay=300;hold=true;}
    for(const s of r){
      if(x>=s.x-.5-1e-8)s.entry??=t;
      if(x>=s.x-.3-1e-8&&s.contact==null){
        s.contact=t;
        if(chosen.includes(s.name)&&slots<3){s.depart=t+3;slots++;}
      }
      if(x>s.x+.3+1e-8)s.out??=t;
      if(t===s.depart)scale=.5;
    }
    if(delay>0){delay--;continue;}
    const local=shade.includes(Math.round(x+1e-8))?speed*.7:speed;
    x+=t<5?.01:Math.max(lane.minimum,local)*scale/30;
  }
  assert.ok(end!=null);
  return {r,end};
}
function crossTravel(c,stacks=0,shade=[]){
  let n=0;
  for(const lane of c.boats)for(let i=0;i<2**lane.sites.length;i++){
    const names=lane.sites.filter((q,j)=>i>>j&1).map(q=>q.name);
    const a=trace(lane,names,stacks,shade);
    const b=B.sail(lane,names,{stacks,shadow:shade});
    assert.equal(a.end,b.time);
    for(const [j,r] of a.r.entries()){
      const p=b.sites[j];
      assert.deepEqual([r.entry,r.contact,r.depart??null,r.out],[p.entry,p.contact,p.leave,p.out]);
    }
    n++;
  }
  return n;
}
// Enumerate from the passenger's point of view, with no shared masks,
// state domination, or wave subplans. Compare the value of the objective,
// since identities of tied placements need not match.
function brute(c,opt){
  const actual=U.schedule(c,opt),cfg=actual.cfg;
  const menus=cfg.crew.map((u,j)=>[null,...c.boats.flatMap((lane,i)=>lane.sites.flatMap(s=>{
    if(s.type===(u.op.high?'ground':'high')||cfg.locked[i]?.includes(s.name))return [];
    const p=opt.pins?.[u.name];
    if(p&&(p.boat!==i||p.at&&p.at!==s.name))return [];
    return [{name:s.name,x:s.x,i,j,pinned:!!p}];
  }))]);
  const flights=[new Map(),new Map(),new Map()];
  const teams=[[],[],[]];
  let tried=0,best=null;
  function check(){
    tried++;
    let cash=cfg.wallet.dp,at=0,rank=0,pinned=0,count=0;
    for(const [i,lane] of c.boats.entries()){
      const stops=teams[i].slice().sort((x,y)=>x.x-y.x);
      const start=at;
      const selected=stops.map(s=>s.name),key=selected.join(',');
      if(!flights[i].has(key))flights[i].set(key,trace(lane,selected,cfg.stacks,cfg.shadow[i]));
      const path=flights[i].get(key),leave=[];
      for(const [k,r] of stops.entries()){
        const q=path.r.find(v=>v.name===r.name);
        const t=start+lane.spawn+q.contact-cfg.lead;
        if(t<cfg.ready[r.j]||t<start||k&&t-at<cfg.spacing)return;
        if(leave.filter(s=>s>t).length>=cfg.flex)return;
        cash=Math.min(cfg.wallet.cap,cash+(t-at)*cfg.wallet.rate/30)-cfg.prices[r.j];
        if(cash<cfg.reserve-1e-8)return;
        leave.push(start+lane.spawn+q.depart);
        at=t;rank+=2**(9-r.j);count++;pinned+=Number(r.pinned);
      }
      const next=start+lane.spawn+path.end+cfg.extra[i];
      cash=Math.min(cfg.wallet.cap,cash+(next-at)*cfg.wallet.rate/30);at=next;
    }
    const q=[pinned,count,rank,-at,cash];
    const diff=best?q.findIndex((v,j)=>v!==best[j]):0;
    if(!best||diff>=0&&q[diff]>best[diff])best=q;
  }
  function walk(j){
    if(j===menus.length){check();return;}
    for(const s of menus[j]){
      if(s){
        const a=teams[s.i];
        if(a.length===3||a.some(p=>p.x===s.x))continue;
        a.push(s);
      }
      walk(j+1);
      if(s)teams[s.i].pop();
    }
  }
  walk(0);
  const rank=actual.sent.reduce((t,p)=>t+2**(9-p.j),0);
  assert.deepEqual(best.slice(0,4),[actual.pinned,actual.count,rank,-actual.ko]);
  same(best[4],actual.dp);
  return tried;
}


// Step the whole wall clock. No event queue. Calculate the cross by
// Manhattan distance and axis equality. Rebuild the chain locally.
function reference(c,k,file,zone,opt){
  const begin=zone?k.debut:k.born,limit=zone?k.end:k.transfer;
  const rows=k.flames.filter(q=>!!zone===(q.i===2)).map(q=>({
    ...q,hp:1,heals:0,hits:0,bursts:0,stop:q.until,saved:false,splash:false
  }));
  const m=file.medic;
  const pulses=k.checks.slice();
  const windows=zone?[{a:begin,b:limit}]:k.portions;
  if(opt.every)for(const {a,b} of windows)for(let t=a+f(opt.every);t<b;t+=f(opt.every))pulses.push(t);
  const hit=Math.ceil(c.enemy.power*.3-1e-8);
  let available=begin+f(zone?opt.finalAt??0:opt.mainAt??22),weighted=0,exposure=0;
  const dx=(p,q)=>Math.abs(p.pos[0]-q.pos[0]),dy=(p,q)=>Math.abs(p.pos[1]-q.pos[1]);
  const cross=(p,q)=>dx(p,q)*dy(p,q)===0&&dx(p,q)+dy(p,q)<=2;
  for(let i=begin;i<limit;i++){
    const current=rows.filter(q=>q.t<=i&&i<q.stop);
    for(const p of rows)if(!p.saved&&i===p.t+1500){
      p.splash=true;
      for(const q of current)if(cross(p,q)){
        q.hp=Math.max(1,q.hp-1050);q.bursts++;
      }
    }
    if(pulses.includes(i))for(const p of current)if(i-p.t>=150){
      for(const q of current)if(cross(p,q)){
        q.hp=Math.max(1,q.hp-hit*(zone?2:1));q.hits+=zone?2:1;
      }
    }
    if(i>=available&&m?.amount>0){
      const order=current.slice().sort((a,b)=>a.hp-b.hp||b.t-a.t||a.id-b.id);
      const candidates=order.filter(q=>m.shape.has(q.key));
      const goals=candidates.slice(0,m.count);
      if(m.links&&goals.length){
        while(goals.length<m.links){
          const a=goals[goals.length-1];
          const next=order.find(p=>!goals.includes(p)&&Math.max(dx(p,a),dy(p,a))<2);
          if(!next)break;
          goals.push(next);
        }
      }
      for(const [j,p] of goals.entries()){
        p.hp=Math.min(10000,p.hp+m.amount*(m.decay??1)**j);
        p.heals++;available=i+m.period;
        if(p.hp>=10000-1e-8){p.stop=i;p.saved=true;}
      }
    }
    const left=current.filter(q=>!q.saved);
    if(m&&i>=file.start&&left.some(v=>cross(m,v)))exposure++;
    if(windows.some(({a,b})=>a<=i&&i<b))weighted+=.8**left.length;
  }
  for(const [j,q] of rows.entries()){
    const p=file.lights[j];
    for(const key of ['heals','hits','stop','saved','splash','bursts'])assert.equal(q[key],p[key]);
    same(q.hp,p.hp);
  }
  same(weighted,file.layerFrames);assert.equal(exposure,file.hazard);
  return limit-begin;
}
function check(){
  let navigation=0,manifest=0,frames=0,fireCases=0;
  const relics=['阿纳萨羯磨','锈刃-久居'];
  const speed=['光环','“苦痛的快乐”','滚动先祖'];
  for(let i=0;i<8;i++){
    const c=context({relics:relics.concat(speed.filter((n,j)=>i>>j&1)),confusion:!!(i&1)});
    const shade=i%3===0?[]:[1,2,3,6,11];
    for(const stacks of [0,4,8])navigation+=crossTravel(c,stacks,shade);
    for(let j=0;j<3;j++){
      const wanted=['玛恩纳','伊内丝','蕾缪安','Mon3tr','逻各斯'];
      const opt={wanted,prior:{'玛恩纳':i%3,'蕾缪安':j},funds:10+(i*17)%80,reserve:i%5,
        rate:[0,.4,1.6][j],lead:1+.75*j,flex:1+i%2,spacing:[.5,2,4][j],
        ready:{'伊内丝':i*29,'蕾缪安':j*45},pins:i%2?initial.pins:{},
        stacks:i%3*4,shadow:[shade,[],shade],locked:i%3===2?[['D7'],['C12'],[]]:undefined};
      manifest+=brute(c,opt);
      const adjust={...initial,every:[0,3,5][j],uptime:[1,.65,.8][j],pause:i%3===1,chain:i!==2,
        mainAt:i*5,finalAt:2*j,gaps:[i+5,8,10],extend:15*j+i*3,stacks:i%3*4};
      const z=U.pass(c,adjust);
      for(let zone=0;zone<2;zone++){
        const clinics=z.medics[zone];
        const trials=[clinics.off,clinics.trials[0],clinics.trials.at(-1)];
        for(const file of trials){frames+=reference(c,z.k,file,zone,adjust);fireCases++;}
      }
    }
  }
  return {navigation,decisions:24,manifest,fireCases,frames};
}
module.exports={context,example,initial,trace,crossTravel,brute,reference,check};
if(require.main===module)console.log(JSON.stringify(check()));
