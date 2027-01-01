'use strict';

window.LensLifeUI=(()=>{
  const F=window.LensField;
  const presets=['1/1','1/3','2/3','2/2'];
  function controls(cfg,prefix){
    const v=F.life(cfg);
    const input=(name,label,field)=>`<label>${label}<input type="number" inputmode="numeric" id="${prefix}${name}" data-life="${field}" min="1" max="999" step="1" value="${v[field]??''}" placeholder="待核对"></label>`;
    return `<section class="lifeTools" data-life-box>
      <div class="lifeFields">${input('Now','目标生命','current')}${input('Max','生命上限','max')}
        <label>开战时有护盾<select data-life="shield" id="${prefix}Shield">${[['','待核对'],['yes','有护盾'],['no','无护盾']].map(([k,t])=>
          `<option value="${k}"${v.shield===k?' selected':''}>${t}</option>`).join('')}</select></label>
        <div class="lifePresets">${presets.map(l=>`<button type="button" data-life-set="${l}">${l}</button>`).join('')}</div>
      </div>
      <div class="lifeHint" data-life-hint></div>
    </section>`;
  }
  function read(root){
    const v={};
    for(const el of root.querySelectorAll('[data-life]')){
      if(el.type==='number')v[el.dataset.life]=el.value===''?null:el.valueAsNumber;
      else v[el.dataset.life]=el.value;
    }
    return F.life(v);
  }
  function invalid(scope){
    return [...scope.querySelectorAll('[data-life]')].some(el=>!el.parentNode.hidden&&!el.validity.valid);
  }
  function bind(scope,changed){
    for(const el of scope.querySelectorAll('[data-life-set]'))el.onclick=()=>{
      const [a,b]=el.dataset.lifeSet.split('/');
      scope.querySelector('[data-life="current"]').value=a;
      scope.querySelector('[data-life="max"]').value=b;
      changed();
    };
  }
  function status(esc,report){
    const row=(items,label,cl)=>items.length?`<span class="${cl}"><b>${label}</b>${esc(items.join('、'))}</span>`:'';
    return row(report.active,'已生效','on')+row(report.off,'未满足','off')+row(report.unknown,'待核对','todo');
  }
  function update(root,report,raw,esc,extra=''){
    const box=root.querySelector('[data-life-box]');
    if(!box)return false;
    const hp=report.needs.some(x=>x!=='shield');
    box.hidden=!report.needs.length;
    for(const el of box.querySelectorAll('[data-life]')){
      el.parentNode.hidden=el.dataset.life==='shield'?!report.needs.includes('shield'):!hp;
    }
    box.querySelector('.lifePresets').hidden=!hp;
    for(const el of box.querySelectorAll('[data-life-set]'))
      el.setAttribute('aria-pressed',String(el.dataset.lifeSet===raw.current+'/'+raw.max));
    const message=invalid(box)?'目标生命和上限请填 1 到 999 的整数，未知可留空。':
      hp&&report.error?'当前目标生命不能超过上限，请核对这两个数。':'';
    box.querySelector('[data-life-hint]').innerHTML=message?`<span role="alert" class="todo">${message}</span>`:
      status(esc,report)+extra;
    return !!message;
  }
  return {controls,read,invalid,update,status,bind};
})();

