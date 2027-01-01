'use strict';
window.LensAtlasUI=function({$,esc,stateOf,viewOf,lineup,roster,follow}){
const S=window.LensSchedule,T=window.LensTransit,P=window.LensPlanner,Decision=window.LensDecision;
const localModel=window.RLPolicyWeights?Decision.compile(window.RLPolicyWeights):null;
const chart=window.LensDiagram.map;
const demoNames='山 维什戴尔 逻各斯 伊内丝 玛恩纳 桃金娘 安赛尔 黍'.split(' ');
const duration=n=>Number.isFinite(n)?Number(n.toFixed(1))+' 秒':'待确认';
const num=x=>x==null?'—':Math.round(x).toLocaleString('zh-CN');
const opt=(v,n,sel)=>`<option value="${esc(v)}"${String(sel)===String(v)?' selected':''}>${esc(n)}</option>`;
const btn=(act,txt,cls='',v='')=>`<button class="${cls}" data-map="${act}" data-key="${esc(v)}">${txt}</button>`;
const pill=(txt,cls='')=>`<span class="laneTag ${cls}">${esc(txt)}</span>`;
const dlg=$('atlasDialog'),main=$('routeView'),result=$('planResult');
const corridor=window.LensCorridor,gateUI=corridor.ui({btn,esc});
const ink=window.LensImprintUI({esc,btn,pill,opt,num});
let status,scene,measures,crew,answer,worker,job=0,cycle=0;
function reset(){
  status={trigger:-1,duel:[],declared:[],extra:[],pins:{},gates:{},sent:[],block:new Set(),open:new Set(),pickup:[],
    empAt:null,survey:corridor.preset,dp:null,spread:false,quick:false,placement:[],wave:-1,select:0,cell:-1,layer:'path',step:-1,tab:'wave',
    demo:false,expanded:false,recent:null,source:null,extraShown:false,selectedName:'',brand:[],fires:0,
    clears:{},focusKey:null,inkLimit:60,paired:false,inkRow:0,inkRun:false,
    horizon:0,query:'',showFull:false,detail:false};
}
const isDuel=board=>board.id.startsWith('ro4_duel_');
function initial(view){
  const board=view.board;
  if(!isDuel(board))return {};
  // The fourth ending specifically needs both lotus seats. Do not turn
  // a preview pen into an active enemy without labelling it as an example.
  const id=board.units.findIndex(u=>u.name==='托生莲座');
  return {duel:id<0?[]:[id,id]};
}
function featured(s){
  return s.first||s.routes.find(r=>!r.event.friendly)||s.routes[0];
}
function preview(view){
  if(dlg.open){
    cancelJob();dlg.close();
  }
  reset();
  const s=T.assemble(view,initial(view)),r=featured(s),node=$('routes');
  if(!s){node.hidden=true;return;}
  node.hidden=false;
  const count=stateOf().squad.length;
  const duel=isDuel(s.board);
  const name=duel?(r?'双莲座路线示例':'先选实际敌组'):r?esc(r.enemy.name):'按触发条件选路';
  const note=r?S.coord(r.start)+' → '+S.coord(r.end)+'　'+(r.goal?'约 '+S.title(r.eta)+' 到达':'特殊目标'):'选敌后查看进攻方向';
  const link=btn('open',chart(s,r,{mini:true}),'laneLaunch');
  node.innerHTML=`<div class="between"><h2>路线与站位</h2><span class="tiny">${duel?'狭路相逢':s.clock.waves.length+' 波'}　·　${s.board.extra.length} 段触发分支</span></div>
    ${s.board.title==='授法'?'<div class="cLink"><button class="primary" data-action="sermonLab">推演送船与决战</button><button data-action="sermonLab" data-v="demo">试 N18 示例</button><button data-action="sermonLab" data-v="power">试决战火力</button></div>':''}
    ${T.twin(s.board)?'<div class="cLink"><button class="primary" data-action="crownLab">推演双王转场</button><button data-action="crownLab" data-v="demo">试 N18 示例</button><button data-action="crownLab" data-v="truth">试真伤阵容</button><button data-action="crownLab" data-v="guard">查挡球与挥砍</button></div>':''}
    <div class="lanePreview">${link}<div class="laneLead">
    <span class="laneSmall">${duel?'选择目标':r?.goal?'开局先看这一路':'首批出场'}</span>
    <b>${name}</b><small>${esc(note)}</small>
    <div class="laneActions">${btn('open','查看路线','bare')}${btn('plan',count?'用 '+count+' 人排站位':'试排站位','selected')}${s.navigation?btn('showCorridor','绕路对照','bare'):''}${ink.available(s)?btn('imprint','拆刺与印痕','bare'):''}</div>
    </div></div>`;
}
function cancelJob(){
  if(worker){worker.terminate();worker=null;}
  job++;clearTimeout(cycle);
}
function available(){
  const v=status.sandbox?.view||viewOf();
  if((status.sandbox?.history||status.sandbox?.imprint||status.sandbox?.detour)&&!status.demo)return window.LensField.roster(window.LensOps,window.RLProfiles,
    window.RLEffects,status.sandbox.config,v);
  if(status.demo==='salute')return window.LensField.roster(window.LensOps,window.RLProfiles,window.RLEffects,
    {...(status.sandbox?.config||stateOf()),squad:['蕾缪安','逻各斯'],details:Object.fromEntries([['蕾缪安','DEA-Y/3'],['逻各斯','CCR-D/3']].map(
      ([name,module])=>[name,{phase:2,level:90,trust:100,potential:6,rank:10,skill:3,module,known:true}]))},v);
  if(status.demo)return window.LensField.roster(window.LensOps,window.RLProfiles,window.RLEffects,
    {...stateOf(),squad:demoNames,details:{}},v);
  return lineup.effective();
}
function selectRoute(r){
  status.select=Math.max(0,scene.routes.indexOf(r));
  status.cell=-1;
}
function sync(){
  const v=status.sandbox?.view||viewOf();
  scene=T.assemble(v,{trigger:status.trigger,duel:status.duel,pins:status.pins,gates:status.gates,extra:status.extra,clears:status.clears,
    empAt:status.empAt,locked:[...status.block].map(T.cell),open:[...status.open].map(T.cell)});
  crew=available();
  status.sent=status.sent.filter(n=>crew.some(u=>u.name===n));
  status.declared=status.declared.filter(n=>crew.some(u=>u.name===n));
  status.wave=-1;status.tick=null;
  status.step=-1;status.layer='path';
  answer=null;status.sheet=null;
  if(status.tab==='imprint'&&!ink.available(scene))status.tab='wave';
  if(status.tab==='corridor'&&!scene.navigation)status.tab='wave';
  status.report=status.chosen=status.opts=null;
  const present=status.tab==='corridor'&&status.sandbox?.detour&&!scene.clock.branch?
    corridor.sample(scene,status.survey).live.find(x=>x.r.enemy.name==='猎狗pro')?.r:null;
  selectRoute(present||(status.tab==='imprint'?ink.select(scene,status):featured(scene)));
  cancelJob();
  measures=null;
}



function toolbar(){
  const v=scene.view;
  const board=scene.board,duel=isDuel(board);
  $('atlasTitle').textContent=v.s.name+'　N'+v.d+(status.sandbox?.history?' · 历史试排':status.sandbox?.imprint||status.sandbox?.detour?' · 独立示例':'');
  $('atlasMode').textContent=duel?'第 '+v.depth+' 层估算 · '+board.duel.limit+' 秒':board.karma?'阿纳萨羯磨':v.hard?'紧急作战':'普通作战';
  let controls='';
  if(duel){
    const options=T.duelGroups(board).map(g=>{
      const names=g.ids.map(i=>board.units[i].name).join(' ＋ ');
      return opt(g.key,['左 · 白','中 · 蓝','右 · 橙'][g.column]+'　'+names,status.duel.join(','));
    }).join('');
    controls=`<label>对手<select class="foePick" id="duelPair">${opt('','请选择实际对手',status.duel.join(','))}${options}</select></label>`;
  }else if(board.extra.length){
    const options=[-1,...board.extra.keys()].map(i=>opt(i,T.branchName(board,i),status.trigger)).join('');
    controls=`<label>事件<select id="triggerSelect">${options}</select></label>`;
  }
  const custom=Object.keys(status.pins).length||Object.keys(status.gates).length||status.extra.length;
  $('atlasTools').innerHTML=controls+
    (duel?'':btn('config',custom?'分支与校时 · 已改':'分支与校时',status.expanded?'selected':''))+
    (status.sandbox?btn('close',status.sandbox.history?'返回历史':'退出示例','bare'):btn('roster','调整队伍','bare'))+btn('clear','重置战术图','bare');
  $('atlasOptions').hidden=!status.expanded||duel;
  if(status.expanded&&!duel)alternates();
}
function alternates(){
  const z=scene.clock;
  const branches=z.groups.map((g,k)=>{
    const choices=g.options.map((o,j)=>{
      const chance=o.weight==null?'':' · 权重 '+Number((o.weight*100).toFixed(1))+'%';
      return opt(o.i,(j+1)+' · '+o.label+chance,g.manual?g.chosen:-1);
    }).join('');
    const selected=g.options.find(o=>o.i===g.chosen);
    return `<label>随机组 ${k+1} · ${esc(g.name)}<select data-choice="${esc(g.key)}">
      ${opt(-1,'默认 · '+selected.label,g.manual?g.chosen:-1)}${choices}</select></label>`;
  }).join('');
  const waves=z.waves.slice(1).map(w=>`<label>${S.phaseName(w.index)}开门时刻（秒）<input data-gate="${w.index}" type="number" min="0" step="0.1" max="7200" placeholder="最早 ${Number((w.earliest/30).toFixed(1))}" value="${status.gates[w.index]??''}"></label>`).join('');
  const visible={shadow:'终曲合声',cargo:'牧驮人的摇铃',calamity:'额外年代之刺',hidden_door:'门',hidden_window:'窗',box_1:'迷珍飞械 ×1',box_3:'迷珍飞械 ×3',normal_amiya:'普通终曲',hard_amiya:'强化终曲'};
  const flags=new Set(scene.board.waves.flatMap(w=>w[2].flatMap(f=>f[1].map(r=>r[6]))).filter(n=>visible[n]));
  const hidden=scene.clock.branch?'':[...flags].map(n=>{
    const auto=z.active.includes(n)&&!status.extra.includes(n);
    return `<label class="laneCheck"><input type="checkbox" data-hidden="${n}" ${auto?'disabled':''} ${z.active.includes(n)?'checked':''}>${visible[n]}${auto?'（随配置）':''}</label>`;
  }).join('');
  $('atlasOptions').innerHTML=`<div class="between"><b>仅修正当前预览</b>${btn('uncustom','重置分支','bare')}</div>
    <p class="tiny">默认取权重最高的一项。权重来自关卡表，实际抽选还可能受其他条件影响。清场换波后，用开门时刻校准，早于下限的输入会被抬到下限。</p>
    <div class="laneChoices">${branches+waves||'<small>本序列没有随机组或换波点。</small>'}</div>
    <div class="row">${hidden}</div>`;
}

function tape(){
  return status.tab==='plan'?measures?.lotus?.record:null;
}
function clampTick(log,tick){
  return Math.max(0,Math.min(log.last,Math.round(tick)));
}
function shots(log){
  return [...new Set([...log.events.map(e=>e.at),
    ...answer.team.flatMap(p=>p.casts.map(c=>Math.round(c.at*log.fps)))])].sort((a,b)=>a-b)
    .filter(t=>t<=log.last);
}
function readout(log,tick){
  const impact=log.events.find(e=>e.at===tick);
  const words=['范围外','外圈','中心'];
  const rows=log.lanes.map((lane,i)=>{
    const bits=lane.flags[tick];
    const state=bits&16?'已击破':bits&8?'已抵达':
      S.coord([Math.floor(lane.x[tick]+.5+1e-6),Math.floor(lane.y[tick]+.5+1e-6)]);
    const info=(bits&24)?'':[bits&2?'载人':'',bits&4?'停顿':'',bits&1?'通缉':'',bits&32?'凋亡':'',
      impact?words[impact.hits[i]]:''].filter(Boolean).join(' · ');
    return `<div><b>${i?'E':'B'}　${state}</b>　${num(lane.life[tick])} <small>${info}</small></div>`;
  }).join('');
  const cast=answer.team.filter(p=>p.casts.some(c=>Math.round(c.at*log.fps)===tick))
    .map(p=>esc(p.u.name)+' 开技');
  if(impact)cast.push('礼炮落点 · 内外圈');
  return `<div class="trackLanes">${rows}</div>${cast.length?`<small class="instant">${cast.join('　')}</small>`:''}`;
}
function trend(log){
  const x=t=>t/Math.max(1,log.last)*360;
  const curves=log.lanes.map((row,i)=>{
    let d='M0 3',prev=row.life[0];
    for(let t=1;t<=log.last;t++){
      if(row.life[t]===prev)continue;
      prev=row.life[t];
      d+='H'+x(t).toFixed(2)+'V'+(3+34*(1-prev/answer.list[i].initial)).toFixed(2);
    }
    return `<path d="${d}H360" fill="none" stroke="${i?'#98c8ff':'#ffba80'}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  const marks=shots(log).map(t=>`<path d="M${x(t)} 35v5" stroke="#aaa"/>`).join('');
  return `<svg class="seatTrend" viewBox="0 0 360 40" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 3H360M0 20H360M0 37H360" stroke="#82969a44" stroke-width="1"/>
    ${curves}${marks}<path id="seatClockPointer" d="M0 0V40" stroke="#effaf9" stroke-width="1.2"/></svg>`;
}
function scrub(){
  const log=tape();
  if(!log)return '';
  const events=shots(log);
  const initial=events[0]??0;
  const tick=clampTick(log,status.tick??initial);
  const actions=events.length?btn('earlier','上个时刻','bare')+btn('later','下个时刻','bare'):'';
  return `<section class="seatClock" aria-label="双莲座位置和剩余生命">
    <div class="between"><b>推演位置与生命　<output id="seatSecond" for="seatTick"></output></b>
      <div class="row">${actions}</div></div>
    ${trend(log)}
    <input id="seatTick" type="range" min="0" max="${log.last}" step="1" value="${tick}" aria-label="选择推演时刻">
    <div id="seatReadout"></div>
    <small>按选敌后时间拖动。短线标示开技和礼炮落点，B、E 分别从 B18、E18 出发。</small>
  </section>`;
}
function position(tick){
  const log=tape(),input=$('seatTick');
  if(!log||!input)return;
  const n=clampTick(log,tick),label=secondsAt(n/log.fps)+' 秒';
  status.tick=n;
  input.value=n;
  input.setAttribute('aria-valuetext',label);
  $('seatClockPointer').setAttribute('transform','translate('+360*n/Math.max(1,log.last)+' 0)');
  $('seatSecond').textContent=label;
  $('seatReadout').innerHTML=readout(log,n);
  $('seatMarkers').innerHTML=window.LensDiagram.pointers(scene,log,n);
  main.querySelectorAll('.laneMap .pin').forEach((el,i)=>{
    const p=answer.team[i];
    el.classList.toggle('waiting',n<Math.round(p.m.at*log.fps));
    el.classList.toggle('lost',p.end!=null&&n>=Math.round(p.end*log.fps));
  });
}

function mapDetail(){
  const b=scene.board,r=scene.routes[status.select];
  const moves=(status.tab==='imprint'?status.chosen?.moves:answer?.trial.moves)||[],place=moves[status.step];
  const pick=T.seatStops(scene,status.pickup);
  const selected=scene.spaces.find(x=>x.key===status.cell);
  const pos=status.cell>=0?T.cell(status.cell):null;
  const legend=[['red','入口'],['blue','保护目标'],['grey','高台'],['low','地面'],['tan','占用'],['mint','射程']];
  if(scene.zone.intervals.size)legend.push(['shade','印痕范围']);
  if(scene.danger?.size)legend.push(['lotus','莲座装载']);
  const danger=scene.danger?.get(status.cell)||[];
  const pickup=danger.length?'<div class="row"><small>莲座接触</small>'+danger.map(d=>btn('linkRoute',(d.uncertain?'最早 ':'')+S.title(d.start)+'–'+S.title(d.end),'miniLink',d.index)).join('')+'</div>':'';
  const info=pos?`<div class="tileLine"><b>${S.coord(pos)} · ${T.legend[b.grid[pos[1]][pos[0]]]}</b>
    ${scene.blocked.has(status.cell)?pill('占用','caution'):''}
    ${T.surface(b.grid[pos[1]][pos[0]])?btn('lock',scene.blocked.has(status.cell)?'设为可用':'标为占用','bare'):''}
    ${scene.zone.list.some(q=>q.key===status.cell)?btn('inkSource','查看这根刺','selected',status.cell):''}
    ${scene.zone.intervals.has(status.cell)?pill('印痕范围','ink'):''}
    ${scene.view.d>=14&&status.tab!=='imprint'?btn('brand',status.brand.includes(status.cell)?'移除印痕':'设为印痕',status.brand.includes(status.cell)?'selected':'bare'):''}
    ${selected&&status.tab==='plan'&&crew.length?btn('choose','指定干员','selected'):''}
    ${btn('unselect','取消','bare')}</div>`:'';
  const times=pos?scene.routes.flatMap((x,index)=>x.visits.filter(v=>v.key===status.cell).map(v=>({r:x,v,index}))).sort((a,b)=>a.v.start-b.v.start):[];
  const hits=times.slice(0,5).map(({r,v,index})=>btn('linkRoute',esc(r.enemy.name)+' '+T.routeTime(r,v.start),'miniLink',index)).join('');
  const pickInfo=pick.length?`<div class="manifest"><b>莲座可接人位置</b><p class="tiny">点选最多 3 格，接触时间从触发起算。首人接触 3 帧后按半速估计。</p>
    <div class="row">${pick.map(p=>btn('seat',S.coord(p.pos)+' '+S.title(p.contact),p.selected?'selected':'',p.key)).join('')}</div></div>`:'';
  const layers=place?['路线','普攻','技能'].map((t,i)=>btn('layer',t,status.layer===['path','idle','skill'][i]?'selected':'bare',['path','idle','skill'][i])).join(''):'';
  const mode=r?.event.conditional?'待清场 · 最早':scene.clock.branch?'触发后':'本局时钟';
  const span=r?r.event.hi!==r.event.lo?`${S.frameText(r.event.lo)} – ${S.frameText(r.event.hi)}`:S.frameText(r.event.lo):'';
  const wait=r?.waits.filter(x=>!x.hidden).map(w=>S.coord(T.center(w.pos))+(w.kind==='E'?' 晕眩延迟 ':' 停 ')+duration(w.end-w.start))||[];
  main.innerHTML=`<div class="between laneTitle"><div><b>${r?esc(r.enemy.name):isDuel(b)?'先选择对手':'未找到出场事件'}</b>
    ${status.tab==='corridor'&&r?pill(esc( secondsAt(r.enter)+' 秒出场'), 'caution'):''}${r?pill(r.air?'空中':'地面'):''}${r?.event.optional?pill('随机预览','caution'):''}</div><div class="row">${layers}</div></div>
    ${riskNote(r)}
    <div class="laneSvg">${chart(scene,r,{imprints:true,layer:status.layer,selected:status.cell,place,moves,highlight:[...status.pickup,...status.brand],
      markers:!!tape(),snapshot:status.tab==='corridor',passed:((status.tab==='plan'&&answer?.team)||[]).filter(x=>x.dead).map(p=>p.order)})}</div>
    ${scrub()}
    ${scene.navigation?'<div class="corrCaption">'+btn('tab',corridor.caption(scene),'bare','corridor')+
      (status.tab==='corridor'?'<span id="corrMark"></span>':'<small>点此对照装置与路线</small>')+'</div>':''}
    <div class="laneLegend">${legend.map(([c,t])=>`<span class="${c}">${t}</span>`).join('')}</div>
    ${ink.strip(scene,r)}
    ${info?`<div class="tileInfo">${info}${pickup}<div class="row">${hits||'<small>所选序列中没有经过该格的目标。</small>'}${times.length>5?'<small>另有 '+(times.length-5)+' 次经过</small>':''}</div><div id="placeEdit"></div></div>`:''}
    ${place?`<div class="provisional">站位 ${status.step+1} · ${esc(place.spec.u.name)}　${S.coord(place.pos)} 朝${P.DIR[place.dir]}　${status.layer==='path'?'可切换至普攻或技能范围':status.layer==='idle'?'普攻范围':'技能范围估算'}</div>`:''}
    ${r?`<div class="laneReadout">
      <div><small>${mode} · 出场</small><strong>${S.title(r.spawn)}</strong></div>
      <div><small>路径端点</small><strong>${S.coord(r.start)} → ${S.coord(r.end)}</strong></div>
      <div><small>无阻挡到达估计</small><strong>${r.goal?T.routeTime(r,r.eta):'—'}</strong></div>
      </div><p class="tiny">${span} · ${r.speed>0?Number(r.speed.toFixed(3))+' 格/秒':'静止或未建模'} · ${r.air?'飞行':'步行'} ${Number(r.distance.toFixed(1))} 格</p>
      <p class="tiny">${[r.immunity?'入定 '+duration(r.immunity)+'，无敌且不移动':'',...wait,r.line.scatter?'出生有随机偏移':'',r.incomplete?'路线不完整，跳过到达估计':''].filter(Boolean).map(esc).join('　')}</p>
      <details class="laneDetails"><summary>查看途经各格、属性与估算条件</summary>
        <div class="routeChips">${r.visits.map(v=>btn('cell',S.coord(v.pos)+' '+S.title(v.start),'miniLink',v.key)).join('')}</div>
        <p class="tiny">生命 ${num(r.enemy.health)}　攻击 ${num(r.enemy.power)}　防御 ${num(r.enemy.armor)}　法抗 ${num(r.enemy.resistance)}　${r.enemy.unblockable?'无法阻挡':'最低阻挡 '+(r.enemy.minBlock||1)}</p>
        <p class="tiny">帧号表示同刻排队区间。路线按地形和检查点推算，格时刻取首次入格，到达取终点中心。传送不连线。实际会受出生偏移、攻击停顿、场景变化、控制和转阶段影响。</p></details>`:''}
      ${pickInfo}${mechanics()}`;
  if(status.tab==='corridor')inspect(status.survey);
  if(tape())position(+$('seatTick').value);
}


function mechanics(){
  const v=scene.view,b=scene.board;
  let body='';
  if(T.twin(b)){
    const dist=T.sisters(b,[0,0]).base;
    const target=S.coord([dist[0]+1,dist[1]]);
    body=`<b>双生 · 圣贤在 ${S.coord(dist)}</b>
      <p>先把尊主拉离圣贤。距离 ≤1、1.5、2.5、3.5 格和更远时，尊主分别只承受 10%、25%、40%、50%、65% 的物法伤害。</p>
      <p>第一形态倒下后，约 3.95 秒重生至 ${target}，再有 7 秒无敌。第二形态不再移动，另计 500 秒。主序列按一阶段行进估计，后续波须校准。</p>
      ${v.relics.some(x=>x.name==='十戒')?'<p>十戒降低尊主残影的生命。优先利用空出的地面格。</p>':''}`;
  }else if(b.title==='授法'){
    body=`<b>${scene.part==='final'?'无忧觉 · 只排已送达干员':'奎隆 · 先安排过图人选'}</b>
      <div class="cLink"><button class="primary" data-action="sermonLab">推演送船、清火与决战</button><button data-action="sermonLab" data-v="demo">试 N18 示例</button><button data-action="sermonLab" data-v="power">试决战火力</button></div>
      <p>入定 95 秒，约每 25 秒出现尼卢火，约 55 秒有增援。自在阶段每降到 75%、50%、25% 触发一次承三身。莲座退场后才继续输出。</p>
      <div class="row">${[18,19,20].map((x,i)=>btn('jump','莲座 '+[75,50,25][i]+'%',status.trigger===x?'selected':'',x)).join('')}
      ${btn('jump','决战',status.trigger===0?'selected':'',0)}</div>
      <p>首次击倒后约 7.33 秒转场，敌我清场。只有被送达的干员能重新部署，先核对费用。阵雷约每 30 秒选格，5 秒后十字受伤，留出换位空间。</p>`;
  }else if(b.title==='轻舟共渡'){
    body='<b>第四结局 · 选右侧双莲座</b><p>击破两个托生莲座才能拿到阿纳萨羯磨。先核对对空爆发与覆盖时间。默认展示这组路线，选其他组可改上方对手。</p>';
  }else if(b.title==='坏邻居'){
    body='<b>注意正交弹道</b><p>萨克斯手全力吹奏会向上下左右发射弹道。先看它停在哪一格，避开同排同列。模型只提示这个风险。</p>';
  }
  if(b.duel){
    const civilian=scene.routes.some(r=>r.event.friendly);
    body+=(civilian?'<b class="busWarning">保护乌萨斯平民</b><p>平民不计攻击目标。平民死亡也会判负，当前仅估算拦截敌人，需单独核对保护条件。</p>':'')+
      '<b>宣告最多 '+b.duel.size+' 人 · 限时 '+b.duel.limit+' 秒</b><p>从选敌开战起计时。对手抵达即判负，超时未清空判平，均不扣本局生命。附属召唤物和同名预备干员的额外出场未模拟。</p>';
  }
  if(scene.danger?.size)body=`<b class="busWarning">◤ 莲座装载 · ${scene.danger.size} 个可部署格</b>
    <p>地图粉色角标标出碰触风险。点格子看半径 0.3 格内的时段。按空载估时，带走第一人后移速减半。每座至多装 3 人。</p>
    <p>${b.duel?'对决中击破后不再接人。':'羯磨关按莲座存活估算，未校时的条件波只提示风险。'}装载后不再输出或回费。</p>
    <div class="row">${scene.rides.map(({index},i)=>btn('linkRoute','莲座 '+(i+1),'miniLink',index)).join('')}</div>${body}`;
  return body?`<div class="laneNotes">${body}</div>`:'';
}
function waves(){
  const q=scene.clock;
  const phases=q.waves.filter(w=>w.end>w.begin);
  const show=scene.routes.map((r,i)=>({r,i})).filter(({r})=>status.wave<0||r.event.wave===status.wave);
  const visible=r=>!status.query||r.enemy.name.includes(status.query);
  const tabs=phases.length>1?`<div class="row filterWaves">${btn('wave','全部',status.wave<0?'selected':'',-1)}
    ${phases.map(w=>btn('wave',S.phaseName(w.index),w.index===status.wave?'selected':'',w.index)).join('')}</div>`:'';
  const rows=show.map(({r,i})=>{
    const e=r.event;
    const tags=[r.objective?'指定目标':r.event.friendly?'友方':r.air?'空中':'',e.conditional?'待清场':'',e.optional?'随机项':'',r.immunity?'入定':''].filter(Boolean);
    return `<button class="eventRow${status.select===i?' current':''}" ${visible(r)?'':'hidden'} data-map="pick" data-key="${i}" aria-pressed="${status.select===i}">
      <span>${T.routeTime(r,r.spawn)}</span>
      <span class="eventName"><b>${esc(r.enemy.name)}</b><small>${S.coord(r.start)} → ${S.coord(r.end)}　${tags.join(' · ')}</small></span>
      <span>${r.goal?T.routeTime(r,r.eta):'—'}</span></button>`;
  }).join('');
  result.innerHTML=`<div class="waveHead"><div class="between"><strong>出场清单 · ${show.filter(x=>visible(x.r)).length}</strong>
    <input id="enemyFilter" type="search" placeholder="筛选敌人" aria-label="筛选出场敌人" value="${esc(status.query)}"></div>
    ${tabs}<p class="tiny">${q.duel?'选敌之后':q.branch?'触发之后，时间单独计算':'按当前分支计算'} · 1 倍速，≥ 表示待清场的时间下限。</p>
    <div class="laneCols"><span>出场</span><span>敌人 / 路线</span><span>抵达估计</span></div></div>
    <div id="eventList">${rows||'<div class="laneBlank">没有匹配的出场记录。请核对敌组选项或筛选词。</div>'}</div>
    <p class="tiny">每项对应一次出场。独立触发的增援请从事件菜单切换，不与主序列直接相加。条件组和未抽中的随机项会改变队列。</p>`;
}

function example(config,view){
  const seed={view,config};
  cancelJob();reset();
  status.source=view;status.sandbox=seed;status.tab='plan';status.demo='salute';
  Object.assign(status,initial(view));
  if(!dlg.open)dlg.showModal();
  result.scrollTop=0;main.scrollTop=0;dlg.scrollTop=0;
  repaint();
}
function detour(config,view,bind=false,autoFollow=false){
  cancelJob();reset();
  status.autoFollow=autoFollow;
  status.source=view;
  const initial=bind?JSON.parse(JSON.stringify(config)):config;
  status.sandbox={config:initial,view,detour:true,bind,original:config};
  status.tab=bind?'plan':'corridor';
  if(bind){status.placement=Decision.bindOrder();status.horizon=240;}
  if(!dlg.open)dlg.showModal();
  result.scrollTop=0;main.scrollTop=0;dlg.scrollTop=0;
  repaint();
}
function imprint(config,view){
  cancelJob();reset();
  status.source=view;status.sandbox={config,view,imprint:true};
  status.tab='imprint';status.paired=true;status.inkRun=true;
  status.pins['1/0/g3']=2;
  if(!dlg.open)dlg.showModal();
  result.scrollTop=0;main.scrollTop=0;dlg.scrollTop=0;
  repaint();
}
function practice(config,view,meta){
  cancelJob();reset();
  status.source=view;status.sandbox={config,view,history:meta};
  Object.assign(status,initial(view));
  if(!dlg.open)dlg.showModal();
  result.scrollTop=0;main.scrollTop=0;dlg.scrollTop=0;
  repaint();
}
function labConditions(){
  if(!status.sandbox)return '';
  if(status.sandbox.bind){
    const up=status.sandbox.config.details['山'].phase===2;
    const extra=status.pins['0/0/t2']>4;
    return `<div class="labConditions" id="bindLab"><b>拆东补西 · 第二层紧急 · 五人演练</b>
      <div class="row"><button data-map="bindLevel" aria-pressed="${up}" class="${up?'selected':'bare'}">山 · ${up?'精二 60':'精一 80'} ⇄</button>
      <button data-map="bindDevice" aria-pressed="${extra}" class="${extra?'selected':'bare'}">F5 装置 · ${extra?'有':'无'} ⇄</button></div>
      <small>玛恩纳精二 60，另三人精一 55。潜一、零信赖、技能 7 级。独立演练不写入本局。</small></div>`;
  }
  if(status.sandbox.detour)return '<div class="labConditions"><b>独立示例 · 第二层紧急</b><small>示例队按默认练度，手牌与藏品没有从截图推断。开局数据不写入战绩。</small></div>';
  if(status.sandbox.imprint)return '<div class="labConditions"><b>独立示例 · 第四层</b><small>精二 90 级，潜一，满信赖、专三、未装模组。携带雕词錾刀、眼熟的雕像、文学的开端。开局数据不写入战绩。</small></div>';
  if(status.sandbox.history){
    const m=status.sandbox.history;
    const text=status.demo?'已切换到示例队，干员不取自历史。':'有 '+m.known+' 位可核对精英阶段和等级。其余用默认练度。';
    return `<div class="labConditions"><b>${esc(m.group)} · 独立试排</b>
      <small>${text}技能、信赖和模组按预设估算，不计历史藏品。路线按普通关卡估算，未还原局中随机变化。</small></div>`;
  }
  const n=status.sandbox.config.field.growth.atk;
  return `<div class="labConditions">
    <div class="between"><b>独立示例 · 第五层</b><small>仅带片瓣</small></div>
    <div class="row"><span>重构三项</span>${btn('techLab','0%',n===0?'selected':'bare',0)}
      ${btn('techLab','30%',n===30?'selected':'bare',30)}</div>
    <small>切换可对照同一阵容。不保存示例设置，不写入战绩。</small>
  </div>`;
}

function comp(){
  const message=!status.demo&&crew.length?crew.length+' 名干员':status.demo?'示例 · '+crew.length+' 人':'尚未选择干员';
  const lead=status.sandbox?'':status.demo?btn('original','回到我的队伍','bare'):btn('sample','试用示例队','bare');
  const sent=scene.part==='final'?`<div class="specialCrew"><b>勾选已送达的干员</b>
    <div class="row">${crew.map((u,i)=>btn('sent',esc(u.name),status.sent.includes(u.name)?'selected':'',i)).join('')}</div>
    <small>转场后重新确认人数与当前费用。一次运输最多 3 人。</small></div>`:'';

  const duel=scene.board.duel,slots=T.slots(scene.view);
  const times=duel?[0,60,100,duel.limit]:[0,60,100,150,240,360];
  const picked=status.declared;
  const declared=duel&&crew.length?`<div class="specialCrew">
    <div class="between"><b>已宣告 ${picked.length} / ${duel.size}</b>${picked.length?btn('autoCrew','重新自动选人','bare'):''}</div>
    <div class="row">${crew.map((u,i)=>{
      const active=picked.includes(u.name);
      return `<button data-map="declare" data-key="${i}" class="${active?'selected':''}" aria-pressed="${active}" ${!active&&picked.length>=duel.size?'disabled':''}>${esc(u.name)} · ${u.v.dp} 费</button>`;
    }).join('')}</div>
    <small>${picked.length?'只排勾选的人，点亮起的名字可取消。':'还未宣告时，自动从队伍里选最多 '+slots+' 人。'}</small>
    </div>`:'';
  const condensed=!!status.sandbox?.bind;
  return `<div class="lineupHead">${labConditions()}
    ${condensed?'<details class="bindOptions"><summary>查看队伍、费用和试排参数</summary>':''}
    <div class="between"><b>${message}</b>${lead}</div>
${window.LensLotus.air(scene)&&status.demo!=='salute'?btn('salute','试蕾缪安 + 逻各斯','bare'):''}
    ${status.demo==='salute'?'<p class="tiny">双人示例 · 精二 90 级、信赖 100、潜能 6、三技能专三。蕾缪安 Y、逻各斯 Δ 均三级。沿用当前藏品、难度和重构。</p>':
      status.demo?'<p class="tiny">示例仅在本窗口试用，沿用当前藏品和难度，不影响战绩。</p>':''}
    ${crew.length&&!duel&&scene.part!=='final'?`<div class="crewStrip">${crew.map(u=>`<span title="${esc(window.LensOps.describe(u))}">${esc(u.name)} · ${u.v.dp}</span>`).join('')}</div>`:''}
    ${sent}${declared}${crew.length?`<div class="budgetLine">
      <label>起手费<input id="mapDP" type="number" min="0" max="99" step="1" value="${status.dp??scene.view.dp??0}"></label>
      <label>时长<select id="mapLimit">${times.map(n=>opt(n,n?n+' 秒':duel?'全程':'自动',status.horizon)).join('')}</select></label>
      <label>${duel?'可上阵':'可部署'}<strong>${duel&&picked.length?picked.length:slots??'—'} 人</strong></label>
      ${scene.board.title==='授法'?`<label>尼卢火<input id="fires" type="number" min="0" max="30" value="${status.fires}"></label>`:''}
    </div>
    <label class="laneCheck"><input type="checkbox" id="mapSpread" ${status.spread?'checked':''}>持续回费按均匀到账估算</label>
    <label class="laneCheck"><input type="checkbox" id="mapQuick" ${status.quick?'checked':''}>快速试排 · 跳过模型和条件复核</label>
    ${status.placement.length?`<div class="between"><span class="tiny">固定前 ${status.placement.length} 步</span>${btn('unpin','清空指定站位','bare')}</div>`:''}`:''}
    ${condensed?'</details>':''}
    </div>`;
}
function planBody(){
  const s=scene;
  const empty=!crew.length?'<b>用你的阵容排一次</b><p>从队伍选择干员并核对练度，或先用示例队看落点、朝向和开技能时机。</p><div class="row">'+btn('roster','选择干员','selected')+btn('sample','使用示例队')+'</div>':
    s.part==='final'&&!status.sent.length?'先勾选实际到达的干员，再进行决战试排。':
    !s.targets.length?isDuel(s.board)?'先选定要迎战的敌人。':'这段序列没有可估算的进攻路线，仍可查看出场与途经格。':'';
  result.innerHTML=comp()+`<div id="planAnswer" aria-live="polite">${empty?'<div class="laneBlank">'+empty+'</div>':''}</div>`;
  if(!empty){
    if(answer)showAnswer();
    else compute();
  }
}


function compute(){
  cancelJob();
  const run=job;
  const opts={lotus:window.LensLotus.air(scene),frames:true,sent:status.sent,declared:status.declared,pins:status.placement,brand:scene.view.d>=14?status.brand:[],
    fixedCrew:!!status.placement[0]?.original,fires:status.fires,spread:status.spread,dp:status.dp,horizon:status.horizon||undefined,
    fps:30,width:5,probes:12,auditRotations:true,ruleOnly:status.quick,testHands:status.testHands};
  const output=$('planAnswer');
  output.innerHTML='<div class="laneBlank">'+(status.quick?'正在核算费用与射程…':opts.lotus?'正在比较双莲座的落点、交会和技能回转…':'正在比较规则与模型方案，复核漏怪和费用…')+'</div>';
  function complete(data){
    if(job!==run||!dlg.open||status.tab!=='plan')return;
    cancelJob();
    if(data.error){
      output.innerHTML='<p class="laneBlank">未能完成本次计算，调整时长或重置战术图后可重试。</p>';return;
    }
    status.reviewIndex=null;
    answer=data.answer;
    measures={...data,answer:null};
    status.step=answer.team.length?0:-1;
    if(status.sandbox?.bind&&answer.binds?.length){
      const caster=scene.routes.findIndex(r=>r.event.key===answer.binds[0].key);
      if(caster>=0)status.select=caster;
    }
    status.layer=answer.team.length&&!status.sandbox?.bind?'idle':'path';
    showAnswer();
    mapDetail();
    if(status.autoFollow){
      status.autoFollow=false;
      if(status.sheet)follow(status.sheet);
    }
    if(status.focusSample){
      status.focusSample=false;
      const s=$('bindProbes');
      if(s){s.focus({preventScroll:true});s.scrollIntoView({block:'nearest'});}
    }
    if(status.restoreClock){
      status.restoreClock=false;
      const f=$('bindAt');
      if(f){f.focus({preventScroll:true});f.scrollIntoView({block:'nearest'});}
    }
  }
  function local(){
    if(run!==job)return;
    if(worker)worker.terminate();worker=null;
    cycle=setTimeout(()=>{
      try{
        complete(Decision.solve(scene,crew,opts,localModel));
      }catch{complete({error:true});}
    },20);
  }
  if(location.protocol==='file:'||typeof Worker==='undefined'){local();return;}
  try{
    worker=new Worker('search-worker.js');
    worker.onmessage=e=>e.data.error?local():complete(e.data);
    worker.onerror=e=>{e.preventDefault();local();};
    worker.postMessage({scene,crew,opts});
  }catch{local();}
}
function tip(f){
  if(!f)return '';
  if(f.r.air&&!f.firstHitBy)return '这一路没有吃到对空伤害，先检查射程和技能是否已就绪。';
  if(f.r.air&&f.r.enemy.name==='托生莲座')return '两座最终经 C14 向左飞。对空范围尽量覆盖两条路线，别让输出位先被带走。';
  if(f.r.air)return '飞行目标无法用常规地面阻挡。把对空范围移到转弯或停留处，再核对开技时间。';
  if(f.r.enemy.minBlock>1&&f.blockedAt==null)return '需空出 '+f.r.enemy.minBlock+' 阻挡，确认路上有能挡的单人地面位。';
  if(f.r.enemy.unblockable)return '无法阻挡，延长沿路的伤害覆盖。';
  if(f.r.enemy.rank==='领袖')return '按当前输出不足以在第一段路上处理领袖。先核对转阶段机制、练度与增伤。';
  if(!f.firstHitBy)return '该路线没有吃到伤害，优先调整前两手的落点或朝向。';
  if(f.r.enemy.armor>900&&f.r.enemy.resistance<50)return '高防低法抗，换法伤覆盖经过的路段。';
  return f.blockedAt==null?'核对早期费用，尝试提前拦截。':'已经接敌，检查阻挡位生存与集火时机。';
}
function rotationCard(a){
  if(!a)return '';
  const label=a.reason==='improved'?'多轮复核，换用新站位':a.reason==='stress'?'变化条件有退步，保留原站位':'多轮复核，保留原站位';
  const cell=x=>`<span>${x.leaks} / ${x.threats}</span><span>${x.short}</span><span>${x.first==null?'—':S.title(x.first)}</span>`;
  const note=a.before.leaks===a.after.leaks?'两套漏怪数相同':a.after.leaks<a.before.leaks?
    '新方案少漏 '+(a.before.leaks-a.after.leaks)+' 个':'新方案多漏 '+(a.after.leaks-a.before.leaks)+' 个';
  return `<details class="policyCard rotating"><summary><span>${label}</span> · ${note}</summary>
    <div class="stressTable">
      <b>候选</b><b>抵达 / 目标</b><b>缺费</b><b>首漏</b>
      <span>原站位${a.reason!=='improved'?' ✓':''}</span>${cell(a.before)}
      <span>新站位${a.reason==='improved'?' ✓':''}</span>${cell(a.after)}
      <span>选定 · 加速</span>${cell(a.chosen[0])}
      <span>选定 · 延后</span>${cell(a.chosen[1])}
    </div>
    <p>原站位按首轮技能挑选，新站位按多轮挑选。表中两者都以多轮接敌复算。若费用、首漏、关键目标或生命损失有退步，保留原方案。</p>
    <p>还要检查敌速 +6%、敌攻 +8%、我方输出 −10%，以及敌速 −6%、晚出场两组条件。在两组里都没有额外漏怪、缺费、漏掉关键目标或损失更多生命，才允许替换。</p>
  </details>`;
}
function auditCard(info){
  if(!info)return '';

  const {regular,wide,chosen,next,selected,source}=info;
  const gap=chosen.find(x=>x.leaks>selected.leaks||x.short>selected.short||x.critical>selected.critical);
  const lead={ml:'采用模型候选',wide:'采用扩大搜索方案',base:'沿用基础方案'}[source];
  const tag=selected.leaks<regular.leaks?'预计少漏 '+(regular.leaks-selected.leaks)+' 个':
    selected.short<regular.short?'少 '+(regular.short-selected.short)+' 个费用缺口':
    selected.critical<regular.critical?'关键目标风险下降':
    selected.handled>regular.handled?'多处理 '+(selected.handled-regular.handled)+' 个':
    selected.removed<regular.removed?'少 '+(regular.removed-selected.removed)+' 人离场':
    source!=='base'?'同等漏怪下综合评分高':info.safe||info.wideSafe?'备选在变化条件下有退步':'未找到更稳的替代方案';
  const mark=k=>source===k?' ✓':'';
  const cell=x=>`<span>${x.leaks} / ${x.threats}</span><span>${x.short}</span><span>${x.first==null?'—':S.title(x.first)}</span>`;
  return `<details class="policyCard"><summary><span>${lead}</span> · ${tag}</summary>
    <div class="stressTable">
      <b>方案</b><b>抵达 / 目标</b><b>缺费</b><b>首漏</b>
      <span>基础${mark('base')}</span>${cell(regular)}
      <span>扩大搜索${mark('wide')}</span>${cell(wide)}
      <span>模型候选${mark('ml')}</span>${cell(next)}
      <span>选定 · 加速</span>${cell(chosen[0])}
      <span>选定 · 延后</span>${cell(chosen[1])}
    </div>
    <p>基础 → 选定　处理 ${regular.handled} → ${selected.handled}，仍在场 ${regular.left} → ${selected.left}，离场干员 ${regular.removed} → ${selected.removed}。评分参考伤害、处理进度与离场情况。</p>
    <p>加速取敌速 +6%、我方伤害 −10%、敌方攻击 +8%。延后取敌速 −6% 和同刻出场队列的晚端。两项都沿用选定站位、原费用和部署秒数。统计时段固定，进入时段的目标总数可能随条件变化。</p>
    <p>先把规则搜索宽度和微调次数翻倍，再和模型候选逐项比较。每轮核对费用、首漏、关键目标和生命损失，复查两组变化条件。模型基于合成压力样本训练，未学习个人战绩。</p></details>
    ${gap?`<p class="shiftWarning">速度或伤害变化时，最多 ${Math.max(...chosen.map(x=>x.leaks))} 个抵达。留一手补漏。</p>`:''}`;
}





function secondsAt(t){return Number(t.toFixed(2));}
function manualTimes(w){
  const fields=w.team.map((p,i)=>{
    if(!p.m.spec.manual||p.m.spec.grant||p.m.chargeAt==null)return '';
    const desired=status.placement[i]?.times;
    const count=Math.max(1,p.casts.length,desired?.length||0);
    const inputs=Array.from({length:count},(_,n)=>{
      const actual=p.casts[n]?.at,planned=desired?.[n]??actual??p.m.chargeAt;
      const warn=actual==null?'未开出':Math.abs(quantize(planned)-actual)>.01?'实际 '+secondsAt(actual)+' 秒':'';
      return `<label><span>${esc(p.u.name)} · 第 ${n+1} 次${warn?`<small>　${warn}</small>`:''}</span>
        <input type="number" min="0" max="${scene.board.duel.limit}" step=".01" required
          data-index="${i}" data-cast="${n}" inputmode="decimal" value="${secondsAt(planned)}"></label>`;
    }).join('');
    return inputs;
  }).join('');
  if(!fields)return '';
  const prior=status.placement[0]?.original;
  const diff=prior?w.list.reduce((n,f,i)=>n+Math.ceil(f.life)-prior[i],0):0;
  const comparison=prior?`<div class="timeDiff" aria-live="polite">上次剩余 ${prior.map(num).join(' / ')}<br>本次合计${diff>0?'多剩 '+num(diff):diff<0?'少剩 '+num(-diff):'不变'}。</div>`:'';
  return `${comparison}<details class="timeEditor"${prior?' open':''}><summary>调整开技秒数，固定站位复算</summary>
    <p class="tiny">从选敌后算起，四舍五入到最近的 1/30 秒。技力不足会顺延。下一轮可以按实战改动。</p>
    ${fields}<div class="row">${btn('retime','按这些时刻复算','selected')}
    ${prior?btn('unpin','恢复自动试排','bare'):''}</div></details>`;
}
function quantize(t){return Math.round(t*30)/30;}
function saveTimes(){
  if(!answer||!measures.lotus)return false;
  const fields=[...result.querySelectorAll('input[data-cast]')];
  if(!fields.length||!fields.every(el=>el.reportValidity()))return false;
  const pins=answer.trial.moves.map(m=>({name:m.spec.u.name,key:m.key,dir:m.dir,at:m.at,times:[]}));
  for(const el of fields){
    const row=pins[+el.dataset.index],j=+el.dataset.cast,t=quantize(el.valueAsNumber);
    if(j>0&&t<=row.times[j-1]){
      el.setCustomValidity('下一轮的开技时刻应晚于上一轮。');
      el.reportValidity();el.setCustomValidity('');return false;
    }
    row.times[j]=t;
  }
  pins[0].original=measures.lotus.main.left.slice();
  status.placement=pins;
  return true;
}


function sampleReadout(z){
  if(!z)return '';
  function result(r){
    const [none,one,two]=r.kills;
    const labels=[`${two} 次双破`,`${one} 次破一座`,`${none} 次未击破`];
    return `<p>${labels.join(' · ')}<br><small>剩余生命合计　中位数 ${num(r.median)}　90 分位 ${num(r.p90)}</small></p>`;
  }
  return `<details class="drawReport"><summary>随机复算 · 按时 ${z.onTime.kills[2]} / ${z.count} 次双破</summary>
    <b>按建议时刻操作</b>${result(z.onTime)}
    <b>开技晚 0.5 秒，礼炮再晚 0.2 秒</b>${result(z.late)}
    <small>两组各 ${z.count} 次。固定站位、练度与藏品，成对改变落点、额外攻击和分摊目标。90 分位用来查看剩血偏多时的缺口。仅为本次双莲座估计，未用实战标定。</small>
  </details>`;
}

function lotusReview(w,lotus){
  if(!lotus)return '';
  const timetable=w.team.flatMap((p,i)=>p.casts.map((c,n)=>({c,n,p,i}))).sort((a,b)=>a.c.at-b.c.at);
  const rows=timetable.map(({p,i,n,c})=>{
    const count=c.ammo?`${c.hits}/${c.ammo} ${p.kind==='salute'?'锁':'发'}`:c.hits+' 次';
    const mark=c.interrupted?' · 被装载':c.center?' · 中心 '+c.center+' 次':'';
    const title=p.m.spec.manual?'开技':'自动';
    const benefit=p.m.spec.grant?(c.interrupted?'离场前未回完':'预计回费 '+p.m.spec.grant):count+mark;
    return `<button class="lotusCast" data-map="step" data-key="${i}" data-tick="${Math.round(30*c.at)}">
      <b>${secondsAt(c.at)} 秒</b><span>${esc(p.u.name)} · ${title} ${n+1}</span><small>${benefit}</small></button>`;
  }).join('');
  const titles=['延迟 0.3 秒','迟 0.65 秒，伤害 −5%','敌速 +3.5%'];
  const state=z=>z.kills===2?'两座均击破':z.left.map(n=>num(n)).join(' / ');
  const fragile=lotus.main.kills===2&&(lotus.stress.some(s=>s.kills!==2)||lotus.protocols?.alt.kills<2||
    [lotus.draws?.late,lotus.draws?.onTime].some(r=>r&&r.kills[2]<lotus.draws.count));
  const stats=lotus.stress.map((v,i)=>`<div class="between"><span>${titles[i]}</span><b>${state(v)}</b></div>`).join('');
  const protocol=lotus.protocols;
  const note=protocol?`<div class="protocolNote"><b>核对战斗编队</b>
    <p>${protocol.sources.map(x=>esc(x.name)+'按 '+x.count+' 人，宣告中有 '+x.actual+' 人').join('。')}。按宣告人数复算，${protocol.alt.kills===2?'两座仍可击破':'上路 / 下路剩余生命 '+state(protocol.alt)}。</p>
    <small>请只把实际战斗编队放进队伍。自动选人按建议上阵名单复算。</small></div>`:'';
  const wanted=w.list.filter(f=>f.wantedAt!=null).map(f=>S.coord(f.r.start)+' '+S.title(f.wantedAt));
  return `<section class="lotusPanel">
    <div class="between"><b>双莲座 · 多轮时序</b><small>选敌后起算</small></div>
    ${fragile?'<p class="danger">条件稍变就可能漏掉，留好补伤害的手段。</p>':''}
    ${rows||'<p class="tiny">这段时间内没有可估算的主动技能。</p>'}
    ${wanted.length?`<small>通缉生效　${wanted.join('　')}</small>`:''}
    ${note}
    ${sampleReadout(lotus.draws)}
    ${manualTimes(w)}
    <details><summary>条件变化后还差多少？</summary>
      <small>上路 / 下路剩余生命 · 0 表示已击破</small>
      ${stats}<p class="tiny">沿用选定站位和建议时刻。三次复核都改变落点和概率天赋的取样。第二组另减我方伤害 5%，第三组开技也推迟 0.2 秒。${lotus.shift?'已综合复核结果换用另一候选。':''}这些是压力检查，不是实测胜率。</p>
    </details></section>`;
}

function guidance(w,diagnostic){
  if(!diagnostic)return '';
  const notes=[];
  for(const p of w.team){
    const name=p.u.name;
    if(p.kind==='salute')notes.push('蕾缪安按连续在场的通缉计时和开技时的弹药数追踪，最后一次锁定后每 0.3 秒结算一枚。中心与外圈按距离分开。');
    if(p.kind==='ammo')notes.push('维什戴尔按主目标、余震和残影分别扣防。未计入魂灵之影的单独攻击。');
    if(p.kind==='liberator')notes.push('玛恩纳按每秒蓄力和击倒后的特性衰减估计，范围内卡西米尔攻击另算真实伤害。');
    if(name==='提丰')notes.push('提丰连续命中逐次穿防，计算停顿。二技能第二次常驻，三技能箭雨按目标周围分摊估计，未模拟特限模组追加箭。');
    if(name==='逻各斯')notes.push('逻各斯的减抗和固定增伤从首击生效。按概率累计额外攻击和停顿，另测随机结果。Δ 模组估计凋亡爆发。');
    if(!p.m.spec.supports&&p.u.skill)notes.push(name+' 只算普通攻击。');
  }
  return `<p class="tiny">每秒 10 步初筛，按 30 步复核 ${measures.probes} 次。仅计算两座的飞行、装载与伤害窗口。用格中心判射程，爆炸按连续位置估计。只排首次部署，可用的时间回复技能会估算后续回转。</p>
    ${diagnostic.baseline?`<p class="tiny">通用方案按同一时钟复算，上下路各剩 ${diagnostic.baseline.left.map(num).join(' / ')}。本次${diagnostic.reused?'保留了通用方案':'采用了专门搜索的方案'}。</p>`:''}
    ${notes.map(n=>`<p class="tiny">${esc(n)}</p>`).join('')}
    <p class="tiny">未精确计算每次索敌、抬手与弹道时间、各类召唤物和全部天赋。未主动结束弹药技能。参考结果存在误差，请结合画面核对。</p>`;
}

function summaryOrder(w){
  if(!w.team.length)return '';
  const first=w.team.slice(0,3).map((p,i)=>{
    const m=p.m;
    return `<button data-map="step" data-key="${i}" class="drop" aria-pressed="${i===status.step}">
      <small>${p.short?'费用不足':S.title(m.at)}</small><strong>${esc(p.u.name)}</strong>
      <b>${S.coord(m.pos)} ${P.ARROW[m.dir]}</b></button>`;
  }).join('');
  return `<div class="dropRow" aria-label="建议首手顺序">${first}</div>`;
}
function duelReport(w){
  if(!scene.board.duel||!w.list.length)return '';
  const cards=w.list.map(f=>{
    const r=f.r,index=scene.routes.findIndex(x=>x.event.key===r.event.key);
    const end=f.death!=null?S.title(f.death)+' 预计击破':f.arrival!=null?S.title(f.arrival)+' 抵达':'时段末仍在场';
    const gap=f.life?`　剩 ${num(Math.ceil(f.life))} / ${num(f.initial)}`:'';
    const control=f.slows?' · 停顿 '+f.slows+' 次':'';
    const from=f.loadedAt!=null?' · '+S.title(f.loadedAt)+' 接人减速':'';
    return `<button class="duelFoe" data-map="linkRoute" data-key="${index}">
      <b>${S.coord(r.start)}　${esc(r.enemy.name)}</b><strong>${end}</strong>
      <small>${r.enemy.name==='托生莲座'?'空载':'无阻挡'} ${S.title(r.eta)}${from}${control}${gap}</small>
      <progress max="${f.initial}" value="${f.life}" aria-label="预计剩余生命"></progress>
    </button>`;
  }).join('');
  return `<div class="duelReport"><b>逐路复核</b><small> 点选定位路线 · 色条为剩余生命</small>${cards}</div>`;
}

function castAt(p){
  return p.m.cast==null?null:p.m.cast+(p.stall||0);
}
function skillLog(p){
  const rows=p.rounds||p.casts;
  if(!rows?.length)return '';
  const notes=[];
  const first=rows[0];
  if(first.refundAt!=null&&first.refund!=null){
    const amount=Number(first.refund.toFixed(2));
    notes.push(secondsAt(first.refundAt)+' 秒 · 衣卡兹'+(amount>0?'预计回 '+amount+' 技力':'未补入技力'));
  }
  for(const [i,q] of rows.entries()){
    if(i&&Number.isFinite(q.ready)&&q.at-q.ready>.05)
      notes.push('第 '+(i+1)+' 轮 '+secondsAt(q.ready)+' 秒已满，等到 '+secondsAt(q.at)+' 秒再开');
    if(p.u.field?.startAtkPct&&q.shots!=null&&q.end!=null)
      notes.push('第 '+(i+1)+' 轮首秒加成 '+(q.burstShots||0)+' 次出手');
  }
  return notes.length?'<small>'+esc(notes.join(' · '))+'</small>':'';
}
function linkCasts(p,w){
  if(p.short)return '缺费';
  const m=p.m,first=castAt(p);
  if(p.rounds?.length)return p.rounds.map(r=>secondsAt(r.at)).join(' / ');
  if(p.stall===Infinity)return '未回满';
  if(m.spec.grant&&m.grantAt==null)return '未计回费';
  if(first==null)return m.spec.supports?'待确认':'—';
  if(p.end!=null&&p.end<=first)return '提前离场';
  return first<w.until?String(secondsAt(first)):'窗口外';
}
const trials=['当前方案','首跳晚 1 秒','加压','慢速','迟放 1 秒','迟放并加压'];
function bindRisk(review){
  const worst=review.tests.reduce((i,p,j)=>(p?.leaks||0)>(review.tests[i]?.leaks||0)?j:i,0);
  const q=review.tests[worst],f=q?.sample;
  const n=review.tests.filter(p=>p&&!p.short&&!p.leaks&&!p.left).length;
  const label='时段内清完 '+n+' / '+review.tests.length+' 项';
  if(!f)return n<review.tests.length?`<p class="bindWarning">${label} · 有未完成或缺费，详见复查表</p>`:'';
  const same=new Set(review.tests[0].lost.map(p=>p.name));
  const reason=q.lost.find(p=>!same.has(p.name))||q.lost.at(-1);
  const note=reason?`${secondsAt(reason.at)} 秒 ${esc(reason.name)} 在 ${S.coord(reason.pos)} 离场 · ${esc(reason.by||'原因待核对')}`:'';
  return `<button class="bindWarning" data-map="bindRisk" data-key="${worst}">
    <strong>${label}　${trials[worst]}漏 ${q.leaks} 个</strong>
    ${note?`<span>${note}</span>`:''}
    <span>首漏 ${esc(f.name)} · ${secondsAt(f.arrival)} 秒到 ${S.coord(f.end)}　查看路线 →</span></button>`;
}
function riskNote(r){
  const i=status.reviewIndex,q=measures?.review?.tests[i],f=q?.sample;
  if(status.tab!=='plan'||!f||f.key!==r?.event.key||status.layer!=='path')return '';
  return `<div class="bindNote"><b>${trials[i]} · ${esc(f.name)}</b>
    <span>${secondsAt(f.enter)} 秒出场，${secondsAt(f.arrival)} 秒抵达 ${S.coord(f.end)}，余约 ${num(f.remaining)} 生命。下图沿用常规路线与无阻挡时刻。</span></div>`;
}
function bindPanel(w,review){
  if(!w.team.length)return '';
  const header=review?.before?`<p class="bindSaved">按实际费用选用另一套诱导站位，常规抵达 ${review.before.leaks} → ${w.gaps.length}，离场 ${review.before.removed} → ${w.deaths.length}。</p>`:'';
  const steps=w.team.map((p,i)=>{
    const m=p.m;
    return `<button class="bindStep" data-map="step" data-key="${i}" aria-pressed="${i===status.step}">
      <span>${secondsAt(m.at)}</span>
      <span><b>${esc(p.u.name)}</b><small>${p.u.v.dp} 费${p.u.c.skill?' · S'+p.u.c.skill:''}</small></span>
      <span class="bindSpot">${S.coord(m.pos)} ${P.ARROW[m.dir]}</span>
      <span>${linkCasts(p,w)}</span></button>`;
  }).join('');
  const reasons={target:'干员离场',defeat:'术师倒下',stun:'装置打断',timeout:'持续满 20 秒',exit:'到门'};
  const binds=w.binds.map((b,i)=>{
    const p=w.team[b.slot];
    const target=b.trigger!==b.slot?'由 '+esc(w.team[b.trigger].u.name)+' 触发，选中阻挡者。':b.block?'优先选中阻挡者。':b.taunt?'优先选中高嘲讽目标。':'';
    const text=b.end==null?'仍在施法':secondsAt(b.end)+' 秒 · '+reasons[b.reason];
    return `<button class="bindEvent" data-map="bindRoute" data-key="${i}">
      <strong>术师 ${b.order} → ${esc(p.u.name)} · ${S.coord(p.m.pos)}</strong>
      <span>${secondsAt(b.start)} 秒 · ${b.end==null?text:'持续到 '+text}</span>
      <small>${target}${b.ticks} 跳 · 约 ${num(b.damage)} 点预计扣血</small></button>`;
  }).join('');
  let compare='';
  if(review){
    const names=trials;
    const cells=review.tests.map((p,i)=>`<tr><th scope="row">${names[i]}</th>`+
      (p?`<td>${p.handled}/${p.threats}</td><td class="${p.leaks?'risk':''}">${p.leaks}</td><td>${p.left}</td><td class="${p.short?'risk':''}">${p.short||'0'}</td><td>${p.removed}</td>`:
        '<td colspan="5">部署超出范围</td>')+'</tr>').join('');
    const bad=review.tests.findIndex(p=>!p||p.leaks||p.short);
    const risk=bad<0?review.tests.some(p=>p.left)?'仍有目标在场':'各项均未见漏怪':
      names[bad]+(!review.tests[bad]?'无法排完':review.tests[bad].short?'有费用缺口':'有漏怪');
    const last=w.list.length===w.cleared?'末个目标约在 '+secondsAt(review.last)+' 秒倒下。':'';
    compare=`<div class="bindCompare">
      <div class="between"><b>同一站位复查</b><span class="${bad>=0?'risk':''}">${risk}</span></div>
      <table aria-label="同一站位的六种条件"><thead><tr><th>条件</th><th>处理</th><th>抵达</th><th>在场</th><th>缺费</th><th>离场</th></tr></thead><tbody>${cells}</tbody></table>
      <p>${last}只看扣生命目标。离场按干员人数统计。${review.extra.length?'不计 '+review.extra.map(esc).join('、')+'。':''}</p>
      <details><summary>回放条件与局限</summary>
      <p>加压同时把敌速提高 6%、敌方攻击提高 8%、我方输出降低 10%。慢速取敌速降低 6% 和同刻出场队列的晚端。迟放将部署与首轮计划开技延后 1 秒，仍须付得起费用。</p>
      <p>默认枷锁选中即扣第一跳，另测首跳延后 1 秒。已计入伊内丝二技能隐匿、精二玛恩纳嘲讽和引爆打断。部署交接以 0.33 秒估计。多轮复核包括部分自然回复的攻击技能和安赛尔一技能。常规六项只计确定收益。技能空档、弹药和印痕按本轮接敌重算。</p>
      <p>未完整计算技能前摇、伤害弹道、天赋、召唤、迷彩、特殊攻击、临时控制或再部署。表中为规则推演，不能推算实战胜率。</p></details>
      </div>`;
  }
  return `<section class="bindPanel" aria-label="部署和枷锁">
    ${review?bindRisk(review):''}${header}
    <div class="bindHeading"><span>部署</span><span>干员</span><span>格位</span><span>开技 · 秒</span></div>
    ${steps}
    ${bindTiming(w)}
    ${review?bindHands(review.hands):''}
    <div class="bindLog"><b>枷锁记录</b>${binds||'<p>本窗口未推算出枷锁接触。</p>'}</div>
    ${compare}
  </section>`;
}
function bindBand(times){
  if(!times?.length)return '';
  const cells=times.map(p=>{
    const badge=!p.valid?'缺费':p.leaks?'漏'+p.leaks:p.left?'余'+p.left:'清';
    const title=secondsAt(p.at)+' 秒 · '+badge+' · 最多 '+p.removed+' 人离场';
    return `<button type="button" data-map="setBind" data-key="${p.at}" title="${title}" aria-label="${title}"
      aria-pressed="${!!p.current}" class="${p.complete?'green':'amber'}">
      <span>${secondsAt(p.at)}</span><b>${badge}</b></button>`;
  }).join('');
  const short=times.find(p=>p.current),good=times.filter(q=>q.complete);
  let text='六项都处理完才标「清」。';
  if(short&&!short.complete&&good.length){
    const best=good.slice().sort((a,b)=>a.removed-b.removed||
      Math.abs(a.at-short.at)-Math.abs(b.at-short.at))[0];
    text='可试 '+secondsAt(best.at)+' 秒，六项均清，最多 '+best.removed+' 人离场。';
  }
  return `<div class="bindBand" aria-label="首轮开技时间对照">${cells}</div><small class="bindHint">${text} 点选时间会固定当前整队。漏怪数取六项中最多的一次。</small>`;
}
function bindHands(data){
  const head=`<button data-map="bindHands" aria-pressed="${!!data}" class="${data?'selected':'bare'}">${data?'收起并停用':'试算 24 组'}</button>`;
  const summary=`<div class="between"><b>分步延迟与随机天赋</b>${head}</div>`;
  const body=()=>{
    const wins=data.saves.filter(x=>x.count).sort((a,b)=>b.count-a.count);
    const detail=data.groups.map((g,i)=>{
      if(!g.first)return '';
      const f=g.first,found=f.rescued.map(esc).join('、');
      const times=f.moves.filter(m=>m.at<f.arrival).map(m=>{
        const act=m.casts.filter(t=>t<f.arrival);
        return esc(m.name)+' '+secondsAt(m.at)+' 秒部署'+(act.length?'，'+act.map(secondsAt).join(' / ')+' 秒开技':'');
      });
      return `<details><summary>${i?'加压':'常规'}第 ${f.index} 组 · 最多漏 ${g.worst} 个</summary>
        <p>首个抵达的是${esc(f.name)}，约 ${secondsAt(f.arrival)} 秒到 ${S.coord(f.end)}。</p>
        <p>${times.join('<br>')}</p>
        <p>${found?'这组只需其中一人准时就能清完（'+found+'）。':'只恢复一人的时机仍有缺口。'}</p></details>`;
    }).join('');
    const rows=data.groups.map((g,i)=>`<tr><th scope="row">${i?'加压':'常规'}</th>
      <td>${g.plain}/${g.n}</td><td>${g.rolled}/${g.n}</td><td>${g.gain}</td><td>${g.loss}</td></tr>`).join('');
    const failures=data.groups.reduce((sum,g)=>sum+g.n-g.rolled,0);
    const unavailable=data.groups.reduce((sum,g)=>sum+g.blocked,0);
    return `<table aria-label="随机天赋对照"><thead><tr><th>清完</th><th>不抽取</th><th>按概率</th><th>转好</th><th>转差</th></tr></thead><tbody>${rows}</tbody></table>
      <p>${failures?`按概率时还有 ${failures} 组未清完。${unavailable?'其中 '+unavailable+' 组未能排完。':''}`:'当前 24 组都能清完。'}
      ${wins.length?'每次只恢复一个人的部署和开技，能救回的组数可能重叠。':''}</p>
      ${wins.length?`<div class="bindRescue">${wins.map(p=>`<b>${esc(p.name)} ${p.count} 组</b>`).join('')}</div>`:''}${detail}
      <details><summary>这 24 组怎么选</summary>
      <p>每次部署分别晚 0 至 3 秒，每轮手动开技另晚 0 至 1.5 秒，固定回费技能除外。费用和技力照常核算。两种敌人条件共用 12 套延迟，枷锁首跳交替取立即或晚 1 秒。</p>
      <p>每组各算两遍，只改变是否抽取山的重拳和闪避、安赛尔的额外治疗与斑点赋予的闪避。转好和转差只按本窗口能否清完区分。</p>
      <p>随机种子 ${data.seed}。这些人为选定的情况不能用于估计实战胜率。</p></details>`;
  };
  return `<div class="bindHands" id="bindProbes" tabindex="-1">${summary}${data?body():'<p>每手单独延迟，对比天赋触发，看先保谁的时机。</p>'}</div>`;
}
function bindTiming(w){
  const i=w.team.findIndex(p=>p.u.name==='玛恩纳'&&p.u.c.skill===3&&p.m.cast!=null);
  if(i<0||!measures.review)return '';
  const p=w.team[i],cast=p.m.planned;
  const min=p.m.at+p.m.spec.ready;
  if(!Number.isFinite(cast)||!Number.isFinite(min)||min>w.until)return '';
  return `<div class="bindTiming"><span>玛恩纳 · 首轮计划</span>
    <div><button data-map="nudgeBind" data-key="-0.5" aria-label="提前半秒" ${cast-.5<min-.001?'disabled':''}>−</button>
    <input id="bindAt" type="number" aria-label="玛恩纳首轮开技秒数" value="${secondsAt(cast)}" data-planned="${cast}" min="${secondsAt(min)}" max="${w.until}" step="any" required inputmode="decimal">
    <button data-map="nudgeBind" data-key="0.5" aria-label="延后半秒" ${cast+.5>w.until?'disabled':''}>＋</button>
    <button data-map="nudgeBind" data-key="0" class="bare">试算</button></div></div>
    ${status.sandbox?.bind?'<div class="bindPresets">'+[74,78,85.5].map(t=>
      '<button data-map="bindExample" data-key="'+t+'" aria-pressed="'+(t===cast)+'" class="'+(t===cast?'selected':'bare')+'" '+
      (t<min||t>=w.until?'disabled':'')+'>'+(t===78?'基准 ':'第 ')+t+' 秒</button>').join('')+'</div>':''}
    ${bindBand(measures.review.times)}`;
}

function showAnswer(){
  const w=answer;
  status.sheet=follow&&window.LensOrders?.compile(scene,w,{demo:!!(status.sandbox||status.demo),
    history:!!status.sandbox?.history&&!status.demo,conflict:measures.conflict});
  const empty=!w.team.length,unpaid=w.team.find(x=>x.short),g=w.earliest;
  const duel=scene.board.duel,protect=duel&&scene.routes.some(r=>r.event.friendly);
  const problem=unpaid?'费用缺口':g?duel?'对手抵达 · 有判负风险':'存在缺口':
    w.unfinished?duel&&w.until>=duel.limit?'到时未清 · 有平局风险':'仍有目标在场':
    protect?'还须确认平民存活':'此时段未见缺口';
  const head=empty?'没有可行的首手':problem;
  const first=g?scene.routes.findIndex(r=>r.event.key===g.r.event.key):-1;
  const note=empty?'检查起手费用、可用格和选中时长。也可以点左侧地图指定人选。':
    unpaid?esc(unpaid.u.name)+' 还差 '+unpaid.short+' 费。前面的回费未能兑现。':
    g?`约 ${S.title(g.arrival)}　${esc(g.r.enemy.name)}　${S.coord(g.r.end)}<br>${tip(g)}`:
    measures.lotus?(w.cleared===2?'本次估算两座均已击破，请再核对条件变化和实际编队。':'到所选时刻仍有莲座，建议改为全程复核。'):'简化压力检验，未覆盖隐藏波、特殊技能和所有战场机制。';
  const cards=w.team.map((p,i)=>{
    const m=p.m,u=p.u,s=m.spec,cast=castAt(p),burst=cast!=null&&cast<w.until;
    const paid=m.grantAt==null?null:m.grantAt+(p.stall||0);
    const grant=s.grant&&paid==null?'静默期间不计回费':s.grant&&p.dead&&p.end<=paid?'离场前回费可能不完整':s.grant&&paid>w.until?'回费在窗口外':s.grant?(status.spread&&s.first>s.ready?'最晚 ':'约 ')+S.title(paid)+' 回 '+s.grant+' 费':'';
    const press=p.short?'未能部署':p.dead&&cast!=null&&cast>=p.end?'开技前离场':s.conditional?'回技依赖接敌':!s.supports?'仅估普攻':p.rounds?.length?'开技 '+linkCasts(p,w)+' 秒':burst?(s.manual?'建议开技 ':'自动 / 生效 ')+(measures.lotus?secondsAt(cast)+' 秒':S.title(cast)):'窗口外';
    const bits=[press,grant,p.perHitDP?'命中回费约 '+p.perHitDP+'（未预支）':''].filter(Boolean).join(' · ');
    const decay=m.bursts?.length&&m.bursts[0]<(p.end??w.until)?'凋亡约 '+S.title(m.bursts[0])+' · '+(m.planned!==m.cast?'已重算开技':'锁技 15 秒'):'';
    const note=p.short?'费用不足':p.dead?`约 ${S.title(p.end)} 离场 · ${esc(p.fallsTo)}`:m.pickup!=null?'留意托生莲座 · 空载接触约 '+S.title(m.pickup):m.aoe?.length?'留意萨克斯手弹道':decay;
    return `<div class="planMove${i===status.step?' focus':''}">
      <button data-map="step" data-key="${i}" aria-pressed="${i===status.step}">
      <span class="moveIndex">${i+1}</span><span><b>${esc(u.name)} <small>· ${u.v.dp} 费</small></b>
      <small>${esc(window.LensOps.describe(u))}</small></span><span class="moveTime"><b>${S.coord(m.pos)} ${P.ARROW[m.dir]}</b><small>${S.title(m.at)} 部署</small></span></button>
      <small>${bits}</small>${skillLog(p)}${note?`<small class="danger">${note}</small>`:''}
      ${i===status.step?`<div class="moveInspect"><span>剩 ${Math.floor(m.wallet.dp+1e-6)} 费　${p.healed?'治疗 '+num(p.healed):(measures.lotus?'累计伤害 ':'直接伤害 ')+num(p.damage)}</span>
        <div class="row">${btn('layer','普攻','bare','idle')}${btn('layer','技能','bare','skill')}${btn('pin','固定至此步','bare',i)}</div></div>`:''}</div>`;
  }).join('');
  const eligible=crew.filter(eligibleUnit);
  const uncertain=eligible.filter(u=>!u.c.known).length;
  const mixed=w.list.filter(x=>['mixed','unknown'].includes(x.r.event.unit.damage)).length;
  const gapLife=g?Math.ceil(g.life):0;
  const receives=g?.firstHitBy?'首次命中 '+S.title(g.firstHit)+' · '+esc(g.firstHitBy):'抵达前未被命中';
  const danger=w.deaths.find(p=>!p.short);
  const extra=g&&g.firstHit!=null&&g.arrival>g.firstHit+1?Math.ceil(gapLife/(g.arrival-g.firstHit)):0;
  const reason=empty?'':(g?'<p class="tiny">'+receives+'。剩余约 '+num(gapLife)+' 生命。'+(extra?'按原接敌窗口，还缺约 '+num(extra)+' 点/秒有效伤害。':'')+'</p>':'')+
    (danger?'<p class="tiny">首位离场 · '+S.title(danger.end)+' '+esc(danger.u.name)+' / '+esc(danger.fallsTo)+'</p>':'');
  const report=`<div class="capacity ${g||unpaid||empty?'bad':w.unfinished?'pendingCheck':''}"><div class="between"><b>${head}</b><small>前 ${duration(w.until)}</small></div>
    <p>${note}</p>${reason}${first>=0?btn('linkRoute','定位第一处缺口 →','bare',first):''}
    <div class="tiny">预计处理 ${w.cleared}　·　抵达 ${w.gaps.length}　·　仍在场 ${w.unfinished}</div></div>`;
  $('planAnswer').innerHTML=`${measures.conflict?`<p class="danger">${esc(measures.conflict)}</p>`:''}
    ${status.sheet?'<div class="orderLaunch">'+btn('follow','跟随试排 →','selected')+'<small>'+status.sheet.steps.length+' 步 · 练习计时或用战斗画面对照</small></div>':''}
    ${measures.review&&!empty&&!unpaid&&!g&&!w.unfinished?`<div class="bindTotal"><b>常规处理 ${w.cleared} / ${w.list.length}</b><span>${w.deaths.length} 人离场 · 前 ${duration(w.until)}</span></div>`:report}${w.binds?bindPanel(w,measures.review):summaryOrder(w)}${lotusReview(w,measures.lotus)}${duelReport(w)}${rotationCard(measures.rotations)}${auditCard(measures.summary)}<div class="laneAssume">候选顺序 · 时间按游戏秒${uncertain?'　有 '+uncertain+' 人使用预设练度':''}</div>${cards}
    <details class="laneDetails"><summary>怎么估算？　比较了 ${num(measures.checks)} 个落点与时机</summary>
    ${measures.lotus?guidance(w,measures.lotus):`<p class="tiny">以当前序列和费用进行有限搜索，按 30 次/秒复核攻击机会、阻挡和在场生命。额外比较 ${measures.probes} 次局部调整，采用 ${measures.accepted} 次。只排首轮部署。部分自回攻击技能和安赛尔一技能按整段接敌复核。第二轮起区分技力充满和实际建议时刻，其余技能仅估首次。固定回费假设到点开技，击杀、命中回费不提前支取。</p>
    <p class="tiny">条件波次是下限。未录入的技能仅计普攻。天赋、模组、召唤物、控制、特殊攻击与转场未完整建模。${mixed?'涉及 '+mixed+' 个混伤或伤害类型未知的目标，承伤估计误差可能较大。':''}结果不能换算成通关概率。</p>`}</details>`;
}
function inkPanel(){
  const r=scene.routes[status.select];
  if(status.inkRun&&!status.report)ink.calc(scene,status,crew,r);
  result.innerHTML=ink.panel(scene,status,crew,r)+(status.sandbox?labConditions():'');
}
function inspect(time){
  const bar=$('corrTime');
  if(!bar||!$('corrMarkers'))return;
  bar.value=String(time);
  status.survey=+bar.value;
  const stamp=Number(status.survey.toFixed(1))+' 秒';
  $('corrSec').textContent=stamp;
  $('corrMark').textContent='开局后 '+stamp;
  const gate=$('corrGate'),pulse=scene.navigation.pulse;
  if(gate)gate.style.display=pulse&&status.survey>=pulse.opened?'none':'';
  $('corrSnapshot').innerHTML=gateUI.summary(scene,status.survey,status.select);
  $('corrMarkers').innerHTML=corridor.markers(scene,status.survey,status.select);
}
function inspectPanel(){
  result.innerHTML=gateUI.readout(scene,status.survey,status.select);
}
function content(){
  const plan=status.tab==='plan';
  const printing=status.tab==='imprint',survey=status.tab==='corridor';
  $('atlasTabs').innerHTML=btn('tab','出场表',status.tab==='wave'?'on':'','wave')+
    (scene.navigation?btn('tab','绕路对照',survey?'on':'','corridor'):'')+btn('tab','站位试排',plan?'on':'','plan')+
    (ink.available(scene)?btn('tab','拆刺',printing?'on':'','imprint'):'');
  if(printing)inkPanel();
  if(survey)inspectPanel();
  mapDetail();
  if(plan)planBody();
  else if(!printing&&!survey)waves();
}
function repaint(){
  sync();toolbar();content();
}
function open(tab){
  const view=viewOf();
  if(!dlg.open)dlg.showModal();
  if(status.source!==view){
    reset();
    result.scrollTop=0;main.scrollTop=0;
    status.source=view;
    Object.assign(status,initial(view));
    status.tab=tab;
    repaint();
  }else{
    if(tab==='imprint'&&status.tab!==tab)selectRoute(ink.select(scene,status));
    status.tab=tab;content();
  }
  dlg.scrollTop=0;
}


function eligibleUnit(u){
  if(scene.part==='final')return status.sent.includes(u.name);
  return scene.part!=='duel'||!status.declared.length||status.declared.includes(u.name);
}
function configureCell(){
  const place=scene.spaces.find(p=>p.key===status.cell);
  const list=crew.map((u,i)=>({u,i})).filter(({u})=>u.op.high===(place.type==='high')&&
    eligibleUnit(u));
  const used=status.placement;
  const placers=list.filter(({u})=>!used.some(p=>p.name===u.name));
  const slot=used.length;
  const taken=used.some(x=>x.key===place.key);
  const disabled=taken||!placers.length||slot>=T.slots(scene.view);
  $('placeEdit').innerHTML=disabled?'<p class="tiny">已固定、部署已满或队伍没有合适的人选。</p>':
    `<div class="pinForm"><label>第 ${slot+1} 手<select id="pinUnit">${placers.map(({u,i})=>opt(i,u.name+' · '+u.v.dp+' 费',-1)).join('')}</select></label>
      <label>朝向<select id="pinDir">${P.DIR.map((d,i)=>opt(i,P.ARROW[i]+d,0)).join('')}</select></label>
      <label>最早部署秒数<input id="pinAt" type="number" min="0" max="599" value="0"></label>
      ${btn('commit','固定并重算','selected')}</div>`;
}
function pick(index,stay=false){
  if(!scene.routes[index])return;
  status.select=index;status.layer='path';
  if(!stay)status.cell=-1;
  if(status.tab==='imprint'){status.report=status.chosen=null;inkPanel();}
  if(status.tab==='corridor')inspectPanel();
  if(status.tab==='wave'){
    for(const el of result.querySelectorAll('.eventRow')){
      const val=+el.dataset.key===index;
      el.classList.toggle('current',val);el.setAttribute('aria-pressed',String(val));
    }
  }
  mapDetail();
}
function act(action,key){
  const i=Number(key);
  switch(action){
    case 'open':open('wave');return;
    case 'plan':open('plan');return;
    case 'follow':if(answer&&status.sheet)follow(status.sheet);return;
    case 'showCorridor':open('corridor');return;
    case 'imprint':open('imprint');return;
    case 'bindLevel':{
      if(!status.sandbox?.bind)return;
      const p=status.sandbox.config.details['山'];
      Object.assign(p,p.phase===1?{phase:2,level:60}:{phase:1,level:80});
      break;
    }
    case 'bindDevice':
      if(!status.sandbox?.bind)return;
      status.pins['0/0/t2']=status.pins['0/0/t2']>4?4:5;
      break;
    case 'corrTime':inspect(i);return;
    case 'corrPress':{
      const field=$('corrAt');
      if(key==='input'&&!field.reportValidity())return;
      const at=key==='hold'?null:key==='input'?field.valueAsNumber:i;
      status.empAt=at;
      status.open.delete(67);status.block.delete(67);
      if(at!=null)status.survey=Math.round((at+.75)*10)/10;
      status.placement=[];break;
    }
    case 'obstacle':{
      const device=corridor.options(scene).find(q=>q.k===i);
      if(!device)return;
      if(device.active)status.open.add(i);else status.open.delete(i);
      status.block.delete(i);status.placement=[];
      if(device.name==='震撼装置')status.empAt=null;
      break;
    }
    case 'inkReset':{
      const q=ink.source(scene,status);
      if(q){delete status.clears[q.key];status.open.delete(q.key);}
      break;
    }
    case 'inkSource':status.focusKey=i;status.tab='imprint';result.scrollTop=0;break;
    case 'inkCalc':status.inkRun=true;content();return;
    case 'inkBranch':{
      const [n,row]=key.split('/').map(Number);
      const g=scene.clock.groups[n];
      if(!g?.imprint)return;
      status.pins[g.key]=row;status.gates={};status.clears={};status.focusKey=null;
      status.open.clear();status.placement=[];main.scrollTop=result.scrollTop=0;break;
    }
    case 'inkTeam':
    case 'inkRow':
      if(!status.report)return;
      if(action==='inkTeam'){status.paired=!!i;status.inkRow=0;}
      else status.inkRow=i;
      status.chosen=ink.selectRow(status.report,status);
      status.layer='path';status.step=-1;status.cell=-1;content();return;
    case 'inkMove':
      status.step=i;status.layer=status.layer==='skill'?'idle':'skill';status.cell=-1;
      inkPanel();mapDetail();main.scrollTop=0;
      if(matchMedia('(max-width:780px)').matches)main.scrollIntoView({block:'start'});
      return;
    case 'close':dlg.close();return;
    case 'roster':dlg.close();roster();return;
    case 'clear':
      if(status.sandbox?.history){practice(status.sandbox.config,status.sandbox.view,status.sandbox.history);return;}
      if(status.sandbox?.detour){detour(status.sandbox.original,status.sandbox.view,status.sandbox.bind);return;}
      if(status.sandbox?.imprint){imprint(status.sandbox.config,status.sandbox.view);return;}
      if(status.sandbox){example(status.sandbox.config,status.sandbox.view);return;}
      status.source=null;open(status.tab);return;
    case 'techLab':{
      if(!status.sandbox)return;
      status.sandbox.config.field.growth={atk:i,def:i,hp:i};
      status.placement=[];
      break;
    }
    case 'tab':
      cancelJob();status.tab=key;status.cell=-1;
      status.step=-1;status.layer='path';
      if(key==='imprint')selectRoute(ink.select(scene,status));
      content();result.scrollTop=0;return;
    case 'config':status.expanded=!status.expanded;toolbar();return;
    case 'uncustom':status.clears={};status.pins={};status.gates={};status.extra=[];break;
    case 'jump':
      status.clears={};status.empAt=null;status.trigger=i;status.query='';status.gates={};main.scrollTop=0;result.scrollTop=0;status.pickup=[];status.placement=[];status.open.clear();status.block.clear();break;
    case 'wave':status.wave=i;waves();result.scrollTop=0;return;
    case 'pick':pick(i);return;
    case 'linkRoute':pick(i,true);main.scrollTop=0;return;
    case 'unselect':status.cell=-1;mapDetail();return;
    case 'cell':status.cell=i;mapDetail();return;
    case 'layer':status.layer=key;mapDetail();return;
    case 'choose':configureCell();return;
    case 'lock':{
      const k=status.cell;
      if(corridor.options(scene).some(q=>q.k===k)){act('obstacle',String(k));return;}
      if(scene.blocked.has(k)){status.open.add(k);status.block.delete(k);}
      else{status.open.delete(k);status.block.add(k);}
      const index=status.placement.findIndex(p=>p.key===k);
      if(index>=0)status.placement.length=index;
      break;
    }
    case 'brand':{
      const k=status.cell;
      status.brand=status.brand.includes(k)?status.brand.filter(x=>x!==k):[...status.brand,k];
      break;
    }
    case 'seat':
      if(status.pickup.includes(i))status.pickup=status.pickup.filter(x=>x!==i);
      else if(status.pickup.length<3)status.pickup.push(i);
      status.cell=i;mapDetail();return;
    case 'salute':case 'sample':case 'original':
      status.demo=action==='salute'?'salute':action==='sample';status.sent=[];status.declared=[];status.placement=[];break;
    case 'autoCrew':status.declared=[];status.placement=[];break;
    case 'declare':{
      const name=crew[i].name;
      status.declared=status.declared.includes(name)?status.declared.filter(n=>n!==name):
        [...status.declared,name].slice(0,scene.view.entrants);
      status.placement=[];
      break;
    }
    case 'sent':{
      const name=crew[i].name;
      status.sent=status.sent.includes(name)?status.sent.filter(n=>n!==name):[...status.sent,name].slice(0,9);
      status.placement=[];
      break;
    }
    case 'earlier':case 'later':{
      const log=tape();
      if(!log)return;
      const list=shots(log);
      position(action==='earlier'?(list.reverse().find(k=>k<status.tick)??0):
        (list.find(k=>k>status.tick)??log.last));
      return;
    }
    case 'bindHands':
      status.testHands=!status.testHands;
      status.focusSample=true;break;
    case 'bindExample':
      action='setBind';
      // fall through
    case 'setBind':
    case 'nudgeBind':{
      const field=$('bindAt');
      if(!field||!answer||!Number.isFinite(i))return;
      // A value displayed as 77.27 can stand for frame 2318. Preserve
      // that frame across a no-op or a half-second nudge.
      const stored=Number(field.dataset.planned);
      const start=field.valueAsNumber===secondsAt(stored)?stored:field.valueAsNumber;
      const goal=action==='setBind'?i:start+i;
      if(Number.isFinite(goal))field.value=secondsAt(goal);
      if(!field.reportValidity()||!Number.isFinite(goal))return;
      status.placement=answer.trial.moves.map(m=>({name:m.spec.u.name,key:m.key,dir:m.dir,
        at:m.at,cast:m.spec.id==='玛恩纳3'?goal:m.planned}));
      status.restoreClock=true;
      break;
    }
    case 'bindRisk':{
      const f=measures?.review?.tests[i]?.sample;
      const j=f?scene.routes.findIndex(r=>r.event.key===f.key):-1;
      if(j<0)return;
      status.reviewIndex=i;
      pick(j);
      main.scrollTop=0;
      if(matchMedia('(max-width: 760px)').matches)main.scrollIntoView({block:'start'});
      return;
    }
    case 'bindRoute':{
      status.reviewIndex=null;
      const b=answer?.binds?.[i];
      if(!b)return;
      const j=scene.routes.findIndex(r=>r.event.key===b.key);
      if(j<0)return;
      status.select=j;status.layer='path';status.step=b.slot;
      status.cell=answer.team[b.slot].m.key;
      mapDetail();showAnswer();
      main.scrollTop=0;
      if(matchMedia('(max-width: 760px)').matches)main.scrollIntoView({block:'start'});
      return;
    }
    case 'step':
      status.step=i;status.layer=answer.team[i].m.spec.supports?'skill':'idle';
      status.cell=answer.team[i].m.key;
      showAnswer();mapDetail();
      if(matchMedia('(max-width: 760px)').matches)$('routeView').scrollIntoView({block:'start'});
      return;
    case 'pin':
      status.placement=answer.trial.moves.slice(0,i+1).map(m=>({name:m.spec.u.name,key:m.key,dir:m.dir,at:m.at,cast:m.cast}));
      break;
    case 'retime':if(!saveTimes())return;break;
    case 'unpin':status.placement=[];break;
    case 'commit':{
      const u=crew[+$('pinUnit').value];
      status.placement.push({name:u.name,key:status.cell,dir:+$('pinDir').value,at:Math.max(0,Math.min(599,+$('pinAt').value))});
      break;
    }
    default:return;
  }
  repaint();
}


function onclick(ev){
  const node=ev.target.closest('[data-map],[data-xy]');
  if(!node)return;
  if(node.hasAttribute('data-tick'))status.tick=+node.dataset.tick;
  if(node.hasAttribute('data-xy'))act('cell',node.dataset.xy);
  else act(node.dataset.map,node.dataset.key);
}
$('routes').addEventListener('click',onclick);
dlg.addEventListener('click',onclick);
dlg.addEventListener('close',()=>{
  if(dlg.open)return;
  cancelJob();
  if(status.sandbox?.history||status.sandbox?.imprint||status.sandbox?.detour){
    reset();scene=measures=answer=null;crew=[];
    main.replaceChildren();result.replaceChildren();
    for(const id of ['atlasTitle','atlasMode','atlasTools','atlasTabs','atlasOptions'])$(id).replaceChildren();
  }
});
dlg.addEventListener('keydown',ev=>{
  if((ev.key==='Enter'||ev.key===' ')&&ev.target.hasAttribute('data-xy')){
    ev.preventDefault();act('cell',ev.target.dataset.xy);
  }
});
dlg.addEventListener('change',ev=>{
  const el=ev.target,meta=el.dataset,x=+el.value;
  if(el.id==='triggerSelect'){act('jump',el.value);return;}
  if(el.id==='inkClear'){
    const q=ink.source(scene,status);
    if(!q)return;
    if(el.value==='')delete status.clears[q.key];
    else status.clears[q.key]=Math.max(0,Math.min(7200,x));
  }
  else if(el.id==='inkLimit')status.inkLimit=x;
  else if(el.id==='inkDP')status.dp=el.value===''?null:Math.min(99,Math.max(0,Math.round(x)));
  else if(el.id==='mapLimit')status.horizon=x;
  else if(el.id==='mapDP')status.dp=el.value===''?null:Math.min(99,Math.max(0,Math.round(x)));
  else if(el.id==='fires')status.fires=Math.min(30,Math.max(0,Math.round(x)));
  else if(el.id==='mapSpread')status.spread=el.checked;
  else if(el.id==='mapQuick')status.quick=el.checked;
  else if(el.id==='duelPair'){
    status.duel=el.value?el.value.split(',').map(Number):[];
    status.placement=[];status.query='';status.declared=[];result.scrollTop=0;main.scrollTop=0;
  }
  else if(meta.choice){
    status.clears={};
    if(x<0)delete status.pins[meta.choice];else status.pins[meta.choice]=x;
    status.gates={};
  }else if('gate' in meta){
    if(el.value==='')delete status.gates[meta.gate];
    else status.gates[meta.gate]=Math.max(0,Math.min(7200,x));
  }else if(meta.hidden){
    status.clears={};
    const forbidden=({normal_amiya:'hard_amiya',hard_amiya:'normal_amiya',box_1:'box_3',box_3:'box_1'})[meta.hidden];
    status.extra=status.extra.filter(k=>k!==meta.hidden&&k!==forbidden);
    const always=S.flags(scene.clock.mode,scene.view.relics.map(x=>x.name));
    if(el.checked&&!always.has(forbidden))status.extra.push(meta.hidden);
    status.pins={};status.gates={};
  }else return;
  repaint();
});
dlg.addEventListener('input',ev=>{
  if(ev.target.id==='corrTime'){inspect(+ev.target.value);return;}
  if(ev.target.id==='seatTick'){position(+ev.target.value);return;}
  if(ev.target.id!=='enemyFilter')return;
  status.query=ev.target.value.trim();
  let count=0;
  for(const row of $('eventList').querySelectorAll('button')){
    const show=scene.routes[+row.dataset.key].enemy.name.includes(status.query);
    row.hidden=!show;if(show)count++;
  }
  const title=result.querySelector('.waveHead strong');
  if(title)title.textContent='出场清单 · '+count;
});
reset();
return {preview,open,example,practice,imprint,detour};

};
