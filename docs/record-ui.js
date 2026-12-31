'use strict';
window.LensHistoryUI=function({$,esc,opts,local,stageMap,review}){

  const H=window.RLHistory,V=window.RLVoyage,terms=window.RLHistoryTerms;
  const box=$('historyDesk'),file=$('historyFile');
  const percent=n=>n==null?'—':Number((n*100).toFixed(1))+'%';
  const ci=p=>p?p.map(percent).join(' – '):'—';
  const interval=v=>v.rate===v.upper?percent(v.rate):percent(v.rate)+' – '+percent(v.upper);
  const date=t=>t?new Date(t).toLocaleDateString('zh-CN'):'时间缺失';
  const stamp=t=>t?new Date(t).toLocaleString('zh-CN',{hour12:false}):'时间缺失';
  const num=n=>n.toLocaleString('zh-CN');
  const titles={summary:'概览',losses:'失利关卡',openers:'开局对照',cross:'实战核对',rows:'逐局'};
  const button=(kind,value,text,style='')=>`<button type="button" data-hist="${kind}" data-hv="${esc(value)}" class="${style}">${text}</button>`;
  const dot=(value,text)=>button('scope',value,text,limit===value?'picked':'');
  const note=t=>`<p class="hhNote">${t}</p>`;
  const badge=t=>`<span class="hhBadge">${t}</span>`;
  const why={
    sqlite:'数据库不完整或页结构有误，请选择已正常关闭的原始数据库副本。',
    schema:'没有找到匹配的 rogue_runs 表，请使用分析仪的 rogue_data.db 或历史 JSON。',
    wal:'检测到 WAL 模式，单独读取主文件可能漏掉最近的对局。可改选完整的历史 JSON。',
    size:'请选择非空且不超过 64 MiB 的文件。',limit:'记录太多，请分批查看，每份不超过 20,000 条。',
    recordSize:'单条记录超过 2 MiB，请换用较小的历史文件。',
    format:'没有读到可用的历史文件。支持 UTF-8 历史 JSON 或分析仪的 SQLite 数据库。'
  };
  let doc,active,stats,seen,match,miss,opening,idx,limit,pane,show,issue,loading,worker,seq=0,timer;
  const picks=()=>doc?.sets[idx]?.rows||[];
  function cancel(){
    ++seq;
    clearTimeout(timer);
    worker?.terminate();worker=null;loading=false;file.value='';
  }
  function clear(){
    cancel();issue='';doc=active=stats=seen=match=miss=opening=null;idx=limit=0;show=20;pane='summary';
  }
  function refresh(){
    seen=picks();
    active=limit?seen.filter(x=>x.start).slice(0,limit):seen;
    stats=H.metrics(active);
    // Match on the full file so a filter cannot turn a collision into
    // an apparent one-to-one time match. Synthetic inputs never pair.
    const all=H.align(seen,doc.source==='sample'?[]:local());
    const index=new Map(seen.map((r,i)=>[r,all.result[i]]));
    match=active.map(r=>index.get(r));
    miss=H.losses(active);
    opening=null;show=20;
  }
  function ingest(data){
    clear();doc=data;refresh();render(true);
  }
  function open(sample=false){
    clear();
    if(!box.open)box.showModal();
    if(sample)ingest(H.demo());
    else render(true);
  }
  function load(input){
    clear();
    if(!input)return;
    if(!input.size||input.size>window.RogueRecordsFile.maxBytes){issue=why.size;render();return;}
    loading=true;render();
    const id=seq;
    function done(info){
      if(id!==seq||!box.open)return;
      if(info.value)ingest(info.value);
      else{cancel();issue=why[info.error]||why.format;render();}
    }
    async function fallback(){
      if(seq!==id||!box.open)return;
      worker?.terminate();worker=null;
      try{
        const bytes=await input.arrayBuffer();
        if(seq===id)done({value:H.parse(new Uint8Array(bytes))});
      }catch(e){done({error:e.message});}
    }
    try{
      worker=new Worker('record-worker.js');
      worker.onmessage=e=>done(e.data);
      worker.onerror=e=>{e.preventDefault();fallback();};
      timer=setTimeout(()=>done({error:'format'}),45000);
      worker.postMessage(input);
    }catch{fallback();}
  }
  const valid=n=>stageMap.has(n)&&!!stageMap.get(n);
  const total=()=>doc.sets[idx]||{duplicates:0,conflicts:0};
  const marker=who=>who.source==='sample'?'合成演示 · 不计战绩':who.source==='db'?'本地数据库':'本地 JSON';
  function origin(){
    if(!doc)return '';
    const skip=doc.omitted,p=total();
    const parts=[['非 N18',skip.lower],['其他或未知主题',skip.outside],['难度不明',skip.ungraded],
      ['无法读取',skip.invalid],['本档案重复',p.duplicates],['本档案冲突',p.conflicts]];
    return `<details class="hhLimits"><summary>文件范围与统计口径</summary>
      ${note('共读取 '+num(doc.total)+' 条记录，'+doc.sets.length+' 个含 N18 的档案。'+parts.map(([k,n])=>k+' '+n).join(' · ')+'。')}
      ${note('分母保留文件内可确认属于本主题 N18 的低分、失利和结果不明记录。重复只计一次，相互矛盾的重复记待核。最近若干局按开局时间取样，缺开局时间的记录只进全部。')}
      ${note('只显示导入文件内的历史。可能缺少未同步的对局。实际最后一关、结局名和路线道具分开判断，生涯汇总不用于判定单局。')}</details>`;
  }

  function ends(){
    const labels=terms.finals;
    const out=[2,4,1,3,5,0].map(k=>{
      const n=stats.byEnd[k];
      const w=100*n/Math.max(1,stats.n);
      return `<div class="hhLine${k===2||k===4?' focus':''}"><span>${k?k+' · '+esc(labels[k-1]):'结局待核'}</span>
        <div><i style="width:${w}%"></i></div><b>${n}</b></div>`;
    }).join('');
    return `<section class="hhPart"><h3>通关后在哪个结局收官</h3>${out}
      ${note('每局只计一个最终结局。'+stats.hints+' 局四结局记录里有巴别塔誓言，仅作双王路线线索。')}
      ${button('pane','cross','核对二转四 →','subtle')}</section>`;
  }
  const practice=(r,i,kind)=>valid(r.stage)?button(kind,i,'试排','hhSmall'):'';
  function failure(n=Infinity){
    const list=miss.slice(0,n);
    return `<section class="hhPart"><div class="hhBetween"><h3>最后失利的关卡</h3><small>${stats.failed} 局失利</small></div>
      ${list.length?list.map((q,i)=>`<div class="hhFail">
        <div><strong>${esc(q.stage)||'未标明'}</strong><small>最近 ${date(q.last)}</small></div>
        <b>${q.n} 局</b>${practice(q.record,i,'fail')}</div>`).join(''):note('所选范围内没有明确记为失利的整局。')}
      ${miss.length>n?button('pane','losses','看全部 '+miss.length+' 项 →','subtle'):''}
      ${note('只知道最后停在哪关，无法推算各关胜率。试排用最近一次的名单和 N18 预设，不会更改当前队伍。')}</section>`;
  }
  function summary(){
    const s=stats;
    const need=Math.max(0,s.n-2*s.wins+1);
    const horizon=need?`按当前分母，接下来连过 ${need} 局可超过 50%。`:'当前样本已超过 50%。';
    const ref=limit?'只看最近的已知开局时间。':s.unknown?'按待核全失利到全通关显示上下界。':horizon;
    const metric=(value,label,tone)=>`<div><b class="${tone||''}">${value}</b><small>${label}</small></div>`;
    return `<section class="hhSummary">
      <div class="hhHero"><small>N18 · 任意结局通关</small><strong>${interval(s)}</strong>
        <div class="hhGoal" aria-label="中线为 50%"><i style="width:${s.rate*100}%"></i><i class="hhUnclear" style="width:${(s.upper-s.rate)*100}%"></i></div>
        <small>${ref}</small></div>
      <div class="hhMetrics">${metric(s.n,'整局')}${metric(s.wins,'通关','hhWin')}${metric(s.failed,'失利','hhLost')}${metric(s.unknown,'待核')}</div></section>
      <div class="hhAnnotation">
        ${note('计入 '+s.low+' 局得分不超过 100 的记录，其中 '+s.lowLoss+' 局明确失利。目标达成率请在「整局」查看。')}
        ${note(s.ci?'已知结果 '+s.known+' 局，Wilson 95% 区间 '+ci(s.ci)+'。局数少或数据缺失都会影响判断。':'没有明确结果，无法计算区间。')}
      </div>
      <div class="hhGrid">${ends()}${failure(4)}</div>`;
  }
  function openers(){
    opening??=H.openings(active);
    const q=opening,high=q.list[0];
    const message=q.usable?`${doc.source==='sample'?'示例排序，不作实战推荐':'可优先练习'} · ${esc(high.band)} · ${esc(high.crew.join('、'))}`:
      !q.enough?'历史不足，暂不推荐开局':'暂不推荐。按分队和开局干员估计，回测误差没有降低。';
    return `<section class="hhPart">
      <div class="hhBetween"><h3>相同分队和首发干员</h3><small>${q.fresh} 局有完整首发</small></div>
      <p class="hhCall">${message}</p>
      ${q.list.slice(0,show).map(g=>`<div class="hhPair"><div><b>${esc(g.band)} · ${esc(g.crew.join('、'))}</b>
          <small>原始 ${g.w} / ${g.n}　95% 区间 ${ci(g.ci)}</small></div>
        <strong>${percent(g.rate)}</strong>
        ${q.usable&&g.n>=5?`<span>平滑后 ${percent(g.estimate)}</span>`:''}</div>`).join('')||
        note('需要至少一局有分队、可识别的开局干员、起止时间和明确结果。')}
      ${q.list.length>show?button('more','','展开更多','subtle'):''}
      </section>
      <section class="hhPart"><h3>回测有没有比全局平均更准</h3>
      ${note('按时间逐局回测，每次只使用此前已结束的记录。先用 20 局建立基准。开局数据不使用最后阵容、后续藏品和分数。')}
      <div class="hhMetrics"><div><b>${q.trials.length}</b><small>回测局</small></div>
        <div><b>${q.repeat}</b><small>已有同开局</small></div>
        <div><b>${q.ref?.toFixed(3)??'—'}</b><small>全局误差</small></div>
        <div><b>${q.brier?.toFixed(3)??'—'}</b><small>开局误差</small></div></div>
      ${note('误差采用 Brier 分数，越小越好。每组向分队平均收缩，分队再向全局平均收缩。至少回测 20 局、10 局有同开局历史、两组各有 5 局且误差改善时才标出优先练习项。')}
      ${note('仅供选择练习方向。分队解锁、练度、藏品与路线会同时影响结果，无法据此认定某次招募带来提升。')}</section>`;
  }

  function outcome(r){
    return r.win===false?'失利':r.win==null?'待核':r.ending?terms.finals[r.ending-1]:'通关 · 结局待核';
  }
  const crossNames={none:'无匹配',ambiguous:'时间重叠',agrees:'相符',mismatch:'结果矛盾',unverified:'待核'};
  const crossTag=m=>(m.build?'v'+esc(m.build)+' · '+esc(V.TARGETS[m.target])+' · ':'')+crossNames[m.outcome];
  function cross(){
    const links=active.map((r,i)=>({r,m:match[i]})).filter(z=>z.m.outcome!=='none');
    const pairs=links.filter(v=>v.m.target);
    const stat=(n,k)=>`<div><b>${n}</b><small>${k}</small></div>`;
    return `<section class="hhPart"><h3>与本机登记的 N18 实战对照</h3>
      ${doc.source==='sample'?note('当前为合成演示，已禁用时间匹配。'):''}
      <div class="hhMetrics">
        ${stat(pairs.length,'唯一匹配')}${stat(pairs.filter(v=>v.m.outcome==='agrees').length,'结果相符')}
        ${stat(pairs.filter(v=>v.m.outcome==='mismatch').length,'矛盾')}${stat(pairs.filter(v=>v.m.dual).length,'二转四相符')}</div>
      ${note('历史文件与本机实战的起止时间分别相差不超过 10 分钟、两段有交集、双方只能找到对方时才配对。时间接近不能证明来自同一账号。练习和进行中的记录排除。')}
      ${note('核对二转四还要求事先登记该目标，依次记下通过双王、授法，且最终结局与导入记录相符。仅有誓言或羯磨不足以证明打了双王。')}
      ${links.slice(0,show).map(({r,m})=>`<div class="hhPair"><div><b>${stamp(r.start)}</b>
        <small>${outcome(r)} · ${crossTag(m)}</small></div>${m.dual?badge('二转四相符'):''}</div>`).join('')||
        note('没有可配对的记录。下次可以在出发前到「整局」登记目标。')}
      ${links.length>show?button('more','','继续查看'):''}
      ${note('不合并记录，不覆盖实战结果。历史文件无法证明当时用了哪个版本的助手。')}</section>`;
  }
  function rows(){
    const proof={none:'',unknown:'没有明确的结局证据',named:'依据单局结局名称或编号',
      last:'根据成功状态和末关归类',conflict:'结局线索矛盾',duplicate:'重复记录内容冲突'};
    return `<section class="hhPart"><h3>按开局时间倒序</h3>
      ${active.slice(0,show).map((r,i)=>`<details class="hhRow">
        <summary><time>${date(r.start)}</time>　${esc(r.stage)||'末关未识别'}　<span class="${r.win?'hhWin':r.win===false?'hhLost':''}">${outcome(r)}</span></summary>
        ${note(stamp(r.start)+' · '+(r.band?esc(r.band):'分队未知')+(r.low?' · 低分局':'')+'　'+crossTag(match[i]))}
        ${note('开局　'+(esc(r.crew.join('、'))||'不详'))}
        ${note('结束　'+(r.team.map(p=>esc(p.name)+(p.phase!=null&&p.level?' 精'+p.phase+' Lv.'+p.level:'')).join('、')||'不详'))}
        ${note('获得过的路线道具　'+(esc(r.items.join('、'))||'无记录'))}
        ${proof[r.proof]?note(proof[r.proof]):''}
        ${practice(r,i,'row')}</details>`).join('')}
      ${active.length>show?button('more','','继续查看'):''}</section>`;
  }
  function panel(){
    if(!doc)return `<section class="hhIntro"><small>仅在本机处理</small>
      <h3>从现有记录找最常失利的关卡</h3>
      <p>可选罗德岛集成战略分析仪目录内的 <code>data/rogue_data.db</code> 副本，或含本主题 <code>history.records</code> 的 UTF-8 JSON。请先正常关闭分析仪。无需登录或粘贴凭据。</p>
      ${note('单个文件不超过 64 MiB。原始文件可能含个人资料，请不要发送给他人。此处只读，关闭后清除本次对照。不会写入本机实战档案。')}</section>`;
    if(!doc.sets.length)return warn('未找到能确认是《萨卡兹的无终奇语》N18 的整局记录。')+origin();
    const nav=Object.entries(titles).map(([v,t])=>button('pane',v,t,pane===v?'picked':'')).join('');
    const who=doc.sets.length<=1?'':`<label>档案 <select id="hhSet">${opts(doc.sets.map((_,i)=>i),idx,i=>
      '档案 '+(i+1)+' · '+num(doc.sets[i].rows.length)+' 局')}</select></label>`;
    const group=`<div class="hhBetween hhScope">${who}<div class="row">${dot(0,'全部')}${dot(20,'最近 20 局')}${dot(50,'最近 50 局')}</div>
      <small>${active.length} 局${limit&&seen.some(r=>!r.start)?' · 无时间的记录已排除':''}</small></div>`;
    const body=!stats.n?warn('所选范围没有记录。可以切回全部。'):
      ({summary,losses:()=>failure(),openers,cross,rows})[pane]();
    return `<div class="hhNav" aria-label="历史分析">${nav}</div>${group}${body}${origin()}`;
  }
  const warn=s=>`<p role="alert" class="hhWarning">${s}</p>`;
  function render(reset=false){
    const before=reset?0:$('hhBody')?.scrollTop||0;
    const source=doc?badge(marker(doc)):'';
    box.innerHTML=`<div class="hhHead"><div><div class="hhHeading"><h2 id="historyTitle">N18 历史对照</h2>${source}</div>
        <small>萨卡兹的无终奇语 · 只读 · 关闭即清除</small></div>
      <div class="row">${button('sample','','看合成示例')}${button('file','','选本地文件','primary')}
        <button data-hist="close" aria-label="关闭历史对照">×</button></div></div>
      <div id="hhBody">${issue?warn(esc(issue)):''}
        ${loading?`<p role="status">正在本机核对记录… ${button('cancel','','取消')}</p>`:panel()}</div>`;
    $('hhBody').scrollTop=before;
  }
  box.addEventListener('close',()=>{
    if(!box.open){clear();box.replaceChildren();}
  });
  box.addEventListener('click',e=>{
    const b=e.target.closest('[data-hist]');
    if(!b)return;
    const {hist:k,hv:v}=b.dataset;
    if(k==='close'){box.close();return;}
    if(k==='file'){file.click();return;}
    if(k==='cancel'){cancel();render();return;}
    if(k==='sample'){ingest(H.demo());return;}
    if(!doc||loading)return;
    if(k==='scope'){limit=Number(v);refresh();render(true);return;}
    if(k==='pane'){pane=v;show=20;render(true);return;}
    if(k==='more'){show+=30;render();return;}
    if(k==='fail'||k==='row'){
      const r=k==='fail'?miss[+v]?.record:active[+v];
      if(r&&valid(r.stage))review(r,doc.source==='sample');
    }
  });
  box.addEventListener('change',e=>{
    if(e.target.id==='hhSet'&&doc?.sets[+e.target.value]){
      idx=+e.target.value;refresh();render(true);
    }
  });
  file.addEventListener('change',()=>{if(box.open&&file.files[0])load(file.files[0]);});
  return {open};
};