window.LensLineup=function makePanel({stateOf,viewOf,book,Ops,FX,db,dialog,$,opts,esc,b,commit}){
  const Life=window.LensLifeUI;
  const requirements=cfg=>FX.condition(cfg.life,db,stateOf().relics);
  const time=t=>t==null?'待定':Number(t.toFixed(2))+' 秒';
  const effective=()=>FX.roster(Ops,book,db,stateOf(),viewOf());
  const rules=()=>stateOf().relics.flatMap(name=>(db[name]||[]).map(rule=>({name,rule})));
  function hint(){
    const list=effective().sort((x,y)=>(x.entry??Infinity)-(y.entry??Infinity));
    if(!list.length)return '';
    const u=list[0],n=list.filter(x=>x.c.known).length;
    return `<div class="deploymentSummary"><div class="between"><h3>上场准备</h3>${b('teamStats','本局面板 ›','selected')}</div>
      <p class="tiny">${n}/${list.length} 人练度已核对。仅按初始费用与自然回费估算。</p>
      ${list.slice(0,4).map(a=>`<div class="between deployLine"><b>${esc(a.name)}${a.c.known?'':'*'}</b><span>${a.v.dp} 费 · ${a.entry===0?'可首发':a.entry==null?(viewOf().dp==null?'待填起手费用':'超过费用上限'):time(a.entry)}</span></div>`).join('')}
      ${u.entry>0?`<small class="danger">最早下人约 ${time(u.entry)}，检查首波来向。</small>`:''}</div>`;
  }
  function inputs(){
    const cfg=FX.config(stateOf().field,db),arr=rules();
    const pick=arr.filter(({rule:r})=>r.stack==='count');
    const data=stateOf(),special=data.relics.some(n=>n.endsWith('之谜'));
    const needs=requirements(cfg).needs.length;
    if(!needs&&!pick.length&&!special&&!arr.some(({rule:r})=>r.inspiration||r.stack==='thought'))return '';
    return `<div class="line"></div><h3>本次作战条件</h3>
      ${needs?Life.controls(cfg.life,'life')+'<small>按这场战斗的数值填写。未知可留空，换关后清空。护盾看开战时的状态。</small>':''}
      ${special?`<label class="pair">本关位于诡谲断章<input type="checkbox" id="isEpisode" ${cfg.episode?'checked':''}></label>`:''}
      ${arr.some(({rule:r})=>r.stack==='thought')?`<label class="pair">携带思绪数量<input type="number" min="0" max="99" id="thoughts" value="${cfg.thought}"></label>`:''}
      ${pick.map(({name,rule:r})=>`<label class="pair">${esc(name)} · 叠加层数<input type="number" min="0" max="${r.max}" data-layers="${esc(name)}" value="${cfg.counts[name]||0}"></label>`).join('')}`;
  }
  function read(){
    const cfg=FX.config(stateOf().field,db);
    if($('modalBody').querySelector('[data-life-box]'))cfg.life=Life.read($('modalBody'));
    if($('isEpisode'))cfg.episode=$('isEpisode').checked;
    if($('inspired'))cfg.inspiration=$('inspired').value;
    if($('squadBonus')){
      cfg.band=$('squadBonus').value;
      for(const k of ['atk','def','hp'])cfg.growth[k]=+$('dev_'+k).value;
    }
    if($('thoughts'))cfg.thought=+$('thoughts').value;
    for(const input of $('modalBody').querySelectorAll('[data-layers]'))cfg.counts[input.dataset.layers]=Number(input.value);
    return FX.config(cfg,db);
  }
  const line=(text,v,base)=>`<div><small>${text}</small><strong>${v}</strong>${base!==v?` <small>原 ${base}</small>`:''}</div>`;
  function card(a){
    const s=a.skill,v=a.v,m=a.field,z=a.baseValues,details=[];
    if(a.freeze)details.push('落地冻结 '+a.freeze+' 秒');
    if(m.haste)details.push('前 10 秒攻速 +'+m.haste);
    if(m.healPct)details.push('治疗倍率 +'+Math.round(100*m.healPct)+'%');
    if(m.regen||m.regenPct)details.push('每秒回血约 '+Math.round((m.regen||0)+(m.regenPct||0)*v.hp));
    if(m.pen)details.push('忽略 '+Math.round(100*m.pen)+'% 防御');
    if(m.startAtkPct)details.push('开技后 1 秒攻击约 +'+Math.round(m.startAtkPct*v.atk)+'，需在这 1 秒内出手');
    if(s?.firstSP){
      const wait=Ops.intervalAfter(a);
      details.push('首次结束 0.1 秒后回 '+s.firstSP+' 技力，受阻回和上限影响');
      if(wait!=null)details.push('按首次就绪即开，结束后再等约 '+Number(wait.toFixed(2))+' 秒充满');
      else if(s.ammo)details.push('弹药打完才开始计算');
    }
    if(m.spHit)details.push('攻击额外回技 '+m.spHit);
    if(m.spHurt)details.push('受击额外回技 '+m.spHurt);
    if(m.everySP)details.push('每 '+m.everySP+' 秒补 1 技力');
    if(m.everyHP)details.push('每 '+m.everyHP+' 秒回复约 '+Math.round(v.hp*m.hpTick)+' 生命');
    if(m.pulses)details.push(m.pulses.map(t=>'每 '+t+' 秒补 1 技力').join('、'));
    if(m.endTile){
      const wall=m.endTile,gains=!a.op.high&&a.op.branch!=='librator';
      details.push(wall.name+' · 蓝门周围八格生命 '+wall.hp+(gains?'，常态挡 '+(a.block+wall.block):''));
    }
    if(a.start!==v.hp)details.push('落地生命约 '+a.start);
    const skillLabel=!s?'无技能':s.type==='passive'?'被动':s.source==='time'?s.initial+'/'+s.sp+' · 每秒 '+s.rate+' 技力':Ops.readiness(s);
    const eta=s&&s.type!=='passive'&&a.ready!=null?' · 最早约 '+time(a.ready)+' 可用':'';
    return `<div class="item lineupCard"><div class="between"><b>${esc(a.name)}　<small>${esc(Ops.describe(a))}</small></b>${b('quickOperator','改练度','bare',a.name)}</div>
      <div class="profileStats">${line('费用',v.dp,z.dp)}${line('生命',v.hp,z.hp)}${line('攻击',v.atk,z.atk)}${line('防御',v.def,z.def)}${line('法抗',v.res,z.res)}${line('攻速',v.speed,z.speed)}${line('再部署',v.redeploy,z.redeploy)}</div>
      <p class="tiny"><span class="accent">${a.entry===null?(viewOf().dp==null?'待填起手费用':'检查费用上限'):a.entry===0?'可首发':'单人最早 '+time(a.entry)}</span>　常态挡 ${a.block} · 间隔 ${+a.interval.toFixed(2)} 秒</p>
      <p class="tiny">${esc(s?.name||'')}　${esc(skillLabel)}${esc(eta)}</p>
      ${details.length?`<small>${esc(details.join(' · '))}</small>`:''}
      ${a.used.length?`<p class="tiny tone0">已套用 ${esc(a.used.join(' / '))}</p>`:''}
      ${a.ignored.length?`<p class="tiny danger">未计 ${esc(a.ignored.join(' / '))}</p>`:''}
    </div>`;
  }
  function show(){
    const v=viewOf(),list=effective().sort((x,y)=>(x.entry??Infinity)-(y.entry??Infinity));
    const selected=stateOf().relics;
    const cfg=FX.config(stateOf().field,db),check=requirements(cfg);
    const missing=selected.filter(n=>n!=='惧傲之谜'&&!db[n]&&!Object.keys(v.relics.find(q=>q.name===n)?.m||{}).length);
    dialog('本局队伍面板',`<div id="fieldBox">
      <div class="between"><b>${esc(v.s.name)} · N${v.d} · ${v.dp??'未知'} 起始费</b>${b('relicCondition','修改条件','selected')}</div>
      <p class="tiny">按单独首发排序，先不扣队友费用。默认自然回费 ${list[0]?.dpRate??1}/秒。攻击回复和受击回复取决于实战，未换算成固定时刻。</p>
      ${check.needs.length?`<div class="lifeHint"><b>目标生命 ${cfg.life.current??'?'}/${cfg.life.max??'?'}</b>${Life.status(esc,check)}</div>`:''}
      ${list.map(card).join('')||'<p>请先选本场出战干员。</p>'}
      <div class="note"><small>同类百分比按加法估算。仅计算列出的修正，协议按当前队伍职业人数估算。未覆盖天赋光环、战中触发或特殊叠加，预设值可点「改练度」核对。</small>
      ${missing.length?`<p class="tiny">未作数值计算的藏品　${esc(missing.join('、'))}</p>`:''}</div>
      </div>`);
  }
  function lifeCheck(cfg){
    return Life.update($('modalBody'),requirements(cfg),cfg.life,esc);
  }
  return {show,hint,inputs,read,effective,lifeCheck};
};
