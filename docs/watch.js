/* Time-aligned route hints. A counter can veto a clock, never start one.
 * Everything here is local to one preview session and one selected branch. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const S=common?require('./schedule'):root.LensSchedule;
const T=common?require('./transit'):root.LensTransit;
const C=common?require('./combat'):root.LensCombat;
const P=common?require('./planner'):root.LensPlanner;
const Bind=common?require('./shackle'):root.LensShackle;
const H=common?require('./hud'):root.LensHUD;
const nat=n=>Number.isSafeInteger(n)&&n>=0;
function support(q){
  if(!q||q.branch||q.waves.some(w=>w.timedOut))return null;
  const count=e=>!e.friendly&&!e.pen&&!e.unit.hiddenCount;
  // Packed options can emit multiple rows. Hidden and allied units do
  // not contribute to the reference count. The sum is over attainable
  // totals, with no enumeration of the product of all random groups.
  const {board,active,mode}=q;
  const visible=q.events.filter(count);
  const byKey=new Map();
  for(const group of q.groups){
    if(group.manual)continue;
    const [wave,frag]=group.key.split('/').map(Number);
    const row=board.waves[wave]?.[2]?.[frag];
    if(!row)return null;
    const rows=row[1].filter(r=>!r[6]||active.includes(r[6]));
    const size=r=>{
      const [id,path,n,,,bits]=r,u=board.units[mode.swaps[id]??id];
      if(!u||u.hiddenCount||bits&16||board.paths[path]?.pen)return 0;
      return n;
    };
    const counts=group.options.map(o=>{
      const r=rows[o.i];
      const pack=r[8]?rows.filter(x=>x[8]===r[8]&&!x[7]):[];
      return size(r)+pack.reduce((n,x)=>n+size(x),0);
    });
    if(counts[group.options.findIndex(o=>o.i===group.chosen)]!==visible.filter(e=>e.group===group.key).length)return null;
    byKey.set(group.key,counts);
  }
  let sums=new Set([visible.filter(e=>!byKey.has(e.group)).length]);
  for(const choices of byKey.values()){
    const next=new Set();
    for(const base of sums)for(const c of choices)next.add(base+c);
    sums=next;
  }
  return [...sums].sort((a,b)=>a-b);
}


// The earliest possible arrival of counted spawns is a lower bound on
// defeats, never a clock anchor. Enumerate complete compatible queues so
// mutually exclusive spawn packs cannot accidentally contribute together.
// Decline expensive, timed-out, conditional-clock or incomplete references.

// Distinct paths, enemies and devices may have the same spawn schedule.
// Preserve multiplicity, all queue flags and the attached ungrouped rows
// of each pack. Only coalesce private packs within the same fragment.
function variants(q,g){
  const [i,j]=g.key.split('/').map(Number);
  const rows=q.board.waves[i][2][j][1].filter(r=>!r[6]||q.active.includes(r[6]));
  const seen=new Map();
  for(const option of g.options){
    const row=rows[option.i],pack=row[8];
    if(pack&&rows.filter(r=>r[7]&&r[8]===pack).length!==1)return g.options;
    const bundle=row[0]===-3?[]:[row,...rows.filter(r=>pack&&pack===r[8]&&!r[7])];
    const key=JSON.stringify(bundle.map(r=>{
      const [id,path,n,offset,gap,bits]=r,unit=q.board.units[q.mode.swaps[id]??id];
      return [unit?'unit':id===-2?'guide':'aux',n,offset,gap,bits,
        unit?.early||0,!!unit?.hiddenCount,!!q.board.paths[path]?.pen];
    }));
    if(!seen.has(key))seen.set(key,option);
  }
  return Array.from(seen.values());
}

const timingTables=new WeakMap();
function envelope(q){
  if(!q||q.branch||!q.board?.modes||q.board.id.startsWith('ro4_duel')||
    q.waves.some(w=>w.marked||w.timedOut))return null;
  const groups=q.groups.filter(g=>!g.manual).map(g=>({key:g.key,options:variants(q,g)}));
  if(groups.reduce((n,g)=>n*g.options.length,1)>256)return null;
  const pins=Object.fromEntries(q.groups.filter(g=>g.manual).map(g=>[g.key,g.chosen]));
  const cfg={hard:q.board.modes[1]===q.mode,extra:q.active,pins};
  const byTotal=new Map();
  let complete=true;
  function collect(i){
    const g=groups[i];
    if(g){
      for(const o of g.options){
        pins[g.key]=o.i;
        collect(i+1);
      }
      return;
    }
    const clock=i?S.follow(q.board,cfg):q;
    if(clock.waves.some(w=>w.timedOut)||clock.fragments.some((f,k)=>
      f.fragBlock&&clock.waves[f.wave].timeout>0&&clock.fragments[k+1]?.wave===f.wave)){
      complete=false;return;
    }
    const times=clock.events.filter(e=>!e.friendly&&!e.pen&&!e.unit.hiddenCount).map(e=>e.sec);
    const old=byTotal.get(times.length);
    if(!old)byTotal.set(times.length,times);
    else times.forEach((v,k)=>{old[k]=Math.min(old[k],v);});
  }
  collect(0);
  return complete?byTotal:null;
}
function earliest(scene,m){
  const q=scene?.clock;
  if(!q||!nat(m?.defeated)||!m.defeated||!nat(m.total)||m.defeated>m.total)return null;
  if(!timingTables.has(q))timingTables.set(q,envelope(q));
  const times=timingTables.get(q)?.get(m.total);
  return times?.[m.defeated-1]??null;
}
function conflict(scene,report,m){
  if(!report||report.part)return false;
  const sec=earliest(scene,m);
  // Allow one game second for sampling, queue differences and rounding.
  return sec!=null&&sec>report.at+report.margin+1;
}

function displayRange(values){
  const parts=[];
  for(let i=0;i<values.length;){
    const a=values[i++];
    while(i<values.length&&values[i]===values[i-1]+1)i++;
    const b=values[i-1];
    parts.push(a===b?String(a):a+'~'+b);
  }
  return parts.join('或');
}
const tables=new WeakMap();
function catalog(stage,hard,board){
  const regular=String(stage.targetRange||stage.enemyCount||'');
  const raw=hard?String(stage.emergency?.enemyCount||''):regular;
  const fixed={text:raw,inferred:false};
  if(!board||board.duel||board.karma||!hard)return fixed;
  if(tables.has(board))return tables.get(board);
  // Check the range against the normal-stage reference before applying
  // the same method to the emergency queue. Trigger-only summons can make
  // the level queue incomplete. Never overwrite a conflicting reference.
  const ordinary=support(S.follow(board)),urgent=support(S.follow(board,{hard:true}));
  const points=regular.match(/\d+/g)?.map(Number)||[];
  const normalOk=ordinary?.[0]===points[0]&&ordinary?.at(-1)===points.at(-1);
  const interval=urgent?displayRange(urgent):'';
  const agrees=!raw||Array.from({length:1000},(_,i)=>i).every(n=>!matches(raw,n)||urgent?.includes(n));
  const value=normalOk&&interval&&agrees&&interval!==raw?{text:interval,inferred:true}:fixed;
  tables.set(board,value);
  return value;
}
function reference(scene){
  const view=scene?.view;
  if(scene?.board?.karma)return {text:String(view.mode?.enemyCount||''),inferred:true};
  return view?catalog(view.s,view.hard,scene.board):{text:'',inferred:false};
}
const field=scene=>reference(scene).text;
function matches(text,n){
  if(!nat(n)||!n)return false;
  const parts=String(text).trim().split('或');
  let hit=false;
  for(const s of parts){
    const m=/^(\d+)(?:[-~～](\d+))?$/.exec(s.trim());
    if(!m||m[2]&&+m[2]<+m[1])return null;
    if(n>=+m[1]&&n<=+(m[2]||m[1]))hit=true;
  }
  return hit;
}
function problem(scene,m){
  if(!m||!nat(m.total)||!nat(m.defeated)||m.defeated>m.total||m.total===0)return '请露出顶部敌人计数';
  if(m.life===0)return '目标生命已归零';
  if(!scene)return '请先选择关卡';
  if(scene.part==='duel')return '狭路相逢需要先选敌，请用路线页';
  if(matches(field(scene),m.total)!==true)return '总数与所选关卡不符，请核对关卡、紧急或变体';
  if(m.defeated===m.total&&!scene.clock.branch)return '主计数已满，请核对结算或触发分支';
  return '';
}
function rate(m){
  if(m?.paused===true)return 0;
  if(m?.paused===false&&(m.speed===1||m.speed===2))return m.speed;
  return null;
}
function stop(note){return {synced:false,note};}
function follow(scene,prior,frame,anchor=null){
  const {meter:m,at,span=0,live=false}=frame||{};
  const reason=problem(scene,m);
  if(reason)return stop(reason);
  const speed=rate(m);
  if(live){
    if(!Number.isFinite(at)||at<0||!Number.isFinite(span)||span<0||span>700)return stop('截帧耗时异常，请重新校时');
    if(speed==null)return stop('倍速或暂停状态待核，请重新校时');
  }
  const state={synced:true,scene,at,span,speed,live,total:m.total,n:m.defeated};
  if(anchor){
    const {id,seconds}=anchor;
    if(!Number.isFinite(seconds)||seconds<0||seconds>3600)return stop('请填写 0 到 3600 秒');
    const route=id?scene.routes.find(r=>r.event.key===id&&usable(r)):null;
    if(id&&!route)return stop('请重新选择出怪时刻');
    return {...state,id:id||'',time:seconds+(route?.spawn||0),margin:0};
  }
  if(!prior?.synced)return stop(prior?.note||'请在开局或看到指定敌人时校时');
  if(prior.scene!==scene||!live||!prior.live)return stop('画面已切换，请重新校时');
  if(m.total!==prior.total||m.defeated<prior.n)return stop('计数变化异常，请核对关卡并重新校时');
  const dt=(at-prior.at)/1000;
  if(!(dt>0&&dt<=3))return stop('前后两帧间隔异常，请重新校时');
  // Midpoint is an estimate. A speed or pause change can occur anywhere
  // between samples. Do not accumulate fresh capture error at constant rate.
  const margin=prior.margin+Math.abs(speed-prior.speed)*(dt+(span+prior.span)/2000)/2;
  if(margin>2.5)return stop('暂停或变速造成的时间误差已累积，请重新校时');
  const time=prior.time+dt*(prior.speed+speed)/2;
  if(time>7200)return stop('时间超出参考范围，请重新校时');
  return {...state,time,id:prior.id,margin};
}
const usable=r=>!r.event.friendly&&!r.event.pen&&!r.event.optional;
function segments(scene){
  // Each skipped clear or blocking fragment creates a separate local timeline.
  const map=new Map(),clock=scene.clock;
  let index=0,prev=null;
  for(const f of clock.fragments){
    if(prev){
      const w=clock.waves[prev.wave];
      if(prev.wave===f.wave?prev.fragBlock:w?.clear&&w.timeout!==0)index++;
    }
    map.set(f.wave+'/'+f.frag,index);
    prev=f;
  }
  return r=>map.get(r.event.wave+'/'+r.event.frag)??0;
}
function anchors(scene){
  if(!scene||scene.part==='duel')return [];
  return scene.routes.filter(usable).sort((a,b)=>a.spawn-b.spawn);
}
// Project just the display. follow() must keep comparing actual captures.
function forecast(scene,t,ageMs=0){
  if(!scene||!t?.synced||t.scene!==scene)return null;
  if(t.live&&(!Number.isFinite(ageMs)||ageMs<0||ageMs>3000))return null;
  const elapsed=t.live&&ageMs?ageMs*t.speed/1000:0;
  const at=t.time+elapsed,group=segments(scene),routes=anchors(scene);
  const origin=t.id?routes.find(r=>r.event.key===t.id):null;
  const part=origin?group(origin):0;
  const local=routes.filter(r=>group(r)===part);
  const change=routes.find(r=>group(r)>part);
  const offset=origin?.spawn||0;
  const drift=t.margin+(t.live?t.span/1000:0);
  const margin=drift+(origin?origin.event.latest-origin.spawn:0);
  const next=local.filter(r=>r.event.latest>=at-margin-.03);
  const threats=local.filter(r=>r.threat&&!r.incomplete&&Number.isFinite(r.eta)&&
    r.eta+margin+r.event.latest-r.spawn>=at-.03).sort((a,b)=>a.eta-b.eta);
  const door=threats[0]||null;
  const focus=door&&door.eta-at<=15?door:next[0]||door;
  const random=scene.clock.groups.some(g=>!g.manual&&g.affects);
  return {at,margin,offset,part,change,origin,next,door,focus,threats,random,elapsed};
}
// Evaluate the next unblocked route with an otherwise empty board. Reuse
// geometry across captures. Never infer vacancies from the number of slots.
function prepare(scene,route,u){
  const spec=C.descriptor(u);
  const row={...route,visits:route.visits.filter(v=>v.end>v.start),
    index:0,weight:1,phys:scene.view.m.phys,arts:scene.view.m.arts,
    twin:T.twin(scene.board)&&route.enemy.name==='特雷西斯，黑冠尊主'?scene.board:null};
  row.lit=T.light(row,route.eta+5);
  const request={rows:[row],total:1,until:route.eta+5,rides:scene.rides};
  const {slots}=P.alternatives(scene,spec,request);
  return {spec,request,slots:slots.filter(v=>v.tracks.length)};
}
// Plan against the earliest plausible door time. A second pass on the
// chosen tile checks for a *continuous* window, not just a lucky late cast.
const inputTime=panel=>panel.meter?.speed===2 ? .8 : .4;
const frame=t=>Math.ceil(30*t-1e-7)/30;
const viable=(move,r)=>move.indexes.length&&Number.isFinite(move.first)&&move.first<r.eta&&
  (move.pickup==null||move.pickup>move.first);
const catches=move=>move.chokes.includes(0);
function marginFor(loc,at,request,route,prev,holds){
  let slack=0;
  for(let j=1;j<=240;j++){
    const next=frame(at+j/10);
    if(next+.33>=route.eta)break;
    const m=P.mark(loc,{at:next,credits:[]},prev,request,null);
    if(!viable(m,route)||holds&&!catches(m))break;
    slack=j/10;
  }
  return slack;
}
function placement(scene,report,panel,crew,available,wait,ignore,cache,preferBlock=false){
  const r=report.door;
  const lead=inputTime(panel);
  const at=frame(report.at+report.margin+wait+lead);
  if(at+.33>=r.eta)return {pick:null,note:'离目标过近，请先看现有干员技能'};
  const prev={moves:[],rem:[1],held:new Set(),leftCost:0};
  let pick=null;
  let source=null;
  for(const card of available){
    const u=crew.find(v=>v.name===card.name);
    if(!u)continue;
    let batch=cache.get(card.name);
    if(!batch||batch.route!==r||batch.u!==u){
      batch={route:r,u,...prepare(scene,r,u)};
      cache.set(card.name,batch);
    }
    for(const loc of batch.slots){
      if(ignore.has(loc.key))continue;
      const move=P.mark(loc,{at,credits:[]},prev,batch.request,null);
      if(!viable(move,r))continue;
      const score=move.score-(move.first-at)*.001;
      const holds=catches(move);
      // Favor a block with some tolerance to a late tap. Check each tenth
      // because a skill switching stance can close and reopen an interval.
      let tolerant=false;
      if(preferBlock&&holds){
        tolerant=true;
        for(let i=1;i<=Math.round(lead*20);i++){
          const delayed=frame(at+i/10);
          if(delayed+.33>=r.eta){tolerant=false;break;}
          const later=P.mark(loc,{at:delayed,credits:[]},prev,batch.request,null);
          if(!viable(later,r)||!catches(later)){tolerant=false;break;}
        }
      }
      // A high-scoring blocker cannot hold while stunned. Prefer a valid
      // lane outside an unspent caster's circle through this target's ETA.
      const exposure=Bind.danger(scene,loc.pos,at,r.eta,report.spent);
      const edge=exposure?null:Bind.danger(scene,loc.pos,at,r.eta,report.spent,.25);
      const priority=(preferBlock?(tolerant?2:holds?1:0):0)-(exposure?4:edge?0.5:0);
      if(pick&&(pick.priority>priority||pick.priority===priority&&pick.score>=score-1e-8))continue;
      pick={move,score,card,known:!!u.c.known,route:r,holds,lead,wait,priority,exposure,edge};
      source={loc,request:batch.request};
    }
  }
  if(!pick)return {pick:null,note:'没有找到来得及接敌的格子，请检查技能或已有防线'};
  pick.slack=marginFor(source.loc,at,source.request,r,prev,pick.holds);
  pick.latest=at+pick.slack;
  pick.blockAt=pick.holds?source.loc.tracks.find(row=>row.row.index===0)?.at??null:null;
  return {pick,note:''};
}

// Two stable card matches can still disagree about the timer. A pause
// freezes the display, while a speed change may occur anywhere in the gap.
function consistent(a,b,from,to){
  if(!a||!b||a.index!==b.index||!a.name||a.name!==b.name||a.job!==b.job||a.fee!==b.fee||
     !nat(a.ticks)||!nat(b.ticks)||b.ticks>a.ticks)return false;
  if(!from?.live||!to?.live)return false;
  const u=rate(from.meter),v=rate(to.meter);
  const dt=(to.at-from.at)/1000,err=((to.span||0)+(from.span||0))/2000;
  if(u==null||v==null||!(dt>0&&dt<=3)||err<0||err>.7)return false;
  const change=(a.ticks-b.ticks)/10;
  return change+.15>=Math.min(u,v)*(dt-err)&&change-.15<=Math.max(u,v)*(dt+err);
}

// Empty saved squad only. Same card on two consecutive live frames, or a
// single still image. Never use ranking runners-up or infer promotion by DP.
function temporary(panel,book){
  if(!panel?.cards||panel.ambiguous)return [];
  return H.proposed(panel,null).flatMap(({name,duplicate},i)=>{
    const c=panel.cards[i],op=book.units[name];
    if(!name||!op||duplicate||c.steady===false||!c.hit?.accepted||
       !c.job||c.job!==op.job||!nat(c.fee)||c.fee>999||
       (c.cooldown&&(!nat(c.coolTicks)||c.coolTicks>999)))return [];
    return [name];
  });
}
function clocks(panel,crew){
  if(!panel?.cards)return [];
  const clean=H.proposed(panel,{crew:[]});
  const result=[];
  for(const [index,c] of panel.cards.entries()){
    if(!c.cooldown)continue;
    const {name,duplicate}=clean[index];
    const menu=crew.filter(u=>!c.job||u.op.job===c.job).map(u=>u.name);
    const known=!!name&&!!c.hit?.accepted&&!duplicate&&c.steady!==false&&menu.includes(name);
    const ticks=nat(c.coolTicks)&&c.coolTicks<=999?c.coolTicks:null;
    result.push({index,job:c.job,fee:c.fee,ticks,menu,name:known?name:''});
  }
  return result;
}
// Never feed a future card into the immediate action. An explicit match
// is scoped to a single frozen frame. No assumed future income or slots.
function reserve(scene,report,panel,crew,index,match='',ignore=new Set(),cache=new Map()){
  const c=clocks(panel,crew).find(e=>e.index===index);
  const r=report?.door;
  const no=(note,why)=>({pick:null,note,why});
  if(!c)return no('卡位已变，请重新核对部署栏','missing');
  if(c.job==='装置或召唤物')return no('装置或召唤物不套用干员射程','device');
  if(c.ticks==null)return no('冷却秒数未读清，先核对这张卡','time');
  if(!r||r.eta-report.at>24)return no('24 秒内没有确定路线的进门目标','route');
  const left=c.ticks/10-(report.elapsed||0);
  if(left<=0&&report.elapsed>0)return no('本帧冷却可能已结束，请等新画面确认','refresh');
  const wait=left+.1;
  const time=r.eta-report.at-report.margin;
  if(wait+inputTime(panel)+.33>=time)return no('算上操作和落地准备，赶不上这只。先看现有干员或其他手牌。','late');
  if(!nat(panel.slots)||!nat(panel.dp)||!nat(c.fee))return no('先核对费用、空位和卡费','numbers');
  if(!panel.slots)return no('部署位已满，未假定会有干员撤退','slots');
  if(c.fee>panel.dp)return no('还差 '+(c.fee-panel.dp)+' 费，暂不计未来回费','dp');
  if(!c.menu.length)return no('没有同职业队员，请检查编队与职业','crew');
  const name=match||c.name;
  if(!name||!c.menu.includes(name))return no('仅从本局编队中选择这张卡对应的干员','operator');
  const pool=[{name,fee:c.fee,manual:!!match,index}];
  const result=placement(scene,report,panel,crew,pool,wait,ignore,cache,true);
  return {...result,why:result.pick?'future':'geometry'};
}
function suggest(scene,report,panel,crew,only='',ignore=new Set(),cache=new Map()){
  const r=report?.door;
  const no=note=>({note,pick:null});
  if(!r||r.eta-report.at>24)return no('24 秒内没有确定路线的进门目标');
  if(!nat(panel?.dp)||!nat(panel?.slots))return no('先核对右下角费用和空位');
  if(!panel.slots)return no('部署位已满，先看现有干员能否开技能');
  if(!crew?.length)return no('先在本局编队里选人，再看可补的格子');
  const names=crew.map(u=>u.name);
  const clean=H.proposed(panel,{crew:names});
  const valid=clean.flatMap((item,i)=>item.choice?[{name:item.choice,fee:panel.cards[i].fee,manual:false}]:[]);
  const pool=only?valid.filter(c=>c.name===only):valid;
  const chosen=crew.find(u=>u.name===only);
  if(chosen&&!pool.length){
    const hits=clean.flatMap((d,i)=>d.name===only?[panel.cards[i]]:[]);
    if(hits.some(c=>c.cooldown))return no(only+' 疑似冷却，请先核实卡片');
    pool.push({name:only,fee:chosen.v.dp,manual:true});
  }
  if(!pool.length)return no('没有可靠匹配的手牌，可手选队员看假设站位');
  const available=pool.filter(c=>nat(c.fee)&&c.fee<=panel.dp);
  if(!available.length){
    const one=pool.filter(c=>nat(c.fee)).sort((a,b)=>a.fee-b.fee)[0];
    return no(one?one.name+' 还差 '+(one.fee-panel.dp)+' 费'+(one.manual?'（面板估算）':''):'请核对卡片费用');
  }
  return placement(scene,report,panel,crew,available,0,ignore,cache);
}
function storm(scene,report){
  if(scene?.board.id!=='ro4_b_7'||scene.clock.branch||!report||report.part)return null;
  const {at,margin}=report;
  const cycle=Math.max(1,Math.ceil((at-5-margin)/30));
  const lock=30*cycle-at,strike=lock+5;
  return lock>7+margin?null:{lock,strike,uncertain:margin>0};
}
const api={support,earliest,conflict,catalog,reference,field,storm,matches,problem,rate,follow,stop,anchors,forecast,segments,suggest,reserve,clocks,consistent,temporary};
if(common)module.exports=api;
else root.LensWatch=api;
})(globalThis);
