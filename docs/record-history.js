(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const F=node?require('./record-db'):root.RogueRecordsFile;
const T=node?require('./record-terms'):root.RLHistoryTerms;
const V=node?require('./voyage'):root.RLVoyage;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=x=>typeof x==='string'&&x.length<=256?x:'';
const short=x=>Number.isSafeInteger(x)&&x>=0?String(x):str(x);
const int=x=>Number.isSafeInteger(x)?x:typeof x==='string'&&/^\d{1,14}$/.test(x)?Number(x):null;
const clamp=(n,lo,hi)=>n!=null&&n>=lo&&n<=hi?n:null;
const array=x=>Array.isArray(x)?x:[];
const actors=new Set(Object.values(T.actors)),levels=new Set(Object.values(T.stages));
const bands=new Set(Object.values(T.bands));
const unique=x=>Array.from(new Set(x)).sort();
const nameOf=(key,dict,names)=>Object.hasOwn(dict,key)?dict[key]:names.has(key)?key:'';
const doors=[[],['紧急授课','思维矫正'],['朝谒','魂灵朝谒'],['圣城'],['授法'],['不容拒绝']];
const check=(x,why)=>{if(!x)throw new Error(why);};
function ts(v){
  const n=int(v),time=n!=null&&n<1e11?n*1000:n;
  return clamp(time,Date.UTC(2024,6,1),Date.UTC(2100,0,1));
}
function identity(x){
  const list=object(x)?[x.charId,x.id,x.name]:[x];
  return list.map(t=>nameOf(str(t),T.actors,actors)).find(Boolean)||'';
}
// Import directly labelled level and promotion only. Ambiguous profession
// codes or a generic skill rank do not reveal the skill selected in-game.
function team(r){
  const seen=new Set(),out=[];
  for(const raw of array(r.lastChars).slice(0,24)){
    const name=identity(raw);
    if(!name||seen.has(name))continue;
    const phase=clamp(int(raw?.evolvePhase??raw?.phase),0,2);
    const level=clamp(int(raw?.level),1,90);
    seen.add(name);out.push({name,phase,level});
  }
  return out;
}
function themeOf(s){
  if(!str(s))return 0;
  if(s==='萨卡兹的无终奇语'||s==='rogue_4'||s.startsWith('rogue_4_')||s.startsWith('ro4_'))return 1;
  return /^(?:rogue_\d+|ro\d+)(?:$|_)/.test(s)?-1:0;
}
function theme(meta,r){
  const hints=[meta.topic,r.theme,r.topicId,r.band?.id,r.lastStage,r.endingId];
  for(const v of array(r.gainRelicList).slice(0,200))hints.push(typeof v==='string'?v:v?.id);
  if(hints.some(q=>themeOf(q)<0))return false;
  return hints.some(q=>themeOf(q)>0);
}
function finalEvidence(r,win,stage,items){
  if(win!==true)return {ending:0,proof:'none'};
  const boss=doors.findIndex(row=>row.includes(stage));
  const labels=[r.endingId,r.ending?.id,r.ending?.name,r.endingName,str(r.ending)].map(str);
  const text=typeof r.endingText==='string'&&r.endingText.length<=4096?r.endingText:'';
  const tagged=[];
  T.finals.forEach((title,i)=>{
    const key='ro4_ending_'+(i+1);
    if(labels.includes(key)||labels.includes(title)||text.trim()===title||
        ['「'+title+'」','《'+title+'》','【'+title+'】'].some(k=>text.includes(k)))tagged.push(i+1);
  });
  const ending=tagged[0]||Math.max(0,boss);
  const more=ending<=2&&items.some(q=>['时与光','阿纳萨羯磨'].includes(q))||
    ending<5&&items.includes('无终之钥');
  if(!ending)return {ending:0,proof:'unknown'};
  if(tagged.length>1||boss>0&&boss!==ending||more)return {ending:0,proof:'conflict'};
  return {ending,proof:tagged.length?'named':'last'};
}
function normalize(r,meta={}){
  if(!object(r))return {reason:'invalid'};
  if(!theme(meta,r))return {reason:'outside'};
  const grade=clamp(int(r.modeGrade),0,18);
  if(grade==null)return {reason:'ungraded'};
  if(grade!==18)return {reason:'lower'};
  const win=r.success===1||r.success==='1'||r.success===true?true:
    r.success===0||r.success==='0'||r.success===false?false:null;
  const start=ts(r.startTs??meta.timestamp),end=ts(r.endTs);
  const band=nameOf(str(r.band?.id),T.bands,bands)||nameOf(str(r.band?.name||r.band),T.bands,bands);
  const raw=object(r.lastStage)?r.lastStage.name||r.lastStage.id:r.lastStage;
  const stage=nameOf(str(raw).replace(/^\s*ISW-[A-Z]{2}\s*/,'').trim(),T.stages,levels);
  const items=unique(array(r.gainRelicList).slice(0,500).map(q=>str(object(q)?q.id:q))
    .filter(k=>Object.hasOwn(T.items,k)).map(k=>T.items[k]));
  const initial=array(r.initChars);
  const crew=unique(initial.slice(0,24).map(identity).filter(Boolean));
  const complete=crew.length===initial.length&&crew.length>0&&initial.every(q=>{
    if(!object(q))return true;
    const id=str(q.charId||q.id);
    return !id||!id.startsWith('char_')||Object.hasOwn(T.actors,id);
  });
  const score=clamp(int(r.score),0,10000000);
  const {ending,proof}=finalEvidence(r,win,stage,items);
  const data={start,end:end&&start&&end>=start?end:null,band,stage,items,crew,team:team(r),complete,win,ending,proof,
    low:score!=null&&score<=100};
  return {data};
}

// Keys exist only inside this call. The UI receives canonical labels,
// timestamps and flags, never account IDs, raw prose or original rows.
function ingest(accept,source){
  let total=0;
  const profiles=new Map();
  const omitted={outside:0,invalid:0,lower:0,ungraded:0};
  function put(raw,meta={}){
    check(++total<=F.maxRows,'limit');
    const {data,reason}=normalize(raw,meta);
    if(reason){omitted[reason]++;return;}
    const owner=short(meta.uid)||short(raw.uid);
    const id=short(raw.id)||short(meta.id);
    if(!id&&!data.start){omitted.invalid++;return;}
    const ids=[id?'r'+id:'',data.start?'s'+data.start:''].filter(Boolean);
    if(!profiles.has(owner)){
      check(profiles.size<100,'limit');
      profiles.set(owner,{map:new Map(),rows:new Set(),duplicates:0});
    }
    const index=profiles.get(owner);
    const peers=new Set(ids.map(k=>index.map.get(k)).filter(Boolean));
    const key=JSON.stringify(data);
    const [found]=peers;
    let entry=found||{keys:new Set(),key,data};
    if(found&&found.key===key&&peers.size===1)index.duplicates++;
    const conflict=found&&(found.key!==key||peers.size>1)||meta.id&&raw.id&&id!==short(meta.id);
    if(conflict){
      const starts=[data.start,...Array.from(peers,v=>v.data.start)].filter(Boolean);
      entry.data={start:starts.length?Math.min(...starts):null,end:null,band:'',stage:'',crew:[],team:[],items:[],
        win:null,ending:0,proof:'duplicate',low:false};entry.key=null;
      for(const p of peers)if(p!==entry){
        for(const k of p.keys){entry.keys.add(k);index.map.set(k,entry);}
        index.rows.delete(p);
      }
    }
    index.rows.add(entry);
    for(const k of ids){entry.keys.add(k);index.map.set(k,entry);}
  }
  accept(put);
  const sets=[];
  for(const p of profiles.values()){
    const rows=Array.from(p.rows,e=>e.data).sort((a,b)=>(b.start||0)-(a.start||0));
    sets.push({rows,duplicates:p.duplicates,conflicts:rows.filter(r=>r.proof==='duplicate').length});
  }
  return {source,total,sets,omitted};
}
function parseJson(doc){
  const data=doc?.data||doc;
  const hist=data?.history||data;
  const list=Array.isArray(doc)?doc:hist?.records;
  check(Array.isArray(list),'format');
  const selected=array(data?.topics).filter(o=>o?.isSelected===true);
  const topic=selected.length===1?selected[0].id:hist?.topicId||data?.topicId;
  return ingest(put=>{for(const v of list)put(v,{topic});},'json');
}
function parse(bytes){
  check(bytes instanceof Uint8Array&&bytes.length&&bytes.length<=F.maxBytes,'size');
  if(!F.sqlite(bytes)){
    let doc;
    try{doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
    catch{throw new Error('format');}
    return parseJson(doc);
  }
  return ingest(put=>F.database(bytes,([id,uid,topic,timestamp,raw])=>{
    if(topic!=='萨卡兹的无终奇语'&&topic!=='rogue_4'){
      put({},{topic:'rogue_0'});return;
    }
    let value=null;
    if(typeof raw==='string'){
      try{value=JSON.parse(raw);}catch{}
    }
    put(value,{id,uid,topic,timestamp});
  }),'db');
}
function metrics(rows){
  const wins=rows.filter(r=>r.win===true).length;
  const n=rows.length,known=rows.filter(r=>r.win!==null).length;
  const unknown=n-known,failed=known-wins;
  const rate=n?wins/n:null,upper=n?(wins+unknown)/n:null;
  const byEnd=Array.from({length:6},(_,k)=>rows.filter(r=>r.win&&r.ending===k).length);
  return {n,wins,failed,known,unknown,rate,upper,byEnd,ci:known?V.interval(wins,known):null,
    low:rows.filter(r=>r.low).length,lowLoss:rows.filter(r=>r.low&&r.win===false).length,
    conflicts:rows.filter(r=>r.proof==='conflict'||r.proof==='duplicate').length,
    hints:rows.filter(r=>r.win&&r.ending===4&&r.items.includes('巴别塔誓言')).length,
    timed:rows.filter(q=>q.start&&q.end).length};
}
function losses(rows){
  const map=new Map();
  for(const r of rows)if(r.win===false){
    const p=map.get(r.stage)||{stage:r.stage,n:0,last:null,record:r};
    p.n++;
    if(r.start>p.last){p.last=r.start;p.record=r;}
    map.set(r.stage,p);
  }
  return Array.from(map.values()).sort((a,b)=>Number(!a.stage)-Number(!b.stage)||b.n-a.n||b.last-a.last);
}

// A time match is only supporting evidence. No historical record can
// create a declared target, a fifth-floor receipt or an assisted run.
function align(rows,trips,slack=10*60000){
  const live=trips.filter(r=>r.mode==='live'&&r.d===18&&r.end)
    .sort((a,b)=>a.started-b.started);
  const both=rows.map(r=>{
    if(!r.start||!r.end||r.end<=r.start)return [];
    return live.filter(x=>Math.abs(x.started-r.start)<=slack&&Math.abs(x.end-r.end)<=slack&&
      Math.max(x.started,r.start)<Math.min(x.end,r.end));
  });
  const times=new Map();
  for(const list of both)for(const v of list)times.set(v,1+(times.get(v)||0));
  let matched=0,unclear=0,agree=0,disagree=0,double=0;
  const result=rows.map((r,i)=>{
    const a=both[i],x=a[0];
    if(!x)return {outcome:'none'};
    if(a.length!==1||times.get(x)!==1){unclear++;return {outcome:'ambiguous'};}
    matched++;
    const target=x.target,build=x.build;
    const check=V.assess(x);
    const loss=x.result==='loss'||x.result==='quit';
    const expected=x.result==='two'?2:x.result==='four'?4:0;
    const wrong=check.unknown||r.win==null?null:loss?r.win:!r.win?true:
      !r.ending?null:expected?r.ending!==expected:r.ending===2||r.ending===4;
    if(wrong===true)disagree++;
    if(wrong===false)agree++;
    const dual=wrong===false&&r.ending===4&&target==='24'&&check.hit;
    if(dual)double++;
    return {target,build,dual,outcome:wrong==null?'unverified':wrong?'mismatch':'agrees'};
  });
  return {matched,unclear,agree,disagree,double,result};
}
const keyOf=r=>r.band&&r.crew.length&&r.complete?[r.band,...r.crew].join('|'):'';
function estimator(){
  const teams=new Map(),modes=new Map();
  const global={n:0,w:0};
  function add(q,r){q.n++;q.w+=Number(r.win);}
  function fit(map,k,r){
    if(!map.has(k))map.set(k,{n:0,w:0,band:r.band,crew:r.crew});
    add(map.get(k),r);
  }
  function learn(r){
    add(global,r);
    if(r.band)fit(modes,r.band,r);
    const key=keyOf(r);
    if(key)fit(teams,key,r);
  }
  function predict(r){
    const base=(global.w+1)/(global.n+2);
    const a=modes.get(r.band),group=a?(a.w+12*base)/(a.n+12):base;
    const b=teams.get(keyOf(r)),estimate=b?(b.w+8*group)/(b.n+8):group;
    return {estimate,base,group,prior:global.n,repeats:b?.n||0};
  }
  return {teams,global,learn,predict};
}
// Keep only the declared opening as a feature. Completed runs become
// training examples when their end timestamp precedes this run's start.
function openings(rows){
  const dated=rows.filter(r=>r.start&&r.end&&r.end>r.start&&r.win!==null);
  const starts=dated.slice().sort((a,b)=>a.start-b.start);
  const ends=dated.slice().sort((a,b)=>a.end-b.end);
  const live=estimator();
  let ptr=0;
  const trials=[];
  for(const r of starts){
    while(ptr<ends.length&&ends[ptr].end<r.start)live.learn(ends[ptr++]);
    if(!keyOf(r)||live.global.n<20)continue;
    const p=live.predict(r),y=Number(r.win);
    trials.push({start:r.start,prior:p.prior,repeats:p.repeats,
      brier:(p.estimate-y)**2,ref:(p.base-y)**2});
  }
  while(ptr<ends.length)live.learn(ends[ptr++]);
  const list=Array.from(live.teams.values(),q=>({...q,...live.predict({...q,complete:true}),
    rate:q.w/q.n,ci:V.interval(q.w,q.n)}));
  const mean=k=>trials.length?trials.reduce((sum,v)=>sum+v[k],0)/trials.length:null;
  const brier=mean('brier'),ref=mean('ref');
  const repeat=trials.filter(q=>q.repeats>0).length;
  const shown=list.filter(q=>q.n>=5);
  const enough=trials.length>=20&&repeat>=10&&shown.length>=2;
  const usable=enough&&brier<ref;
  list.sort((a,b)=>(usable&&a.n>=5&&b.n>=5?b.estimate-a.estimate:0)||b.n-a.n||b.w-a.w);
  return {trials,brier,ref,repeat,usable,enough,list,dated:dated.length,
    fresh:starts.filter(r=>keyOf(r)).length};
}

// Explicitly synthetic. Fixed outcomes exercise the screens for unknown
// endings, early losses, repeated openings and a lack of local receipts.
function demo(){
  const failures=['授法','魂灵朝谒','轻舟共渡','坏邻居','公害','授法'];
  const squads=['rogue_4_band_7','rogue_4_band_25','rogue_4_band_29'];
  const open=['char_4087_ines','char_1035_wisdel','char_4179_monstr'];
  const records=Array.from({length:48},(_,i)=>{
    const j=i%3;
    const start=Date.UTC(2025,0,1+i,6);
    const roll=(Math.floor(i/3)*7+j)%16;
    const win=roll<[3,6,11][j];
    const final=['授法','朝谒','魂灵朝谒','紧急授课',''][i%5];
    const lastStage=win?final:failures[(i*5+Math.floor(i/6))%6];
    const items=[];
    if(['朝谒','魂灵朝谒'].includes(lastStage)||lastStage==='授法'&&i%2)
      items.push('rogue_4_relic_final_1');
    if(lastStage==='授法')items.push('rogue_4_relic_final_6');
    return {id:'example-'+i,modeGrade:18,startTs:start/1000,endTs:start/1000+3600,
      success:win?1:0,score:win?1500:i%5?500:10,lastStage,
      band:{id:squads[j]},initChars:[{charId:open[j]}],lastChars:[open[j],'char_4064_mlynar','char_002_amiya'].map(charId=>({charId,evolvePhase:2,level:60})),gainRelicList:items};
  });
  return {...parseJson(records),source:'sample'};
}
const api={ts,normalize,finalEvidence,parse,parseJson,metrics,align,openings,losses,demo};
if(node)module.exports=api;
else root.RLHistory=api;
})(globalThis);
