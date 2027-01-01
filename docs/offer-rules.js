/* Compare the same team and the same opening with a single change in
 * inventory. A time or a stat delta is not a probability of clearing. */
(function(root){
'use strict';
const T=typeof module==='object'&&module.exports?require('./relic-tiers'):root.RLRelicTiers;
const H=typeof module==='object'&&module.exports?require('./offer-guide'):root.LensOfferGuide;
const R=typeof module==='object'&&module.exports?require('./relic-gains'):root.RLGains;
const common=typeof module==='object'&&module.exports;
const Road=common?require('./transit'):root.LensTransit;
const Schedule=common?require('./schedule'):root.LensSchedule;
const Game=common?require('./engine'):root.Engine;
const OpsTime=common?require('./operators'):root.LensOps;
const locked=new Set(R.locked);
const eligible=name=>!!name&&!locked.has(name)&&!T.support.has(name);
const acquisition=new Set([...R.acquisitionOnly,'无主的回忆']);
const bonus=new Map([['沉眠同胞','另获一件藏品'],['笞心魔宝宝','额外获得 8 希望']]);
const suit=name=>R.king.includes(name)?R.king:R.fiend.includes(name)?R.fiend:null;
const time=n=>n==null?'待核对':'+'+Number(n.toFixed(2))+' 秒';

// With an explicit "immediate battle" hypothesis, apply only recorded,
// one-time gains. Trading an item away never reverses a previous gain.
function grantLife(Field,current,name){
  const v=Field.life(current),g=R.gifts[name]||{};
  if(g.shield>0)v.shield='yes';
  if(name==='王命凡形')v.current=v.max=1;
  else if(name==='国王的铠甲')v.current=null;
  else{
    // In rogue_4 the cap increase itself grants the same amount of
    // current life. Any separate healing reward then uses the new cap.
    if(g.maxLife){
      if(v.max!=null)v.max+=g.maxLife;
      if(v.current!=null)v.current+=g.maxLife;
    }
    if(g.life&&v.current!=null)v.current=v.max==null?null:Math.min(v.max,v.current+g.life);
  }
  return Field.life(v);
}
const lifeGain=n=>{
  const g=R.gifts[n];
  return !!(g?.life||g?.maxLife||g?.shield);
};
const stats={attack:['atk','攻击'],hp:['hp','生命'],defense:['def','防御'],resist:['res','法抗'],speed:['speed','攻速']};
const stat=goal=>Object.hasOwn(stats,goal)?stats[goal]:null;
function metric(line,first,goal){
  const key=stat(goal)?.[0];
  return key?line.after.units.find(u=>u.name===first)?.v[key]:
    goal==='skill'?line.after.line.picks[0]?.ready:
    goal==='again'?line.after.line.picks[0]?.again:line.after.line.end;
}
function describeLife(v){
  return (v.current??'?')+'/'+(v.max??'?')+' · '+(v.shield==='yes'?'有护盾':v.shield==='no'?'无护盾':'护盾待核对');
}

function opening(units,a,order,ammoSeconds=null){
  const picks=[];
  let now=0,dp=a.dp,reason='';
  const supply=[];
  for(const name of new Set(order.filter(Boolean))){
    const p=units.find(v=>v.name===name);
    if(!p)continue;
    const cost=p.v.dp,limit=p.capCost;
    if(!reason){
      if(dp==null)reason='起手费未知';
      else if(a.cap==null)reason='起手空位未知';
      else if(picks.length>=a.cap)reason='没有足够空位';
      else if(cost>limit)reason='单人费用超过本关上限';
      else if(dp<cost&&!(p.dpRate>0))reason='缺少自然回费';
    }
    if(!reason){
      // Deployment and ticks share the same time origin. Accumulate
      // whole DP. Do not charge each operator as if it deployed first.
      const ticks=Math.max(0,Math.ceil(cost-dp));
      if(ticks)now+=ticks/p.dpRate;
      dp=Math.min(limit,dp+ticks)-cost;
      supply.push(dp);
    }
    const at=reason?null:now;
    const ready=at==null||p.skill?.delay==null?null:at+Math.max(p.freeze||0,p.skill.delay);
    const ammo=!picks.length&&!!p.skill?.ammo&&p.skill.max===1&&p.skill.source==='time';
    const custom=ammo&&Number.isFinite(ammoSeconds)&&ammoSeconds>=.1&&ammoSeconds<=600;
    const span=custom?Math.ceil(ammoSeconds*30-1e-7)/30:p.skill?.duration;
    const wait=custom&&ready!=null?OpsTime.rearm(p.skill,ready-at+span):OpsTime.intervalAfter(p);
    const again=ready==null||wait==null?null:ready+span+wait;
    picks.push({name,cost,at,ready,again,wait,ammo,custom,reason,dp:reason?null:dp});
  }
  return {picks,end:picks.at(-1)?.at??null,reason,left:supply.at(-1)??null};
}
const keys=[['dp','费用'],['atk','攻击'],['speed','攻速'],['hp','生命'],['def','防御'],['res','法抗'],['redeploy','再部署']];
function changes(before,after){
  const table=[];
  for(const unit of before.units){
    const next=after.units.find(x=>x.name===unit.name);
    if(!next)continue;
    const entries=[];
    const add=(label,x,y,format=String)=>{
      if(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)>1e-6)
        entries.push({label,before:x,after:y,text:label+' '+format(x)+' → '+format(y)});
    };
    for(const [k,label] of keys)add(label,unit.v[k],next.v[k]);
    add('自然暖机',unit.skill?.delay,next.skill?.delay,t=>Number(t.toFixed(2))+' 秒');
    add('待回技力',unit.skill?.need,next.skill?.need);
    const open=u=>Math.round((u.field?.startAtkPct||0)*u.v.atk);
    add('开技首秒额外攻击',open(unit),open(next));
    const beforeWait=OpsTime.intervalAfter(unit),afterWait=OpsTime.intervalAfter(next);
    add('首轮结束后等',beforeWait,afterWait,t=>Number(t.toFixed(2))+' 秒');
    if(beforeWait==null||afterWait==null)
      add('首次结束返还上限',unit.skill?.firstSP||0,next.skill?.firstSP||0,t=>t+' 技力');
    add('初始冻结',unit.freeze,next.freeze,t=>t+' 秒');
    add('每秒回技',unit.skill?.rate,next.skill?.rate);
    if(entries.length)table.push({name:unit.name,known:unit.c.known,entries});
  }
  const stage=[];
  const line=(label,a,b)=>{
    if(a!=null&&b!=null&&a!==b)stage.push(label+' '+a+' → '+b);
  };
  line('起手费',before.a.dp,after.a.dp);
  line('部署位',before.a.cap,after.a.cap);
  const src=before.a.priority[0]||before.a.enemies.find(e=>!e.minor&&e.health>0);
  const dst=src&&after.a.enemies.find(e=>e.name===src.name&&e.index===src.index);
  if(dst)for(const [key,stat] of [['health','生命'],['power','攻击'],['armor','防御']])
    line(src.name+' '+stat,src[key],dst[key]);
  for(const [key,title] of [['arts','法术承伤'],['phys','物理承伤'],['true','真实承伤']]){
    line('敌方'+title+'倍率',Math.round(100*before.a.m[key])+'%',Math.round(100*after.a.m[key])+'%');
  }
  if(before.a.m.enemyHasteDown!==after.a.m.enemyHasteDown){
    const a=before.a.enemies.find(e=>e.power>0&&e.interval>0&&!e.minor);
    const b=a&&after.a.enemies.find(e=>e.name===a.name&&e.index===a.index);
    if(b?.interval){
      line(a.name+' 攻速',a.attackSpeed,b.attackSpeed);
      line(a.name+' 普攻间隔',Number(a.interval.toFixed(2))+' 秒',Number(b.interval.toFixed(2))+' 秒');
    }
  }
  if(before.a.m.sarkazPct!==after.a.m.sarkazPct){
    const race=before.a.enemies.filter(e=>e.sarkaz&&e.health>0);
    if(race.length)line('对萨卡兹物法倍率（'+race[0].name+'等）',
      100+before.a.m.sarkazPct+'%',100+after.a.m.sarkazPct+'%');
  }
  if(before.a.m.spineDef!==after.a.m.spineDef){
    const n=before.a.clock;
    if(n?.mode.spines?.length||n?.devices.some(d=>d.thorn))
      line('年代之刺 防御',Game.spineArmor(before.a.m),Game.spineArmor(after.a.m));
    const a=before.a.enemies.find(e=>e.name==='饮泣之刺');
    const b=after.a.enemies.find(e=>e.name==='饮泣之刺');
    if(a&&b)line('饮泣之刺 防御'+(a.optional?'（随机）':''),a.armor,b.armor);
  }
  return {table,stage};
}
function related(name,bag){
  const group=suit(name);
  const extra=[];
  if(group){
    const count=bag.filter(n=>group.includes(n)).length;
    const prefix=group===R.king?'国王':'魔王';
    extra.push(prefix+'套共 '+count+' 件。'+(count===3?'交出后低于三件，核对套装效果':'注意目标生命条件'));
  }
  if(['美愿时代的留恋','死仇时代的恨意','希望时代的涂鸦'].includes(name))extra.push('时代藏品有特殊转化选项，先看事件文字');
  if(name==='坎诺特印记')extra.push('会影响后续购买和交换时的希望');
  return extra;
}
function create({Engine,Field,Ops,db,book,rules}){
  const stages=new Map(db.stages.map(v=>[v.name,v])),cards=new Map(db.cards.map(v=>[v.name,v]));
  const items=new Map(db.relics.map(v=>[v.name,v]));
  function snapshot(s,bag,opts,ore){
    const field=Field.config(s.field,rules);
    if(opts.life!==undefined)field.life=Field.life(opts.life);
    if(opts.inspiration!==undefined)field.inspiration=opts.inspiration;
    const state={...s,ore,relics:bag,field};
    const a=Engine.advise(stages.get(s.name),cards.get(s.name),state,db,[]);
    const units=Field.roster(Ops,book,rules,state,a);
    const order=opts.order??units.slice(0,2).map(x=>x.name);
    const line=opening(units,a,order,opts.ammoSeconds);
    return {a,units,line,ore,field,report:Field.condition(field.life,rules,bag)};
  }
  function compare(state,mode,labels,settings={}){
    if(!['choice','exchange'].includes(mode)||!stages.has(state.name))throw new Error('请先选择关卡和比较方式');
    const swap=mode==='exchange';
    const names=labels.filter(n=>items.has(n)&&!T.support.has(n));
    const seen=new Set(),duplicates=new Set();
    for(const name of names){
      const k=T.slot(name);
      if(seen.has(k))duplicates.add(k);
      seen.add(k);
    }
    const safe=names.filter(n=>!duplicates.has(T.slot(n))&&(!swap||eligible(n)));
    const bag=swap?T.plan(state.relics,safe).next:T.unique(state.relics);
    const gold=Engine.clamp(settings.ore??state.ore,0,999);
    const before=snapshot(state,bag,settings,gold);
    const lines=labels.map((name,index)=>{
      if(!items.has(name)||T.support.has(name))return {name,index,blocked:'请核对藏品名称'};
      if(swap&&!eligible(name))return {name,index,blocked:'图鉴标记不可交换，请核对选项'};
      if(duplicates.has(T.slot(name)))return {name,index,blocked:'同系列出现多次，请核对'};
      const same=state.relics.find(k=>T.slot(k)===T.slot(name));
      if(!swap&&same)return {name,index,blocked:'背包已有 '+same+'，请核对'};
      const relics=swap?bag.filter(n=>n!==name):T.plan(bag,[name]).next;
      const gift=R.gifts[name]||{};
      const projected=!swap&&lifeGain(name)&&settings.immediate===true;
      const override=projected?{...settings,life:grantLife(Field,before.field.life,name)}:settings;
      const after=snapshot(state,relics,override,Math.min(999,gold+(swap?0:gift.gold||0)));
      const delta=changes(before,after);
      const preview=swap?before:after;
      const detail=related(name,preview.a.relics.map(x=>x.name));
      const todo=new Set(preview.units.flatMap(u=>u.ignored.filter(w=>w.startsWith(name+' · '))));
      const notes=[];
      if(name==='文学的开端'&&!preview.a.enemies.some(e=>e.sarkaz))notes.push('本关已知敌人没有萨卡兹标签');
      if(name==='雕词錾刀'&&+preview.a.fx.thorns===0)notes.push('当前预览没有已定位的刺');
      if(rules[name]?.some(x=>x.startAtkPct))notes.push('只加开技后的前 1 秒。没在窗口内出手就没有这次加成');
      if(rules[name]?.some(x=>x.firstSP))notes.push('首次技能结束后等 0.1 秒回技，溢出不保留，阻回中失效');
      if(name==='老蒲扇'&&preview.units.length){
        const n=new Set(preview.units.map(u=>u.op.job)).size;
        notes.push('当前编队 '+n+' 个不同职业，攻击 +'+n*10+'%');
      }
      if(!swap&&lifeGain(name)){
        if(projected){
          notes.push('立刻开战按 '+describeLife(after.field.life)+' 试算');
          if(gift.maxLife)notes.push('上限和当前生命各加 '+gift.maxLife+(gift.life?'，再回复 '+gift.life+' 点，最多回到上限':''));
          if(name==='国王的铠甲')notes.push('转换后剩余目标生命需在游戏内核实');
        }else notes.push('未推算获取后的生命或护盾变化');
      }
      if(swap&&bonus.has(name))notes.push('换出奖励 · '+bonus.get(name));
      if(swap&&acquisition.has(name))notes.push('获取时结算，未发现需持有的战斗加成');
      if(!swap&&gift.gold&&(after.a.m.speed||before.a.m.speed))
        notes.push('试算含新得源石锭，确认后请按余额更新源石锭');
      if(same&&same!==name)notes.push('按截图版本 '+name+' 计算，当前背包为 '+same);
      if(swap&&name!=='坎诺特印记'&&bag.includes('坎诺特印记'))notes.push('持有坎诺特印记，另有 1 希望');
      if(!swap&&suit(name))detail[0]=detail[0].split('。')[0];
      if(!swap&&rules[name]?.some(x=>x.when)){
        const which=Field.condition(after.field.life,rules,[name]);
        if(!which.unknown.length)notes.push(which.off.length?'条件未满足':
          after.report.active.includes(name+'（三件套）')?'本件使三件套生效':'条件已满足');
      }
      const held=preview.a.relics.find(x=>x.name===name);
      const calculated=!!(rules[name]?.length||Object.keys(held?.m||{}).length||name==='惧傲之谜');
      const kind=bonus.has(name)?'bonus':acquisition.has(name)?'spent':'held';
      return {name,index,kind,calculated,delta,after,notes:[...notes,...detail,...todo],
        tip:H.notes[name]||'',gifts:H.gain(R,name),original:same};
    });
    const hasInspiration=[...bag,...safe].some(n=>rules[n]?.some(r=>r.inspiration))
      ||before.field.band==='escort';
    const reports=lines.filter(x=>x.after).map(x=>x.after.report);
    const set=key=>[...new Set(reports.flatMap(report=>report[key]))];
    const needs=[...new Set([...set('needs'),...before.report.needs])];
    const missing=swap?before.report.unknown:set('unknown');
    const canProject=!swap&&needs.length>0&&safe.some(lifeGain);
    const report={...before.report,needs,unknown:missing};
    const lifePending=needs.length>0&&(missing.length>0||
      needs.some(x=>x!=='shield')&&report.error||settings.invalidLife===true);
    return {bag,lines,before,mode,hasInspiration,report,lifePending,canProject,unknown:before.units.filter(u=>!u.c.known).map(u=>u.name)};
  }
  return {compare};
}
function advise(result,goal='start'){
  const {lines,mode,before}=result;
  const all=lines.filter(v=>!v.blocked);
  if(!all.length)return {title:'先核对藏品',reason:'请选出至少一个有效物品。'};
  if(mode==='exchange'){
    const special=all.filter(v=>v.kind==='bonus');
    const pure=all.filter(v=>v.kind==='spent');
    const set=special.length?special:pure;
    if(set.length)return {
      title:(special.length?'可考虑换出 · ':'先看已结算项 · ')+set.slice(0,3).map(v=>v.name).join('、'),
      reason:(special.length?'交出该物品还有额外奖励。':'这些物品的主要收益在获取时结算。')+
        '换回哪件未知，先检查其他物品的持续效果。',indices:set.map(v=>v.index)};
    return {title:'先比较交出后损失',reason:'没有识别到只在获取时结算的选项。未计入的触发效果也可能是通关关键。'};
  }
  if(lines.length!==2||all.length!==2)return {title:'请核对左右两件',reason:'两项都确认后才比较。'};
  if(!before.units.length||!before.line.picks.length)return {title:'先看藏品效果',reason:'选好队伍后能按实际费用和技能比较。'};
  if(result.lifePending)return {title:'先核对目标生命或护盾',
    reason:'下方暂时只算能确认的部分。补全触发条件后再比较。'};
  const [a,b]=all;
  const first=before.line.picks[0].name;
  const gap=before.line.picks.length>1?'两人到位':'第一人入场';
  const get=(line,g)=>metric(line,first,g);
  const value=(g,v)=>stat(g)?String(v):time(v);
  const name=g=>stat(g)?first+'面板'+stat(g)[1]:g==='skill'?first+'首次技能就绪':g==='again'?first+'第二轮就绪':gap;
  const allGoals=['start','skill',...Object.keys(stats),'again'];
  const objective=allGoals.includes(goal)?goal:'start';
  const wins=[];
  for(const g of allGoals){
    const x=get(a,g),y=get(b,g);
    if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x-y)<1e-6)continue;
    const better=(stat(g)?x>y:x<y)?0:1;
    wins.push({g,better,detail:name(g)+'，'+all[better].name+' '+value(g,better?y:x)+'，'+all[1-better].name+' '+value(g,better?x:y)});
  }
  const top=wins.find(v=>v.g===objective);
  const other=wins.find(v=>v.g!==objective&&(!top||v.better!==top.better));
  const missing=all.some(line=>!Number.isFinite(get(line,objective)));
  if(result.hasInspiration&&!before.field.inspiration)
    return {title:'先确认这场是否用灵感',reason:'当前仅计入可确认的部分。选择「用了」或「没用」后再比较取舍。'};
  if(missing&&objective==='again'&&before.line.picks[0].ammo&&!before.line.picks[0].custom)
    return {title:first+'第二轮时刻待核对',reason:'请填从第一次开技到弹药全部打完用了多少游戏秒，范围 0.1 到 600。不确定时可先留空。'};
  if(missing&&objective==='again')return {title:first+'第二轮时刻待核对',
    reason:'需要首人能入场，且是持续时间固定的单次自回技能。弹药、接敌回技和永久技能请看实际消耗或回放。'};
  if(!top)return {title:name(objective)+(missing?'暂时无法比较':'相同'),
    reason:other?other.detail+'。':'再看下方的触发条件、队伍和敌方面板。'};
  const priority=stat(objective)?'提高'+first+stat(objective)[1]:objective==='skill'?'让'+first+'早开技能':objective==='again'?'让'+first+'第二轮更早就绪':'优先铺场';
  return {title:priority+'，选「'+all[top.better].name+'」',
    reason:top.detail+'。'+(other?other.detail+'。':''),indices:[top.better]};
}
function arrivals(view,events,lo,hi){
  const cells=new Map();
  for(const event of events){
    const path=view.board?.paths[event.path];
    if(!path||path.pen||!path.goal||event.friendly||event.optional||event.pen||event.sec>=hi)continue;
    const unit=Game.unitStats(view,event.id);
    if(!unit||!(unit.move>0))continue;
    const r=Road.travel(view.board,event,unit);
    if(!r.threat||!Number.isFinite(r.eta))continue;
    const cell=Schedule.coord(r.end),name=r.enemy.name;
    const key=name+'|'+cell,type=r.eta>=lo-1e-7&&r.eta<hi-1e-7?'cross':'future';
    if(type==='future'&&event.sec<lo-1e-7)continue;
    const k=type+'|'+key;
    const x=cells.get(k)||{type,cell,name,n:0,earliest:r.eta,last:r.eta};
    x.n++;x.earliest=Math.min(x.earliest,r.eta);x.last=Math.max(x.last,r.eta);
    cells.set(k,x);
  }
  return [...cells.values()].sort((l,r)=>l.earliest-r.earliest);
}
// Keep lower-bound events separate from deterministic spawn windows. The
// map timing does not establish when a particular enemy reaches an operator.
function between(result,goal='start'){
  if(result.mode!=='choice'||result.lines.length!==2||result.lines.some(t=>t.blocked)
    ||stat(goal)||result.lifePending||(result.hasInspiration&&!result.before.field.inspiration))return null;
  const [a,b]=result.lines;
  const mark=x=>metric(x,result.before.line.picks[0]?.name,goal);
  const x=mark(a),y=mark(b);
  if(!Number.isFinite(x)||!Number.isFinite(y)||x===y)return null;
  const lo=Math.min(x,y),hi=Math.max(x,y);
  const clock=result.before.a.clock;
  if(!clock||!clock.events?.length)return null;
  // A changed variant, hidden group or timing schedule has no shared clock.
  if(![a,b].every(l=>{
    const other=l.after.a.clock;
    return other?.events.length===clock.events.length&&other.events.every((q,i)=>{
      const e=clock.events[i];
      return q.key===e.key&&q.unit?.name===e.unit?.name&&q.sec===e.sec&&q.latest===e.latest&&
        q.friendly===e.friendly&&q.optional===e.optional&&q.conditional===e.conditional;
    });
  }))return null;
  const events=clock.events.filter(e=>!e.friendly&&!e.optional&&!e.pen&&e.unit?.name&&
    e.sec>=lo-1e-7&&e.sec<hi-1e-7);
  const groups=new Map();
  for(const e of events){
    const name=e.unit.name;
    const group=groups.get(name)||{name,n:0,first:e.sec,last:e.sec,conditional:false};
    group.n++;group.first=Math.min(group.first,e.sec);group.last=Math.max(group.last,e.sec);
    group.conditional||=!!e.conditional||e.latest!==e.sec;
    groups.set(name,group);
  }
  const [left,right]=[a,b].map(v=>arrivals(v.after.a,v.after.a.clock.events,lo,hi));
  return {lo,hi,count:events.length,arrivals:JSON.stringify(left)===JSON.stringify(right)?[left]:[left,right],groups:[...groups.values()].sort((p,q)=>p.first-q.first)};
}
const api={grantLife,stat,metric,create,opening,advise,eligible,changes,time,between};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensOfferRules=api;
})(globalThis);
