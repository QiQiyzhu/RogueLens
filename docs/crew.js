'use strict';
window.LensCrew=function makeCrew({book,M,presets,E,$,dialog,b,esc,opts,range,link,onCommit,stateOf}){
  const byName=new Map(presets.map(x=>[x.name,x]));
  const names=[...new Set([...byName.keys(),...Object.keys(book.units)])];
  const jobs=[...new Set(Object.values(book.units).map(x=>x.job))];
  const cache=new Map();
  let picked,details,query='',job='',limit=45,editing,editingName,fromCard='';
  const info=name=>M.profile(book,name,details[name]);
  const traits=name=>M.tags(info(name),byName.get(name));
  const traitsAll=()=>[...new Set([...picked].flatMap(traits))];
  const label=name=>'<b>'+esc(name)+'</b>　<span class="tiny">'+book.units[name].job+' / '+book.units[name].stars+'★</span>';
  function start(state,extras=[],tentative={}){
    const clean=M.clean(book,[...state.squad,...extras],{...state.details,...tentative});
    picked=new Set(clean.squad);
    details=clean.details;
    query='';job='';limit=45;fromCard='';
  }
  function open(state,extras=[],tentative={}){
    start(state,extras,tentative);
    list();
  }
  function list(){
    dialog('干员与练度',`<div id="crewBox">
      <div class="row"><input id="qop" style="flex:1;min-width:100px" type="search" value="${esc(query)}" autocomplete="off" placeholder="搜 ${names.length} 位干员或能力" aria-label="搜索干员"><select id="jobFilter" aria-label="职业">${opts(['',...jobs],job,k=>k||'全部职业')}</select></div>
      <p class="tiny">先选人，再点「练度」核对技能。预设采用可用最高精英阶段和等级、潜能 1、信赖 0。手动标明的短板会保留。</p>
      <div class="scrollList" id="opList"></div>
      <div id="opSummary"></div>${b('applyRoster','确认并补齐未知能力','primary wide')}</div>`,'qop');
    $('qop').oninput=()=>{query=$('qop').value;limit=45;render();$('opList').scrollTop=0;};
    $('jobFilter').onchange=()=>{job=$('jobFilter').value;limit=45;render();$('opList').scrollTop=0;};
    render();
  }
  function render(){
    const q=E.normalize(query);
    const arr=names.filter(n=>{
      const op=book.units[n];
      if(job&&op.job!==job)return false;
      if(!q)return true;
      if(!cache.has(n))cache.set(n,E.normalize(n+' '+op.job+' '+op.skills.map(s=>s.name).join(' ')));
      return cache.get(n).includes(q)||E.normalize(traits(n).join(' ')).includes(q);
    });
    arr.sort((x,y)=>Number(picked.has(y))-Number(picked.has(x)));
    const rows=arr.slice(0,limit).map(name=>{
      const a=info(name),yes=picked.has(name),preset=byName.get(name);
      return `<div class="item"><div class="between"><div>${b('operator',(yes?'✓ ':'＋ ')+esc(name),yes?'yes':'',name)}　<span class="tiny">${a.op.job} ${a.op.stars}★</span></div>
        ${b('editOperator',a.c.known?'已核对 · 练度':'练度 ›',a.c.known?'bare':'selected',name)}</div>
        <div class="crewMeta">${esc(M.describe(a))}　${esc(traits(name).join(' / '))}</div>
        ${preset&&yes?`<p class="tiny">${esc(preset.when)}</p>`:''}</div>`;
    });
    $('opList').innerHTML=(rows.join('')||'<p>没找到干员。试试名字的一部分，或换个职业。</p>')+(arr.length>limit?b('moreOps','继续查看 · 余 '+(arr.length-limit)+' 人','bare'):'');
    const tags=traitsAll(),roles=stateOf().roles;
    const unresolved=[...picked].filter(n=>!details[n]?.known);
    $('opSummary').innerHTML=`<div class="tiny">已选 ${picked.size} 人　${unresolved.length?unresolved.length+' 人含预设值':''}</div><div class="row crewChips">${[...picked].map(n=>b('editOperator',esc(n),details[n]?.known?'yes':'',n)).join('')}</div>
      <div class="tags">${tags.map(t=>`<span class="tag ${roles[t]===-1?'no':'yes'}">${esc(t)}${roles[t]===-1?' · 保留缺项':''}</span>`).join('')}</div>`;
  }
  function toggle(name){
    if(!M.has(book,name))return;
    if(picked.has(name))picked.delete(name);else if(picked.size<100)picked.add(name);
    render();
  }
  function save(){
    const state=stateOf(),clean=M.clean(book,[...picked],details);
    const roles={...state.roles};
    for(const t of state.inferred||[])if(roles[t]===1)delete roles[t];
    const inferred=traitsAll().filter(t=>!roles[t]);
    for(const t of inferred)roles[t]=1;
    const block=state.squad.some(x=>!picked.has(x))?0:state.block;
    onCommit({...clean,roles,inferred,block});
  }
  function diagram(a,active){
    const cells=active?a.active:a.base;
    const xx=cells.map(v=>v[0]),yy=cells.map(v=>v[1]);
    const x0=Math.min(-1,...xx),x1=Math.max(1,...xx);
    const y0=Math.min(-1,...yy),y1=Math.max(1,...yy);
    const selected=new Set(cells.map(v=>v.join(',')));
    let tiles='';
    for(let row=y0;row<=y1;row++)for(let col=x0;col<=x1;col++){
      const home=col===0&&row===0;
      tiles+=`<i class="${home?'home':selected.has(col+','+row)?'lit':''}">${home?'›':''}</i>`;
    }
    return `<div class="attackRange" style="grid-template-columns:repeat(${x1-x0+1},14px)" aria-hidden="true">${tiles}</div>`;
  }
  const number=(key,text,value,lo,hi,hint='')=>`<label>${text}<input type="number" id="unit_${key}" value="${esc(value??'')}" min="${lo}" max="${hi}" placeholder="${esc(hint)}"></label>`;
  const select=(key,text,values,current,fmt)=>`<label>${text}<select id="unit_${key}">${opts(values,current,fmt)}</select></label>`;
  const overrides={hp:'生命',atk:'攻击',def:'防御',res:'法抗',dp:'费用',block:'阻挡',speed:'攻速'};
  function edit(name,quick=false){
    if(!M.has(book,name))return;
    if(quick){start(stateOf());fromCard=name;}
    editingName=name;editing=info(name).c;
    showEditor();
  }

  function gearControl(a,typing){
    const node=$('gearLine');
    if(!a.op.modules){node.hidden=true;return;}
    const pending=typing&&$('unit_module')?.value;
    const selected=pending||a.c.module;
    const options=M.moduleChoices(a.op,a.c).map(m=>{
      const label=m.code+'　'+m.name+' · '+m.level+' 级'+(m.missing.length?'　需 '+m.missing.join('、'):'');
      return `<option value="${esc(m.id)}"${selected===m.id?' selected':''}${m.missing.length?' disabled':''}>${esc(label)}</option>`;
    }).join('');
    const stats=a.gear?Object.entries(a.gear.values).map(([k,n])=>{
      const field=overrides[k]||(k==='redeploy'?'再部署':k);
      return field+' '+(n>0?'+':'')+n+(k==='redeploy'?' 秒':'')+(k in a.c.manual?'（手填覆盖）':'');
    }).join('　'):pending?'当前数值不满足装备条件，确认后将卸下模组。':'按当前精英阶段、等级和信赖开放。未装备时不加属性。';
    node.innerHTML=`<label>模组<select id="unit_module"><option value="">未装备</option>${options}</select></label>
      <small>${esc(stats)}</small>`;
  }

  function showEditor(){
    const name=editingName,a=M.profile(book,name,editing),{op,c}=a;
    const original=M.profile(book,name,{...c,manual:{}}).v;
    dialog('核对干员练度',`<div id="crewEdit">
      <div class="between"><div>${label(name)}</div>${link('https://prts.wiki/w/'+encodeURIComponent(name),'PRTS')}</div>
      <div class="profileFields">
      ${select('phase','精英阶段',range(op.phases.length),c.phase,i=>'精英 '+i)}
      ${number('level','等级 · 上限 '+a.maxLevel,c.level,1,a.maxLevel)}
      ${select('potential','潜能',range(op.potential.length+1).map(i=>i+1),c.potential)}
      ${number('trust','信赖 %',c.trust,0,200)}
      ${c.skill?select('skill','携带技能',op.skills.map((s,i)=>i+1).filter(i=>op.skills[i-1].phase<=c.phase),c.skill,i=>'S'+i+' '+op.skills[i-1].name)+select('rank','技能等级',range(a.cap).map(i=>i+1),c.rank,i=>i<=7?i+' 级':'专精 '+(i-7)):''}
      </div><div id="gearLine"></div><div id="unitStats"></div>
      <details ${Object.keys(c.manual).length?'open':''}><summary>按面板修正 · 可选</summary>
      <p class="tiny">填局外面板值，留空沿用估算。已经包含历史重构或藏品的战中数值会被再次加成。切换精英阶段、潜能、模组或等级后请重新核对。</p><div class="profileFields">${Object.entries(overrides).map(([k,t])=>number('manual_'+k,t,c.manual[k],['atk','hp','speed'].includes(k)?1:0,M.fields[k],original[k])).join('')}</div></details>
      <p class="tiny">按公开等级端点线性估算白值，计入信赖、潜能和所选模组的固定属性。天赋、特性、分队、藏品及战中增益须另核对。技力按单独部署计算。</p>
      <div class="row">${!fromCard?b('backRoster','返回队伍','bare'):''}${b('confirmOperator',picked.has(name)?'确认这份练度':'确认并加入队伍','primary')}</div></div>`);
    $('crewEdit').addEventListener('input',ev=>{
      if(ev.target.tagName==='INPUT'){readEditor();stats(true);}
    });
    $('crewEdit').addEventListener('change',ev=>{
      if(ev.target.tagName==='SELECT'){
        readEditor();
        if(ev.target.id==='unit_phase'){
          const choices=op.skills.filter(x=>x.phase<=editing.phase);
          if(!choices.length)editing.skill=0;
        }
        showEditor();
      }else if(ev.target.type==='number'&&ev.target.value!==''){
        readEditor();ev.target.value=ev.target.id.includes('_manual_')?editing.manual[ev.target.id.slice(12)]:editing[ev.target.id.slice(5)];stats();
      }
    });
    stats();
  }
  function readEditor(){
    const vals={manual:{}};
    for(const el of $('crewEdit').querySelectorAll('input,select')){
      const key=el.id.slice(5);
      if(el.value==='')continue;
      if(key.startsWith('manual_'))vals.manual[key.slice(7)]=Number(el.value);
      else vals[key]=key==='module'?el.value:Number(el.value);
    }
    editing=M.normalize(book,editingName,vals);
  }
  function stats(typing=false){
    const a=M.profile(book,editingName,editing),{v,skill:s}=a;
    const ft=M.trait(a);
    gearControl(a,typing);
    $('unitStats').innerHTML=`<div class="profileStats">${Object.entries(overrides).map(([k,t])=>`<div><small>${t}</small><strong>${v[k]}</strong></div>`).join('')}</div>
      <div class="reach"><div><small>朝右 · 基础</small>${diagram(a,false)}</div>
      ${s?.range?`<div><small>技能范围</small>${diagram(a,true)}</div>`:''}
      <div><b>${a.op.high?'高台':'地面'} · ${ft.healer?'治疗 / 支援':ft.aerial?'可对空':ft.burstAir?'技能对空':'未计常态对空'}</b><br><small>常态挡 ${a.block}　基础间隔 ${+a.interval.toFixed(2)} 秒<br>再部署 ${v.redeploy} 秒${ft.noAttack&&!ft.healer?' · 平时不攻击':''}</small></div></div>
      <div class="skillLine">${s?`<b>${esc(s.name)}</b>　${s.type==='passive'?'被动':(s.type==='auto'?'自动':'手动')+'开启 · '+s.initial+'/'+s.sp+' 技力'}<br>`:''}${esc(M.readiness(s))}${s?.duration>0?' · 持续 '+s.duration+' 秒':s?.ammo?' · 弹药制':''}</div>
      <div class="tags">${M.tags(a,byName.get(a.name)).map(t=>`<span class="tag yes">${esc(t)}</span>`).join('')}</div>`;
  }
  function confirm(){
    if(!$('crewEdit'))return;
    readEditor();
    details[editingName]={...editing,known:true};
    picked.add(editingName);
    if(fromCard)save();else list();
  }
  return {open,toggle,save,edit,confirm,list,more(){limit+=45;render();}};
};
