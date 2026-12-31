'use strict';
window.LensSermonRearUI=function({esc,btn,stats,part,note,warn,group,stamp,num,
  move,draw,stop,start,select,busy,moves,change}){
  const R=window.LensSermonRear,N=window.LensSermonRun,B=window.LensSermonThunder;
  const F=window.LensFerry,S=window.LensSchedule,T=window.LensTransit;
  const coord=k=>S.coord(T.cell(k));
  const jump=(t,label)=>btn('fTime',t,label);
  let record,seed,base,plan,data,j,tab,problem,limit,demo,ore;
  let times,targets=[],error='',preview='before';
  const current=()=>tab==='early'&&times?times[preview].row:data?.rows[j];
  function reset(){
    times=null;targets=[];error='';record=seed=base=plan=data=null;j=0;tab='help';problem='';limit=null;
  }
  function focus(){
    const row=current();
    if(!row)return;
    const i=row.rows.findIndex(m=>row.added.includes(m.name));
    const time=i>=0?row.rows[i].at:row.rear.missed?.at??row.fall??row.until;
    select(Math.max(0,i));move(record.k.debut+Math.min(time,row.until));
  }
  function request(){
    stop();problem='';data=times=null;tab='help';error='';targets=[];
    start({task:'rear',plan,cfg:{budget:limit}});
  }
  function enter(ctx,z,options,origin,sample,gold){
    if(record!==z||base!==origin||demo!==sample){
      reset();record=z;base=origin;demo=sample;ore=gold;
      try{
        const set=N.prepare(ctx,z,options);
        plan=demo?B.outline(R.seed(set)):B.outline(origin.rows);
        if(demo)plan[0].hold=ore===85?16:ore===95?30:24;
        if(!plan.length)throw Error('empty');
        B.restore(set,plan);
        seed=structuredClone(plan);
      }catch{problem='没有可复现的部署。请先核实已送达的乘客和可用位置。';}
    }
    if(!data&&!problem&&!busy())request();
  }
  function complete(value){
    if(data){
      if(!value){error='没有完成复核，请检查补位与站位后重试。';return;}
      times=value;targets=times.selected.map(p=>p.i);preview=times.changed?'after':'before';nextTap();return;
    }
    if(!value){problem='这组条件下无法复核，请返回「条件」检查费用和送达的乘客。';return;}
    data=value;j=data.choice;focus();
  }
  function caption(r=current()){
    if(!r)return '';
    const a=r.rear;
    if(!a.paid)return '部署未完成';
    if(!a.down)return '奎隆还剩 '+num(a.hp)+' 生命';
    if(!a.known)return '超出本次推演范围';
    if(a.lives)return '漏 '+a.escaped+' 个 · 扣 '+a.lives+' 生命';
    if(a.active)return '还有 '+a.active+' 个威胁待核对';
    return '约 '+stamp(a.critical)+' 清完扣点目标';
  }
  function offer(r){
    const a=r.rear,b=data.rows[0].rear;
    const team=r.rows.filter(m=>r.added.includes(m.name));
    const advise=team.map(m=>{
      const act=m.casts.find(c=>c.start>=m.at&&c.start<=a.critical);
      const i=r.rows.indexOf(m);
      return `<div class="srMove">${btn('fAction',i+'/'+m.at,`<b>${esc(m.name)}　${esc(m.label)}</b><span>${stamp(m.at)} · ${m.price} 费</span>`,false,'sLine')}
        ${act?btn('fAction',i+'/'+act.start,esc(m.skill)+'　'+stamp(act.start)+' 开技',false,'bare'):'<small>未在主路结束前开技</small>'}</div>`;
    }).join('');
    const info=!a.down?'先调整转场火力。首领抵达后不能再用补位延长输出时间。':
      !a.known||!a.paid?'条件不完整，暂不推荐补位。':a.ok?
        team.length?'保留原来的操作，等奎隆倒下后再补。':a.second?'当前扣点目标都已解决，不必专门为莲座再花费。':'原队已清完本次增援，无需追加部署。':
        a.missed?esc(a.missed.name)+' 在 '+stamp(a.missed.at)+' 到达，剩 '+num(a.missed.hp)+' 生命。':'仍需检查存活的目标。';
    const buttons=[0,...Array.from({length:data.rows.length-1},(_,i)=>i+1)].map(i=>{
      const o=data.rows[i];
      const label=esc(data.labels[i]);
      return btn('fRearChoice',i,`<span>${label}<small>${caption(o)}</small></span><span>${i?'+'+o.spent+' 费':'不追加'}<small>${i?o.saved+' / '+o.stress.length+' 档':'对照'}</small></span>`,i===j,'sLine');
    });
    const attempts=r.stress?`<div class="srDelays">${r.stress.map(o=>`<div class="${o.ok?'ok':''}">
        <small>${o.t}s</small><b>${o.ok?'守住':o.lives==null?'未落地':o.lives?'漏 '+o.lives:'未清'}</b></div>`).join('')}</div>
      ${note('横向看奎隆倒下后等多久才开始补人。实际落地还要等够费和操作间隔。只测这 10 个时间点，不当作通关率。')}`:'';
    const opened=data.opening;
    const warning=opened.down<opened.total?'转场复测仅 '+opened.down+' / '+opened.total+' 组及时击倒奎隆':'转场复测 '+opened.down+' / '+opened.total+' 组击倒奎隆';
    const compare=j&&a.ok&&b.missed?'原队在 '+stamp(b.missed.at)+' 漏掉'+esc(b.missed.name)+'，还剩 '+num(b.missed.hp)+' 生命。':'';
    const audit=data.visits?'共试 '+data.visits+' 种补位，'+data.rejected+' 种因费用、站位、时机或操作不一致排除。原条件下 '+data.passed+' 种守住，保留 '+(data.rows.length-1)+' 种做慢按复核。':'';
    return `<div class="srAlert ${a.ok?'good':''}"><strong>${caption(r)}</strong><p>${compare||info}</p>${advise}</div>
      ${stats([['奎隆倒下',a.down?stamp(a.fall):'—'],['追加费用',r.spent||0],['倒下后慢按守住',r.stress?r.saved+' / 10':'—']])}
      ${btn('fRearTab','early','<span>'+warning+'</span><strong>调开技 ›</strong>',false,'srRisk'+(opened.down<opened.total/2?' low':''))}
      ${a.second?note('第 40 秒已触发莲座，'+(a.early?'主路结束前带走 '+a.early+' 人。':'扣点目标离场前未带走干员。')):''}
      ${attempts}
      ${b.down&&!b.ok&&b.known&&b.paid?`${part('最多追加多少费')}${group('fRearBudget',[['13','13 费'],['30','30 费'],['40','40 费'],['all','不限']],limit==null?'all':String(limit))}`:''}
      ${buttons.length>1?`${part('补位与原队对照')}<div class="sList">${buttons.join('')}</div>`:''}
      ${audit?note(audit):''}`;
  }
  function riders(r){
    const ride=r.threat.ride;
    if(!ride)return note(r.rear.down?'奎隆在第 40 秒以前已倒下，不会触发第二批莲座。':'当前计算没有触发第二批。');
    const a=r.rear,q=r.threat.units.find(m=>m.seat);
    const events=ride.riders.map(v=>btn('fTime',v.t,`<span>${esc(v.name)} · ${coord(v.key)}<small>${stamp(v.contact)} 接触${v.departed?' · 先离场':''}</small></span>
      <span>${stamp(v.t)} 装载<small>${v.t<=a.critical?'仍有扣点目标':'主路结束后'}</small></span>`,false,'sLine'));
    const path=data.path.map(v=>jump(v.start,coord(v.key)+' '+stamp(v.start))).join('');
    const left=a.rideKill??a.rideEnd;
    return `<div class="srAlert"><strong>莲座进门不扣生命</strong>
        <p>装载干员会改变后续火力。主路结束后的轨迹只表示继续行进会发生什么。</p></div>
      <div class="sInline">${jump(ride.trigger,stamp(ride.trigger)+' 触发')}${jump(ride.spawn,stamp(ride.spawn)+' 出现')}
      ${left!=null?jump(Math.max(ride.spawn,left-1),stamp(left)+(a.rideKill?' 击倒':' 到点')):''}</div>
      ${stats([['主路前装载',a.early+' 人'],['总装载',a.total+' / 3'],['莲座余血',num(Math.ceil(q.remaining))]])}
      ${part('接触与装载')}${events.length?`<div class="sList">${events.join('')}</div>`:note('当前演算未接人。')}
      ${part('空载参照 · B20 → G21')}
      <div class="sInline">${path}</div>
      ${note('上列是无干扰空载时靠近格中心的时刻，F21 经过两次。实际位置请看图上「舟」。C20 固定等待 10 秒，首次装载后移动速度减半，最多载 3 名干员。重构体和黄金盟誓不作为乘客。')}
      ${note('若奎隆在触发后、莲座出现前倒下，按召唤已排队继续追踪。这一边界、莲座离场和战斗实际结算时刻仍需实测。')}`;
  }

  function kickoff(targets){
    stop();preview='before';error='';times=null;
    start({task:'rear',plan,cfg:{retune:true,targets,extra:data.rows[j].extra||[]}});
  }
  function nextTap(){
    const i=times.selected.findIndex((q,k)=>times.before.taps[k]!==times.after.taps[k]);
    const idx=i<0?0:i,who=times.selected[idx];
    const time=times[preview].taps[idx];
    if(who&&time>=0){
      select(Math.max(0,current().rows.findIndex(p=>p.name===who.name)));move(record.k.debut+time);
    }else focus();
  }
  function timing(){
    if(!times){
      if(busy())return `<div class="sfLoading"><b id="srProgress">正在从转场开始逐秒复算…</b>
        ${note('固定原有的站位和补位人选，调整最多两人的开技时间。切换到其他页即可停止。')}</div>`;
      return (error?warn(error):note('这组开局尚未复核。'))+btn('fRearSearch','','重新搜索');
    }
    const {before,after,gain,loss,selected,changed}=times;
    const a=before.paired,b=after.paired;
    const msg=!changed?'未找到评分更好的开技方案':!after.row.rear.ok?'调整后仍有风险':
      b.ok<=a.ok?'换时机未增加复测守住数':loss?'多守住部分条件，也有新的失守':'调整后多守住 '+gain+' 组条件';
    const line=selected.map(({name},k)=>{
      const from=before.taps[k],to=after.taps[k],active=times[preview].taps[k];
      const value=t=>t>=0?stamp(t):'没开出';
      const i=current().rows.findIndex(p=>p.name===name);
      const label=`<span>${esc(name)}<small>${esc(current().rows.find(p=>p.name===name)?.skill||'')}</small></span>
        <span>${value(from)} → ${value(to)}<small>${from===to?'时刻不变':to<0?'未能开技':'点此定位'}</small></span>`;
      return active<0||i<0?`<div class="sLine">${label}</div>`:btn('fAction',i+'/'+active,label,false,'sLine');
    });
    const sample=o=>o.ok?'守住':!o.down?'首领':!o.paid?'部署':o.lives?'漏 '+o.lives:'未清';
    const probe=N.probes();
    const test=probe.map((v,i)=>`<tr><td>${v.loss} 费</td><td>${v.delay}s</td><td>${v.space}s</td><td>${v.wind}s</td>
      <td>${sample(a.cases[i])}</td><td>${sample(b.cases[i])}</td></tr>`).join('');
    return `<div class="srAlert ${b.ok>a.ok&&after.row.rear.ok?'good':''}">
      <strong>${msg}</strong><p>原时机 ${a.ok} / ${a.total}　调整后 ${b.ok} / ${b.total}　新增失守 ${loss} 组</p></div>
      ${group('fRearPreview',[['before','看原时机'],['after','看调整后']],preview)}
      ${part('首轮开技 · '+(j?'补位 ':'')+esc(data.labels[j]))}
      <div class="sList">${line.join('')||note('这组干员没有可调整的手动开技。')}</div>
      ${note('两列都从奎隆现身起算。站位和出场顺序固定，等费用、部署保护和手动间隔结束后再开技。')}
      ${stats([['原时机击倒',a.down+' / '+a.total],['调整后击倒',b.down+' / '+b.total],['新增守住',gain+' 组']])}
      ${changed&&after.row.rear.ok?btn('fRearApply','','采用新时机并重新搜索补位'):''}
      ${times.candidates.length>2?`<details class="srInputs"><summary>更换要调整的干员</summary>
        ${note('选一至两人。选第三人会替换最早选中的干员。')}
        <div class="sInline">${times.candidates.map(v=>btn('fRearToggle',v.i,esc(v.name),targets.includes(v.i))).join('')}</div>
        ${btn('fRearSearch','','按所选干员重算')}</details>`:''}
      <details class="srInputs"><summary>${a.total} 组逐项对照</summary>
        <table class="sbTable"><thead><tr><th>少带</th><th>慢按</th><th>多等</th><th>前摇</th><th>原</th><th>新</th></tr></thead><tbody>${test}</tbody></table>
        ${note('少带是转场少带的费用，慢按是手动开技延迟，多等是部署间隔增量，前摇是增援首击耗时。首领表示未击倒奎隆。')}</details>
      ${note('试了 '+times.visits+' 组时机，原条件守住 '+times.accepted+' 组。取 '+times.tested+' 组做三种额外复测后排序。锁定方案后，另用相同的 24 组条件对照。结果仅供判断手速和费用风险。')}
      ${part('当前回放 · '+(preview==='before'?'原时机':'调整后'))}${moves()}`;
  }

  function panel(){
    const changed=plan&&seed&&plan.some((q,i)=>q.hold!==seed[i].hold);
    const samples=demo?`${part(changed?'已自调开技 · 选择下方情景可还原':'四人演练 · 源石锭与玛恩纳首轮开技下限')}${group('fRearOre',[[90,'90 锭 / 24 秒'],[85,'85 锭 / 16 秒'],[95,'95 锭 / 30 秒']],changed?null:ore)}`:'';
    if(problem)return samples+warn(problem)+btn('fPanel','moves','用常规排位');
    if(!data)return samples+`<div class="sfLoading"><b id="srProgress">正在复核原队和补位费用…</b>
      ${note('已知首领倒下时刻后，才能安排额外补位。更换条件会取消当前搜索。')}</div>`;
    const row=current();
    const panel=tab==='early'?timing():tab==='seat'?riders(row):tab==='ops'?moves():offer(row);
    const extra=plan.map((m,i)=>`<label>${esc(m.name)}<input data-sparam="sf_rearHold${i}" max="55" min="0" type="number" step=".1" value="${m.hold||0}"></label>`).join('');
    return `<div class="srPanel">${samples}
      ${group('fRearTab',[['help','补位'],['early','调开技'],['seat','莲座'],['ops','这组出手']],tab)}${panel}
      <details class="srInputs"><summary>提前规划 · 限制首轮开技时刻</summary>
        <div class="sFields">${extra}</div>
        ${note('秒数从奎隆现身起算。0 表示就绪后按现有规则出手。修改此项会从转场重新推演。')}
        ${btn('fRearReset','','还原首轮')}</details>
      ${note('只推演无忧觉第二条生命、首批及第 40 秒莲座。未计后续批次、阵雷落点与部分天赋。按最早可行时刻回放，不能证明整关或整局通过。')}</div>`;
  }
  function action(k,v){
    if(!k.startsWith('fRear'))return false;
    if(k==='fRearOre'){change('ore',+v);return true;}
    if(!data)return true;
    if(k==='fRearTab'){
      if(tab==='early'&&v!=='early'){stop();tab=v;focus();}
      tab=v;
      if(v==='early'){
        if(times)nextTap();
        else if(!busy())kickoff();
      }
      if(v==='seat'&&current().threat.ride)move(record.k.debut+current().threat.ride.spawn);
    }
    if(k==='fRearChoice'){if(j!==+v)times=null;j=+v;focus();}
    if(k==='fRearPreview'&&times){preview=v;nextTap();}
    if(k==='fRearApply'&&times){plan=structuredClone(times.after.plan);request();}
    if(k==='fRearToggle'&&times){
      if(targets.includes(+v))targets=targets.filter(i=>i!==+v);
      else targets=targets.concat(+v).slice(-2);
      const detail=document.querySelector('#sPanel [data-sact="fRearToggle"]')?.closest('details');
      if(detail){
        for(const button of detail.querySelectorAll('[data-sact="fRearToggle"]'))
          button.setAttribute('aria-pressed',String(targets.includes(+button.dataset.sv)));
        detail.querySelector('[data-sact="fRearSearch"]').disabled=!targets.length;
        return true;
      }
    }
    if(k==='fRearSearch')kickoff(targets.length?targets:undefined);
    if(k==='fRearBudget'){limit=v==='all'?null:Number(v);request();}
    if(k==='fRearReset'){plan=structuredClone(seed);request();}
    draw(true);return true;
  }
  function edit(k,v){
    if(!k.startsWith('sf_rearHold'))return false;
    const i=+k.slice('sf_rearHold'.length);
    if(plan?.[i]&&Number.isFinite(v)){
      plan[i].hold=Math.min(55,Math.max(0,v));request();draw(true);
    }
    return true;
  }
  return {reset,enter,complete,current,focus,panel,action,edit,caption,info:()=>data};
};
