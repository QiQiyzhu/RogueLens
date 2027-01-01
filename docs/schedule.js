/* A wave or trigger owns its own time origin. Public queue timing reference:
 * https://github.com/SusieGlitter/arknights-timeline/blob/main/HAND-COMPUTE.md
 * An equal-time group is reported as a range: assignment to individual frames
 * within the group is not stable between clients. */
(function (root) {
'use strict';
const FPS=30;
const KARMA='阿纳萨羯磨';
const phaseName=(i)=>'第 '+(i+1)+' 波';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
function pick(atlas,stage,relics=[]){
  if(!atlas||!stage)return null;
  const boards=stage.stageIds.map(id=>atlas[id]).filter(Boolean);
  return boards.find(x=>x.karma===relics.includes(KARMA))||boards[0]||null;
}
function flags(mode,relics,extra=[]){
  const active=new Set(mode.groups);
  for(const name of extra)active.add(name);
  if(relics.includes('预言显像'))active.add('shadow');
  if(relics.includes('牧驮人的摇铃'))active.add('cargo');
  if(relics.includes('终结的实相'))active.add('hard_amiya');
  else if(relics.some(n=>n==='终结的骨架'||n==='终结的躯体'))active.add('normal_amiya');
  return active;
}

// Group membership is scoped to a single wave / fragment. A selected
// alternative may bring several ungrouped actions with the same pack id.
function choices(board,rows,prefix,config,groups){
  const pools=new Map(),omit=new Set(),dropPacks=new Set(),enabled=new Map();
  for(const [i,r] of rows.entries()){
    if(!r[7])continue;
    if(!pools.has(r[7]))pools.set(r[7],[]);
    pools.get(r[7]).push({i,r});
  }
  if(config.inspectAll)return {omit,enabled};
  for(const [name,pool] of pools){
    const key=prefix+'/'+name;
    const total=pool.reduce((z,p)=>z+Math.max(p.r[9]||0,0),0);
    const options=pool.map(({i,r})=>{
      const includes=rows.filter(x=>x===r||(r[8]&&!x[7]&&x[8]===r[8]));
      const counts=new Map();
      for(const c of includes){
        const n=board.units[c[0]]?.name;
        if(n)counts.set(n,(counts.get(n)||0)+c[2]);
      }
      const spines=includes.filter(c=>c[11]).map(c=>coord(c[10]));
      const imprint=!!spines.length||counts.has('饮泣之刺');
      let label;
      if(r[0]===-3)label='无额外目标';
      else if(spines.length)label='年代之刺 '+spines.join(' / ')+(counts.size?'、'+[...counts.keys()].join('、'):'');
      else if(counts.size)label=[...counts].map(([n,c])=>n+(c>1?' ×'+c:'')).join('、');
      else label=r[10]?(r[11]?'年代之刺 ':'装置 ')+coord(r[10]):'选项 '+(i+1);
      return {i,label,pack:r[8],weight:total?r[9]/total:null,imprint,affects:counts.size>0};
    });
    const pinned=config.pins?.[key];
    let chosen=options.find(x=>x.i===pinned);
    const manual=!!chosen;
    if(!chosen){
      if(typeof config.random==='function'&&total){
        let source=config.random();
        chosen=options.find(x=>(source-=x.weight)<0)||options.at(-1);
      }else chosen=options.reduce((a,b)=>b.weight>a.weight?b:a);
    }
    const variation={key,options,chosen:chosen.i,manual,name,affects:options.some(x=>x.affects),imprint:options.some(x=>x.imprint)};
    groups.push(variation);
    for(const p of pool){
      if(p.i!==chosen.i||p.r[0]===-3&&!config.branch){
        omit.add(p.i);
        if(p.r[8])dropPacks.add(p.r[8]);
      }else enabled.set(p.i,variation);
    }
  }
  for(const [i,r] of rows.entries()){
    if(!r[8]||r[7])continue;
    if(dropPacks.has(r[8]))omit.add(i);
    else for(const [j,g] of enabled){
      if(rows[j][8]===r[8]){enabled.set(i,g);break;}
    }
  }
  return {omit,enabled};
}

const letters=i=>String.fromCharCode(65+i);
function coord(p){
  const [x,y]=p.map(Math.round);
  return letters(y)+(x+1);
}
function title(t){
  if(!Number.isFinite(t))return '待触发';
  const dec=Math.round(Math.max(0,t)*10);
  return String(Math.floor(dec/600)).padStart(2,'0')+':'+String(Math.floor(dec/10)%60).padStart(2,'0')+'.'+dec%10;
}
function frameText(frame){
  return Math.floor(frame/FPS)+' 秒 '+String(frame%FPS).padStart(2,'0')+' 帧';
}
function follow(board,config={}){
  const mode=board.modes[config.hard?1:0];
  const active=flags(mode,config.relics||[],config.extra||[]);
  const events=[],waves=[],groups=[],fragments=[],devices=[];
  const branch=Number.isInteger(config.trigger)&&config.trigger>=0?board.extra[config.trigger]:null;
  const sequence=branch?[[0,-1,[branch[2]]]]:board.waves;
  let cursor=0,conditional=false;
  for(const [i,[before,timeout,sections]] of sequence.entries()){
    const hand=config.gates?.[i];
    const earliest=cursor;
    const marked=i>0&&Number.isFinite(hand)&&hand>=0;
    const gate=marked?Math.max(cursor,Math.round(hand*FPS)):cursor;
    if(marked)conditional=false;
    const wave={index:i,gate,earliest,start:gate+before,marked,conditional,timeout,begin:events.length};
    cursor=wave.start;
    waves.push(wave);
    let waits=false;
    for(const [j,[delay,raw]] of sections.entries()){
      const rows=raw.filter(r=>!r[6]||active.has(r[6]));
      const slot=i+'/'+j;
      const prefix=branch?'extra/'+config.trigger:slot;
      const pool=choices(board,rows,prefix,{...config,branch:!!branch},groups);
      const queue=[];
      const start=cursor;
      const occupancy=(at,kind,synth=true)=>queue.push({at,kind,synth});
      for(const [idx,row] of rows.entries()){
        if(pool.omit.has(idx))continue;
        const [id,path,count,offset,gap,bits]=row;
        const which=own(mode.swaps,id)?mode.swaps[id]:id;
        const unit=board.units[which];
        const birth=Math.max(0,delay+offset-(unit?.early||0));
        if(bits&32&&bits&1){
          occupancy(birth-90000,'guide');occupancy(birth-81000,'guide');
        }
        if(bits&32&&bits&2)occupancy(birth,'info');
        if(id===-2){
          occupancy(birth,'guide',false);occupancy(birth+9000,'guide',false);
        }else if(!unit){
          queue.push({at:birth,kind:'aux',cell:row[10],thorn:row[11],barrier:row[12],group:pool.enabled.get(idx),flag:row[6]});
        }else{
          for(let ordinal=0;ordinal<count;ordinal++){
            queue.push({at:birth+gap*ordinal,kind:'unit',id:which,path,unit,ordinal,bits,
              group:pool.enabled.get(idx),source:raw.indexOf(row)});
          }
        }
      }
      // Milliframes preserve sub-frame decimals. Positive gaps are rounded
      // separately, since processing a queue item consumes a frame itself.
      queue.sort((a,b)=>a.at-b.at);
      let previous=0,fragBlock=false;
      // With a wave pre-delay the final auto cue overlaps the next frame.
      let overlap=-1;
      if(j===0&&before>0)for(let z=0;z<queue.length;z++)if(queue[z].synth)overlap=z;
      for(let k=0;k<queue.length;){
        const first=queue[k],delta=first.at-previous;
        if(delta>0)cursor+=Math.max(1,Math.round(delta/1000));
        previous=first.at;
        let stop=k+1;
        while(stop<queue.length&&queue[stop].at===first.at)stop++;
        const lo=cursor,hi=lo+stop-k-1;
        for(;k<stop;k++,cursor++){
          const step=queue[k];
          if(step.cell){
            const v={cell:step.cell,lo,hi};
            if(step.barrier)v.barrier=true;
            if(step.thorn)Object.assign(v,{thorn:true,conditional,group:step.group?.key,
              optional:!!step.group&&!step.group.manual,flag:step.flag,wave:i});
            devices.push(v);
          }
          if(step.kind!=='unit')continue;
          const {unit,id,ordinal,bits,source,path,group}=step;
          const line=board.paths[path],friendly=!!(bits&16);
          if(!(bits&4)&&!friendly&&!line.pen)waits=true;
          if(bits&8)fragBlock=true;
          const key=[i,j,source,ordinal].join('-');
          events.push({key,id,ordinal,unit,source,path,wave:i,frag:j,lo,hi,frame:cursor,
            sec:lo/FPS,latest:hi/FPS,after:(lo-gate)/FPS,fragment:(start+delay/1000)/FPS,
            since:gate/FPS,conditional,friendly,pen:!!line.pen,group:group?.key,
            optional:!!group&&!group.manual,blockWave:!(bits&4),blockFragment:!!(bits&8)});
        }
        if(overlap>=0&&stop>overlap){cursor--;overlap=-1;}
      }
      // A timeout takes effect between fragments. Already queued slots
      // complete but the rest of the wave and the handover frame are skipped.
      const timedOut=timeout>0&&cursor>gate+timeout*FPS;
      if(queue.length&&!timedOut)cursor++;
      fragments.push({wave:i,frag:j,start,finish:cursor,total:queue.length,fragBlock,timedOut});
      if(timedOut){wave.timedOut=true;waits=false;break;}
      if(fragBlock&&j+1<sections.length)conditional=true;
    }
    wave.end=events.length;
    wave.finish=cursor;
    wave.clear=waits;
    if(waits&&timeout!==0)conditional=true;
  }
  return {board,mode,events,waves,groups,fragments,devices,active:[...active],branch};
}
function opening(clock){
  if(!clock)return null;
  const list=clock.events.filter(e=>!e.friendly&&!e.pen&&e.sec<90);
  const fixed=list.filter(e=>!e.conditional);
  if(!fixed.length)return null;
  const bins=Array(18).fill(0),groups=bins.map(()=>({}));
  for(const e of fixed){
    const i=Math.floor(e.sec/5),name=e.unit.name;
    bins[i]++;groups[i][name]=(groups[i][name]||0)+1;
  }
  return {bins,groups,firstSec:Number(fixed[0].sec.toFixed(1)),partial:fixed.length<list.length,
    uncertain:fixed.some(e=>e.optional||e.lo!==e.hi)};
}
const api={FPS,KARMA,phaseName,pick,flags,coord,title,frameText,follow,opening};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensSchedule=api;
})(globalThis);
