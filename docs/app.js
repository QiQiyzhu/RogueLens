'use strict';
const RT=window.RLRelicTiers;
const D={...window.FACTS,relics:window.FACTS.relics.concat(RT.devices)};
const E=window.Engine, $=id=>document.getElementById(id);
const Book=window.RLProfiles,Ops=window.LensOps,FX=window.LensField,EffectData=window.RLEffects;
const repo='https://github.com/QiQiyzhu/RogueLens';
const bridge=location.hostname==='roguelens.local'&&window.chrome?.webview;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=x=>x==null?'—':Number(x).toLocaleString('zh-CN');
const percent=x=>Math.round(100*x)+'%';
const b=(a,t,cl='',v='')=>`<button data-action="${a}" data-v="${esc(v)}" class="${cl}">${t}</button>`;
const link=(url,t,cls='')=>`<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${t} ↗</a>`;
const opts=(values,current,label=x=>x)=>values.map(v=>`<option ${String(v)===String(current)?'selected':''} value="${esc(v)}">${esc(label(v))}</option>`).join('');
const range=n=>Array.from({length:n},(_,i)=>i);
const STAGE=new Map(D.stages.map(x=>[x.name,x])), CARD=new Map(D.cards.map(x=>[x.name,x])), RELIC=new Map(D.relics.map(x=>[x.name,x]));
const REASONS=window.RLVoyage.REASONS;
const load=(k,f)=>{try{return JSON.parse(localStorage.getItem('rl2:'+k))??f;}catch{return f;}};
function save(k,v){try{localStorage.setItem('rl2:'+k,JSON.stringify(v));return true;}catch{toast('本机存储不可用，请在关闭前导出备份');return false;}}
const baseState=()=>({name:'坏邻居',d:15,depth:0,hard:false,roles:{},block:0,cost:0,age:'',tech:false,cluster:false,confusion:false,relics:[],ore:0,other:'',otherHard:false,otherDepth:0,squad:[],field:FX.config(null,EffectData),details:{},inferred:[]});
let state=Object.assign(baseState(),load('state',{})),records=load('log',[]);
if(!STAGE.has(state.name)) state=baseState();
Object.assign(state,Ops.clean(Book,state.squad,state.details));
let floor='全', screen='play', view, savedNotice='',timer, currentScan=[], otherPicker=false, noteKey='';
const art=()=>{
  let paths='';
  for(let i=0;i<20;i++){
    const p=range(90).map(j=>{
      const t=j/89,x=480*t,z=(u,w)=>Math.exp(-(((t-u)/w)**2));
      const y=173+5.1*i-(108-i*2)*z(.63+i*.005,.123)-67*z(.88-i*.004,.09)-47*z(.34,.1)+5*Math.cos(t*39-i/8);
      return (j?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);
    }).join('');
    paths+=`<path d="${p}" opacity="${.57-i*.018}"/>`;
  }
  return `<svg class="art" aria-hidden="true" viewBox="0 0 480 250" preserveAspectRatio="none" fill="none" stroke="${state.hard?'#ffa495':'#ffb276'}" stroke-width="1"><defs><linearGradient id="fade"><stop stop-color="white" stop-opacity="0"/><stop offset=".56" stop-color="white"/></linearGradient><mask id="m"><rect width="480" height="250" fill="url(#fade)"/></mask></defs><g mask="url(#m)">${paths}<path d="M194 224 L297 73 344 128 413 67" stroke-dasharray="3 5" opacity=".8"/><path d="M297 63l9 10-9 10-9-10Z" fill="#f8b989" /><circle cx="297" cy="73" r="22" opacity=".45"/><path d="M297 15v42M297 90v48M271 73h-27M323 73h27" opacity=".42"/></g></svg>`;
};
const stageIcon=kind=>`<svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.35" aria-hidden="true"><path d="M9 1 17 9l-8 8-8-8Z"/>${kind==='险路恶敌'?'<path d="m5 7 4 5 4-5M9 5v7"/>':'<path d="m6 10 3-4 3 4"/>'}</svg>`;
function toast(t){$('toast').hidden=false;$('toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3200);}
function dialog(title,body,focus){
  $('modalTitle').textContent=title;$('modalBody').oninput=null;$('modalBody').innerHTML=body;
  if(!$('modal').open)$('modal').showModal();
  if(focus)$(focus)?.focus();
}
const closeModal=()=>$('modal').close();
function changeScreen(next){
  screen=next;
  for(const k of ['play','log','about','voyage'])$(k).hidden=next!==k;
  document.querySelectorAll('nav button').forEach(n=>n.classList.toggle('active',n.dataset.screen===next));
  if(next==='voyage')voyage.render();else if(next==='log')logView();else if(next==='about')about();else main();
  window.scrollTo(0,0);
}
const showFloor=s=>s.floor==='?'?'特殊节点':'第 '+s.floor+' 层';
const depthField=(stage,depth)=>`<label class="pair">实际层数<select id="depth">${opts(range(8),depth,i=>i?'第 '+i+' 层':stage.category==='狭路相逢'?'暂按第 5 层':'自动 · '+stage.floor)}</select></label>`;
function stageList(q,filter,compare=false){
  const blankTitle=q.trim()==='「」';
  q=E.normalize(q);
  const matches=D.stages.filter(s=>{
    if(blankTitle&&s.name!=='「」')return false;
    if(compare&&s.name===state.name)return false;
    if(filter==='首领'&&s.category!=='险路恶敌')return false;
    if(filter==='特'&&s.floor!=='?')return false;
    if(!['全','首领','特'].includes(filter)&&!s.floor.includes(filter))return false;
    return !q||E.normalize(s.name+s.category).includes(q)||s.enemies.some(e=>E.normalize(e.name).includes(q));
  });
  let html='',last='';
  for(const s of matches){
    const key=s.category+' · '+showFloor(s);
    if(key!==last)html+=`<div class="group"><span>${key}</span></div>`;
    last=key;
    const count=records.filter(x=>x.name===s.name).length;
    html+=b(compare?'chooseOther':'stage',stageIcon(s.category)+esc(s.name)+`<small>${count?count+' 战':s.name===state.name?'◀':''}</small>`,'stage '+(s.name===state.name?'on':''),s.name);
  }
  return html||'<div class="empty">当前筛选下无结果<br>试试更短的关名或敌人名</div>';
}
function list(){
  $('floors').innerHTML=['全','1','2','3','4','5','6','首领','特'].map(i=>b('floor',i,i===floor?'selected':'',i)).join('');
  $('list').innerHTML=stageList($('query').value,floor);
}
function changeBattle(name,hard=state.hard){
  if(name!==state.name||hard!==state.hard)state.field=FX.battle(state.field,EffectData,state.relics,true);
  state.name=name;
}
function setStage(name,urgent=false){
  const s=STAGE.get(name);if(!s)return;
  changeBattle(name,!!urgent&&!!s.hasEmergency);state.hard=!!urgent&&!!s.hasEmergency;state.depth=s.category==='狭路相逢'?voyage.duelFloor():0;
  if(state.other===name)state.other='';
  closeModal();if(screen!=='play')changeScreen('play');else main();
  if(!$('list').querySelector('.on')){floor='全';$('query').value='';list();}
  $('list').querySelector('.on')?.scrollIntoView({block:'nearest'});
  window.scrollTo(0,0);
}
function routeUrl(){
  const p=new URLSearchParams({stage:state.name,n:String(state.d)});
  if(state.hard)p.set('hard','1');
  if(state.depth)p.set('floor',state.depth);
  if(STAGE.has(state.other)){
    p.set('vs',state.other);
    if(state.otherHard)p.set('urgent','1');
    if(state.otherDepth)p.set('floor2',state.otherDepth);
  }
  return 'https://qiqiyzhu.github.io/RogueLens/#'+p.toString();
}
function readRoute(){
  if(bridge || !location.hash || location.hash.length>800)return;
  const p=new URLSearchParams(location.hash.slice(1)), s=STAGE.get(p.get('stage'));

  if(!s&&['choice','exchange','life'].includes(p.get('demo'))){
    offerUI.open(p.get('demo'),true);
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  if(!s&&p.get('demo')==='history'){
    closeModal();changeScreen('voyage');voyage.review(true);
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  if(!s&&['detour','shackle'].includes(p.get('demo'))){
    closeModal();tryDetour(p.get('demo')==='shackle');
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  if(!s&&p.get('demo')==='imprint'){
    closeModal();tryImprint();
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  if(!s&&['watch','ready','gate'].includes(p.get('demo'))){
    closeModal();reader.example(p.get('demo')==='ready'?85:0,p.get('demo')==='gate'?'拆东补西':'授法');
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  if(!s&&['hand','belt'].includes(p.get('demo'))){
    closeModal();reader.show(p.get('demo')==='belt'?'belt':'hud');
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  if(!s&&['sermon','quilon','sweep','storm','thunder','late','recover','hold','front','bind','chain','sky','early','meet'].includes(p.get('demo'))){
    const id=p.get('demo');
    closeModal();sermonUI.open(id==='sermon'?true:id==='quilon'?'power':id);
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  if(!s&&['crown','relay','truth','finish','guard'].includes(p.get('demo'))){
    closeModal();crownUI.open(p.get('demo'));
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  if(!s&&p.get('demo')==='lotus'){
    closeModal();tryLotus();
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  const target=p.get('goal');
  if(Object.hasOwn(window.RLVoyage.TARGETS,target)&&!s){
    closeModal();voyage.preview(target);changeScreen('voyage');
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    return;
  }
  if(!s)return;
  const other=STAGE.get(p.get('vs'));
  const depth=(s,k)=>s&&(s.floor==='?'||s.floor.includes('/'))&&/^[1-7]$/.test(p.get(k))?Number(p.get(k)):0;
  changeBattle(s.name,!!s.hasEmergency&&p.get('hard')==='1');state.hard=!!s.hasEmergency&&p.get('hard')==='1';state.depth=depth(s,'floor');
  if(/^(?:[0-9]|1[0-8])$/.test(p.get('n')))state.d=+p.get('n');
  state.other=other&&other!==s?other.name:'';
  state.otherHard=!!state.other&&!!other.hasEmergency&&p.get('urgent')==='1';
  state.otherDepth=depth(other,'floor2');
  closeModal();floor='全';$('query').value='';changeScreen('play');
  $('list').querySelector('.on')?.scrollIntoView({block:'nearest'});
  try{history.replaceState(null,'',location.pathname+location.search);}catch{}
  toast('已打开分享关卡，沿用本机队伍与收藏品');
}
function shareRoute(){
  dialog('分享选关链接',`<p>包含关名、难度、模式、层数与对比关。接收者沿用自己的配置。队伍、收藏品、战绩、笔记和截图都不会写入链接。</p>
    <input class="wide" id="shareUrl" aria-label="分享链接" readonly value="${esc(routeUrl())}">
    <p class="tiny" id="shareHint">复制后可发给朋友，或贴在攻略下方。</p>${b('copyRoute','复制链接','primary wide')}`,'shareUrl');
  $('shareUrl').select();
}
function stagePicker(compare){
  otherPicker=compare;
  dialog(compare?'选择另一条路线':'查找关卡',`<input class="wide" id="qstage" type="search" placeholder="关卡或敌人名称" aria-label="查找关卡"><div class="scrollList" id="stagePick">${stageList('','全',compare)}</div>`,'qstage');
}
const modeChoice=(s,on,action)=>s.hasEmergency?`<div class="split">${b(action,'普通',!on?'chosen':'','normal')}${b(action,'紧急',on?'chosen danger':'','hard')}</div>`:`<span class="tag">${s.category}</span>`;
const metric=(label,val)=>`<div><label>${label}</label><b>${esc(val??'—')}</b></div>`;
function hero(a){
  $('brief').className=a.hard?'hard':'';
  $('brief').innerHTML=art()+`<div class="between"><span class="minor">${a.s.code}　 /　 ${showFloor(a.s)}　 /　 N${a.d}</span>${modeChoice(a.s,a.hard,'mode')}</div>
    <h1 id="stageName">${esc(a.s.name)}</h1>
    <p class="heroCaption">${esc(a.card?.risk||a.priority.map(e=>e.name).join('、')||'参考敌方情报与阵容能力进行判断')}</p>
    <div class="metrics">${metric('起始费用',a.dp)}${metric(a.entrants?'可宣告人数':'初始部署位',a.entrants||a.cap)}${metric('敌人数参考',a.mode.enemyCount)}${metric('层数倍率',a.depth?'×'+a.g.toFixed(2):'待设')}</div>`;
}
const tagSet=a=>`<div class="tags">${a.tags.map(t=>{
  const check=t==='阻挡'&&a.requiredBlock;
  return b(check?'checkBlock':'cycle',(a.roles[t]===1?'✓ ':a.roles[t]===-1?'− ':'? ')+(check?'挡 '+check:t),'tag '+(a.roles[t]===1?'yes':a.roles[t]===-1?'no':''),t);
}).join('')}</div>`;
const step=(no,title,p)=>`<div class="step"><span>${no}</span><div><h3>${title}</h3><p>${esc(p)}</p></div></div>`;
const similar=(a)=>records.filter(x=>x.name===a.s.name&&x.d===a.d&&x.hard===a.hard&&x.depth===a.depth);
const shortStats=h=>h.n?h.win+' 过 / '+(h.n-h.win)+' 败':'暂无记录';
function tactics(a){
  const {card,history:h}=a;
  const prior=similar(a).find(x=>!x.win&&x.note);
  const focus=a.missing[0]||a.unknown[0]||a.tags[0];
  const base=card?.plan||E.GUIDE[focus];
  const advice=a.blockers.length?a.blockers.join(' · '):a.missing.length?'缺少 '+a.missing.join('、'):a.unknown.length?'点标签核对能力，挡数请按接敌时的空余位填写':'仍需检查练度、技能周期与站位';
  let hard=a.hard?[a.mode.note,card?.hard].filter(Boolean).join('。').replace(/。。/g,'。'):'';
  $('tactics').innerHTML=`<div class="between"><div class="verdict tone${a.level}"><i class="pulse"></i>${a.label}</div>${b('compare','＋ 对比另一关','bare')}</div>
    ${tagSet(a)}<div class="tiny">${esc(advice)}</div>
    ${a.fx.age||state.confusion?`<div class="note"><b>${esc([a.fx.age,state.confusion?'思维混乱':''].filter(Boolean).join(' · '))}</b>　${a.cost?'首选需 '+a.cost+' 费　':''}当前预览刺数 ${esc(a.fx.thorns??'待查')}<br><small>${esc(a.fx.details[0])}</small></div>`:''}
    ${a.missing.length?`<div class="note hazard">${esc(E.GUIDE[focus])}</div>`:''}
    ${a.hard?`<div class="note hazard"><b>紧急变化</b>　${esc(hard||'本关有紧急变体，进场前请核对敌人资料。')}<br><small>${['hp','attack','defense'].map((k,i)=>['生命','攻击','防御'][i]+' '+(a.mode[k+'Pct']!=null?a.mode[k+'Pct']+'%':'待核实')).join('　·　')}（相对普通）</small></div>`:''}
    ${step('01',card?'这关怎么开':'优先核对',base)}
    ${!a.s.hasEmergency&&card?.hard?step('02','机制提醒',card.hard):''}
    ${step(!a.s.hasEmergency&&card?.hard?'03':'02','进场前再看一眼',a.alerts[0]||card?.hard&&a.hard&&E.GUIDE[focus]||E.GUIDE[a.tags[1]||focus])}
    ${a.alerts.length>1?`<details><summary class="tiny">还有 ${a.alerts.length-1} 条机制提示</summary>${a.alerts.slice(1).map(x=>`<p class="tiny">${esc(x)}</p>`).join('')}</details>`:''}
    ${h.failures.length?`<div class="note"><b>这里曾因${esc(h.failures[0][0])}失利 ${h.failures[0][1]} 次。</b>${prior?'<br>上次笔记　'+esc(prior.note):''}</div>`:''}
    <div class="line"></div><div class="footlinks"><span>${card?'关卡攻略 · 机制推演':'通用建议 · 按敌人推断'}</span>
    ${b('share','分享选关','bare')} ${link(a.s.prts,'PRTS 关卡')} ${link(a.s.tomimi,'地图与路线')}${a.s.karmaPrts?link(a.s.karmaPrts,'变体'):''}</div>`;
}
const compareCard=(a,i)=>`<div class="item"><b>${esc(a.s.name)}</b>　<small>${showFloor(a.s)}</small>
  <div class="tip">${modeChoice(a.s,a.hard,i?'otherMode':'mode')}</div>
  <p class="tone${a.level}">${a.label} · ${a.missing.length} 缺项</p><div class="tiny">${a.tags.map(t=>(a.roles[t]===1?'✓':a.roles[t]===-1?'−':'?')+(t==='阻挡'&&a.requiredBlock?'挡'+a.requiredBlock:t)).join('　')}</div>
  <p>${esc(a.card?.risk||a.alerts[0]||'对照敌人表选择')}</p>
  <div class="tiny">${a.dp??'—'} 费 · ${a.cap??'—'} 位 · ${shortStats(a.history)}</div>${i?b('swap','查看这关 →','bare'):''}</div>`;
function compare(a){
  const box=$('comparison'),s=STAGE.get(state.other);box.hidden=!s;if(!s)return;
  const c=E.advise(s,CARD.get(s.name),{...state,depth:state.otherDepth||0,hard:state.otherHard},D,records);
  const order=v=>v.blockers.length*10+v.missing.length*3+Number(v.gap>0);
  const delta=order(a)-order(c);
  const conclusion=[a,c].some(v=>v.s.name==='「」'||v.s.category==='狭路相逢')?'剧情关和随机敌组不能直接对比，请先核对实际机制。':delta?'按已确认的短板，优先看「'+(delta>0?c.s.name:a.s.name)+'」。':'已知缺口没有拉开差距，请对照两关的威胁和战绩。';
  box.innerHTML=`<div class="between"><h2>路线比较</h2>${b('clearOther','收起 ×','bare')}</div><div class="grid2">${compareCard(a,0)}${compareCard(c,1)}</div><p class="note">${esc(conclusion)}${a.unknown.length+c.unknown.length?' 有未确认项，结论可能变化。':''}</p><details><summary class="tiny">比较依据</summary><p class="tiny">只排已知缺口。每个硬缺口 10 分、每项缺失 3 分，起手费用不够加 1 分。硬缺口指明确缺对空且有飞行威胁、遇到高阻挡要求但缺阻挡、费用不足又缺回费。分数越低越优先，不代表通关概率。</p></details>`;
}
function wave(a){
  const w=window.LensSchedule.opening(a.clock),node=$('timing');node.hidden=!w;
  if(node.hidden)return;
  const top=Math.max(...w.bins),i=w.bins.indexOf(top);
  const bars=w.bins.map((n,j)=>`<div class="bar ${n===top?'peak':''}" title="${j*5}–${j*5+5} 秒 · ${n} 条" style="height:${n?n/top*72:0}%">${n?'<span>'+n+'</span>':''}</div>`).join('');
  node.innerHTML=`<div class="between"><h2>开局 90 秒</h2><span class="tiny">${a.hard?'紧急':a.board?.karma?'羯磨变体':'普通'} · ${w.partial?'待清场部分省略':'参考节奏'}</span></div>
    <div class="tip">首个参考事件约 ${w.firstSec} 秒　·　${5*i}–${5*i+5} 秒最密集，${top} 条</div>
    <div class="wave" role="img" aria-label="每五秒参考出怪数 ${w.bins.join(', ')}">${bars}</div>
    <div class="scale">${range(7).map(x=>'<span>'+x*15+'s</span>').join('')}</div>
    <div class="between" style="margin-top:10px">${b('clock','出怪计时 →')}${b('sandbox','试算爆发时机','selected')}</div><details><summary class="tiny">以出场时刻计，不是接敌时间</summary><p class="tiny">每格 5 秒，按当前变体的默认分支统计。需等待清场的后续波次已省略。随机、条件分支、清场速度和年代会改变结果。该表不计入胜率。${link('https://github.com/SusieGlitter/arknights-timeline','时间表来源')}</p></details>`;
}

let clockTimer,clockState;
function stopClock(){
  clearInterval(clockTimer);
  clockState=null;
}
function clockNow(){
  return Math.max(0,Math.min(90,clockState.at+(clockState.paused?0:(performance.now()-clockState.anchor)*clockState.speed/1000)));
}
function clockSeek(at,paused=clockState.paused,speed=clockState.speed){
  clockState.at=E.clamp(at,0,90);clockState.anchor=performance.now();
  clockState.paused=paused||at>=90;clockState.speed=speed;
  clockState.last=-1;
  renderClock();
}
function clockPanel(){
  const w=window.LensSchedule.opening(view.clock);if(!w)return;
  stopClock();
  clockState={at:0,anchor:performance.now(),paused:true,speed:1,last:-1,plan:E.briefing(w,view)};
  dialog(state.name+' · 前 90 秒',`<div class="between clockHead">
    <b id="clockTime" class="num"></b><div class="row"><button id="tickSpeed" data-action="speed" aria-label="切换一倍或二倍速"></button><button id="tickToggle" class="selected" data-action="tick"></button></div>
  </div>
  <input id="clockRange" class="wide" type="range" min="0" max="90" step="1" value="0" aria-label="调整参考时间">
  <div class="between">${b('nudge','−5 秒','','-5')}${b('seek','回到起点','bare',0)}${b('nudge','+5 秒','',5)}</div>
  <div id="clockRows"></div>
  <div id="clockBins">${clockState.plan.map(r=>b('seek',r.sec+'s<small>'+r.count+' 个</small>','',r.sec)).join('')}</div>
  <p class="tiny">${w.partial?'仅部分事件。':''}普通版出场时间参考。开战时手动同步，游戏暂停或变速时也请调整这里。单击时间格可跳转并暂停。敌人走到防线需要额外时间，实际波次可能提前或延后。</p>`);
  $('clockRange').oninput=ev=>clockSeek(+ev.target.value,true);
  renderClock();
  clockTimer=setInterval(renderClock,100);
}
function renderClock(){
  if(!clockState||!$('modal').open||!$('clockTime')){stopClock();return;}
  const c=clockState, sec=clockNow(),i=Math.floor(sec/5);
  if(sec>=90){c.at=90;c.paused=true;}
  $('clockTime').textContent=String(Math.floor(sec/60)).padStart(2,'0')+':'+String(Math.floor(sec%60)).padStart(2,'0');
  $('clockRange').value=String(Math.floor(sec));
  $('tickToggle').textContent=sec>=90?'再看一次':c.paused?(sec===0?'开战计时':'继续'):'暂停';
  $('tickSpeed').textContent=c.speed+'×';
  if(c.last===i)return;
  c.last=i;
  const line=(r,title)=>`<div class="item"><div class="between"><b>${title} · ${r.sec}–${r.sec+5} 秒</b><small>${r.count} 个</small></div><p>${esc(r.label||'这一格没有保留的出场记录。')}</p></div>`;
  const next=c.plan.slice(i+1).find(x=>x.count);
  const alert=c.plan.slice(i).find(x=>x.cues.length);
  $('clockRows').innerHTML=(i===18?'<div class="note">90 秒参考结束，后续请按实际战况判断。</div>':
    line(c.plan[i],'当前')+(next?line(next,'接下来'):'<p class="tiny">后面没有保留的出场记录。</p>'))+
    (alert?`<div class="note"><b>${alert.sec}–${alert.sec+5} 秒</b>　${esc(alert.cues.join(' · '))}</div>`:'');
  for(const t of document.querySelectorAll('#clockBins button')){
    t.classList.toggle('selected',Number(t.dataset.v)===i*5);
    t.classList.toggle('past',Number(t.dataset.v)<i*5);
  }
}

let budget=load('budget',{ready:10,rate:2,extra:3,duration:15});
function sandbox(){
  const w=window.LensSchedule.opening(view.clock);if(!w)return;
  const slider=(id,title,min,max,step)=>`<label class="pair" for="p${id}">${title}<b id="pv${id}" class="num"></b></label><input type="range" class="wide" min="${min}" max="${max}" step="${step}" id="p${id}" value="${budget[id]}">`;
  dialog(state.name+' · 开局压力试算',`<p>从你的阵容估一下，每 5 秒能处理几名普通敌人？让工具帮你比较不同的爆发起点。</p>
    <div class="note" id="pResult"></div>
    ${slider('ready','首位输出就绪时间（秒）',0,60,1)}
    ${slider('rate','常态清杂量 / 5 秒',0,12,1)}
    ${slider('extra','技能期间额外清杂量 / 5 秒',0,12,1)}
    ${slider('duration','技能持续时间（秒）',5,40,5)}
    <details><summary>这个结果怎么读？</summary><p class="tiny">以 5 秒为一段，把每条出怪事件当成同样的工作量。各段积压 = 上一段积压 + 本段事件 − 可处理量，下限为 0。就绪前无输出，首段按实际时长折算。尝试所有完整的单次技能窗口，先最小化最高积压，再比较累计积压和最后一格积压。并列时选最早起点。</p>
    <p class="tiny">这是排队压力的假设实验，只看当前分支的统计出场节奏。没有地图行走时间、个体血量、技能冷却、阻挡与随机事件。请按路线延迟调整，结果不代表漏怪或胜率。</p></details>${b('close','完成','primary wide')}`);
  function calc(){
    for(const k of ['ready','rate','extra','duration']){
      budget[k]=+$('p'+k).value;$('pv'+k).textContent=budget[k];
    }
    const {base,best,improves}=E.pressure(w.bins,budget);
    const title=improves?'建议试算 '+best.start+'–'+(best.start+budget.duration)+' 秒的爆发窗口':!best?'剩余时间放不下完整技能':'这组假设下无需提前交爆发';
    const fmt=x=>Math.round(x*10)/10;
    const chart=(c,cl)=>`<div class="spark ${cl}" aria-label="${c.map(fmt).join(', ')}">${c.map((v,i)=>`<i title="${(i+1)*5}s · ${fmt(v)}" style="height:${100*v/Math.max(1,base.peak)}%"></i>`).join('')}</div>`;
    $('pResult').innerHTML=`<b class="accent">${title}</b><p>不交技能 · 峰值积压 ${fmt(base.peak)}</p>${chart(base.curve,'')}
      ${best?`<p>单次爆发 · 峰值积压 ${fmt(best.peak)}</p>${chart(best.curve,'after')}`:''}
      <div class="scale"><span>0</span><span>30s</span><span>60s</span><span>90s</span></div>
      <div class="tiny">${w.partial?'部分事件 · ':''}以关卡计时为起点。图示压力变化，不含敌人走到防线的时间。</div>`;
    save('budget',budget);
  }
  $('modalBody').oninput=calc;calc();
}

function intel(a){
  const rows=(minor)=>a.enemies.map((e,i)=>e.minor!==minor?'':`<tr><td>${b('sim',esc(e.name),'',i)}<small>${[(a.fx.age==='魔王'||e.tagScale>1)&&e.sarkaz?'萨卡兹':'',e.flying?'空中':e.airPhase?'可升空':'',e.transport?'带走干员':'',e.minBlock>1?'挡'+e.minBlock:'',e.unblockable?'不受阻挡':'',e.rank==='普通'?'':e.rank].filter(Boolean).join(' ')}</small></td><td>${num(e.health)}</td><td>${num(e.power)}</td><td>${num(e.armor)}</td><td>${e.resistance??'—'}</td></tr>`).join('');
  const table=v=>`<div class="table"><table><thead><tr><th>敌人</th><th>生命</th><th>攻击</th><th>防御</th><th>法抗</th></tr></thead><tbody>${v}</tbody></table></div>`;
  const min=rows(true),core=rows(false);
  $('intel').innerHTML=`<div class="between"><h2>敌人面板估算</h2>${b('sim','单体试算 ↗','bare',Math.max(0,a.enemies.findIndex(x=>!x.minor)))}</div>
    <p class="tiny">点击名字试算击杀时间。候选名单可能包括其他分支或变体。${a.fx.age==='魔王'?'标有「萨」的单位已计入攻击增益。':''}</p>
    ${core?table(core):''}${min?`<details ${!core?'open':''}><summary class="tiny">随机、可选与其他单位</summary>${table(min)}</details>`:''}
    <details><summary class="tiny">查看倍率、假设与未计算项</summary>
    <p class="tiny">层数系数为 (1 + ${E.GROWTH[a.d]}%) 的 ${a.depth} 次方，作用于攻击和生命。${a.d<=2?'敌方生命 ×'+[0.8,0.85,0.9][a.d]+'。':''}${a.d>=4?'精英及领袖生命额外 ×1.2。':''}${a.d>=7?'精英及领袖攻击额外 ×1.1。':''}${a.d>=10?'部署位减 1。':''}未考虑动态技能、词条、部分特殊分支及游戏取整。面板数值为近似值，未核实的紧急修正按基础值估算。</p></details>`;
  $('foot').innerHTML=`<span>资料快照　${D.source}</span>${link('https://prts.wiki/w/萨卡兹的无终奇语','主题规则')}${link(repo,'项目源码')}`;
}
const attackTypes={phys:'物理',arts:'法术',true:'真实'};
let attacker=load('attacker',{kind:'phys',atk:1500,interval:1,count:1,brand:false});
function simulate(i){
  const e=view.enemies[i];if(!e)return;
  dialog('单体伤害试算',`<div class="row">${b('simPrev','‹','',i)}<select id="unit" aria-label="目标敌人">${opts(range(view.enemies.length),i,j=>view.enemies[j].name)}</select>${b('simNext','›','',i)}</div>
    <p class="tiny">N${view.d} · ${esc(state.name)} · ${view.hard?'紧急':'普通'}　血量 ${num(e.health)} / 防御 ${num(e.armor)} / 法抗 ${e.resistance??'—'}</p>
    <label class="pair">伤害类型<select id="kind">${opts(Object.keys(attackTypes),attacker.kind,k=>attackTypes[k])}</select></label>
    <label class="pair">每段攻击（已含技能倍率）<input id="atk" type="number" min="1" max="1000000" value="${attacker.atk}"></label>
    <label class="pair">攻击间隔（秒，未计攻速藏品）<input id="interval" type="number" min="0.01" step=".01" max="120" value="${attacker.interval}"></label>
    <label class="pair">每次段数<input id="count" type="number" min="1" max="100" step="1" value="${attacker.count}"></label>
    ${view.d>=14?`<label class="pair">敌人处于年代印痕中<input type="checkbox" id="brand" ${attacker.brand?'checked':''}></label>`:''}
    ${e.rangeGuard?`<label class="pair">伤害来源在 2 格外（物法减伤 80%）<input type="checkbox" id="far" ${attacker.far?'checked':''}></label>`:''}
    ${e.interval!=null&&e.power>0?`<p class="tiny">攻速 ${e.attackSpeed} · 基础攻击间隔 ${Number(e.interval.toFixed(2))} 秒${view.m.enemyHasteDown?' · 已计眼熟的雕像':''}，不含技能及动作延迟。</p>`:''}
    ${e.tagScale>1?'<p class="tiny">文学的开端 · 对核实带萨卡兹标签的目标，物理与法术伤害按 ×'+e.tagScale+' 估算。</p>':''}
    ${e.armorStart?'<p class="tiny">戈渎不语 · 初始防御额外 +3000。假设每段都独立造成伤害，命中后减少 100 防御，最多 30 次。未计队友提前破防。</p>':''}
    <div class="note" id="result"></div><p class="tiny">首击从 0 秒计，连续命中同一静止目标，不含前摇、技能空窗、天赋、护盾、回复和转阶段。物法最低伤害按 5% 简化；速度藏品按基础攻速 100 估算。只比较这一组假设。</p>
    ${b('close','完成','primary wide')}`);
  const calc=()=>{
    if(['atk','count','interval'].some(k=>!$(k).value||!$(k).validity.valid)){$('result').textContent='请输入范围内的有效数值';return}
    attacker={kind:$('kind').value,atk:+$('atk').value,interval:+$('interval').value,count:+$('count').value,far:!!$('far')?.checked,brand:!!$('brand')?.checked};
    save('attacker',attacker);
    const v=E.trial(e,view,attacker);
    $('result').innerHTML=v?`<b class="accent">${v.cycles} 次攻击　约 ${v.sec.toFixed(2)} 秒</b><br>${v.lastHit==null?'每段 ≈ '+num(v.hit)+'　持续秒伤 ≈ '+num(Math.round(v.dps)):'首段 ≈ '+num(v.hit)+'　末段 ≈ '+num(v.lastHit)}${view.m.speed?'　攻速 +'+view.m.speed:''}`:'该单位缺少可用于试算的数值。';
  };
  $('modalBody').oninput=ev=>{if(ev.target.id!=='unit')calc();};calc();
}
$('modal').addEventListener('close',()=>{if(!$('modal').open){$('modalBody').oninput=null;stopClock();}});
let seenRoster=[];
const crew=window.LensCrew({book:Book,M:Ops,presets:D.roster,E,$,dialog,b,esc,opts,range,link,stateOf:()=>state,
  onCommit(result){Object.assign(state,result);closeModal();main();$('notice').hidden=true;}
});
function roster(openFromScan=false){crew.open(state,openFromScan?seenRoster:[]);}

const lineup=window.LensLineup({stateOf:()=>state,viewOf:()=>view,book:Book,Ops,FX,db:EffectData,dialog,$,opts,esc,b});
const atlasUI=window.LensAtlasUI({$,esc,stateOf:()=>state,viewOf:()=>view,lineup,roster});
const crownUI=window.LensCrownUI({$,esc,opts,read:()=>state,
  make:s=>E.advise(STAGE.get(s.name),CARD.get(s.name),s,D,[]),
  roster:(s,v)=>FX.roster(Ops,Book,EffectData,s,v),
  example:kind=>{
    const demo={...baseState(),name:'朝谒',d:18,depth:5,ore:40,tech:true,relics:['金酒之杯','《大静谧》']};
    demo.field.growth={atk:30,def:30,hp:30};demo.field.band='spear20';
    const damage=kind==='truth'?[
      ['Mon3tr',3,'XAH-X/3'],['维娜·维多利亚',3,'AFT-X/3'],['阿米娅',3,'CCR-Y/3'],
      ['歌蕾蒂娅',2,'HOK-Y/3'],['安洁莉娜',3,''],['玛恩纳',3,'LIB-X/3'],['逻各斯',3,'CCR-D/3']
    ]:[
      ['歌蕾蒂娅',2,'HOK-Y/3'],['安洁莉娜',3,''],['维什戴尔',3,'BOM-X/3'],
      ['逻各斯',3,'CCR-D/3'],['蕾缪安',3,'DEA-Y/3'],['玛恩纳',3,'LIB-X/3'],['提丰',3,'SIE-X/3']
    ];
    if(kind==='guard')damage.push(['砾',2,''],['红',2,'']);
    for(const [name,skill,module] of damage){
      demo.squad.push(name);
      demo.details[name]=Ops.normalize(Book,name,{phase:2,level:90,rank:10,trust:100,potential:6,skill,module,known:true});
    }
    return demo;
  }});
const sermonUI=window.LensSermonUI({$,esc,opts,read:()=>state,hand:plan=>reader.show('hud',plan),
  make:s=>E.advise(STAGE.get(s.name),CARD.get(s.name),s,D,[]),
  roster:(s,v)=>FX.roster(Ops,Book,EffectData,s,v),
  example:sky=>{
    const demo={...baseState(),name:'授法',d:18,depth:6,ore:40,tech:true,
      relics:['金酒之杯','《大静谧》','阿纳萨羯磨']};
    demo.field.growth={atk:30,def:30,hp:30};demo.field.band='spear20';
    const names=[
      ['Mon3tr',3,'XAH-X/3'],['逻各斯',3,'CCR-D/3'],['维什戴尔',3,'BOM-X/3'],
      ['蕾缪安',3,'DEA-Y/3'],['玛恩纳',3,'LIB-X/3'],['伊内丝',2,''],['伊桑',2,''],
      ['阿米娅',3,'CCR-Y/3'],['维娜·维多利亚',3,'AFT-X/3'],['夜莺',3,''],['煌',2,''],sky?['能天使',3,'']:['黍',3,'']
    ];
    if(sky)demo.relics.push('老蒲扇','镶金骨骰','“复仇者”');
    for(const [name,skill,module] of names){
      demo.squad.push(name);
      demo.details[name]=Ops.normalize(Book,name,{phase:2,level:90,rank:10,trust:100,potential:6,skill,module,known:true});
    }
    return demo;
  }});
function tryDetour(bind=false){
  const demo={...baseState(),name:'拆东补西',depth:2,hard:true,d:18,
    squad:['维什戴尔','焰影苇草','香草','斑点','砾','安赛尔']};
  if(bind)Object.assign(demo,window.LensDecision.bindTeam(Ops,Book));
  const view=E.advise(STAGE.get(demo.name),CARD.get(demo.name),demo,D,[]);
  atlasUI.detour(demo,view,bind);
}
function tryImprint(){
  const demo={...baseState(),d:18,depth:4,name:'争议频发',tech:true,
    squad:['伊内丝','逻各斯','维什戴尔','山','锏','提丰','黍','夜莺'],relics:['文学的开端','雕词錾刀','眼熟的雕像']};
  for(const name of demo.squad)demo.details[name]=Ops.normalize(Book,name,
    {phase:2,level:90,trust:100,potential:1,skill:['伊内丝','山'].includes(name)?2:3,rank:10,known:true});
  const view=E.advise(STAGE.get(demo.name),CARD.get(demo.name),demo,D,[]);
  atlasUI.imprint(demo,view);
}
function tryLotus(){
  const demo={...baseState(),name:'轻舟共渡',d:18,depth:5,relics:['片瓣']};
  demo.field.growth={atk:30,def:30,hp:30};
  const view=E.advise(STAGE.get(demo.name),CARD.get(demo.name),demo,D,[]);
  atlasUI.example(demo,view);
}
function fxLoad(x){
  return {field:FX.config(x.field,EffectData),age:E.ERAS.includes(x.age)?x.age:'',confusion:x.confusion===true,cluster:x.cluster===true,tech:x.tech===true};
}
function readSettings(){
  return {field:lineup.read(),age:$('run_age').value,confusion:$('run_confusion').checked,cluster:$('run_cluster').checked,tech:$('run_tech').checked};
}

function upgrades(){
  const cfg=FX.config(state.field,EffectData);
  const bands={'':'未选或无面板加成',spear15:'矛头 / 异想天开 · 攻击与生命 +15%',
    spear20:'强化矛头 · 攻击与生命 +20%',escort:'魂灵护送 II · 再部署条件减 12 秒'};
  return `<div class="develop">
    <div class="between"><b>历史重构</b><div class="row"><button class="bare" id="devEmpty">清零</button><button class="selected" id="devFull">三项 30%</button></div></div>
    <div class="devInputs">${Object.entries({atk:'攻击',def:'防御',hp:'生命'}).map(([k,t])=>
      `<label>${t} +%<input id="dev_${k}" type="number" inputmode="numeric" min="0" max="30" step="1" value="${cfg.growth[k]}"></label>`).join('')}</div>
    <small>填写历史重构的面板增益。首次使用按 0% 计，新开一局保留这三项与重构部署位。</small>
    <label class="pair">分队增益<select id="squadBonus">${opts(Object.keys(bands),cfg.band,k=>bands[k])}</select></label>
    <label class="pair">入场前使用灵感<select id="inspired">${opts(['','yes','no'],cfg.inspiration,k=>k==='yes'?'已使用':k==='no'?'未使用':'未知，不套用')}</select></label>
    <small>强化矛头需要 N9 及以上、已点亮对应节点，不能与集群同时选择。异想天开的同类效果按实际情况填。</small>
  </div>`;
}
function freshRun(){
  return {...baseState(),tech:state.tech,field:FX.persistent(state.field,EffectData)};
}

function runSettings(){
  const checkbox=(k,t)=>`<label class="pair">${t}<input type="checkbox" id="run_${k}" ${state[k]?'checked':''}></label>`;
  dialog('年代、分队与历史重构',`<p>按本局地图显示选择。N${state.d} 默认使用${view.fx.phase}规则。</p>
    <label class="pair">当前年代<select id="run_age">${opts(E.ERAS,state.age,n=>!n?'无':n==='悖论'?n:n+'年代')}</select></label>
    ${checkbox('confusion','思维混乱')}${checkbox('tech','已解锁历史重构部署位 +1')}${checkbox('cluster','有集群分队的部署位 +2')}
    ${upgrades()}${lineup.inputs()}<div id="runPreview" class="note"></div>
    <p class="tiny">思维阻滞时先整理思绪，无法直接进入下一节点。N18 混乱会影响干员攻击与回技。请在本局面板核对。</p>
    ${b('applyRun','应用到本局','wide primary')}`);
  $('modalBody').oninput=()=>{
    const settings=readSettings(),cfg=settings.field,chosen=FX.squadMode(cfg,state.d,settings.cluster);
    $('modalBody').querySelector('[data-action="applyRun"]').disabled=lineup.lifeCheck(cfg);
    $('squadBonus').querySelector('option[value="spear20"]').disabled=state.d<9||settings.cluster;
    if(chosen!==cfg.band){$('squadBonus').value=chosen;cfg.band=chosen;}
    const fx=E.modifiers(state.d,settings,view.mode),more=FX.extras(cfg,state.d,settings.cluster);
    fx.details.push(...more.used,...more.ignored);
    const signed=v=>(v>0?'+':'')+v;
    $('runPreview').innerHTML=`<b>单人费用 ${signed(fx.cost)}　部署位 ${signed(fx.cap)}</b>`+
      (fx.details.length?fx.details.map(x=>`<p>${esc(x)}</p>`).join(''):'<p>未启用额外修正。</p>')+
      `<p class="tiny">仅列本面板的变化。已选收藏品和难度另计。</p>`;
  };
  window.LensLifeUI.bind($('modalBody'),()=>$('modalBody').oninput());
  for(const [id,v] of [['devFull',30],['devEmpty',0]]){
    $(id).onclick=()=>{
      for(const k of ['atk','def','hp'])$('dev_'+k).value=v;
      $('modalBody').oninput();
    };
  }
  $('modalBody').oninput();
}
function team(a){
  $('team').innerHTML=`<div class="between"><h2>本局配置</h2>${voyage.ongoing()?b('tripOpen','整局进度','bare'):b('reset','新一局','bare')}</div>
    <label class="pair">直面魂灵<select id="difficulty">${opts(range(19).reverse(),state.d,n=>'N'+n)}</select></label>
    ${a.s.floor.includes('/')||a.s.floor==='?'?depthField(a.s,state.depth):''}
    <label class="pair">起手干员费用<input id="cost" title="不含藏品额外费用，留空表示未知" type="number" min="0" max="99" value="${state.cost||''}" placeholder="未知"></label>
    <label class="pair">单人空余阻挡<select id="block">${opts(range(5),state.block,i=>i===0?'未确认':i===4?'4 或更多':i)}</select></label>
    <div class="between" style="margin-top:10px">${b('environment','年代、分队与重构',a.fx.details.length?'selected':'')}<span class="tiny">${a.fx.age||'无年代'}${state.confusion?' · 混乱':''}</span></div>
    ${a.fx.details.length?`<div class="tiny" style="margin-top:7px">${a.fx.details.map(esc).join('<br>')}</div>`:''}
    <div class="line"></div><div class="between"><h3>队伍能力</h3>${b('clearRoles','清空','bare')}</div>
    <div class="row" style="margin-top:9px">${b('picture','识图','','cards')}${b('roster',state.squad.length?'已选 '+state.squad.length+' 人 · 修改':'按干员选择 →','selected')}</div>
    ${state.squad.length?`<div class="row crewChips">${state.squad.map(n=>b('quickOperator',esc(n)+(state.details[n]?.known?' · 精'+state.details[n].phase+' '+state.details[n].level:' · 核对'),state.details[n]?.known?'yes':'',n)).join('')}</div><p class="tiny">点名字改练度。待核对的干员按预设推断能力。</p>`:''}
    <div id="deploymentReady">${lineup.hint()}</div>
    <div class="roles">${E.ROLES.map(t=>b('cycle','<span>'+(state.roles[t]===1?'✓':state.roles[t]===-1?'−':'?')+'</span>'+t,state.roles[t]===1?'yes':state.roles[t]===-1?'no':'',t)).join('')}</div>
    <p class="tiny">点一下 <span class="tone0">✓ 有</span>，再点 <span class="danger">− 缺</span>，第三次还原。</p>`;
}
const relicNotes={
  '惧傲之谜':'仅诡谲断章 · 初始费用 +50，自然回费减半，已纳入开局面板。',
  '血税之谜':'仅诡谲断章 · 敌方生命 −35%。',
  '宁静之谜':'仅诡谲断章 · 敌方攻击 −25%。',
  '结晶之谜':'仅诡谲断章 · 地面干员落地冻结 15 秒。',
  '丝契之谜':'仅诡谲断章 · 须检查相邻八格。有友方时每秒受 150 点非致命真伤，否则攻速 +50。队伍面板未计入。',
  '猜疑之谜':'仅诡谲断章 · 战斗源石锭收益、目标生命损失翻倍。',
  '预示之谜':'仅诡谲断章 · 经验 +20%，部分地面敌人可能获得恐卡兹标记。',
  '戈渎不语':'敌人初始防御 +3000，受伤后每次降 100，最多 30 次。已计入试算。',
  '未叙魔王残片':'仅提醒 · 负荷干员攻击 −30%。请填实战攻击。',
  '奎萨图什塔允诺':'仅提醒 · 招募或进阶五星及以上干员多用 1 希望。'
};
const relicInfo=x=>{
  if(RT.support.has(x.name))return '支援道具 · '+x.usage+'。单独部署，未计入自动试排';
  const note=relicNotes[x.name]||E.modLabel(x.m);
  const fx=(EffectData[x.name]||[]).filter(rule=>!(x.m.cost&&rule.dp)&&!(x.m.speed&&rule.stack==='gold')).map(r=>'我方 '+FX.label(r));
  const expanded=EffectData[x.name]?.some(r=>r.when||r.stack==='jobs');
  const gift=window.LensOfferGuide.gain(window.RLGains,x.name);
  const reward=expanded?(gift?'获取时 '+gift:''):window.LensOfferGuide.describe(window.RLGains,x.name);
  return [note,...fx,reward].filter(Boolean).join(' · ')||('仅记录 · '+(x.t.join(' / ')||'特殊效果'));
};
const wikiRelic=x=>link('https://prts.wiki/w/萨卡兹的无终奇语/想象实体图鉴#'+encodeURIComponent(x.name.replace(/-[αβγ]$/,'')),'图鉴');
const Tiers=window.RLRelicTiers.create(RELIC.keys());
let lastImage=null;
function inventoryKey(){
  return JSON.stringify([state.name,state.d,state.relics,state.field]);
}
function undoPrompt(){
  if(!lastImage)return '';
  if(lastImage.key!==inventoryKey()){lastImage=null;return '';}
  return `<div class="imageUndo"><span>${esc(lastImage.note)}</span>${b('undoRelics','撤销上次识图','bare')}</div>`;
}
function restoreBag(){
  if(!lastImage||lastImage.key!==inventoryKey()){
    lastImage=null;toast('本局条件已更改，请手动移除或替换收藏品');return;
  }
  state.relics=lastImage.bag;state.field=lastImage.field;lastImage=null;
  main();toast('已还原识图前的收藏品与触发条件');
}
function tierCheck(){
  const diff=Tiers.check(state.relics,state.d);
  if(!diff.length)return '';
  return `<div class="tierNotice" role="status"><strong>普通探索 N${state.d} · ${diff.length} 件档位不同</strong>
    ${diff.map(x=>`<div><span>${esc(x.from)}</span>${b('fixTier','改用 '+esc(x.to),'',x.from)}</div>`).join('')}
    <small>仍按已选版本试排。特殊模式请核对实际效果。</small></div>`;
}
function relicView(a){
  $('relics').innerHTML=`<div class="between"><h2>收藏品 <span class="tiny">${a.relics.length}</span></h2><div class="row">${b('picture','识图','','belt')}${b('offers','取舍')}${b('relics','＋ 添加','selected')}</div></div>
    ${undoPrompt()}${tierCheck()}
    ${lineup.inputs()?b('relicCondition','确认藏品触发条件 ›','bare'):''}
    ${!a.relics.length?'<p class="tiny hint">试试「人偶之家」，查看起手费用变化。</p>':''}
    ${a.relics.map(x=>`<div class="item"><div class="between"><b>${esc(x.name)}</b>${b('removeRelic','移除','bare',x.name)}</div><small>${esc(relicInfo(x))}　${wikiRelic(x)}</small></div>`).join('')}
    ${a.relics.some(x=>x.m.speed)?`<label class="pair">源石锭<input type="number" id="ore" min="0" max="999" value="${state.ore}"></label>`:''}
    <p class="tiny">${window.FACTS.relics.length} 件收藏品与 ${RT.devices.length} 种支援 · ${D.relics.filter(x=>Object.keys(x.m).length||EffectData[x.name]||x.name==='惧傲之谜').length} 件含计算项</p>`;
}
function relicOptions(){
  const q=E.normalize($('qrel').value);
  const all=$('allTiers').checked||/[αβγ]/u.test(q);
  const selected=n=>state.relics.includes(n);
  const match=n=>Tiers.expected(n,state.d);
  const list=D.relics.filter(x=>(all||!match(x.name)||match(x.name)===x.name||selected(x.name))&&
    (!q||E.normalize(x.name+' '+x.t.join(' ')+relicInfo(x)).includes(q)));
  const label=x=>(selected(x.name)?'✓　':'＋　')+esc(x.name)+(match(x.name)===x.name?
    '<span class="tierChip">N'+state.d+'</span>':'')+'<small>'+esc(relicInfo(x))+'</small>';
  list.sort((a,b)=>Number(selected(b.name))-Number(selected(a.name))||
    Number(!!Object.keys(b.m).length)-Number(!!Object.keys(a.m).length));
  $('relicPick').innerHTML=list.map(x=>b('toggleRelic',label(x),selected(x.name)?'yes':'',x.name)).join('')||'<div class="empty">没有匹配的收藏品</div>';
  $('doneRel').textContent='完成 · 已选 '+state.relics.length+' 件';
}
function relicPicker(){
  dialog('添加收藏品',`<input type="search" class="wide" id="qrel" placeholder="输入名称或效果，如 部署、生命" aria-label="搜索收藏品">
    <label class="tierPick"><input type="checkbox" id="allTiers"> 显示其他难度版本</label>
    <p class="tiny">普通探索 N${state.d} · 多元奇物在 N3、N6、N9 强化。按当前档显示，同系列只保留一件。6 种支援道具只可持有一种。</p>
    <div class="scrollList" id="relicPick"></div><button class="primary wide" data-action="close" id="doneRel"></button>`,'qrel');
  $('allTiers').onchange=relicOptions;
  relicOptions();
}
// A gain can change life outside the combat preview. Ask again on
// acquisition, including screenshot imports. Never invent the outcome.
function invalidateLife(added){
  const gains=window.RLGains.gifts;
  if(added.some(n=>gains[n]?.life||gains[n]?.maxLife||n==='国王的铠甲'||n==='王命凡形')){
    state.field.life.current=state.field.life.max=null;
  }
  if(added.some(n=>gains[n]?.shield))state.field.life.shield='';
}
function toggleRelic(name){
  if(!RELIC.has(name))return;
  const family=RT.slot;
  const rm=state.relics.includes(name);
  state.relics=state.relics.filter(x=>family(x)!==family(name));if(!rm){state.relics.push(name);invalidateLife([name]);}
  main();
}

function reviewPast(r,sample){
  const stage=STAGE.get(r.stage);
  if(!stage)return;
  const config={...baseState(),d:18,name:r.stage};
  const ended=r.team.filter(q=>Object.hasOwn(Book.units,q.name));
  const members=ended.length?ended:r.crew.filter(n=>Object.hasOwn(Book.units,n)).map(name=>({name}));
  let known=0;
  for(const {name,phase,level} of members.slice(0,12)){
    const phases=Book.units[name].phases;
    const confirmed=Number.isInteger(phase)&&!!phases[phase]&&level>0&&level<=phases[phase][0];
    const input=confirmed?{phase,level}:{};
    if(confirmed)known++;
    config.squad.push(name);
    config.details[name]=Ops.normalize(Book,name,input);
  }
  const title=ended.length?'结束阵容':members.length?'首发参考':'无可用名单';
  const group=(sample?'合成演示 · ':'')+title;
  const v=E.advise(stage,CARD.get(config.name),config,D,[]);
  if(!v.board){toast('这关还没有可用的战术图。');return;}
  atlasUI.practice(config,v,{known,group});
}
const voyage=window.LensVoyageUI({$,esc,opts,link,dialog,closeModal,toast,review:reviewPast,stateOf:()=>state,stageMap:STAGE,show:changeScreen,inventory:toggleRelic,
  activate({stage,pair,reset}){
    if(stage||pair){
      if(pair){state.other='洞天福地';state.otherHard=false;state.otherDepth=6;}
      setStage(pair?'“外道”':stage);return;
    }
    if(reset)state={...freshRun(),name:state.name};
    state.d=18;main();
  }
});

function recordPanel(a){
  const h=a.history;
  $('record').innerHTML=`<div class="between"><h2>本关记录</h2>${b('history','全部复盘 ↗','bare')}</div>
    <div class="tiny">N${a.d} · ${a.hard?'紧急':'普通'} · ${a.depth?a.depth+' 层':'层数未知'}</div>
    ${h.n?`<div class="histNum"><b>${h.win}</b> 过　<b class="fail">${h.n-h.win}</b> 败</div>
      <div class="meter"><i style="width:${percent(h.win/h.n)}"></i></div>
      <p class="tiny">${h.n>=10?'历史通过率 '+percent(h.win/h.n)+' · 95% 区间 '+h.ci.map(percent).join('–'):'当前 '+h.n+' 场，满 10 场才展示历史比例。'}</p>`:'<p class="tiny hint">暂无同条件样本，暂不显示历史通过率。</p>'}
    <div class="grid2">${b('outcome','✓ 通过','yes','pass')}${b('outcome','× 失利','no','fail')}</div>`;
}
function outcome(win){
  const a=view;
  dialog(win?'记一次通过':'记一次失利',`<p>${esc(a.s.name)}　N${a.d}　${a.hard?'紧急':'普通'}</p>
    ${win?'':`<label class="pair">主要原因<select id="reason">${opts(REASONS,'其他')}</select></label>`}
    <label style="display:block" for="note">下次要记得什么？</label>
    <textarea id="note" rows="3" maxlength="220" placeholder="可选，例如左路留一格，第二波再开技能"></textarea>
    ${voyage.attach()}<p class="tiny">会一并保存当前能力、藏品、起手费用和难度，仅留在本机。</p>${b('submitRun','保存战绩','primary wide',win?'pass':'fail')}`);
  noteKey=JSON.stringify(state);
}
function saveRun(win){
  if(noteKey!==JSON.stringify(state)||!$('note'))return;
  const rec={...state,...Ops.clean(Book,state.squad,state.details),roles:{...state.roles},relics:[...state.relics],depth:view.depth,when:Date.now(),win,note:$('note').value.trim(),reason:win?'':$('reason').value};
  delete rec.other;delete rec.otherHard;delete rec.otherDepth;
  if(!voyage.record(rec))return;
  records.unshift(rec);const ok=save('log',records);closeModal();main();
  if(ok)toast('已保存 · 可在复盘页删除或重看');
}
function main(){
  const s=STAGE.get(state.name);
  state.relics=Array.isArray(state.relics)?RT.unique(state.relics.filter(n=>RELIC.has(n))):[];
  state.field=FX.battle(state.field,EffectData,state.relics);
  view=E.advise(s,CARD.get(s.name),state,D,records);
  list();hero(view);compare(view);atlasUI.preview(view);tactics(view);wave(view);intel(view);team(view);relicView(view);recordPanel(view);voyage.banner();
  $('nlog').textContent=records.length||'';save('state',state);
}
function historyRow(x,i){
  const info=[...(x.age?[x.age]:[]),...(x.confusion?['思维混乱']:[]),...(x.squad||[]),...E.ROLES.filter(t=>x.roles[t]===1),...x.relics];
  return `<div class="item"><div class="between"><div><span class="${x.win?'tone0':'danger'}">${x.win?'通过':'失利'}</span>　<b>${esc(x.name)}</b>　<span class="tiny">N${x.d} · ${x.hard?'紧急':'普通'}　${new Date(x.when).toLocaleString('zh-CN',{hour12:false})}</span></div>
    <span>${b('replay','载入配置','bare',i)}　${b('delete','删除','bare',i)}</span></div>
    <p>${esc([x.reason,x.note].filter(Boolean).join(' · '))}</p><div class="tiny">${esc(info.join(' / '))}</div></div>`;
}
function logView(){
  const h=E.history(records);
  const groups={};
  for(const x of records)if(!x.win)groups[x.name]=(groups[x.name]||0)+1;
  const ranked=Object.entries(groups).sort((a,b)=>b[1]-a[1]).slice(0,5);
  $('nlog').textContent=h.n||'';
  $('log').innerHTML=`<div class="between"><h1>我的复盘</h1><div class="row">${b('import','导入 JSON')}${b('export','导出备份')}${b('csv','导出 CSV')}</div></div>
    <div class="grid3">${['记录数','通过','失利'].map((l,i)=>`<div><span class="tiny">${l}</span><b>${[h.n,h.win,h.n-h.win][i]}</b></div>`).join('')}</div>
    ${ranked.length?`<section><h2>优先复习</h2><p class="tiny">按失利次数排列，重复挑战多的关卡也可能排在前面。</p><div class="tags">${ranked.map(([name,n])=>b('stage',esc(name)+' · '+n,'',name)).join('')}</div><div class="line"></div><p>${h.failures.map(([r,n])=>esc(r)+' '+n).join('　/　')}</p></section>`:''}
    <section><div class="between"><h2>单关记录</h2>${b('tripOpen','查看整局 →','bare')}</div><p class="tiny">本机数据 · 每条代表一场战斗，网页版与桌面版需手动导入备份互通。</p>${h.n?'<label class="pair">筛选关卡<select id="historyFilter">'+opts(['全部',...new Set(records.map(r=>r.name))],'全部')+'</select></label><div id="entries"></div>':'<div class="note">打完在作战台点「通过」或「失利」，这里会保留当时的配置与笔记。</div>'}</section>`;
  if(h.n)entries();
}
function entries(){const f=$('historyFilter').value;$('entries').innerHTML=records.map((x,i)=>f==='全部'||x.name===f?historyRow(x,i):'').join('');}
function fileSave(csv){
  const cell=x=>{let v=String(x);if(/^[\s]*[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
  const lines=[['时间','关卡','难度','层数','紧急','结果','原因','笔记','起手费用','能力状态','藏品','锭数','干员','单人空余阻挡','年代','思维混乱','重构部署位','集群部署位','干员练度','本局条件'],...records.map(x=>[new Date(x.when).toISOString(),x.name,x.d,x.depth,x.hard,x.win?'通过':'失利',x.reason,x.note,x.cost,JSON.stringify(x.roles),x.relics.join(' / '),x.ore,(x.squad||[]).join(' / '),x.block||0,x.age||'',x.confusion?1:0,x.tech?1:0,x.cluster?2:0,JSON.stringify(x.details||{}),JSON.stringify(x.field||{})])];
  const body=csv?'\uFEFF'+lines.map(r=>r.map(cell).join(',')).join('\r\n'):JSON.stringify({rogueLens:1,records},null,2);
  const url=URL.createObjectURL(new Blob([body],{type:csv?'text/csv;charset=utf-8':'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='RogueLens-'+new Date().toISOString().slice(0,10)+(csv?'.csv':'.json');a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function sanitize(x){
  if(!x||!STAGE.has(x.name)||typeof x.win!=='boolean'||typeof x.hard!=='boolean'||!Number.isSafeInteger(x.when)||x.when<0||x.when>8640000000000000||!Number.isInteger(x.d)||x.d<0||x.d>18||!Array.isArray(x.relics)||!x.relics.every(n=>RELIC.has(n)))throw Error('invalid');
  const s=STAGE.get(x.name);
  return {...fxLoad(x),name:x.name,...Ops.clean(Book,x.squad,x.details),inferred:Array.isArray(x.inferred)?E.ROLES.filter(y=>x.inferred.includes(y)):[],when:x.when,win:x.win,hard:!!(s.hasEmergency&&x.hard),d:x.d,depth:Math.trunc(E.clamp(x.depth,0,7)),relics:RT.unique(x.relics),block:Math.trunc(E.clamp(x.block,0,4)),cost:Math.trunc(E.clamp(x.cost,0,99)),ore:Math.trunc(E.clamp(x.ore,0,999)),note:String(x.note||'').slice(0,220),reason:x.win?'':REASONS.includes(x.reason)?x.reason:'其他',roles:Object.fromEntries(E.ROLES.map(t=>[t,[-1,0,1].includes(x.roles?.[t])?x.roles[t]:0]))};
}
$('importer').onchange=async ev=>{
  const file=ev.target.files[0];ev.target.value='';if(!file)return;
  try{
    if(file.size>4000000)throw Error('size');
    const content=JSON.parse(await file.text());
    if(content.rogueLens!==1||!Array.isArray(content.records)||content.records.length>6000)throw Error('schema');
    const id=x=>[x.when,x.name,x.hard,x.win,x.d,x.depth].join(':');
    const map=new Map(records.map(x=>[id(x),x]));
    for(const x of content.records.map(sanitize))if(!map.has(id(x)))map.set(id(x),x);
    const merged=[...map.values()].sort((a,b)=>b.when-a.when);
    if(save('log',merged)){const count=merged.length-records.length;records=merged;logView();toast('新增 '+count+' 条，重复项已跳过');}
  }catch{toast('备份无效或超过 4 MB / 6000 条，请选择本工具导出的 JSON');}
};

function about(){
  $('about').innerHTML=`<h1>岔路　<span class="muted">RogueLens</span></h1>
  <p>专注《明日方舟》集成战略「萨卡兹的无终奇语」。个人开发，和游戏官方无关联。${link(repo,'GitHub')}</p>
  <section><h2>第一次使用</h2>
  <p>1. 选关、选难度，确认是否为紧急作战。网页端和 Windows 版都能导入截图核对编队与藏品。Windows 版还能读取你指定的游戏窗口。窗口最小化或显卡只输出黑画面时，可在系统截图后按 Ctrl+V。</p>
  <p>战斗中打开「识图 → 战斗部署栏」，可核对费用、剩余空位和待部署干员。打授法时，先点「火力 → 条件 → 识图填费」，核实后带入决战。只有在无忧觉刚转场、尚未部署时，才一起带入起手费和空位。预览不会自动修改本局。</p>
  <p>2. 点队伍能力标签，标明本局有或缺的手段。快活指快速复活或能临时处理漏怪的机动位。填起手费用时，使用不含收藏品额外费用的面板值。加入收藏品后，点击「对比另一关」。</p>
  <p>3. 查敌人面板、点击敌人名试算输出。打完点「通过」或「失利」，下次能看到相同关名、难度、层数和模式下的战绩。普通开局图下可点「出怪计时」，同步暂停或变速要手动操作。按 / 搜索，按 Esc 退出弹层。</p>
  <div class="row">${b('lotusLab','试用 N18 双莲座推演','selected')}${b('crownLab','试用 N18 双王转场','','demo')}${b('crownLab','试用二转四撤退安排','','relay')}${b('crownLab','试用真伤阵容','','truth')}${b('crownLab','看收尾增援','','finish')}${b('crownLab','查挡球与挥砍','','guard')}${b('sermonLab','试用授法送船与决战','','demo')}${b('sermonLab','授法开局 · 前 95 秒','','early')}${b('sermonLab','从开局接到 75%','','meet')}${b('sermonLab','授法两条生命联排','','chain')}${b('sermonLab','授法圣杯分路防守','','sky')}${b('sermonLab','试算决战开技条件','','power')}${b('sermonLab','查无忧觉两路收尾','','sweep')}${b('sermonLab','试 N18 混乱排阵','','storm')}${b('sermonLab','练阵雷预警与补救','','thunder')}</div>
  <p>4. N18 开局前在「整局」选目标并登记。按实际情况确认路线藏品、楼层和进节点后的构想。记战斗时关联本局，结算时选择游戏给出的结局。本机练习单独保存。整局档案和单关复盘分别导出。</p>
  <p>Windows 版只查已选窗口。连续模式约每 3.4 秒采样，未匹配时会保留上一关并提示，暂停后不再读屏。读屏默认只给候选关名，点击确认。连接窗口后可点「手动确认」切到自动切关，仅对唯一匹配生效。紧急状态请自行确认，识别到的收藏品需要逐件点选。切勿根据识别内容盲目进关。</p></section>
  <section><h2>判断边界</h2>
  <p>现有 ${D.stages.length} 关，${D.cards.length} 张按关卡编写的提示卡，支持 78 份关卡表、49 种紧急变体，开局图按当前难度和变体计算。能力清单来自关卡机制和候选敌人；「覆盖」只代表已勾选，不代表通关。敌方名单可能混有变体、随机或友方单位。请结合下方原始资料核实。</p>
  <p>干员面板按公开等级端点、信赖与固定潜能近似计算，技能范围与暖机取当前选择。未确认的练度沿用预设。部分天赋、模组和条件属性需要手动修正。仅计入收藏品面板明示的数值。敌方修正按独立倍率相乘简化，我方同类百分比、部署位和开局费按加算处理。N18 思维混乱下我方攻击与自然回技各按 80% 估算。更换关卡会清空本次使用灵感与断章条件。仅计入主动勾选的重构、集群分队和主要年代变化。未计入其他分队、部分动态减益、关卡内特殊技、部分部署费用上限与多效果冲突。状态或分支切换后请复核。</p>
  <p>N5–18 的每层增幅依次为 1、2、3、5、6、7、8、10、13、16、20、21、22、22%。从第 1 层计，诡谲断章不增加层数。N4 起精英和领袖生命增 20%，N7 起攻击增 10%，N10 起物法减伤 10% 且我方少一个部署位。N14 起印痕内物法减伤 50% 仅在试算中按选项启用。</p>
  <p>同条件战斗满 10 次才显示个人历史比例及 Wilson 95% 区间。记录由你手动选择，不控制队伍、操作、藏品和重复样本的差异。没有训练出覆盖全部玩家的胜率模型。</p></section>
  <section><h2>本地数据与来源</h2>
  <p>图像匹配分数用于排列候选，不能当成识别正确的概率。横卡会尝试识别干员、精英阶段、等级、技能槽、技能等级 1–7 和专三。请核对缺失的角标、专精、信赖、潜能和模组。桌面版可在编队横卡或底栏藏品页开启「连续收集」，每页停到两帧一致再翻页。识图关闭时清空暂存。多元奇物按当前普通探索难度推定强化档。识图时可手选，切换难度后会提醒差异。${link(repo+'/blob/main/VISION.md','图像模型与检验')}</p>
  <p>配置和记录保存在当前浏览器或应用的本地存储里，清缓存会丢失。用 JSON 迁移，CSV 用于分析。程序不接管游戏，不读取内存，截图只在本机内存中识别。外部链接按点击在浏览器打开。</p>
  <p>${link('https://prts.wiki/w/萨卡兹的无终奇语','PRTS Wiki')}　${link('https://tomimi.dev/zh/sarkaz','Tomimi')}　${link('https://github.com/Kengxxiao/ArknightsGameData','游戏数据表')}　${link('https://github.com/SusieGlitter/arknights-timeline','Arknights Timeline')}　${link(repo+'/blob/main/DATA.md','计算细节')}</p></section>`;
}
let autoSwitch=false;
let native={target:'',pin:false,live:false,hint:''};
function pictureCommit(kind,list){
  if(!list.length)return;
  if(screen!=='play')changeScreen('play');
  if(kind==='operator'){
    const add=[],tentative={};
    for(const {name,hit} of list){
      if(!Ops.has(Book,name))continue;
      add.push(name);
      if(name!==hit.first||state.details[name]?.known||hit.h.phase===undefined||hit.inconsistent)continue;
      const {phase,level,skill,rank}=hit.h;
      tentative[name]=Ops.normalize(Book,name,{phase,level:level||undefined,skill:skill||undefined,rank:rank||undefined,known:false});
    }
    crew.open(state,add,tentative);
    return;
  }
  const valid=list.map(v=>v.name).filter(n=>RELIC.has(n));
  const {next,added,changes}=RT.plan(state.relics,valid);
  if(!added.length&&!changes.length){toast('背包里已有这些物品');return;}
  const bag=[...state.relics],field=structuredClone(state.field);
  invalidateLife(next.filter(n=>!bag.includes(n)));
  state.relics=next;
  state.field=FX.battle(state.field,EffectData,next);
  const note='识图新增 '+added.length+' 件'+(changes.length?' · 替换 '+changes.length+' 件':'');
  lastImage={key:inventoryKey(),bag,field,note};
  main();toast(note);
}
const offerUI=window.LensOfferView({$,esc,Engine:E,Field:FX,Ops,book:Book,rules:EffectData,db:D,items:RELIC,
  relicInfo,stateOf:()=>state,dialog,close:closeModal,baseState,pick:toggleRelic,read:()=>reader.show('offers')});
function watchContext(plan,example,code){
  if(plan?.view)return {view:plan.view,crew:plan.fighters||[],branch:plan.kind==='ferry'?-1:0};
  if(example){
    const s={...baseState(),name:example,d:18,depth:example==='授法'?6:5,tech:true,ore:40,
      relics:['金酒之杯','《大静谧》'],squad:['伊内丝','山','逻各斯','维什戴尔','黍']};
    for(const [i,name] of s.squad.entries()){
      s.details[name]=Ops.normalize(Book,name,{phase:2,level:90,rank:10,skill:[2,2,3,3,3][i],trust:100,potential:6,known:true});
    }
    if(example==='拆东补西')Object.assign(s,{hard:true,depth:2,tech:false,relics:[],ore:0});
    const v=E.advise(STAGE.get(example),CARD.get(example),s,D,[]);
    return {view:v,crew:FX.roster(Ops,Book,EffectData,s,v)};
  }
  const choices=[];
  for(const [name,stage] of STAGE){
    for(const hard of (stage.hasEmergency?[false,true]:[false])){
      const board=window.LensSchedule.pick(window.RLAtlas,stage,state.relics);
      const ref=board?.karma?E.advise(stage,null,{...state,name,hard},D,[]).mode.enemyCount:
        window.LensWatch.catalog(stage,hard,board).text;
      choices.push({id:(hard?'1':'0')+name,name,hard,ref,boardId:board?.id});
    }
  }
  const local=choices.find(c=>c.id===code);
  let s=state;
  if(local){
    const {name,hard}=local;
    const switched=name!==state.name||hard!==state.hard;
    s={...state,name,hard,depth:name===state.name?state.depth:0,
      field:FX.battle(state.field,EffectData,state.relics,switched)};
  }
  const v=E.advise(STAGE.get(s.name),CARD.get(s.name),s,D,[]);
  const base=FX.life(s.field?.life);
  let sample=s;
  const roster=current=>{
    const raw=FX.life({...base,current}),field={...s.field,life:raw};
    return {raw,report:FX.condition(raw,EffectData,s.relics),
      crew:FX.roster(Ops,Book,EffectData,{...sample,field},v)};
  };
  const initial=roster(base.current);
  const life=initial.report.needs.length?initial:null;
  const draft=s.squad.length?null:(names,phase)=>{
    const details={};
    for(const name of names)details[name]=Ops.normalize(Book,name,{phase,known:false});
    sample={...s,squad:names,details};
    return roster(base.current).crew;
  };
  return {view:v,crew:initial.crew,choices,life,roster,draft,code:(v.hard?'1':'0')+s.name};
}
const reader=window.LensReader({watchContext,offerUI,book:Book,ops:Ops,items:RELIC,bridge,target:()=>native.target?(native.selection||1)+'|'+native.target:'',
  send:m=>bridge&&bridge.postMessage(m),apply:pictureCommit,stateOf:()=>state,esc,opts,$,
  V:window.LensVision,C:window.LensCards});
function chromeBar(){
  if(!bridge){
    $('platform').innerHTML=`<span class="tiny hideSmall">网页端 · 本地保存</span>${b('picture','识图','selected','cards')}${link(repo+'/releases/latest','桌面版')}<a class="repo" target="_blank" rel="noopener noreferrer" href="${repo}"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-label="GitHub 源码"><path d="M7 6v10c0 4 10 1 10-6V7"/><circle cx="7" cy="4" r="2.5"/><circle cx="17" cy="4" r="2.5"/><circle cx="7" cy="20" r="2.5"/></svg>GitHub</a>`;
    return;
  }
  $('platform').innerHTML=b('native',native.pin?'取消置顶':'置顶',native.pin?'selected':'','pin')+b('native',innerWidth<=630?'展开':'窄窗','','compact');
  $('capture').hidden=false;
  $('capture').innerHTML=b('native',native.target?'换窗口':'选择窗口','selected','choose')+
    (native.target?`<span class="target">${esc(native.target)}</span>`+b('native','读取一次','','once')+b('native',native.live?'暂停连续':'连续识别',native.live?'yes':'','live')+b('native','断开','bare','off')+b('autoSwitch',autoSwitch?'自动切关 ✓':'手动确认',autoSwitch?'yes':''):'')+
    b('picture','截图识别','selected','cards')+b('hand','部署栏')+b('native','粘贴文字图','','paste')+b('native','文字识别','','load')+`<span class="tiny" id="scanHint" role="status">${esc(native.hint)}</span>`;
}
function scan(data){
  const hit=E.detect(data.text,D);
  const name=hit.stages[0],locked=screen!=='play'||$('modal').open||$('reader').open||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName);
  const unique=hit.stages.length===1;
  const switchable=unique&&!locked&&autoSwitch&&!(hit.hard&&hit.normal);
  if(switchable){
    const old=name===state.name;
    const urgent=STAGE.get(name).hasEmergency&&(hit.hard||(!hit.normal&&old&&state.hard));
    if(!old||urgent!==state.hard)setStage(name,urgent);
  }
  if(savedNotice&&(!name||!savedNotice.includes(name)))savedNotice='';
  const time=new Date().toLocaleTimeString('zh-CN',{hour12:false});
  native.hint=time+' · '+(switchable?'匹配「'+name+'」· 请核对模式':hit.stages.length?'请手动选关':'未匹配关名，保留上次显示');
  $('scanHint').textContent=native.hint;
  seenRoster=hit.operators;
  currentScan=Tiers.text(hit.relics,state.d).filter(x=>!state.relics.includes(x));
  const choices=switchable?[]:hit.stages;
  let txt=(choices.length?'可能是 '+choices.map(n=>b(hit.hard&&!hit.normal?'scanHard':'scanStage',esc(n)+(hit.hard&&STAGE.get(n).hasEmergency&&!hit.normal?' · 紧急':''),'selected',n)).join(''):'')+
   (currentScan.length?'　发现收藏品 '+currentScan.slice(0,15).map(n=>b('scanRelic','＋ '+esc(n),'',n)).join(''):'');
  if(seenRoster.length)txt+='　'+b('checkRoster','核对 '+seenRoster.length+' 位干员');
  if(hit.hard&&unique&&STAGE.get(name).hasEmergency)txt+='　检测到紧急作战，请核对。';
  if(savedNotice===txt)return;
  $('notice').hidden=!txt;
  $('notice').dataset.hit=txt;
  $('notice').innerHTML=txt+b('dismiss','关闭','bare');
}
if(bridge){
  bridge.addEventListener('message',ev=>{
    const data=ev.data;
    if(data.type==='state'){native={...native,...data};chromeBar();}
    reader.receive(data);
    if(data.type==='ocr')scan(data);
  });
  window.addEventListener('resize',chromeBar);
  bridge.postMessage('hello');
}
$('query').oninput=()=>{if($('query').value)floor='全';list();$('list').scrollTop=0};
window.addEventListener('keydown',ev=>{
  if(['INPUT','TEXTAREA','SELECT'].includes(ev.target.tagName)||$('modal').open||$('reader').open||$('atlasDialog').open||$('crownBoard').open||$('sermonBoard').open)return;
  if(ev.key==='/'&&screen==='play'){ev.preventDefault();if(innerWidth<=960)stagePicker(false);else $('query').focus();}
  if(bridge&&ev.ctrlKey&&ev.key.toLowerCase()==='v'){ev.preventDefault();bridge.postMessage('paste');}
});
document.addEventListener('input',ev=>{
  if(['cost','ore'].includes(ev.target.id)){
    const k=ev.target.id;
    state[k]=Math.round(E.clamp(ev.target.value,0,k==='cost'?99:999));
    view=E.advise(STAGE.get(state.name),CARD.get(state.name),state,D,records);
    if(k==='ore')atlasUI.preview(view);
    if(k==='cost'){hero(view);tactics(view);compare(view);}
    $('deploymentReady').innerHTML=lineup.hint();
    save('state',state);
  }
  if(ev.target.id==='qrel')relicOptions();
  if(ev.target.id==='qstage')$('stagePick').innerHTML=stageList(ev.target.value,'全',otherPicker);
});
document.addEventListener('change',ev=>{
  const {id,value}=ev.target;
  if(id==='historyFilter'){entries();return}
  if(id==='unit'){simulate(+value);return}
  if(['cost','ore'].includes(id)){ev.target.value=state[id]||'';if(id==='ore')team(view);return;}
  if(id==='block'){
    state.block=Math.round(E.clamp(value,0,4));
    if(state.block){state.roles.阻挡=1;state.inferred=state.inferred.filter(t=>t!=='阻挡');}
    main();return;
  }
  if(!['difficulty','depth'].includes(id))return;
  const max={difficulty:18,cost:99,depth:7,ore:999}[id];
  state[id==='difficulty'?'d':id]=Math.round(E.clamp(value,0,max));main();
});
document.addEventListener('click',ev=>{
  const t=ev.target.closest('button');if(!t)return;
  if(t.dataset.screen){changeScreen(t.dataset.screen);return;}
  const v=t.dataset.v, action=t.dataset.action;
  switch(action){
    case 'hand':reader.show('hud');return;
    case 'picture':reader.show(v);return;
    case 'offers':offerUI.open();return;
    case 'stage':setStage(v);$('notice').hidden=true;return;
    case 'autoSwitch':autoSwitch=!autoSwitch;chromeBar();return;
    case 'scanStage':case 'scanHard':{
      setStage(v,action==='scanHard');savedNotice=$('notice').dataset.hit;
      const remaining=[...$('notice').querySelectorAll('[data-action="scanRelic"],[data-action="checkRoster"]')];
      $('notice').replaceChildren(...remaining);
      if(remaining.length)$('notice').insertAdjacentHTML('beforeend',b('dismiss','关闭','bare'));
      $('notice').hidden=!remaining.length;return;
    }
    case 'scanRelic':if(!state.relics.includes(v))toggleRelic(v);t.remove();return;
    case 'dismiss':savedNotice=$('notice').dataset.hit;$('notice').hidden=true;return;
    case 'floor':floor=v;list();$('list').scrollTop=0;return;
    case 'find':stagePicker(false);return;
    case 'team':$('settings').scrollIntoView({block:'start'});return;
    case 'share':shareRoute();return;
    case 'copyRoute':{
      $('shareUrl').select();
      const tip=$('shareHint');
      try{if(document.execCommand('copy')){tip.textContent='已复制，发送前可以先在浏览器打开检查。';return;}}catch{}
      tip.textContent='链接已选中，请按 Ctrl+C 或长按复制。';return;
    }
    case 'compare':stagePicker(true);return;
    case 'chooseOther':state.other=v;state.otherHard=false;state.otherDepth=0;closeModal();break;
    case 'clearOther':state.other='';break;
    case 'swap':{
      const {name,hard,other,otherHard}=state;changeBattle(other);state.hard=otherHard;state.other=name;state.otherHard=hard;[state.depth,state.otherDepth]=[state.otherDepth||0,state.depth];floor='全';$('query').value='';break;
    }
    case 'mode':if(state.hard!==(v==='hard'))state.field.life=FX.life();state.hard=v==='hard';break;
    case 'otherMode':state.otherHard=v==='hard';break;
    case 'roster':roster();return;
    case 'checkRoster':roster(true);return;
    case 'operator':crew.toggle(v);return;
    case 'moreOps':crew.more();return;
    case 'editOperator':crew.edit(v);return;
    case 'quickOperator':crew.edit(v,true);return;
    case 'confirmOperator':crew.confirm();return;
    case 'backRoster':crew.list();return;
    case 'applyRoster':crew.save();return;
    case 'checkBlock':$('block').scrollIntoView({block:'center'});$('block').focus();toast('请选择一名干员接敌时空余的阻挡数');return;
    case 'cycle':if(v==='阻挡')state.block=0;state.inferred=state.inferred.filter(x=>x!==v);state.roles[v]=state.roles[v]===1?-1:state.roles[v]===-1?0:1;break;
    case 'clearRoles':state.block=0;state.roles={};state.squad=[];state.details={};state.inferred=[];break;
    case 'tripOpen':changeScreen('voyage');return;
    case 'reset':dialog('开始新一局？','<p>清空本局队伍、收藏品和对比项。保留已选难度、关卡、历史重构属性和部署位，以及全部战绩。</p>'+b('confirmReset','开始新一局','primary wide'));return;
    case 'confirmReset':state={...freshRun(),d:state.d,name:state.name};closeModal();break;
    case 'relics':relicPicker();return;
    case 'undoRelics':restoreBag();return;
    case 'fixTier':{
      const to=Tiers.expected(v,state.d);
      if(to&&to!==v&&state.relics.includes(v)&&!state.relics.includes(to)){
        toggleRelic(to);toast('已按 N'+state.d+' 改用 '+to);
      }
      return;
    }
    case 'toggleRelic':toggleRelic(v);relicOptions();return;
    case 'removeRelic':toggleRelic(v);return;
    case 'outcome':outcome(v==='pass');return;
    case 'submitRun':saveRun(v==='pass');return;
    case 'clock':clockPanel();return;
    case 'tick':if(clockState)clockSeek(clockNow()>=90?0:clockNow(),!clockState.paused);return;
    case 'speed':if(clockState)clockSeek(clockNow(),clockState.paused,clockState.speed===1?2:1);return;
    case 'seek':if(clockState)clockSeek(+v,true);return;
    case 'nudge':if(clockState)clockSeek(clockNow()+Number(v));return;
    case 'sermonLab':closeModal();sermonUI.open(['meet','early','sky','chain','thunder','storm','sweep','power'].includes(v)?v:v==='demo');return;
    case 'crownLab':closeModal();crownUI.open(['relay','truth','finish','guard'].includes(v)?v:v==='demo');return;
    case 'lotusLab':closeModal();tryLotus();return;
    case 'teamStats':lineup.show();return;
    case 'relicCondition':case 'environment':runSettings();return;
    case 'applyRun':{
      const settings=readSettings();
      if(lineup.lifeCheck(settings.field))return;
      Object.assign(state,settings);closeModal();main();return;
    }
    case 'sandbox':sandbox();return;
    case 'sim':simulate(+v);return;
    case 'simNext':simulate((+v+1)%view.enemies.length);return;
    case 'simPrev':simulate((+v+view.enemies.length-1)%view.enemies.length);return;
    case 'history':changeScreen('log');return;
    case 'close':closeModal();return;
    case 'native':if(bridge){if(['off','choose','load','paste'].includes(v)){savedNotice='';$('notice').hidden=true;}if(['off','choose'].includes(v))autoSwitch=false;bridge.postMessage(v);}return;
    case 'delete':dialog('删除这条本地记录？','<p>'+esc(records[+v].name)+'　'+esc(new Date(records[+v].when).toLocaleString())+'</p>'+b('confirmDelete','删除这条记录','primary wide',v));return;
    case 'confirmDelete':records.splice(+v,1);save('log',records);closeModal();logView();return;
    case 'replay':case 'replaceTeam':{
      const r=records[+v];
      if(action==='replay'&&voyage.ongoing()){
        dialog('用复盘配置覆盖当前作战台？','<p>会替换队伍、藏品和难度。保留正在登记的整局与既有关卡记录。</p>'+b('replaceTeam','载入配置','primary wide',v));return;
      }
      closeModal();
      state={...baseState(),...fxLoad(r),name:r.name,d:r.d,depth:r.depth,hard:r.hard,roles:{...r.roles},relics:[...r.relics],...Ops.clean(Book,r.squad,r.details),inferred:[...(r.inferred||[])],cost:r.cost,block:r.block||0,ore:r.ore};
      floor='全';$('query').value='';changeScreen('play');toast('已载入这场战斗的配置');return;
    }
    case 'csv':fileSave(true);return;
    case 'export':fileSave(false);return;
    case 'import':$('importer').click();return;
    default:return;
  }
  main();
});
chromeBar();main();readRoute();window.addEventListener('hashchange',readRoute);document.body.dataset.ready='yes';
