'use strict';
window.LensImprintUI=function({esc,btn,pill,opt,num}){
const S=window.LensSchedule,I=window.LensImprints,P=window.LensPlanner,T=window.LensTransit;
const short=t=>Number.isFinite(t)?Number(t.toFixed(2))+'s':'—';
const name=q=>q.kind==='tear'?'饮泣之刺':'年代之刺';
const group=scene=>scene.clock.groups.filter(g=>g.imprint);
const available=scene=>scene.zone.list.length||group(scene).length;
function source(scene,status){
  return scene.zone.list.find(q=>q.key===status.focusKey)||scene.zone.list.find(q=>!q.off)||scene.zone.list[0];
}
function select(scene,status){
  const q=source(scene,status),hits=I.timeline(scene);
  const direct=q?.group&&scene.targets.find(r=>r.event.group===q.group);
  status.focusKey=q?.key;
  const through=q&&hits.find(h=>h.r.visits.some(v=>q.cells.includes(v.key)&&v.end>q.begin&&v.start<q.end));
  return direct||through?.r||hits[0]?.r||scene.first;
}
function strip(scene,r){
  if(!scene.zone.list.length||!r?.threat||!r.goal)return '';
  const {times,seconds}=I.crossing(r,scene.zone);
  if(!times.length)return '<div class="inkStrip"><small>本条路线没有经过已知印痕。</small></div>';
  const start=r.enter,duration=Math.max(.01,r.eta-start);
  const blocks=times.map(v=>`<i style="left:${Math.max(0,(v.start-start)/duration*100)}%;width:${(v.end-v.start)/duration*100}%"></i>`).join('');
  return `<div class="inkStrip">
    <div class="between"><b>印痕内合计 ${short(seconds)}</b>${pill(scene.zone.halve?'区内物法 ×0.5':'未到 N14','ink')}</div>
    <div class="inkTrack" aria-hidden="true">${blocks}</div>
    <div class="between"><small>入场 ${short(start)}</small><small>到点 ${short(r.eta)}</small></div>
    <div class="inkSpans">${times.map(v=>btn('cell',S.coord(v.startCell)+' '+short(v.start)+' – '+short(v.end),'miniLink',T.tileKey(v.startCell))).join('')}</div>
    </div>`;
}
function branches(scene){
  return group(scene).map(g=>{
    const items=g.options.map(o=>{
      const w=o.weight==null?'':Number((o.weight*100).toFixed(1))+'% ';
      let text=o.label;
      if(g.key==='1/0/g3'&&scene.board.title==='争议频发')text=o.label.includes('饮泣')?'饮泣之刺':'年代之刺';
      return btn('inkBranch',esc(w+text),o.i===g.chosen?'selected':'bare',scene.clock.groups.indexOf(g)+'/'+o.i);
    });
    return `<div class="inkLabel">随机组 ${esc(g.name)} · 表内权重${g.manual?' · 已指定':' · 预览'}</div>
      <div class="inkChoose">${items.join('')}</div>`;
  }).join('');
}
function selectRow(report,status){
  const rows=status.paired?report.pairs:report.best;
  return rows[status.inkRow]||rows[0];
}
function calc(scene,status,crew,r){
  const q=source(scene,status);
  if(!q||!crew.length||q.off||q.carry||scene.part==='final')return;
  const opts={route:r,dp:status.dp??scene.view.dp,duo:true,slots:T.slots(scene.view),window:status.inkLimit};
  const report=I.compare(scene,q,crew,opts);
  if(!report.pairs.length)status.paired=false;
  status.inkRow=0;status.report=report;
  status.chosen=selectRow(report,status);status.opts=opts;
}
const line=trial=>trial.remaining>0?'余 '+num(Math.ceil(trial.remaining)):short(trial.fall)+(trial.ok?' 拆掉':' 有损失');
function workload(scene,status,r,q){
  const trial=status.chosen;
  if(!r?.goal||!r.threat)return '';
  const through=r.visits.some(v=>q.cells.includes(v.key)&&v.end>q.begin&&v.start<q.end);
  let title='先守 '+S.coord(r.end),reason;
  if(!through||q.off)reason='这条路线没有经过这根刺的印痕。拆它无法改善本条路线。';
  else if(!scene.zone.halve)reason='当前难度下不计敌方印痕减伤，先避开我方凋亡损伤。';
  else if(!trial)reason='先在印痕外找输出位，未核实能否提前拆刺。';
  else if(!trial.ok)reason='当前尝试无法安全拆掉，不要把这一波的输出押在拆刺上。';
  else{
    const saved=I.relieved(r,scene.zone,q,trial.fall);
    if(saved>1e-6){
      title='可缩短 '+short(saved)+' 的减伤路段';
      reason='预计 '+short(trial.fall)+' 拆掉。仍要有人守 '+S.coord(r.end)+'，拆刺手同一时间不能兼顾清怪。';
    }else reason=trial.fall>=r.eta?'预计拆完时，已比无阻挡到点晚 '+short(trial.fall-r.eta)+'。':'拆完时这段印痕已走完，或仍有其他刺覆盖。';
  }
  return `<div class="inkAdvice"><b>${title}</b>
    <p>${esc(r.enemy.name)} · ${S.coord(r.start)} → ${S.coord(r.end)} · ${r.event.conditional?'最早 ':''}${short(r.eta)}</p><p>${reason}</p></div>`;
}

function rows(scene,status,q){
  const {report,chosen,opts}=status;
  if(!report)return '';
  if(!report.best.length)return '<p class="tiny">当前费用、格子和射程下没有可核算的输出位。可调整队伍、费用或时间窗再试。</p>';
  const set=status.paired?report.pairs:report.best;
  const toggles=btn('inkTeam','单人 · '+report.best.length,status.paired?'bare':'selected',0)+
    (report.pairs.length?btn('inkTeam','双人 · '+report.pairs.length,status.paired?'selected':'bare',1):'');
  const tag=chosen.ok?'样本中可拆':'仅作诊断';
  const detail=chosen.details.map((d,i)=>`<div class="inkOp"><div class="between"><b>${i+1}　${esc(d.name)}　${S.coord(d.pos)} ${P.ARROW[d.dir]}</b>
    ${btn('inkMove','看射程',status.step===i&&status.layer!=='path'?'selected':'bare',i)}</div>
    <div>${d.price} 费 · ${short(d.at)} 部署 · ${d.skill==null?'未开技':short(d.skill)+' 开技'}</div>
    <small>首击 ${short(d.shot)} · 累计 ${num(d.damage)}${d.coverage?'':' · 仅普攻'}${d.known?'':' · 默认练度'}</small>
    ${d.lock!=null?`<div class="inkRisk">${short(d.lock)} 首次凋亡 · 共 ${d.bursts.length} 次 · 失血 ${num(d.loss)}</div>`:''}
    ${d.end!=null?'<div class="inkRisk">'+short(d.end)+' 倒下</div>':''}${d.landing!=null?'<div class="inkRisk">可能被莲座带走</div>':''}</div>`).join('');
  const stress=I.stress(scene,q,chosen,opts).map(({output,trial})=>`<div><small>${output===1?'原输出':output<1?'少 15%':'多 15%'}</small><strong>${trial?line(trial):'—'}</strong></div>`).join('');
  const choices=set.map((p,i)=>btn('inkRow',`<span>${p.details.map(d=>esc(d.name)).join(' → ')}</span><span>${line(p)}</span>`,p===chosen?'inkTry on':'inkTry',i));
  return `<div class="between"><div class="inkChoose">${toggles}</div>${pill(tag,chosen.ok?'':'caution')}</div>
    ${detail}<div class="inkStress">${stress}</div>
    <small>同站位、同出手顺序，合计 ${chosen.price} 费。输出按比例浮动，未换队。</small>
    <div class="inkList">${choices.slice(0,4).join('')}</div>${choices.length>4?`<details class="laneDetails"><summary>其余顺序 · ${choices.length-4}</summary><div class="inkList">${choices.slice(4).join('')}</div></details>`:''}
    <p class="tiny">单人 ${report.tried} 组射程与位置，双人 ${report.joint} 次尝试。双人最多取 6 名输出，每人至多 2 格，按顺序各留一个结果。双方都实际打出伤害才列入。</p>`;
}
function panel(scene,status,crew,r){
  const q=source(scene,status),b=branches(scene);
  if(!q)return `<div class="inkPanel">${b}<p>这条分支没有定位到已知的刺。</p></div>`;
  const stats=I.stats(scene.view,q),times=I.timeline(scene);
  const select=scene.zone.list.length>1?`<div class="inkChoose">${scene.zone.list.map(v=>
    btn('inkSource',S.coord(v.pos)+(v.off?' · 已移除':''),q.key===v.key?'selected':'bare',v.key)).join('')}</div>`:'';
  const clear=`<div class="inkSetup"><label>假设已拆除的时刻（秒）<input id="inkClear" type="number" min="0" max="7200" step="0.1" placeholder="未拆除" value="${status.clears[q.key]??''}"></label>
    ${btn('inkReset','保持完整','bare')}</div>
    <small>手动填写会截断印痕并限制拆刺时间，试排也按此时间计算。假设另有人拆除，不会自动释放地块。</small>`;
  const table=times.map(({index,r:p,first,seconds})=>btn('linkRoute',`<span>${esc(p.enemy.name)} · ${S.coord(p.end)}</span><span>${short(first)} / ${short(seconds)}</span>`,r===p?'inkTry on':'inkTry',index)).join('');
  const action=!crew.length?btn('roster','先选干员','selected'):!status.report?btn('inkCalc','用 '+crew.length+' 人试拆','selected'):'';
  const limit=[30,60,90,120].map(n=>opt(n,n+' 秒',status.inkLimit)).join('');
  const test=q.carry||scene.part==='final'?'<p class="tiny">独立触发段暂按原有关卡的刺完整保留。切回主线再试拆。</p>':
    q.off?'<p class="tiny">已假设该刺不发挥作用。恢复完整后可试拆。</p>':
    `<div class="inkSetup"><label>开局费<input id="inkDP" type="number" min="0" max="99" placeholder="待核实" value="${status.dp??scene.view.dp??''}"></label>
    <label>自刺出现起<select id="inkLimit">${limit}</select></label>${action}</div>
    ${rows(scene,status,q)}`;
  return `<div class="inkPanel">${b}${select}
    <div class="between inkTitle"><strong>${S.coord(q.pos)}　${name(q)}</strong>${pill(q.cells.length+' 格 · '+(q.off?'已移除':q.carry?'沿用':(q.conditional?'最早 ':'')+short(q.begin)))}</div>
    <div class="inkStat">生命 ${num(stats.health)}　防御 ${num(stats.armor)}　法抗 ${num(stats.resistance)}</div>
    ${workload(scene,status,r,q)}${test}
    <h3>修正印痕</h3>${clear}
    <details class="laneDetails"><summary>经过印痕的目标 · ${times.length}</summary><p class="tiny">右列为首次进入和累计时长，按当前预览，包含其他未拆的刺。</p><div class="inkList">${table}</div></details>
    <div class="inkMethod">每秒 100 凋亡，累计 1000 后锁技 15 秒，每秒 −1 技力和 100 法伤。按站立时长、法抗及常规模型估算，不叠加，不中断已开启的技能。</div>
    <small>仅测试持续瞄准一根刺，计自然回费及 0.8 秒部署间隔。未模拟抢仇恨、其他敌人伤害、主动治疗、元素恢复及其他印痕来源。部分天赋未计入。结果独立于站位试排。</small>
    </div>`;
}
return {source,select,available,strip,calc,selectRow,panel};
};
