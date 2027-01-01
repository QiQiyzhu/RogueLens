'use strict';
// A single reviewed frame. The caller owns the capture and clears it on exit.
window.LensHandView=function({$,esc,paint,finish}){

  const H=window.LensHUD,results=$('candidates'),submit=$('applyImage');
  let current=null;
  function clear(){
    current=null;
    results.removeAttribute('data-hand');
  }
  function status(v,c){
    if(c.cooldown)return c.coolTicks!=null?'冷却约 '+(c.coolTicks/10).toFixed(1)+' 秒':'疑似冷却 · 秒数待核';
    if(c.fee==null)return '核对费用';
    if(v.dp!=null&&v.dp<c.fee)return '差 '+(c.fee-v.dp)+' 费';
    if(v.slots===0)return '空位为 0';
    if(v.dp==null)return '当前费用待核';
    return '费用足够';
  }
  function draft(){
    const {plan}=current;
    const rows=[...results.querySelectorAll('[data-passenger]')].map(el=>({
      name:el.value,fee:$('handFee'+el.dataset.passenger).value
    }));
    return H.transfer(plan,{start:$('handStart').checked,dp:$('handDP').value,
      slots:$('handSlots').value,rows});
  }
  function summary(){
    submit.disabled=true;
    if(!current)return;
    const {plan,live}=current;
    if(live){submit.textContent='暂停后核对';return;}
    if(!plan){submit.disabled=false;submit.textContent='看完，关闭';return;}
    const start=$('handStart').checked;
    $('handDP').disabled=$('handSlots').disabled=!start;
    for(const el of results.querySelectorAll('[data-passenger]')){
      const fee=$('handFee'+el.dataset.passenger);
      fee.disabled=!el.value;
      const orig=plan.prices?.get(el.value);
      const caption=$('handOrig'+el.dataset.passenger);
      caption.textContent=orig==null?'':'原 '+orig+' 费';
    }
    const hint=$('handStatus');
    try{
      const d=draft(),n=Object.keys(d.card).length;
      const fees=Object.entries(d.card).map(([name,fee])=>name+' '+fee+' 费');
      const account=plan.kind==='ferry'?'当前 '+d.dp+' 费 · 空位 '+(plan.cap-d.reserve):'起手 '+d.dp+' 费 · 预留 '+d.reserve+' 位';
      hint.textContent=(start?account:'只带入卡片费用')+
        (n?'　'+fees.slice(0,2).join('、')+(n>2?' 等 '+n+' 张':''):'');
      hint.dataset.ready='yes';
      submit.textContent=plan.kind==='ferry'?'核对无误，带入重排':'核对无误，带入决战';
      submit.disabled=false;
    }catch(error){
      hint.textContent=error.message;
      hint.dataset.ready='no';submit.textContent='请核对';
    }
  }
  function accept(){
    if(!current||current.live||submit.disabled)return;
    if(!current.plan){finish();return;}
    const plan=current.plan;
    let delta;
    try{delta=draft();}catch{summary();return;}
    finish();plan.accept(delta);
  }
  function display(v,frame,plan,live=false){
    current={v,plan,live};
    const rows=H.proposed(v,plan);
    const approved=rows.filter(r=>r.ready).length;
    results.dataset.hand='yes';
    $('emptyResults').hidden=true;
    $('candidateCount').textContent=v.cards.length+' 张卡 · '+approved+' 张高分';
    const edit=plan&&!live;
    function amount(id,label,value){
      const number=value??'—';
      return `<label><small>${label}</small>${edit?`<input id="${id}" aria-label="${label}" inputmode="numeric" maxlength="3" placeholder="待填" value="${value??''}">`:`<b>${number}</b>`}</label>`;
    }
    const ferry=plan?.kind==='ferry';
    const confirm=ferry?'画面停在 '+plan.at+'。一起带入当前费用和空位':'画面在无忧觉刚转场，尚未部署。一起带入费用和空位';
    const info=ferry?'空位只校准本趟。若画面时间不同，请先回到重排页调整时间。':'空位不足时转为预留席位。已部署、冷却和站位请另核。';
    const block=edit?`<label class="handStart"><input type="checkbox" id="handStart">${esc(confirm)}</label>
      <p class="handNote">按 ${plan.cap} 个部署位、费用上限 ${plan.max} 核对。${info}</p>`:'';
    const cards=v.cards.map((c,i)=>{
      const r=rows[i],n=i+1;
      const tag=c.job==='装置或召唤物';
      const label=tag?c.job:r.name||'姓名待核';
      const origin=c.cooldown&&c.steady!==false&&c.hit?.accepted?(c.hit.remembered?'本场头像':'冷却头像'):'';
      const detail=[!tag?c.job||'职业待核':'',origin,r.duplicate?'同名':c.steady===false?'未连续确认':r.ready?'已匹配':!tag&&!origin?'待核对':'',status(v,c)].filter(Boolean).join(' · ');
      const inputs=edit?`<div class="handChange">
        <select aria-label="第 ${n} 张对应乘客" data-passenger="${i}">
        <option value="">跳过此卡</option>${plan.crew.map(name=>`<option value="${esc(name)}"${r.choice===name?' selected':''}>${esc(name)}</option>`).join('')}</select>
        <input aria-label="第 ${n} 张实填费用" maxlength="3" id="handFee${i}" inputmode="numeric" value="${c.fee??''}" placeholder="费">
        <small id="handOrig${i}"></small></div>`:'';
      return `<div class="handCard" data-handrow="${i}" data-trusted="${r.ready?'yes':'no'}">
        <canvas width="96" height="98" aria-hidden="true"></canvas>
        <div><div class="handTitle"><strong>${n}　${esc(label)}</strong><b>${c.fee??'—'} 费</b></div>
        <small>${esc(detail)}</small></div>${inputs}</div>`;
    }).join('');
    results.innerHTML=`<div class="handStatus">
      ${amount('handDP','当前费用',v.dp)}${amount('handSlots','剩余部署位',v.slots)}
      <label><small>可见卡片</small><b>${v.cards.length}</b></label></div>
      ${block}${cards||'<p class="handNote">没有读到清晰卡片。请保留下方整排头像。</p>'}
      <p class="handNote">${edit&&ferry?'只更新选中的待登船干员费用。冷却和站位需另核。':edit?'只更新当前送达名单中选中的费用。核对后回到条件页，可重新排阵。':'费用够也可能受冷却、地形或职业限制。截图无法确认场上干员、技能和练度。'}</p>
      ${edit?'<div id="handStatus" role="status"></div>':''}`;
    for(const row of results.querySelectorAll('[data-handrow]')){
      const i=Number(row.dataset.handrow);
      const canvas=row.querySelector('canvas');
      canvas.getContext('2d').drawImage(frame,...v.cards[i].box,0,0,96,98);
      row.onpointerenter=()=>paint(i);row.onpointerleave=()=>paint();
      row.onfocusin=()=>paint(i);row.onfocusout=()=>paint();
    }
    if(!live)results.scrollTop=0;
    summary();
  }
  return {clear,display,accept,summary};
};
