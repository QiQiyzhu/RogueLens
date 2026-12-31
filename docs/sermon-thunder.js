(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const N=node?require('./sermon-run'):root.LensSermonRun;
const Y=node?require('./sermon-sweep'):root.LensSermonSweep;
const T=node?require('./transit'):root.LensTransit;
const S=node?require('./schedule'):root.LensSchedule;
const {D,fr,FPS}=node?require('./ferry'):root.LensFerry;
const {interval,delay,cnt}=D.storm;
const range=Array.from({length:72},(_,i)=>T.tileKey([16+i%9,Math.floor(i/9)]));
const name=k=>S.coord(T.cell(k));
const sec=n=>n/FPS;
function clocks(set){
  const start=set.z.k.debut,stride=fr(interval),out=[];
  let mark=stride;
  while(mark+fr(delay)<start-set.prelude)mark+=stride;
  for(;mark+fr(delay)-start<=fr(95);mark+=stride)out.push(mark+fr(delay)-start);
  return out;
}
function event(set,cfg={}){
  const cells=cfg.cells||[],t=cfg.t??clocks(set)[0];
  if(!Number.isInteger(t)||t< -set.prelude||t>fr(95)||!Array.isArray(cells)||
    cells.some(k=>!range.includes(k))||new Set(cells).size!==cells.length||cells.length>cnt)
    throw new RangeError('Invalid warning');
  const lag=fr(Math.max(0,Math.min(5,Number.isFinite(cfg.lag)?cfg.lag:.5)));
  const warning=t-fr(delay);
  return {t,cells,merge:!!cfg.merge,warning,lag,lock:Math.max(-set.prelude,warning+lag)};
}
function outline(rows){
  return rows.map(q=>({name:q.name,key:q.key,dir:q.dir,core:q.core?.key,hold:q.hold||0}));
}
function restore(s,plan){
  const out=[];
  for(const p of plan){
    const k=s.specs.find(v=>v.u.name===p.name);
    const find=v=>v.key===p.key&&v.dir===p.dir&&v.core?.key===p.core;
    const m=k&&(N.menu(s,k,true).find(find)||N.menu(s,k).find(find));
    if(!m||out.length>=s.slots||N.conflict(out,m))throw new Error('Formation unavailable');
    out.push({...m,hold:p.hold||0});
  }
  return out;
}
function ok(x){
  return x.down&&!x.pending&&(!x.arrived||x.clean);
}
function stats(w,n){
  const r=Y.result(w);
  const paid=w.deploy.moves.length===n&&w.deploy.moves.every(m=>fr(m.at)<=w.ended)
    &&(!w.deploy.core||fr(w.deploy.core.at)<=w.ended);
  return {...r,paid,ok:paid&&ok(r)};
}
function play(s,a,e,trace=true,other={}){
  return N.scenario(s,a,{...other,sweep:true,trace,bolts:e?[e]:[]});
}
function view(s,w,n){
  const row=N.show(s,null,w);
  row.sweep=true;row.added=[];
  row.stats=stats(w,n);
  row.ok=row.stats.ok;
  row.seen=w.threat.bolts[0]?.snapshot||[];
  row.weather=w.ledger['阵雷']?.true||0;
  row.rows.forEach((p,i)=>{p.counters=w.party[i].counterHits||0;});
  return row;
}
function actions(w){
  const out=w.deploy.moves.map(m=>({name:m.name,t:fr(m.at),key:m.key,dir:m.dir}));
  for(const m of w.deploy.moves)if(m.core)
    out.push({name:'重构体',t:fr(w.deploy.core.at),key:m.core.key});
  for(const q of w.commands)out.push({name:q.name,t:q.t,key:q.key,manual:true});
  return out.filter(q=>q.t<=w.ended).sort((a,b)=>a.t-b.t);
}
const same=(v,q)=>q&&q.name===v.name&&q.key===v.key&&q.dir===v.dir&&q.t===v.t&&!!q.manual===!!v.manual;
function firstChange(a,b){
  let i=0;
  while(i<a.length&&same(a[i],b[i]))i++;
  if(i===a.length&&i===b.length)return null;
  return {index:i,t:Math.min(a[i]?.t??Infinity,b[i]?.t??Infinity)};
}
function instant(s,a,cfg){
  const e=event(s,cfg);
  const w=play(s,a,{...e,cells:[]}),row=view(s,w,a.length);
  const keep=e.cells.length?play(s,a,e):w;
  const hit=keep===w?row:view(s,keep,a.length);
  const other=e.cells.length>1&&hit.seen.some(q=>q.n>1)?
    view(s,play(s,a,{...e,merge:!e.merge}),a.length):null;
  const diff=firstChange(actions(w),actions(keep));
  return {e,row,hit,other,valid:!diff||diff.t>=e.t};
}

// All counts are geometric stress cases, never a probability distribution.
// Two sets of centres that hit exactly the same actors the same number of
// times on this frame have identical transitions. This is also true for
// drops from a killed carrier, since the new counter starts next frame.
const choose=(n,k)=>k===1?n:k===2?n*(n-1)/2:n*(n-1)*(n-2)/6;
function signatures(roster,merge){
  const eq=new Map(),bins=new Map();
  for(const k of range){
    const values=roster.map(p=>Number(N.covers(k,p.key)));
    const key=values.join('');
    if(!eq.has(key))eq.set(key,{values,cells:[]});
    eq.get(key).cells.push(k);
  }
  const groups=Array.from(eq.values());
  function add(items){
    const counts=new Map();
    for(const v of items)counts.set(v,(counts.get(v)||0)+1);
    let count=1;
    const cells=[];
    for(const [p,n] of counts){
      if(n>p.cells.length)return;
      count*=choose(p.cells.length,n);
      cells.push(...p.cells.slice(0,n));
    }
    const sig=roster.map((p,i)=>{
      const n=items.reduce((v,g)=>v+g.values[i],0);
      return merge?Number(n>0):n;
    }).join('');
    if(!bins.has(sig))bins.set(sig,{cells,counts:[0,0,0],per:new Map(),sig});
    const q=bins.get(sig);
    q.counts[items.length-1]+=count;
    for(const [g,n] of counts)for(const k of g.cells){
      if(!q.per.has(k))q.per.set(k,[0,0,0]);
      q.per.get(k)[items.length-1]+=count*n/g.cells.length;
    }
  }
  for(let i=0;i<groups.length;i++){
    add([groups[i]]);
    for(let j=i;j<groups.length;j++){
      add([groups[i],groups[j]]);
      for(let k=j;k<groups.length;k++)add([groups[i],groups[j],groups[k]]);
    }
  }
  return Array.from(bins.values());
}
function survey(s,a,cfg,progress=()=>{}){
  const e=event(s,cfg);
  const base=play(s,a,{...e,cells:[]}),ref=actions(base);
  const snap=base.threat.bolts[0]?.snapshot,plain=stats(base,a.length);
  if(!snap||!plain.paid)return {absent:true,plain};
  const bins=signatures(snap,e.merge);
  const rows=[1,2,3].map(n=>({n,count:0,fail:0,down:0,newLoss:0,changed:0,invalid:0}));
  const heat=new Map(range.map(k=>[k,{k,fail:[0,0,0],loss:[0,0,0],invalid:[0,0,0]}]));
  const bad=[];
  const lossSign=w=>w.party.filter(p=>p.dead).map(p=>p.u.name);
  const normal=new Set(lossSign(base));
  for(const [i,g] of bins.entries()){
    const w=/^0*$/.test(g.sig)?base:play(s,a,{...e,cells:g.cells},false);
    const x=stats(w,a.length);
    const diff=firstChange(ref,actions(w));
    const invalid=diff&&diff.t<e.t;
    const names=lossSign(w).filter(p=>!normal.has(p));
    for(const [j,n] of g.counts.entries()){
      const r=rows[j];r.count+=n;
      if(invalid){r.invalid+=n;continue;}
      if(!x.ok)r.fail+=n;
      if(x.down)r.down+=n;
      if(names.length)r.newLoss+=n;
      if(x.ok!==plain.ok)r.changed+=n;
    }
    for(const [k,q] of g.per){
      const h=heat.get(k);
      for(let j=0;j<3;j++){
        if(invalid)h.invalid[j]+=q[j];
        else{
          if(!x.ok)h.fail[j]+=q[j];
          if(names.length)h.loss[j]+=q[j];
        }
      }
    }
    if(!invalid&&(names.length||plain.ok!==x.ok||x.slips!==plain.slips||x.hp!==plain.hp))
      bad.push({cells:g.cells,names,ok:x.ok,slips:x.slips,hp:x.hp,late:x.pending});
    if((i+1)%12===0||i===bins.length-1)
      progress({stage:'逐帧检查落点',visits:i+1,total:bins.length,damage:base.damage});
  }
  const rank=(v,q)=>Number(v.ok)-Number(q.ok)||q.hp-v.hp||q.slips-v.slips||
    q.names.length-v.names.length||v.cells.length-q.cells.length;
  bad.sort(rank);
  const examples=[];
  for(const v of bad){
    if(examples.some(q=>q.names.join('|')===v.names.join('|')&&q.ok===v.ok&&q.slips===v.slips&&q.late===v.late))continue;
    examples.push(v);
    if(examples.length===6)break;
  }
  return {rows,heat:Array.from(heat.values()),groups:bins.length,examples,plain};
}


// One decision can lead to several changed timings through the deployment
// wallet and manual input serializer. All earlier commands, directions,
// targets and times have to match, including those on the other lane.
function alternatives(s,a,e,w){
  const moves=w.deploy.moves,commands=actions(w);
  const queue=[],seen=new Set();
  const affected=k=>e.cells.some(c=>N.covers(k,c));
  function add(i,m,kind,focus,at){
    const id=N.signature(m)+'/'+kind+'/'+at+'/'+i;
    if(seen.has(id))return;
    seen.add(id);
    const b=a.slice();b[i]=m;
    queue.push({b,i,kind,focus,at});
  }
  const holds=[.3,.7,1.2,2].map(t=>e.t+fr(t));
  for(const [i,q] of a.entries()){
    const p=moves.find(v=>v.name===q.name);
    if(!p)continue;
    const due=fr(p.at),coreAt=q.core?fr(w.deploy.core.at):Infinity;
    const owner=due>=e.lock&&due<=e.t;
    const core=coreAt>=e.lock&&coreAt<=e.t;
    if(owner&&affected(q.key))for(const at of holds)
      add(i,{...q,after:sec(at)},'wait',q.name,at);
    if(core&&affected(q.core.key))for(const at of holds)
      add(i,{...q,coreAfter:sec(at)},'token','重构体',at);
    if((owner&&affected(q.key))||(core&&affected(q.core.key))){
      const others=a.filter(m=>m!==q);
      const pool=N.menu(s,q.spec,true).filter(m=>!N.conflict(others,m)&&
        (owner&&!affected(m.key)||m.key===q.key&&m.dir===q.dir&&core)&&(!m.core||!affected(m.core.key)));
      const limit=new Map();
      for(const alt of pool){
        const tile=alt.key+'/'+alt.core?.key;
        if((limit.get(tile)||0)>=2||limit.size>=8&&!limit.has(tile))continue;
        limit.set(tile,1+(limit.get(tile)||0));
        const sameTile=alt.key===q.key&&alt.dir===q.dir;
        if(!sameTile&&!owner)continue;
        add(i,{...alt,after:sec(due),hold:q.hold},'move',sameTile?'重构体':q.name,sameTile?coreAt:due);
      }
    }
    const press=commands.find(x=>x.name===q.name&&x.manual);
    if(!press||press.t<e.lock||!q.spec.manual)continue;
    if(press.t<=e.t+fr(3)){
      for(const at of [Math.max(0,e.lock),e.t-fr(.5),...holds]){
        if(at<e.lock||at<0||at===press.t)continue;
        add(i,{...q,hold:sec(at)},'cast',q.name,at);
      }
    }
  }
  return queue;
}
function edited(c,lag){
  const b=c.b.slice(),m={...b[c.i]},x=sec(Math.max(c.at,c.executed??c.at)+lag);
  if(c.kind==='cast')m.hold=x;
  else if(c.kind==='token'||c.kind==='move'&&c.focus==='重构体')m.coreAfter=x;
  else m.after=x;
  b[c.i]=m;
  return b;
}
function compare(a,b){
  return Number(b.r.ok)-Number(a.r.ok)||a.r.lost-b.r.lost||a.r.slips-b.r.slips||
    a.r.hp-b.r.hp||a.changes-b.changes||a.r.ended-b.r.ended||a.r.fall-b.r.fall;
}
function inputDiff(before,after){
  const eventIds=list=>{
    const seq=new Map(),result=new Map();
    for(const q of list){
      const id=q.name+'/'+!!q.manual;
      const next=seq.get(id)||0;seq.set(id,next+1);
      result.set(id+'/'+next,q);
    }
    return result;
  };
  const a=eventIds(before),b=eventIds(after);
  const rows=[];
  for(const k of new Set([...a.keys(),...b.keys()])){
    const prev=a.get(k),now=b.get(k);
    if(!prev||!same(prev,now))rows.push({prev,now});
  }
  return rows;
}


function audit(s,a,e,ref,choice,bases=new Map()){
  const details=[];
  for(const offset of [0,-fr(.5),fr(.5)])for(const merge of [e.merge,!e.merge]){
    const t=e.t+offset;
    if(t< -s.prelude||t>fr(95))continue;
    const b={...e,t,merge},begin=Math.max(-s.prelude,e.lock+offset);
    const key=t+'/'+merge;
    if(!bases.has(key)){
      const keep=play(s,a,b,false);
      bases.set(key,{base:stats(keep,a.length),tie:firstChange(ref,actions(keep))});
    }
    const {base,tie}=bases.get(key);
    for(const lag of [0,fr(.5)]){
      const alt=edited(choice,lag);
      const w=play(s,alt,b,false),r=stats(w,a.length);
      const diff=firstChange(ref,actions(w));
      const valid=(!tie||tie.t>=t)&&(!diff||diff.t>=begin)&&r.cost===base.cost;
      details.push({offset,merge,lag,valid,before:base.ok,after:valid&&r.ok,loss:r.lost,slips:r.slips});
    }
  }
  const count=f=>details.filter(f).length;
  return {total:details.length,before:count(q=>q.before),after:count(q=>q.after),
    invalid:count(q=>!q.valid),safe:count(q=>q.after&&!q.loss),details};
}
function rescue(s,a,cfg,progress=()=>{}){
  const e=event(s,cfg);
  const base=play(s,a,e);
  const state=stats(base,a.length);
  if(!e.cells.length||!state.paid||!base.threat.bolts.length)return {reason:'skip'};
  const ref=actions(base);
  const tie=firstChange(actions(play(s,a,null,false)),ref);
  if(tie&&tie.t<e.t)return {reason:'prefix'};
  if(state.ok&&!state.lost)return {reason:'keep'};
  const options=alternatives(s,a,e,base),list=[],unique=new Set();
  let legal=0;
  for(const [i,c] of options.entries()){
    if(i%8===0)progress({stage:'核对预警前操作',visits:i,total:options.length,damage:base.damage});
    const w=play(s,c.b,e,false),r=stats(w,a.length);
    const after=actions(w),d=firstChange(ref,after);
    if(!d||d.t<e.lock||!r.paid||r.cost!==state.cost)continue;
    legal++;
    // A pre-existing clear only needs a change if it spares an operator.
    if(!r.ok||state.ok&&state.lost<=r.lost)continue;
    const delta=inputDiff(ref,after);
    const change=delta.find(d=>d.now?.name===c.focus&&!!d.now.manual===(c.kind==='cast'));
    if(!change||change.now.t<e.lock)continue;
    c.executed=change.now.t;
    const id=after.map(q=>[q.name,q.t,q.key,q.dir,q.manual].join('/')).join('|');
    if(unique.has(id))continue;
    unique.add(id);
    list.push({c,r,changes:delta.length,d});
  }
  const small={tested:options.length,legal,clears:list.length};
  if(!list.length)return {...small,reason:'none'};
  const ranked=list.sort(compare),best=[];
  // Keep at least one executable choice per edit type. A dense cluster of
  // similar tiles shouldn't crowd a simple timing correction off the list.
  for(const c of ranked)if(!best.some(q=>q.c.kind===c.c.kind))best.push(c);
  for(const c of ranked)if(!best.includes(c)&&best.length<5)best.push(c);
  const bases=new Map();
  for(const [i,r] of best.entries()){
    progress({stage:'复核早落、晚落和重叠',visits:i+1,total:best.length,damage:base.damage});
    r.test=audit(s,a,e,ref,r.c,bases);
  }
  best.sort((a,b)=>b.test.after-a.test.after||b.test.safe-a.test.safe||Number(a.c.kind==='move')-Number(b.c.kind==='move')||compare(a,b));
  const pick=best[0],w=play(s,pick.c.b,e),row=view(s,w,a.length);
  if(!row.ok||firstChange(ref,actions(w))?.t!==pick.d.t)throw new Error('Unstable emergency replay');
  const {kind,focus}=pick.c;
  return {...small,reason:'change',kind,focus,at:pick.d.t,locked:pick.d.index,
    row,diffs:inputDiff(ref,actions(w)),test:pick.test,audited:best.length};
}

const api={range,name,clocks,event,restore,outline,play,view,stats,actions,firstChange,inputDiff,instant,
  signatures,survey,alternatives,audit,rescue};
if(node)module.exports=api;else root.LensSermonThunder=api;
})(globalThis);
