/* Read-only reminders. Only the original, uninterrupted encounter can be
 * aligned to the opening clock. Neither a cue nor a portrait proves a tap. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const Watch=common?require('./watch'):root.LensWatch;
const Hand=common?require('./hud'):root.LensHUD;
const S=common?require('./schedule'):root.LensSchedule;
const P=common?require('./planner'):root.LensPlanner;
const EPS=1e-6;
const valid=n=>Number.isFinite(n)&&n>=0;
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const fmt=t=>String(Math.round(t*100)/100);

function counts(scene){
  const clock=scene.clock,totals=Watch.support(clock);
  if(!totals)return {};
  const visible=clock.events.filter(e=>!e.friendly&&!e.pen&&!e.unit.hiddenCount).length;
  // Count checks only veto a plan when this queue is compatible with a
  // published reference. Some bosses have off-queue summons.
  if(!totals.includes(visible)||Watch.matches(Watch.field(scene),visible)!==true)return {};
  const extra=scene.board.id==='ro4_n_2_2'&&clock.groups.find(g=>g.key==='1/0/d1');
  if(!extra)return {visible};
  const choices=extra.options.filter(o=>o.affects).map(o=>o.label);
  return {visible,options:choices};
}

function compile(scene,w,{demo=false,conflict=false,history=false}={}){
  if(!w?.team?.length||!valid(w.until)||!scene?.clock||scene.clock.branch||
     scene.board.duel||['final','duel'].includes(scene.part)||conflict||w.team.some(p=>p.short))return null;
  const cues=[],hazards=[],fighters=w.team.map(p=>p.u);
  const segment=Watch.segments(scene);
  const anchors=Watch.anchors(scene);
  const change=anchors.find(r=>segment(r)>0);
  const pulse=scene.navigation?.pulse;
  const gate=scene.board.id==='ro4_n_2_2';
  const risk=w.earliest?.arrival;
  const until=w.until;
  if(pulse&&valid(pulse.at)&&pulse.at<until){
    cues.push({at:pulse.at,type:'device',name:'震撼装置',cell:S.coord(pulse.pos),pos:pulse.pos,fee:pulse.cost,i:-1});
  }
  for(const [i,p] of w.team.entries()){
    const {m,u}=p;
    if(!valid(m.at)||!m.pos||!P.DIR[m.dir]||m.at>=until)continue;
    const base={name:u.name,i,cell:S.coord(m.pos),dir:P.DIR[m.dir],arrow:P.ARROW[m.dir],
      fee:u.v.dp,skill:u.c.skill,move:m,known:!!u.c.known};
    cues.push({...base,at:m.at,type:'deploy'});
    if(valid(p.end)&&p.end<until&&p.dead)
      hazards.push({at:p.end,text:u.name+' '+base.cell+' 预计离场'});
    const spec=m.spec;
    if(!spec.manual||!spec.canPress||spec.conditional||!u.c.skill)continue;
    // A rotating skill has actual activation ticks. Empty rotations mean
    // no casts occurred, even if the initial proposal contained a time.
    const times=Array.isArray(p.rounds)?p.rounds.map(x=>x.at):
      m.cast==null?[]:[m.cast+(p.stall||0)];
    for(const [j,at] of times.entries()){
      if(!valid(at)||at<m.at-EPS||at>=until-EPS||valid(p.end)&&at>=p.end-EPS)continue;
      const ready=j&&p.rounds?.[j]?.ready;
      const held=j&&valid(ready)&&at-ready>.05?{ready}:{};
      cues.push({...base,at,type:'skill',round:j+1,...held});
    }
  }
  if(!cues.some(c=>c.type==='deploy'))return null;
  for(const b of w.binds||[]){
    const p=w.team[b.slot];
    if(p&&valid(b.start)&&b.start<until)
      hazards.push({at:b.start,text:'枷锁预计选中 '+p.u.name+' '+S.coord(p.m.pos)});
  }
  if(valid(risk)&&risk<until)hazards.push({at:risk,text:'有漏怪风险 · '+w.earliest.r.enemy.name});
  cues.sort((a,b)=>a.at-b.at||a.i-b.i);
  hazards.sort((a,b)=>a.at-b.at);
  const steps=[];
  for(const c of cues){
    const prev=steps.at(-1);
    if(prev&&Math.abs(prev.at-c.at)<EPS)prev.cues.push(c);
    else steps.push({at:c.at,cues:[c]});
  }
  return {kind:'orders',scene,counts:counts(scene),view:scene.view,steps,until,hazards,team:w.team,fighters,demo,history,
    gate,pulse,change,risk,anchors:anchors.filter(r=>!segment(r)),uncertain:fighters.filter(u=>!u.c.known).length};
}
function title(c){
  if(c.type==='device')return '引爆 '+c.cell+' · '+c.fee+' 费';
  if(c.type==='skill')return c.name+' · '+c.cell+' 开 '+c.skill+' 技能'+(c.round>1?' · 第 '+c.round+' 次':'');
  return '下 '+c.name+' · '+c.cell+' '+c.arrow+' 朝'+c.dir+' · '+c.fee+' 费';
}
function locate(sheet,at){
  if(!sheet||!valid(at))return null;
  const steps=sheet.steps;
  let n=steps.findIndex(s=>s.at>at+EPS);
  if(n<0)n=steps.length;
  // Keep the just-due row briefly so capture cadence cannot skip it.
  if(n>0&&at-steps[n-1].at<.85)n--;
  const item=at<sheet.until?steps[n]:null;
  const hazard=sheet.hazards.find(h=>h.at>=at-1&&h.at<=at+10);
  return {n,item,next:item?steps[n+1]:null,delta:item?item.at-at:null,hazard};
}
function read(sheet,report,panel,excluded=new Set(),reason=''){
  const block=note=>({note,blocked:true});
  if(!sheet||!report||!valid(report.at))return block(reason||'待本帧校时');
  if(panel?.ambiguous||!panel?.meter)return block('画面不完整，请重新读取');
  const problem=Watch.problem(sheet.scene,panel.meter);
  if(problem)return block(problem);
  if(sheet.counts.visible&&sheet.counts.visible!==panel.meter.total){
    const extra=sheet.counts.options&&panel.meter.total>sheet.counts.visible?
      '请在第二波核对额外目标（'+sheet.counts.options.join('、')+'）。':'请核对随机组和模式。';
    return block('画面 '+panel.meter.total+'，试排 '+sheet.counts.visible+'。'+extra);
  }
  if(report.part!==0||sheet.change&&report.at+report.margin>=sheet.change.spawn)
    return block('进入待清场时段，开局试排已停止。请按出怪重新校时。');
  if(!valid(report.margin)||report.margin>1.25)return block('累计误差超过 1.25 秒，请重新校时');
  if(valid(sheet.risk)&&report.at>=sheet.risk)return block('已过预估漏怪点，请按场面重新排阵');
  const result=locate(sheet,report.at);
  const hold=note=>({...result,note});
  if(!result.item)return hold('本表动作已结束，请核对剩余敌人');
  const cards=panel.cards||[],guesses=Hand.proposed({cards},null);
  const seen=i=>guesses[i].name&&cards[i].hit?.accepted&&!guesses[i].duplicate&&cards[i].steady!==false;
  for(const p of sheet.team){
    if(p.m.at>=report.at-1||valid(p.end)&&p.end<=report.at)continue;
    if(cards.some((c,i)=>seen(i)&&guesses[i].name===p.u.name&&c.job===p.u.op.job))
      return block(p.u.name+' 仍在部署栏，与试排不符。核对是否漏放或提前退场。');
  }
  const current=result.item.cues;
  if(current.length!==1)return hold('同一时刻有多项动作，逐项核对后操作');
  const action=current[0];
  if(action.type==='skill')return hold('请手动核对在场、技力和异常状态');
  if(!nat(panel.dp))return hold('费用未读清，暂不标格');
  if(panel.dp<action.fee)return hold('本帧还差 '+(action.fee-panel.dp)+' 费');
  if(action.type==='device')return hold('请确认装置仍在场，按计划引爆后才可沿用后续时间');
  if(!nat(panel.slots)||panel.slots===0)return hold(panel.slots===0?'本帧没有部署空位':'部署空位未读清');
  if(excluded.has(action.move.key))return hold(action.cell+' 已排除，请回试排改格');
  const i=cards.findIndex((c,i)=>seen(i)&&guesses[i].name===action.name);
  if(i<0)return hold('未可靠识别 '+action.name+'，暂不标格');
  const card=cards[i];
  if(card.job!==sheet.fighters[action.i].op.job)return hold('职业与试排不符，暂不标格');
  if(card.cooldown)return hold(action.name+' 仍在冷却');
  if(!guesses[i].ready||card.fee!==action.fee)return hold('卡费与试排不符或未读清');
  if(result.delta>6)return hold('手牌相符，距部署 6 秒内再标格');
  return {...result,pick:{card:{name:action.name,fee:card.fee},move:action.move},
    note:'费用、空位和手牌相符，请核对落点和练度'};
}
const api={compile,locate,read,fmt,title};
if(common)module.exports=api;
else root.LensOrders=api;
})(globalThis);
