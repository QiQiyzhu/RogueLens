/* Profile math on public keyframes. No user stats are assumed to be confirmed. */
(function(root){
'use strict';
const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
const bound=(v,lo,hi,fallback=lo)=>Number.isFinite(v)?Math.min(hi,Math.max(lo,Math.round(v))):fallback;
const preferred={
  '芬':1,'桃金娘':1,'极境':2,'伊内丝':2,'风笛':3,'锏':3,'玛恩纳':3,'耀骑士临光':2,'山':2,
  '棘刺':3,'拉普兰德':2,'乌尔比安':2,'黍':3,'塞雷娅':2,'古米':1,'斑点':1,'蛇屠箱':2,
  '泥岩':2,'维什戴尔':3,'提丰':2,'能天使':3,'寒芒克洛丝':2,'梅':1,'松果':1,'逻各斯':3,
  '妮芙':2,'澄闪':3,'艾雅法拉':3,'荒芜拉普兰德':3,'焰影苇草':3,'纯烬艾雅法拉':1,'铃兰':3,
  '巫恋':2,'缄默德克萨斯':3,'麒麟R夜刀':3,'砾':2,'伊桑':2,'阿斯卡纶':2,'艾拉':3,'新约能天使':3,'蕾缪安':3
};
const fields={hp:99999,atk:9999,def:9999,res:100,dp:99,block:12,speed:600};
const has=(book,name)=>typeof name==='string'&&own(book.units,name);


function moduleChoices(op,c){
  return (op.modules||[]).flatMap(m=>m.ranks.map((values,i)=>{
    const missing=[];
    if(c.phase<m.phase||c.phase===m.phase&&c.level<m.level)missing.push('精'+m.phase+' Lv.'+m.level);
    if(c.trust<m.trust[i])missing.push('信赖 '+m.trust[i]+'%');
    return {id:m.id+'/'+(i+1),code:m.id,level:i+1,name:m.name,values,missing};
  }));
}
function moduleFor(op,c){
  if(!c.module||typeof c.module!=='string')return null;
  return moduleChoices(op,c).find(m=>!m.missing.length&&m.id===c.module)||null;
}

function normalize(book,name,input={}){
  if(!has(book,name))return null;
  const op=book.units[name],c=input&&typeof input==='object'?input:{};
  const phase=bound(c.phase,0,op.phases.length-1,op.phases.length-1);
  const cap=op.phases[phase][0];
  const skills=op.skills.filter(s=>s.phase<=phase).length;
  const skill=skills?bound(c.skill,1,skills,Math.min(skills,preferred[name]||1)):0;
  const limit=skill?Math.min(op.skills[skill-1].ranks.length,[4,7,10][phase]):0;
  const manual={};
  for(const [key,top] of Object.entries(fields)){
    if(Number.isFinite(c.manual?.[key]))manual[key]=bound(c.manual[key],['hp','atk','speed'].includes(key)?1:0,top);
  }
  const ready={phase,level:bound(c.level,1,cap,cap),skill,rank:limit?bound(c.rank,1,limit,Math.min(limit,7)):0,
    trust:bound(c.trust,0,200,0),potential:bound(c.potential,1,1+op.potential.length),
    known:c.known===true,manual};
  const gear=moduleFor(op,{...ready,module:c.module});
  if(gear)ready.module=gear.id;
  return ready;
}

// First frame reaching the cost with passive regeneration and discrete
// +1 SP ticks. A recharge starting after a cast retains deployment phase.
function recharge(need,rate,period=0,elapsed=0,fps=30){
  if(![need,rate,period,elapsed,fps].every(Number.isFinite)||fps<=0)return null;
  if(need<=0)return 0;
  if(!(rate>0))return null;
  const first=Math.ceil(need*fps/rate-1e-7);
  if(!Number.isSafeInteger(first))return null;
  if(!(period>0))return first/fps;
  const count=t=>Math.floor(t/period+1e-8);
  const base=count(elapsed);
  let a=0,b=first;
  while(a<b){
    const mid=a+Math.floor((b-a)/2),t=mid/fps;
    const available=t*rate+count(elapsed+t)-base;
    if(available+1e-8>=need)b=mid;else a=mid+1;
  }
  return b/fps;
}
// 衣卡兹 grants SP once per deployment, three game frames after the
// first skill ends. Pulses keep their phase relative to deployment.
// Extra SP already earned outside the lock (e.g. module hits) can
// complete the cost even before the delayed grant arrives.
const refundDelay=.1;
function refund(s,number){
  return number===1&&s?.type!=='passive'?s?.firstSP||0:0;
}
function rearm(s,elapsed,number=1,fps=30,extra=0){
  if(!s||s.type==='passive'||s.source!=='time')return null;
  const need=s.sp-extra;
  const granted=refund(s,number);
  const wait=n=>recharge(n,s.rate,s.everySP,elapsed,fps);
  if(!granted)return wait(need);
  const first=wait(need-granted);
  if(first==null)return null;
  const delay=Math.ceil(refundDelay*fps-1e-7)/fps;
  if(first>=delay)return first;
  return Math.min(wait(need)??Infinity,delay);
}
// A conditional wait after a fixed first duration, not a second cast
// prediction. Ammo, target checks and manual holds need the replay.
function intervalAfter(u){
  const s=u?.skill;
  if(!(s?.duration>0)||s.ammo||s.max!==1||s.delay==null||s.source!=='time')return null;
  return rearm(s,Math.max(u.freeze||0,s.delay)+s.duration);
}
function skillData(op,c){
  if(!c.skill)return null;
  const a=op.skills[c.skill-1],r=a.ranks[c.rank-1];
  const [initial,sp,duration,range,rate,max]=r;
  const need=Math.max(0,sp-initial);
  const delay=a.type==='passive'?0:a.source==='time'&&rate>0?need/rate:null;
  return {name:a.name,source:a.source,type:a.type,ammo:a.ammo,initial,sp,duration,range,rate,max,need,delay};
}

function profile(book,name,input){
  const c=normalize(book,name,input);
  if(!c)return null;
  const op=book.units[name],p=op.phases[c.phase];
  const ratio=(c.level-1)/Math.max(1,p[0]-1),trust=Math.min(100,c.trust)/100;
  const v={dp:p[8],block:p[9],res:p[10],seconds:p[11],redeploy:p[12],speed:100};
  for(const [i,k] of ['hp','atk','def'].entries()){
    v[k]=Math.round(p[2+i]+(p[5+i]-p[2+i])*ratio)+Math.round(op.trust[i]*trust);
  }
  for(const part of op.potential.slice(0,c.potential-1)){
    for(const key of Object.keys(part))v[key]+=part[key];
  }
  const gear=moduleFor(op,c);
  // Each level is a complete stat line. Only apply the selected line, then
  // apply explicit displayed values once, before in-run multipliers.
  if(gear)for(const [key,value] of Object.entries(gear.values))v[key]+=value;
  Object.assign(v,c.manual);
  const skill=skillData(op,c);
  // An idle liberator neither attacks nor blocks. High tiles do not hold lanes.
  const block=op.high||['librator','stalker'].includes(op.branch)?0:v.block;
  const base=book.ranges[p[1]];
  const active=book.ranges[skill?.range]||base;
  return {name,c,op,v,gear,skill,block,base,active,interval:v.seconds*100/v.speed,
    maxLevel:p[0],cap:Math.min([4,7,10][c.phase],op.skills[c.skill-1]?.ranks.length||0)};
}

function trait(a){
  const {name,op,c}=a;
  const b=op.branch;
  const ranged=op.job==='狙击'||op.job==='术师';
  const healer=op.job==='医疗'&&b!=='incantationmedic'||b==='bard';
  const noAttack=healer||['librator','phalanx'].includes(b);
  const arts=op.job==='术师'||['lordart','artsfghter','slower','ritualist','summoner','underminer','blessing','incantationmedic'].includes(b);
  const aerial=(!noAttack&&ranged&&b!=='bombarder')||
    ['lord','agent','slower','ritualist','summoner','underminer','blessing','incantationmedic','tactician','traper','geek'].includes(b);
  const burstAir=c.skill===3&&['锏','玛恩纳','维什戴尔','麒麟R夜刀','缄默德克萨斯'].includes(name);
  const splash=['aoesniper','splashcaster','bombarder','reaper','stalker','closerange','centurion','chain'].includes(b);
  return {noAttack,healer,arts,aerial,burstAir,splash};
}

// Keep branch-based inference conservative. Named presets can add conditional
// capabilities only when the selected skill and phase allow them.
function tags(a,preset){
  const {name,c,op,block}=a,f=trait(a),t=new Set(preset?.tags||[]);
  const force=(label,ok)=>{if(ok)t.add(label);else t.delete(label);};
  if(!preset){
    if(block>=2)t.add('阻挡');
    if(f.arts&&!f.noAttack)t.add('法伤');
    if(f.splash)t.add('清杂');
    if(f.healer)t.add('生存');
    if(['pioneer','bearer','charger'].includes(op.branch)&&c.skill)t.add('回费');
    if(op.branch==='executor')t.add('快活');
    if(op.branch==='slower')t.add('控场');
  }
  force('对空',f.aerial||f.burstAir);
  if(!block)t.delete('阻挡');
  if(['锏','玛恩纳'].includes(name)&&c.skill!==3)t.delete('清杂');
  if(['维什戴尔','能天使','逻各斯','艾雅法拉','风笛','新约能天使'].includes(name)&&c.skill!==3)t.delete('爆发');
  if(name==='山'&&c.skill!==2)for(const label of ['阻挡','清杂','生存'])t.delete(label);
  if(name==='极境'&&c.skill!==2)t.delete('控场');
  if(name==='伊内丝'&&!c.phase)t.delete('控场');
  if(name==='黍'&&c.skill!==3)t.delete('控场');
  if(name==='拉普兰德'&&c.skill!==2)t.delete('法伤');
  if(name==='铃兰'&&c.skill!==3)t.delete('生存');
  if(name==='巫恋'&&c.skill!==2)t.delete('生存');
  if(name==='缄默德克萨斯'&&c.skill!==3)t.delete('控场');
  if(name==='焰影苇草'&&c.skill!==3)t.delete('清杂');
  if(name==='寒芒克洛丝'&&c.skill!==2)t.delete('爆发');
  if(name==='提丰'&&c.skill!==2)t.delete('清杂');
  if(name==='泥岩'&&c.skill===1)t.delete('清杂');
  if(name==='妮芙'&&c.skill!==2)t.delete('控场');
  return Array.from(t);
}

function clean(book,squad,details){
  const list=Array.isArray(squad)?Array.from(new Set(squad.filter(n=>has(book,n)))).slice(0,100):[];
  return {squad:list,details:Object.fromEntries(list.filter(n=>own(details,n)).map(n=>[n,normalize(book,n,details[n])]))};
}
function describe(a){
  const c=a.c;
  return '精'+c.phase+' Lv.'+c.level+(c.skill?' · S'+c.skill+' '+(c.rank>7?'专'+(c.rank-7):c.rank+'级'):'')+(a.gear?' · '+a.gear.code+' '+a.gear.level+'级':'')+(c.known?'':' · 预设');
}
function readiness(skill){
  if(!skill)return '无主动技能';
  if(skill.type==='passive')return '被动生效';
  if(skill.source==='hit')return '还需 '+skill.need+' 点攻击回复';
  if(skill.source==='hurt')return '还需 '+skill.need+' 点受击回复';
  return skill.delay==null?'按技能机制回复':'部署约 '+Number(skill.delay.toFixed(1))+' 秒后可用';
}
function rotate(cells,dir){
  return cells.map(([x,y])=>dir===1?[-y,x]:dir===2?[-x,-y]:dir===3?[y,-x]:[x,y]);
}
const api={recharge,refundDelay,refund,rearm,intervalAfter,moduleChoices,moduleFor,normalize,profile,trait,tags,has,clean,describe,readiness,rotate,fields};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensOps=api;
})(globalThis);
