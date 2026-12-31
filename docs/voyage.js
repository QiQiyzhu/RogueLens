(function(root){
'use strict';

// One entry per exploration. Stage clears are receipts, never independent runs.
const BUILD='0.22.0';
const H=typeof module==='object'&&module.exports?require('./record-terms'):root.RLHistoryTerms;
function tailChoice(rolling,karma,dual){
  const title=H.titles[4*Number(karma)+2*Number(rolling)+Number(!dual)];
  const stage=(dual?KINGS:FIFTH)[Number(rolling)];
  return {title,stage};
}
const TARGETS={'2':'二结局','4':'四结局','24':'双王转四'};
const RESULTS={two:'双王记',four:'遁入阇那',other:'其他结局',loss:'探索失败',quit:'中途放弃',unknown:'未核实'};
const REASONS=['费用不够','早期漏怪','漏飞行单位','主力倒下','输出不足','技能时机','部署顺序','机制没处理','其他'];
const ITEMS=['巴别塔誓言','十戒','片瓣','阿纳萨羯磨','滚动先祖','时与光','无终之钥'];
const KINGS=['朝谒','魂灵朝谒'], FIFTH=['紧急授课','思维矫正',...KINGS], LAST='授法';
const MAX=2000, MAX_EVENTS=180;
function expect(ok,code='format'){if(!ok)throw new Error(code);}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const int=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const member=(obj,v)=>typeof v==='string'&&Object.hasOwn(obj,v);
function begin(id,started,target,mode){
  expect(typeof id==='string'&&/^[0-9a-f]{32}$/.test(id)&&int(started,1,8640000000000000));
  expect(member(TARGETS,target)&&['live','practice'].includes(mode));
  return {id,started,build:BUILD,target,mode,d:18,events:[],floor:1,thought:null,crown:false,box:false};
}
function validate(raw,stages,closed=true){
  expect(object(raw));
  const clean=begin(raw.id,raw.started,raw.target,raw.mode);
  expect(raw.d===18&&typeof raw.build==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(raw.build));
  expect(int(raw.floor,1,6)&&(raw.thought===null||int(raw.thought,0,999)));
  expect(typeof raw.crown==='boolean'&&typeof raw.box==='boolean');
  expect(Array.isArray(raw.events)&&raw.events.length<=MAX_EVENTS);
  Object.assign(clean,{build:raw.build,floor:raw.floor,thought:raw.thought,crown:raw.crown,box:raw.box});
  let prev=raw.started;
  for(const e of raw.events){
    expect(object(e)&&int(e.at,prev,8640000000000000)&&stages.has(e.name));
    expect(typeof e.win==='boolean'&&typeof e.hard==='boolean'&&(!e.hard||stages.get(e.name).hasEmergency));
    expect(Array.isArray(e.items)&&same(e.items,ITEMS.filter(n=>e.items.includes(n))));
    expect(int(e.crew,0,100)&&typeof e.planned==='boolean');
    expect(e.win?e.reason==='':REASONS.includes(e.reason));
    clean.events.push({reason:e.reason,at:e.at,name:e.name,hard:e.hard,win:e.win,items:e.items.slice(),crew:e.crew,planned:e.planned});
    prev=e.at;
  }
  if(closed){
    expect(member(RESULTS,raw.result)&&int(raw.end,prev,8640000000000000));
    Object.assign(clean,{end:raw.end,result:raw.result});
  }else expect(raw.end===undefined&&raw.result===undefined);
  return clean;
}
function append(run,battle,planned=false){
  expect(run&&!run.end&&battle.d===18&&battle.when>=run.started,'mismatch');
  expect(run.events.length<MAX_EVENTS,'limit');
  const items=ITEMS.filter(n=>battle.relics.includes(n));
  const e={reason:battle.win?'':REASONS.includes(battle.reason)?battle.reason:'其他',at:battle.when,name:battle.name,hard:battle.hard,win:battle.win,items,
    crew:(battle.squad||[]).length,planned:!!planned};
  const step=FIFTH.includes(e.name)?5:e.name===LAST?6:Number(battle.depth);
  const floor=int(step,1,6)?Math.max(step,run.floor):run.floor;
  return {...run,floor,events:[...run.events,e]};
}
function receipt(run){
  const wins=run.events.filter(e=>e.win), fives=wins.filter(e=>FIFTH.includes(e.name));
  const fifth=fives[0], six=wins.filter(e=>e.name===LAST);
  const dual=!!fifth&&KINGS.includes(fifth.name);
  const invalid=fives.length>1||six.length>1||!!(fifth&&six.length&&wins.indexOf(six[0])<wins.indexOf(fifth));
  const four=!invalid&&!!fifth&&six.length===1&&![fifth,six[0]].some(e=>e.items.includes('无终之钥'));
  const two=!invalid&&dual&&!run.events.some(e=>e.name===LAST)&&
    !fifth.items.some(n=>['时与光','阿纳萨羯磨','无终之钥'].includes(n));
  return {fifth,dual,invalid,two,four};
}
function assess(run){
  const r=receipt(run);
  const unknown=run.result==='unknown'||(run.result==='two'&&!r.two)||(run.result==='four'&&!r.four);
  const hit=run.target==='2'?run.result==='two'&&r.two:
    run.result==='four'&&r.four&&(run.target==='4'||r.dual);
  return {...r,unknown,hit};
}
function interval(k,n){
  if(!n)return null;
  const p=k/n,z=1.959963984540054,a=z*z/n,d=z*Math.sqrt((p*(1-p)+a/4)/n);
  return [Math.max(0,(p+a/2-d)/(1+a)),Math.min(1,(p+a/2+d)/(1+a))];
}
function stats(rows,target,build=BUILD,active=null){
  const batch=rows.filter(r=>r.target===target&&r.mode==='live'&&r.build===build);
  const checks=batch.map(assess);
  const open=Number(!!active&&active.target===target&&active.mode==='live'&&active.build===build);
  const all=batch.length+open, wins=checks.filter(c=>c.hit).length;
  const unknown=checks.filter(c=>c.unknown).length;
  const ci=interval(wins,all);
  return {all,open,wins,unknown,ci,rate:all?wins/all:null,
    upper:all?(wins+unknown+open)/all:null,
    quits:batch.filter(x=>x.result==='quit').length,losses:batch.filter(x=>x.result==='loss').length,
    other:batch.length-wins-unknown-batch.filter(x=>x.result==='quit'||x.result==='loss').length,
    fifth:checks.filter(c=>c.fifth&&!c.invalid).length,dual:checks.filter(c=>c.dual&&!c.invalid).length,
    planned:batch.filter(x=>x.events.some(e=>e.planned)).length,
    complete:unknown+open===0};
}
function merge(rows,backup,stages,active=null){
  expect(object(backup)&&backup.rogueLensTrips===1&&Array.isArray(backup.trips)&&backup.trips.length<=MAX);
  const index=new Map(),times=new Set();
  for(const raw of [...rows,...backup.trips]){
    const r=validate(raw,stages);
    const old=index.get(r.id);
    if(old){expect(same(old,r),'conflict');continue;}
    expect(active?.id!==r.id&&!times.has(r.started)&&r.started!==active?.started,'conflict');
    index.set(r.id,r);times.add(r.started);
  }
  expect(index.size<=MAX,'limit');
  const ordered=[...index.values()].sort((a,b)=>b.started-a.started);
  const live=ordered.filter(r=>r.mode==='live');
  if(active?.mode==='live')expect(!live.length||live[0].end<=active.started,'conflict');
  for(let i=1;i<live.length;i++)expect(live[i].end<=live[i-1].started,'conflict');
  return ordered;
}


function restore(rows,backup,stages,active=null){
  const pending=backup?.active?validate(backup.active,stages,false):null;
  const merged=merge(rows,backup,stages,active);
  if(!pending)return {trips:merged,active};
  const finished=merged.find(r=>r.id===pending.id);
  if(finished){
    expect(['started','target','mode','build'].every(k=>finished[k]===pending[k]),'conflict');
    return {trips:merged,active};
  }
  expect(!active||same(validate(active,stages,false),pending),'conflict');
  const trips=merge(merged,{rogueLensTrips:1,trips:[]},stages,pending);
  return {trips,active:pending};
}

// Directions depend on the user's confirmed inventory. The preview has no side effects.
function guide(run,bag=[]){
  const want2=run.target!=='4', want4=run.target!=='2', layer=run.floor;
  const has=n=>bag.includes(n), oath=has('巴别塔誓言'), karma=has('阿纳萨羯磨'), petal=has('片瓣');
  const r=receipt(run), dual=!!r.dual, cleared=!!r.fifth, rolling=has('滚动先祖');
  const warnings=[], steps=[], stages=[];
  const add=(tag,title,text,done=false,stage='')=>{
    steps.push({tag,title,text,done,stage});if(stage&&!stages.includes(stage))stages.push(stage);
  };
  if(r.invalid)warnings.push('关底记录重复或顺序有误，先检查本局战斗。');
  if(has('无终之钥'))warnings.push('持有无终之钥，路线将继续。最终以实际结局为准。');
  if(has('时与光'))warnings.push(want4?'时与光会开启另一条六层路线。请核对下一层名称。':'时与光会通向第六层，无法在五层结算双王记。');
  if(!want4&&karma)warnings.push('已有阿纳萨羯磨，打过双王也会通往第六层。');
  if(want4&&run.box&&!petal&&!karma)warnings.push('已选方盒，后续失与得不再提供莲瓣。');
  if(want2&&layer>=3&&!oath&&!run.crown&&!dual)warnings.push('二层已过，请核对是否拿到两份遗愿。没拿到就无法合成誓言。');
  if(want2&&cleared&&!dual)warnings.push('本局五层未打双王，这局不能计为双王路线达标。');
  if(want4&&cleared&&!karma)warnings.push('已过五层。请确认阿纳萨羯磨和六层名称「逍遥兰若」。');
  if(want2){
    add('二层 · 戴冠式','两人为对方戴上冠冕','先解锁「憧憬未来」。在命运所指收下纯白花瓣与无字地契。',run.crown||oath||dual);
    add('二至五层 · 去伪存真','合成巴别塔誓言','一起解读两份遗愿。解读前它们占思维负荷，之后每位干员部署费用 +3。若遇离去者的庭院，查看阿米娅纪念碑可取十戒。',oath||dual);
  }
  if(want4){
    add('失与得 · 三层至少有一处','选一片莲瓣，取得片瓣','内容拓展Ⅰ后完成一次结局，解锁历史重构「置换现实」。避开方盒。拿片瓣会花光锭，后续战斗经验与锭减半，先考虑补强。',petal||karma||r.four);
    const hint=run.thought===null?'请按进入节点后的数量核对。':run.thought<2?'还差 '+(2-run.thought)+' 缕，先留构想。':'已满足消耗条件，别提前花掉。';
    add('狭路相逢 · 五层至少有一处','留 2 缕构想打双莲座',hint+' 轻舟共渡全为飞行单位，打最难的托生莲座 ×2，获胜后选阿纳萨羯磨。未胜可另找节点重试。',karma||r.four,'轻舟共渡');
    if(!karma&&!cleared&&petal&&run.thought!==null&&run.thought<2)warnings.push('狭路相逢需要 2 缕构想，当前还差 '+(2-run.thought)+' 缕。');
    if(!karma&&!cleared&&layer===5)warnings.push('先去狭路相逢拿阿纳萨羯磨，再进五层关底。');
  }
  const planned=want4&&!cleared||karma;
  const pick=tailChoice(rolling,planned,want2);
  const via=r.fifth?.name||pick.stage;
  const trigger=want4&&!karma?'先取得阿纳萨羯磨，再选':'选';
  const route=want2?'需巴别塔誓言。十戒能减半尊主残影的生命。':'如果已有巴别塔誓言，也可打双王转四。';
  const note=cleared?'本次已通过「'+via+'」。':trigger+'「'+pick.title+'」。'+route;
  add('五层 · 尾页',via,note+(want4?' 阿纳萨羯磨使精英和领袖生命 +50%，五层关底还会强化并额外出现莲座。':' 结算前避开时与光、阿纳萨羯磨和无终之钥。'),cleared,via);
  if(want4){
    add('六层 · 逍遥兰若','授法','行商和非战斗节点后，在“外道”和洞天福地之间选路。经去伪存真进授法，提前安排莲座接送的人选，避开无终之钥。',r.four,'授法');
    stages.push('“外道”','洞天福地');
  }
  const priority=step=>step.tag.startsWith('狭路')&&petal&&layer>=4?0:step.tag.startsWith('失与得')&&layer===3?0:1;
  const next=steps.filter(x=>!x.done).sort((a,b)=>priority(a)-priority(b))[0];
  return {steps,warnings,stages,next,via};
}
const api={tailChoice,restore,REASONS,begin,validate,append,receipt,assess,interval,stats,merge,guide,BUILD,TARGETS,RESULTS,ITEMS,FIFTH,MAX,MAX_EVENTS};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.RLVoyage=api;
})(globalThis);
