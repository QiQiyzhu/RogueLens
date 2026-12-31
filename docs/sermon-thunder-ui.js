'use strict';
window.LensSermonThunderUI=function({$,esc,btn,number,stats,part,note,warn,group,fmt,ft,stamp,num,
  verdict,move,draw,stop,start,busy,moves}){

  const N=window.LensSermonRun,B=window.LensSermonThunder;
  const {fr,FPS}=window.LensFerry,P=window.LensPlanner;
  let origin,set,plan,cfg,data,repair,atlas,visible,block,alert,heat,request;
  function reset(){
    origin=set=plan=cfg=data=repair=atlas=null;
    alert=block=request='';visible='hit';heat=false;
  }
  function current(){
    return visible==='repair'&&repair?.row||data?.[visible]||data?.hit;
  }
  function seek(t){
    move(set.z.k.debut+Math.min(current()?.until??t,Math.max(-set.prelude,t)));
  }
  function enter(base,ctx,z,options,demo){
    if(!base?.rows.length||base===origin)return;
    reset();origin=base;
    try{
      set=N.prepare(ctx,z,options);plan=B.outline(base.rows);
      cfg={t:B.clocks(set)[0],lag:.5,merge:false,cells:demo?[215,279,214]:[]};
      run({});
    }catch{block='当前操作表无法还原，请返回排阵，换一套站位。';}
  }
  function run(change){
    stop();request=alert='';
    const update={...cfg,...change};
    if(cfg.t!==update.t||cfg.merge!==update.merge){atlas=null;heat=false;}
    visible='hit';repair=null;
    const a=B.restore(set,plan);
    cfg=update;
    data=B.instant(set,a,cfg);
    const expected=origin.actions.filter(q=>q.t<=Math.min(origin.until,data.row.until));
    const now=data.row.actions.filter(q=>q.t<=Math.min(origin.until,data.row.until));
    const consistent=expected.length===now.length&&expected.every((q,i)=>{
      const p=now[i];return p.name===q.name&&q.t===p.t&&q.key===p.key&&q.label===p.label&&!!p.manual===!!q.manual;
    });
    block=!consistent||!data.valid?'预警前的出手无法复现，停止给出调整建议。请检查费用和乘客。':'';
    seek(cfg.t);
  }
  function select(k){
    const cells=cfg.cells.includes(k)?cfg.cells.filter(x=>x!==k):cfg.cells.concat(k);
    if(cells.length>3)alert='已有 3 个中心。再点一次亮框可以取消。';
    else run({cells});
    draw();
  }
  function launch(task){
    stop();alert='';request=task;
    start({task,plan,cfg});
    draw();
  }
  function complete(task,value){
    request='';
    if(!value)alert='这次复测未完成，可以重试。';
    else if(task==='survey'){atlas=value;heat=true;}
    else repair=value;
  }
  function action(k,v){
    if(!k.startsWith('fB')||!data)return false;
    if(k==='fBAt')run({t:+v});
    if(k==='fBCell'){select(+v);return true;}
    if(k==='fBView'){visible=v;seek(cfg.t);}
    if(k==='fBMerge')run({merge:v==='once'});
    if(k==='fBClear')run({cells:[]});
    if(k==='fBSample')run({cells:atlas.examples[+v].cells});
    if(k==='fBHeat')heat=!heat;
    if(k==='fBStop'){stop();request='';}
    if(k==='fBTask'){launch(v);return true;}
    if(k==='fBJump')seek(+v);
    draw();return true;
  }
  function edit(k,v){
    if(!data||!['sf_boltTime','sf_boltLag'].includes(k))return false;
    run(k==='sf_boltTime'?{t:Math.round(v*FPS)}:{lag:v});draw();return true;
  }
  function map(){
    if(!data)return null;
    const {t,cells,warning}=data.e;
    function mark(k){
      const n=cells.reduce((c,x)=>c+Number(N.covers(x,k)),0);
      const center=cells.includes(k);
      const row=heat?atlas?.heat?.find(q=>q.k===k):null;
      const hot=!!row?.fail[2],injured=!!row?.loss[2];
      const cl=[center?'sbMark':'',n?'sbCross'+n:'',hot?'sbHot':injured?'sbLoss':''].join(' ');
      const info=(center?' 已选中心':'')+(n?' 覆盖 '+n+' 次':'')+(row?' 三点组合中未通过 '+row.fail[2]+' 组':'');
      return {n,center,cl,info,hot,injured};
    }
    return {t,warning,cells,mark,heat:!!(heat&&atlas?.heat),select};
  }

  function status(row){
    return `<div class="sfStatus ${row.ok?'ok':'warn'}"><strong>${verdict(row.stats)}</strong>
      <span>${row.fall==null?'首领未倒':'奎隆倒下 '+stamp(row.fall)} · ${row.stats.lost} 人倒下</span></div>`;
  }
  function victims(row){
    const list=row.seen.filter(p=>p.n);
    if(row.until<cfg.t)return note('这轮在推演结束后，换一个更早的落雷时刻。');
    if(!list.length)return note(cfg.cells.length?'所选十字范围内没有可受击单位。':'在地图点最多 3 个预警中心，虚线格也能选。');
    const allies=list.filter(p=>p.type==='ally');
    return `${part('落雷前后生命',`<small>命中 ${allies.length} 位干员</small>`)}
      <div class="sbList">${list.map(p=>{
        const reason=p.returned?'熔毁提前结束':p.down?'倒下':p.n>1&&p.raw===1500?'按一次':'';
        const enemy=p.type==='enemy'||p.type==='boss';
        return `<div class="sbVictim${enemy?' foe':''}${p.down?' dead':''}">
          <div><span>${esc(p.name)}</span><b>${num(p.hp)} → ${num(p.after)}</b></div>
          <div><small>${B.name(p.key)} · ${p.n} 重${reason?' · '+reason:''}</small><small>−${num(p.lost)} 生命</small></div>
        </div>`;
      }).join('')}</div>
      ${row.weather?note('其中阵雷对奎隆造成 '+num(row.weather)+' 点真实伤害。'):''}`;
  }
  function step(q){
    return q?stamp(q.t)+' '+(q.manual?'开技':B.name(q.key)+(P.ARROW[q.dir]||'')):'无';
  }
  function advice(){
    const x=repair;
    if(!x)return '';
    if(x.reason==='keep')return note('按原操作可以清场且没有干员倒下。保持原操作。');
    if(x.reason==='none')return warn('检查了 '+x.tested+' 个改法，其中 '+x.legal+' 个能保持前面的操作和支出。没有找到能改善结果的改法。');
    if(x.reason!=='change')return warn('当前窗口无法验证调整，先确认落雷时刻和部署表。');
    const act=x.diffs.find(p=>p.now?.name===x.focus&&!!p.now.manual===(x.kind==='cast'))?.now;
    const delta=ft(x.at-data.e.warning);
    const what={move:'换位',wait:'延后部署',token:'推迟放核',cast:'调整开技'}[x.kind];
    const title=what+' · '+esc(x.focus);
    const test=x.test;
    const rows=x.diffs.map(p=>{
      const a=p.now||p.prev;
      return btn('fBJump',a.t,`<b>${esc(a.name)}</b><small>${step(p.prev)} → ${step(p.now)}</small>`,false,'sbDiff');
    }).join('');
    const pairs=test.details.map(q=>`<tr><td>${stamp(q.offset)}</td><td>${q.merge?'一次':'累加'}</td><td>${ft(q.lag)}</td>
      <td>${q.before?'过':'失'}</td><td>${q.valid?q.after?'过':'失':'过晚'}</td></tr>`).join('');
    return `<div class="sbAdvice">
      <div class="sPart"><h3>${title}</h3>${btn('fBView','repair','看调整后',visible==='repair')}</div>
      <strong>${step(act)}</strong>
      ${note('预警后 '+delta+' 内决定。保留前 '+x.locked+' 次输入，支出仍为 '+x.row.cost+' 费。')}
      ${status(x.row)}${rows}
      <div class="sbScore"><span>复测通过</span><b>${test.before} / ${test.total} → ${test.after} / ${test.total}</b></div>
      <details><summary>核对扰动条件和结果</summary>
        ${note('试了 '+x.tested+' 个改法，有 '+x.clears+' 个不同的有效时间表。复测其中 '+x.audited+' 个。各组相同权重，原操作没有追加操作延迟。')}
        <table class="sbTable"><thead><tr><th>落雷偏移</th><th>重叠</th><th>改动慢</th><th>原</th><th>改</th></tr></thead>
        <tbody>${pairs}</tbody></table>
        ${note('改动慢指把调整的那一步再推迟。来不及操作或之前步骤有变均不算通过。')}</details>
      </div>`;
  }

  function listing(){
    if(!atlas)return '';
    if(atlas.absent)return note('落雷时推演已结束，或有操作未能按时完成。');
    const outcome=atlas.rows.map(q=>`<tr><td>${q.n} 个</td><td>${num(q.count)}</td><td>${num(q.fail)}</td>
      <td>${num(q.newLoss)}</td><td>${num(q.invalid)}</td></tr>`).join('');
    const bad=atlas.heat.filter(q=>q.fail[2]).sort((a,b)=>b.fail[2]-a.fail[2]||a.k-b.k);
    const severe=bad.slice(0,6).map(q=>btn('fBCell',q.k,`${B.name(q.k)} · ${num(q.fail[2])}`,cfg.cells.includes(q.k))).join('');
    const samples=atlas.examples.map((q,i)=>btn('fBSample',i,
      `<b>${q.cells.map(B.name).join(' · ')}</b>
      <small>${q.ok?'通过':'未过'}${q.names.length?' · '+q.names.map(esc).join('、')+' 倒下':''}</small>`,false,'sbDiff')).join('');
    return `${part('同一时刻的落点组合',btn('fBHeat','',heat?'隐藏热区':'显示热区',heat))}
      <table class="sbTable"><thead><tr><th>中心</th><th>组合数</th><th>未过</th><th>新增倒下</th><th>未复现</th></tr></thead>
        <tbody>${outcome}</tbody></table>
      ${note('按原操作测试 72 个格子，合并了受击对象与次数相同的组合，共 '+num(atlas.groups)+' 类。每组的其他中心视作落空，未复现的组合单列。')}
      ${bad.length?note('红点表示这个格子参与的三点组合中有未过的。数字为未过的组合数，并不表示单点会失守。')+
        `<div class="sInline">${severe}</div>`:note('没有发现会让原操作失守的三点组合。')}
      ${samples?part('点一组查看变化')+samples:''}
      ${note('纳入了视野边缘的虚线格。未知实际抽取权重，组合数不能换算成通关概率。')}`;
  }
  function panel(){
    if(block&&!data)return warn(block);
    if(!data)return note('缺少可复现的部署表。');
    const {e,hit,row,other}=data;
    const r=current(),at=cfg.t;
    const frames=B.clocks(set).filter(t=>t<=row.until);
    const nav=[['hit','原操作'],['row','未命中']];
    if(other)nav.push(['other',cfg.merge?'累加对照':'一次对照']);
    if(repair?.row)nav.push(['repair','已调整']);
    const labels=cfg.cells.map(k=>btn('fBCell',k,B.name(k)+' ×',true)).join('');
    const links=frames.map(t=>btn('fBAt',t,stamp(t),t===at)).join('');
    const ready=!!hit.seen.length&&!!cfg.cells.length&&!block&&row.stats.paid;
    const collision=other&&(other.ok!==hit.ok||other.stats.lost!==hit.stats.lost);
    const idle=!!request&&busy();
    const progress=idle?`<div class="sbPending" role="status">
      <b id="sbProgress">${request==='survey'?'正在遍历落点…':'检查现有操作…'}</b>${btn('fBStop','','停止')}</div>`:'';
    return `${part('阵雷预警',btn('fBClear','','清空落点'))}
      <div class="sInline sbPick">${labels||'<span>点地图标记预警中心</span>'}<small>${cfg.cells.length} / 3</small></div>
      ${alert?warn(alert):''}${block?warn(block):''}
      <div class="sInline sbMarks">${btn('fBJump',e.warning,'预警 '+stamp(e.warning))}${btn('fBJump',at,'落雷 '+stamp(at))}
        <small>相对奎隆再次现身</small></div>
      ${group('fBMerge',[['stack','重叠累加'],['once','同格只算一次']],cfg.merge?'once':'stack')}
      ${ready?`<div class="sInline">${btn('fBTask','rescue','查补救',!repair)}${btn('fBTask','survey','遍历落点')}</div>`:
        !block&&row.stats.paid&&at<=row.until?btn('fBTask','survey','遍历落点'):''}
      ${progress}
      ${!row.stats.paid?warn('部分部署迟于推演结束。回到排阵换一套可按时下场的方案。'):''}
      ${advice()}
      ${group('fBView',nav,visible)}
      ${status(r)}
      ${collision?warn('两种重叠算法得出了不同结果。请在游戏里确认本轮的实际扣血。'):''}
      ${victims(r)}
      ${part('校准时刻')}${links?`<div class="sInline">${links}</div>`:''}
      <div class="sFields">${number('sf_boltTime','落雷相对秒数',-set.prelude/FPS,95,at/FPS,.01)}
        ${number('sf_boltLag','预警后反应时间',0,5,cfg.lag,.05)}</div>
      ${note('时刻按开局每 30 秒选点、5 秒后落雷估算。每个中心影响十字五格，按每次 1,500 点真实伤害计算。可填实测秒数。')}
      ${listing()}
      <details class="sbMore"><summary>展开当前操作表</summary>${moves()}</details>
      ${note('仅推演第二条生命和首批增援，本次只计算选定的一轮。不会读取游戏内部状态或自动操作。建议先暂停游戏核对。')}`;
  }
  return {reset,current,enter,complete,action,edit,map,panel};
};
