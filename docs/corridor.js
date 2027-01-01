/* Compare mutually exclusive versions of the same unblocked itinerary.
 * Each actor uses its own event key, including identical-looking swords. */
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const S=common?require('./schedule'):root.LensSchedule;
const T=common?require('./transit'):root.LensTransit;
const when=x=>Number(x.toFixed(2))+' 秒';
const preset=69.4;
const special=b=>b.id==='ro4_n_2_2';
const cache=new WeakMap();
function options(scene){
  if(!scene.navigation)return [];
  return scene.board.barriers.flatMap((b,i)=>{
    const k=T.tileKey(b.pos);
    if(!(scene.navigation.present&(1<<i)))return [];
    return [{...b,k,active:!!(scene.navigation.mask&(1<<i))}];
  });
}
function sample(scene,time){
  const live=[],arrived=[],pending=[];
  for(const [i,r] of scene.routes.entries()){
    if(!r.goal||r.event.friendly||r.enter>time)continue;
    if(r.event.conditional){pending.push(r);continue;}
    if(r.eta<=time){arrived.push(r);continue;}
    const visit=r.visits.find(v=>v.start<=time&&time<v.end);
    if(visit)live.push({i,r,visit,tile:S.coord(visit.pos)});
  }
  live.sort((a,b)=>a.r.eta-b.r.eta);
  return {live,arrived,pending};
}
function compare(scene){
  if(cache.has(scene))return cache.get(scene);
  const survey=options(scene);
  const changed=scene.routes.flatMap((r,i)=>{
    if(!r.goal||r.air)return [];
    const closed=T.travel(scene.board,r.event,r.enemy,{navigation:{
      mask:scene.navigation.present,
      initial:scene.navigation.initial,pulse:null}});
    const open=T.travel(scene.board,r.event,r.enemy,{navigation:{mask:0,initial:scene.navigation.initial,pulse:null}});
    if(closed.eta==null||open.eta==null)return [];
    const altered=JSON.stringify(closed.visits.map(v=>v.key))!==JSON.stringify(open.visits.map(v=>v.key));
    if(!altered&&!r.emp&&Math.abs(r.eta-closed.eta)<.001)return [];
    return [{r,i,closed,open,altered,delta:r.eta-closed.eta}];
  });
  const result={survey,changed};
  cache.set(scene,result);
  return result;
}
function caption(scene){
  const {survey}=compare(scene),pulse=scene.navigation?.pulse;
  if(pulse)return 'B4 · '+when(pulse.at)+'引爆 · 留 10 费';
  if(special(scene.board)&&!scene.clock.branch)return survey[0]?.active?'B4 完好 · 首犬绕下路':'B4 已拆 · 首犬走上路';
  return '绕路装置 · 在场 '+survey.filter(b=>b.active).length+'/'+survey.length;
}
function markers(scene,time,index){
  const x=i=>24+(i-scene.region.min+.5)*40,y=i=>24+(i+.5)*40;
  const groups=new Map();
  const {live}=sample(scene,time);
  for(const [a,item] of live.entries()){
    const k=item.visit.key;
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push({...item,n:a+1});
  }
  let html='';
  for(const [k,labels] of groups){
    const [c,r]=T.cell(k),mark=labels.find(z=>z.i===index)||labels[0];
    const hue=mark.i===index?'#ffcd83':'#93ddee';
    const tag=mark.n+(labels.length>1?'+':'');
    html+=`<g transform="translate(${x(c)} ${y(r)})"><circle r="12" fill="#14232d" stroke="${hue}" stroke-width="1.8"/>
      <text fill="${hue}" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="700">${tag}</text></g>`;
  }
  return html;
}
function ui({btn,esc}){
  function summary(scene,time,index){
    const {live,arrived,pending}=sample(scene,time);
    const pulse=scene.navigation.pulse;
    const state=pulse?time>=pulse.opened?'路已开':time>=pulse.at?'引爆中':'路未开':'';
    const list=live.map(({r,i,tile,visit},j)=>`<button data-map="linkRoute" data-key="${i}" class="passer${i===index?' chosen':''}" aria-pressed="${index===i}">
      <b>${j+1}</b><span>${esc(r.enemy.name)}</span><strong>${tile}</strong><small>约 ${when(visit.end)} 离格</small></button>`).join('');
    return `<div class="between"><strong>在途 ${live.length} · 到门 ${arrived.length}</strong><small>${state}</small></div>
      <div class="passers">${list||'<p class="tiny">这一刻没有可定位的在途目标。</p>'}</div>
      ${pending.length?'<p class="tiny">另有 '+pending.length+' 个目标等待清场，未纳入。</p>':''}
      <small>按蓝门中心统计。地图上的加号表示同格还有目标。这里没扣除已击倒的敌人。</small>`;
  }
  function readout(scene,time,index){
    const {survey,changed}=compare(scene);
    const pulse=scene.navigation.pulse;
    const buttons=survey.map(b=>btn('obstacle',S.coord(b.pos)+' '+esc(b.name)+(b.active?pulse?' · 初始在场':' · 在场':' · 已移除'),b.active?'selected':'bare',b.k)).join('');
    const delta=n=>Math.abs(n)<.005?'相同':(n<0?'早 ':'晚 ')+when(Math.abs(n));
    const row=({r,i,closed,open,delta:d})=>`<button data-map="linkRoute" data-key="${i}" class="corrLine${index===i?' chosen':''}">
      <span>${esc(r.enemy.name)}<small>${r.event.conditional?'最早 ':''}${when(r.enter)} 出</small></span>
      <span>${closed.eta.toFixed(1)}</span><span>${open.eta.toFixed(1)}</span><b>${r.eta.toFixed(1)}<small>${delta(d)}</small></b></button>`;
    const core=special(scene.board)&&!scene.clock.branch;
    const details=core?`<div class="corrClock">
      <div class="between"><strong>检查时刻</strong><output id="corrSec">${when(time)}</output></div>
      <input id="corrTime" type="range" min="0" max="${Math.ceil(Math.max(180,...scene.targets.filter(r=>!r.event.conditional).map(r=>r.eta)))}" step=".1" value="${time}" aria-label="检查开局后第几秒">
      <div class="row">${btn('corrTime','首犬','bare',20)}${btn('corrTime','合流','bare',58.8)}${btn('corrTime','截图对照','bare',preset)}${btn('corrTime','第二术师','bare',98.5)}</div>
      <div id="corrSnapshot">${summary(scene,time,index)}</div></div>`:'';
    const hits=changed.filter(z=>z.r.emp).map(({r,i})=>btn('linkRoute',esc(r.enemy.name)+' '+S.coord(T.center(r.emp.pos))+
      (r.emp.immune?' · 免晕':r.emp.waiting?' · 停留重叠':' · 晕 7 秒'),'miniLink',i)).join('');
    const pulses=core?`<div class="empBox"><div class="row">${btn('corrPress','保留',!pulse&&survey[0]?.active?'selected':'bare','hold')}
      ${btn('corrPress','10 秒开','bare',10)}${btn('corrPress','58 秒开','bare',58)}</div>
      <div class="row"><label>引爆秒数 <input id="corrAt" type="number" min="5" max="7200" step="0.01" required value="${pulse?.at??58}"></label>
      ${btn('corrPress','按此时刻重算','bare','input')}</div>
      <small>5 秒后可开，花 10 费。命中需 0.75 秒，路在 1.5 秒后打开。</small>
      ${pulse?`<div class="empTip"><b>${when(pulse.impact)} 命中 · ${when(pulse.opened)} 通路</b>
        <div class="row">${hits||'预估未命中在途目标'}</div>
        <small>按地面目标中心格估算，固定停留与晕眩重叠。试排另算实际阻挡、伤害和费用。</small></div>`:''}</div>`:'';
    const dog=changed.find(q=>q.r.enemy.name==='猎狗pro');
    const note=core&&dog?`<p class="corrNote">首犬 ${when(dog.r.enter)} 从 C1 出，${dog.r.visits.some(z=>z.key===T.tileKey([4,5]))?'经 F5 绕下路':'经 B4 抄上路'}，约 ${when(dog.r.eta)} 到 D7。${dog.delta<-.01?'比保留装置早 '+when(-dog.delta)+'，提前守上路。':'先守第五列，别只看上路。'}</p>`:'';
    return `<div class="corridor"><div class="between"><b>${caption(scene)}</b>${btn('tab','带入站位试排','bare','plan')}</div>
      ${note}<div class="row">${buttons}</div>
      <small>点装置切换开局状态。${core?'知道实际秒数时用定时引爆。':'选“已移除”会从开局重算。'}只影响这次试排。</small>
      ${pulses}${details}
      <h4>无阻挡到门时间 · 秒</h4>
      <div class="corrLine heading"><span>出场目标</span><span>全在</span><span>全拆</span><span>所选</span></div>
      <div class="corrRows">${changed.map(row).join('')||'<small>当前出怪序列未走过受影响的路段。</small>'}</div>
      <p class="tiny">早晚均相对全在。相同秒数也可能改走其他格子。没有计算强行破坏碎石花费的时间。</p>
      ${core?'<details><summary>查看截图对照依据</summary><p>第 69.4 秒来自公开画面的位置反推。紧急作战、B4 在场、忽略攻击与阻挡时，可对照 C2 术师、C5 劝导者、B6 和 D8 刀兵、F5 猎狗。原图的难度与准确时刻未知。不能据此计算胜率。</p></details>':''}</div>`;
  }
  return {readout,summary};
}
const api={preset,special,options,sample,compare,caption,markers,ui};
if(common)module.exports=api;
else root.LensCorridor=api;
})(globalThis);
