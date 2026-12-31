'use strict';
// Offline only. Split by five-ingot speed tier BEFORE generating settings.
// The held-out tiers never enter mining, fitting or selection of model weights.
const FS=require('node:fs');
const path=require('node:path');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const assert=require('node:assert/strict');
const H=require('./sermon-run-check.cjs');
const M=require('./sermon-mine.cjs');
const example=require('./sermon-check.cjs').example;
const G=require('../../docs/sermon-guide');
const groups={
  train:{size:640,k:5,ore:[55,60,65,70,80,95,105,110,120,125,135,150],seed:71902633},
  valid:{size:96,k:7,ore:[75,100,130,145],seed:14205361},
  test:{size:160,k:12,ore:[85,90,115,140,155],seed:933173137}
};
function sample(kind,i){
  const part=groups[kind];
  let state=(part.seed+Math.imul(i+1,109093))>>>0;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const pick=a=>a[Math.floor(rand()*a.length)];
  const ore=part.ore[i%part.ore.length]+Math.floor(5*rand());
  const confusion=rand()<(ore<70?.10:ore<85?.34:ore<110?.56:.83);
  const relics=[...H.charge];
  const p='统帅肖像',c='投币玩具',f='折戟-破釜沉舟',ground='老近卫军之锋',high='损坏的左轮弹巢';
  const choice=confusion&&ore<111?
    [[p],[c],[p,c],[p,c],[p,c],[p,f],[f,c],[p,c,ground],[p,c,f],[p,c,high]]:
    [[],[],[],[p],[p],[c],[c],[p,c],[f],[ground],[high],[f,c]];
  relics.push(...pick(choice));
  if(rand()<.24)relics.splice(pick([1,2,3,4,5,6,7,7]),1);
  const crew=pick([0,0,0,1,2,2]);
  const settings={
    dp:pick([99,99,99,96,94,90,86]),spacing:pick([.6,.8,.8,.95,1.1]),
    tap:pick([.2,.3,.3,.4]),delay:pick([0,0,.1,.2]),wait:rand()<.12,
    credit:rand()>.055,withhold:pick([0,0,0,1,2,3]),bankLag:pick([0,0,0,.2,.35]),
    roundUp:rand()<.09,inheritWait:rand()<.34
  };
  if(rand()<.18)settings.skip=[pick(['玛恩纳','维娜·维多利亚','Mon3tr','伊内丝','阿米娅','维什戴尔'])];
  else if(rand()<.09)settings.reserve=1;
  const mods={relics};
  if(rand()<.7){
    const highPot=rand()>.27;
    mods.details=Object.fromEntries(Object.entries(example).map(([name,[skill,type]])=>{
      const level=pick([90,90,90,90,80,70]),potential=highPot?pick([6,6,6,5,4,2]):pick([1,1,2,3,4,6]);
      return [name,{skill,phase:2,known:true,rank:10,trust:100,level,potential,module:type?type+'/3':''}];
    }));
  }
  if(rand()<.22){
    const atk=pick([20,25,28,30]);
    mods.field={band:pick(['spear20','spear15','spear20','']),growth:{atk,def:30,hp:30}};
  }
  const shifts=Array.from({length:part.k},(_,j)=>({
    loss:pick([0,2,4,6,8,10,12]),delay:pick([.03,.16,.25,.38,.5,.6,.75]),
    space:pick([0,.05,.1,.15,.25]),wind:pick([.5,.75,1,1.25,1.5]),
    tap:pick([0,0,.05,.15]),seed:part.seed+i*313+j,
    withhold:pick([0,0,0,1,2,4]),bankLag:pick([0,0,0,.15,.25,.5]),
    output:pick([1,1,1,1,.985,.96]),wait:rand()<.1,
    roundUp:rand()<.12,bindScale:pick([1,1,1,.75,.5]),slow:rand()>.09
  }));
  return {o:{ore,confusion,mods,settings,crew},shifts};
}
function measure(kind,i,lines){
  const {o,shifts}=sample(kind,i);
  const s=M.scene(o);
  const rows=G.nominal(s,lines).map(({i,a,r,x})=>{
    const scores=shifts.map(v=>G.variant(s,a,v));
    const wins=scores.filter(q=>q.ok).length;
    const downs=scores.filter(q=>q.r.down&&!q.r.pending&&q.paid).length;
    const fail=scores.reduce((n,q)=>n+Math.min(1,q.r.hp/s.ctx.enemy.health+q.r.slips/24+
      (q.r.pending?.16:0)+(q.paid?0:.25)),0)/shifts.length;
    return {i,x:x.map(k=>Math.round(k*1e6)/1e6),wins,downs,fail,ok:G.pass(r),
      fall:r.fall,ended:r.ended,left:r.hp,slips:r.slips,count:r.count,side:r.left,cost:r.cost};
  });
  return {kind,i,ore:o.ore,confusion:o.confusion,k:shifts.length,lines:rows};
}


function verify(dest){
  const pool=Object.values(groups).flatMap(x=>x.ore);
  assert.equal(new Set(pool).size,pool.length);
  for(const n of ['a','b','c'])for(const f of FS.readdirSync(path.join(dest,n))){
    if(!/^\d+\.json$/.test(f))continue;
    const {o}=JSON.parse(FS.readFileSync(path.join(dest,n,f),'utf8'));
    assert.ok(groups.train.ore.includes(o.ore-o.ore%5),n+'/'+f+' leaked');
  }
}
function generate(dest,threads,parts){
  verify(dest);
  const lines=JSON.parse(FS.readFileSync(path.join(dest,'lines.json'),'utf8'));
  const tasks=parts.flatMap(part=>Array.from({length:groups[part].size},(_,i)=>[part,i]));
  const start=Date.now(),rows=new Map(parts.map(k=>[k,[]]));
  let done=0,sims=0,next=0;
  for(let j=0;j<Math.min(threads,tasks.length);j++){
    const w=new Worker(__filename,{workerData:{lines}});
    const send=()=>w.postMessage(tasks[next++]||null);
    w.on('message',h=>{
      const full=rows.get(h.kind);
      full.push(h);
      done++;sims+=h.lines.length*(1+h.k);
      if(done%16===0||done===tasks.length){
        console.log(done,'/',tasks.length,sims,'replays',Math.round((Date.now()-start)/1000),'sec');
      }
      if(full.length===groups[h.kind].size){
        full.sort((a,b)=>a.i-b.i);
        const file=path.join(dest,h.kind+'.jsonl');
        FS.writeFileSync(file,full.map(r=>JSON.stringify(r)).join('\n')+'\n');
        rows.delete(h.kind);
      }
      send();
    });
    w.on('exit',code=>{if(code)throw Error('Worker exited '+code);});
    send();
  }
}
if(require.main===module){
  if(isMainThread){
    const [dest,threads='6',...parts]=process.argv.slice(2);
    if(!dest||!Number.isInteger(+threads)||+threads<1||parts.some(k=>!Object.hasOwn(groups,k)))
      throw Error('node tools/policy/sermon-learn.cjs OUTPUT [threads] [train valid test]');
    generate(dest,+threads,parts.length?parts:Object.keys(groups));
  }else{
    parentPort.on('message',v=>{
      if(v)parentPort.postMessage(measure(...v,workerData.lines));
      else parentPort.close();
    });
  }
}
module.exports={groups,sample,measure,verify,generate};
