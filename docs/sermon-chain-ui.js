'use strict';
window.LensSermonChainUI=function({$,esc,btn,number,group,stats,part,note,warn,ft,sec,pct,num,move,paint,at,playback,hand}){
  const C=window.LensSermonChain,W=window.LensSermonFront,S=window.LensSchedule,T=window.LensTransit;
  const {fr}=window.LensFerry;
  const cups=window.LensSermonCupUI({esc,btn,part,note,warn,ft,num,move,paint,at});
  const label=k=>k==null?'':S.coord(T.cell(k));
  const stages=['75%','50%','25%','首次击倒'];
  const stamp=t=>(t<0?'−':t>0?'+':'')+ft(Math.abs(t));
  const floor=n=>Math.floor(n+1e-7);
  const defaults=()=>({trace:true,frames:true,firstDelay:0,lastDelay:0,card:{}});
  let undo,half,scene,view,transfer,answer,options,fault,pane,pick,band,task,worker,loading;
  function stop(){
    if(worker)worker.terminate();
    worker=null;task={};loading=false;
  }
  function clear(){
    stop();
    cups.clear();
    undo=half=scene=view=transfer=answer=null;
    options=defaults();pane=0;pick=0;band=2;fault='';
  }
  clear();
  function finish(){
    stop();answer=null;
    if(!view?.ok)return;
    view.ending=null;view.cap=view.set.z.k.ko-1;
    transfer=C.transfer(view,options);
    if(!transfer.ok){fault=transfer.reason;return;}
    loading=true;fault='';
    const ticket=task;
    function accept(report){
      if(task!==ticket)return;
      stop();
      if(report?.ok){
        answer=report;
        const {plan}=report;
        plan.sweep=true;
        view.ending=playback(()=>({ctx:transfer.ctx,z:transfer.z,options:transfer.policy,
          info:{...answer,rate:transfer.policy.rate},pick,r:plan}));
        const k=transfer.z.k;
        view.cap=k.debut+plan.until;
        if(pane===1)move(k.debut+fr(4),'');
      }else fault=report?.reason||'决战复算未完成，请重试。';
      paint(false);
    }
    function local(){
      if(task!==ticket)return;
      if(worker)worker.terminate();
      worker=null;
      setTimeout(()=>{
        if(task!==ticket)return;
        try{accept(C.report(transfer,window.RLSermonGuideData));}catch{accept(null);}
      },25);
    }
    try{
      const rev=document.querySelector('script[src^="sermon-chain-ui.js"]')?.src.match(/\?v=[a-f0-9]{12}$/)?.[0]||'';
      worker=new Worker('sermon-worker.js'+rev);
      worker.onmessage=({data})=>{
        if(task!==ticket)return;
        if(data.info){
          const n=$('fcWork');
          if(n)n.textContent='核算费用与技能　'+data.info.count+' / '+data.info.total;
        }else if(data.report)accept(data.report);
        else local();
      };
      worker.onerror=e=>{e.preventDefault();local();};
      worker.postMessage({chain:transfer});
    }catch{local();}
  }
  function rebuild(){
    stop();cups.clear();view=answer=transfer=null;fault='';
    if(!half?.ok){fault='请先在「续接」把第二段压到 50%。';return;}
    scene=C.prepare(half,options);
    if(!scene.ok){fault=scene.reason;return;}
    const trial=C.close(scene);
    if(!trial.result){fault=trial.reason;return;}
    view=trial;
    view.events=W.actions(trial);
    cups.load(half,trial,options);
    const k=view.set.z.k;
    view.cap=Math.min(k.ko-1,view.path.stop-1);
    if(!view.ok)fault=view.reason||'首条生命未通过，决战暂不排人。';
    if(band===3&&!view.two)band=2;
    const start=band===3?view.two.choice:view.one.choice;
    move(Math.min(start.at,view.cap),label(start.m.key));
    if(view.ok)finish();
  }
  function open(v){
    clear();half=v;rebuild();
  }

  function status(){
    if(!view?.ok)return '卡在第一条生命';
    if(loading)return '正在排决战';
    if(!answer)return '决战待核算';
    if(!answer.paid)return '费用或时序不足';
    if(!answer.stats.down)return '还剩 '+num(answer.stats.hp)+' 生命';
    if(answer.stats.pending)return '第二批增援待核';
    if(answer.stats.slips)return '首批有漏怪风险';
    return answer.stats.arrived?'首批已清':'首批前击倒';
  }
  function hero(){
    const {result:r,set}=view,{k}=set.z;
    const later=answer?.through;
    const times=r.rows.map((q,i)=>{
      const pass=q.met!=null&&i<=view.last;
      const t=pass?q.met:Math.min(view.cap,q.b-1);
      return btn('fcBand',i,`<span>${stages[i]}</span><b>${pass?sec(t)+' s':i>view.last?'待算':'未到'}</b>`,
        pane===0&&band===i,pass?'':'fcHold');
    }).join('');
    const right=answer?.stats.fall!=null?at(k.debut+answer.stats.fall,null,'决战 '+stamp(answer.stats.fall)):'';
    const q=answer?.stats;
    const detail=loading?'<span role="status" id="fcWork">按过岸名单复核费用和射程</span>':
      q?`<span>已核对 ${answer.templates} 个可部署候选</span><span>首批 ${q.total} 个 · 风险 ${q.slips} 生命</span>`:
      `<span>首条生命 · 最多占 ${r.build.peak} / ${set.seats} 位</span>`;
    return `<div class="fcHero ${!later&&!loading?'fcWarn':''}">
      <div><b>奎隆 · 两条生命${cups.has()?' · 假设已清杯':''}</b><span>${view.ok?transfer.roster.length+' 人过岸 · '+floor(transfer.policy.dp)+' 费':'决战未启动'}</span></div>
      <div class="fcClock">${times}</div>
      <div><strong>${status()}</strong>${right}</div>
      <div>${detail}</div>
    </div>`;
  }
  function line(t,key,title,hint,style='',i=null){
    const ending=i!=null;
    const q=ending?stamp(t):ft(t);
    const v=ending?[t,i,key??''].join('/'):t+'/'+(key??'');
    return btn(ending?'fcAt':'fpAt',v,`<time>${q}</time><b>${esc(title)}</b><small>${esc(hint)}</small>`,false,'fbLine '+style);
  }
  function opening(){
    const {events,result:r,one,two}=view;
    const wallet=transfer?.wallet;
    const lo=band===0?0:(r.rows[band-1].met??view.cap)+1;
    const hi=Math.min(view.cap,r.rows[band].met??view.cap);
    const rows=[];
    for(const p of events){
      if(p.t<lo||p.t>hi)continue;
      const action=p.kind;
      const back=wallet?.receipts.find(q=>q.t===p.t&&q.name===p.name);
      const debit=wallet?.payments.find(q=>q.t===p.t&&q.name===p.name);
      if(action==='gate')rows.push(line(p.t,null,stages[p.i],p.i<3?'次帧出船':'准备转场','fbKey'));
      else if(action==='leave'||action==='removed')
        rows.push(line(p.t,p.key,(action==='leave'?'撤 ':'退场 ')+p.name,(back?'返 '+back.value+' · ':'')+'再下 '+ft(p.ready),'fbFire'));
      else if(action==='skill')rows.push(line(p.t,p.key,'开 '+p.name,p.label,'fbKey'));
      else rows.push(line(p.t,p.key,(action==='boat'?'登船 ':'')+p.name+' '+p.label,p.fee+' 费 · 余 '+floor(debit?.bank??p.bank)));
    }
    const body=r.all.filter(q=>q.name==='阿米娅')[band-2];
    const desc=body?`阿米娅 ${body.label}　${body.casts[0]?'奇美拉 '+ft(body.casts[0].t)+' · 技能命中 '+body.casts[0].hits+' 次':'技能未开'}。`:'';
    const more=band===0?`清火和留守占位已计入。开场最多占 ${r.build.peak} / ${view.set.seats} 位。`:
      band===1?'首船离场后等伊桑束缚。Mon3tr 的回场点由「续接」决定。':
      band===2?(scene.removed?'第三趟不送阿米娅，已重算上船时刻。':'阿米娅留在岸上。'):'第三趟离场后，等再部署转好。首条生命结束后按转场重置冷却。';
    const link=band<3?btn('fcBand',band+1,'下一段'):btn('fcPane',1,'决战操作');
    return `${part((band?stages[band-1]+' → ':'开局 → ')+stages[band],link)}
      ${note(esc(desc+more))}
      <div class="fbList">${rows.join('')||note('该段没有后续操作。')}</div>
      ${part('两次部署 · 阿米娅',btn('fcPane',2,'改站位'))}
      <div class="sInline">${[one,two].filter(Boolean).map(({choice:q})=>at(q.at,q.m.key,q.label+' '+ft(q.at))).join('')}</div>`;
  }
  function finale(){
    const {stats:q,plan}=answer;
    const {k}=view.set.z;
    const detail=q.arrived?`首批 ${q.total} 个。${q.entries?'已漏 '+q.entries+' 生命。':q.slips?'余敌仍会进门。':'当前没有漏怪。'}`:'现身后 20 秒前击倒，不出首批。';
    const sequence=plan.actions.map(p=>line(p.t,p.key,(p.manual?'开 ':'')+p.name+(p.manual?'':' '+p.label),
      p.manual?p.skill:p.cost+' 费 · 余 '+floor(p.bank),p.manual?'fbKey':'',p.i));
    const times=plan.threat.units.filter(u=>!u.parent&&u.at<=plan.until);
    return `${part('决战操作 · 现身记为 0 秒',at(k.debut,null,ft(k.debut)))}
      ${note('负数在转场后、现身前操作。点一行看当时射程。'+esc(detail))}
      <div class="fbList">${sequence.join('')}</div>
      ${times.length?part('首批出场 / 去向')+times.map(q=>line(q.at,null,q.name+' '+q.start,
        q.death!=null?'倒 '+stamp(fr(q.death)):q.arrival!=null?'进门 '+stamp(fr(q.arrival)):'未清',q.death==null?'fbFire':'',-1)).join(''):''}
      ${part('核对费用',btn('fcPane',2,'改卡费'))}
      ${note('过岸后按已部署次数估价。命中回费 '+plan.income.reduce((n,o)=>n+o.amount,0)+' 费。'+
        (options.credit===false||plan.conservative?'没有提前花回费。':'已按到账时刻复核。'))}`;
  }


  function capture(){
    const reference=view;
    if(!reference?.ok||!transfer?.ok)return;
    const {z,ctx,roster}=transfer;
    hand({view:ctx.view,fighters:z.final,crew:roster.map(q=>q.name),
      prices:new Map(roster.map(q=>[q.name,q.next])),cap:ctx.view.cap,max:z.plan.cfg.wallet.cap,
      accept(value){
        if(!$('sermonBoard').open||view!==reference||pane!==2)return;
        const {card,...rest}=value;
        const caption=(value.dp==null?'只带卡费':'已读 '+value.dp+' 费 · 预留 '+value.reserve+' 位')+
          ' · 更新 '+Object.keys(card).length+' 张';
        undo={dp:options.dp,reserve:options.reserve,card:options.card,caption};
        options={...options,...rest,card:{...options.card,...card}};
        finish();paint(false);
      }});
  }

  function tune(){
    const {one,two}=view;
    const select=(key,row,title)=>{
      if(!row)return '';
      return `<label>${title}<select data-sparam="${key}">`+
        row.menu.map((p,i)=>`<option value="${esc(p.label)}" ${p.label===row.choice.label?'selected':''}>`+
          `${i===0?'推荐 ':''}${esc(p.label)} · ${ft(p.at)}</option>`).join('')+'</select></label>';
    };
    const pay=transfer?.ok?`${part('按转场手牌修正',btn('fcHand','','识图填费'))}
      ${undo?note(esc(undo.caption))+btn('fcUndoHand','','撤销识图'):note('暂停在无忧觉刚转场、尚未部署的画面。识别结果要逐张核对才会带入。')}
      ${options.dp>transfer.limit?warn('手牌读数高于推算上限。暂按 '+floor(transfer.limit)+' 费部署。'):''}
      ${btn('fcUndo','','恢复过岸估价')}
      <div class="sFields">
        ${number('fcDP','过岸费用上限',0,transfer.limit,transfer.policy.dp,.01)}
        ${number('fcReserve','决战预留位',0,transfer.ctx.view.cap,transfer.policy.reserve)}
        ${transfer.roster.map((p,i)=>number('fcFee'+i,esc(p.name),0,999,p.next)).join('')}
      </div>
      <div class="sInline">
      ${btn('fcFlag','refund','手动撤退返费',options.refund!==false)}
      ${btn('fcFlag','wait','现身后部署',options.wait)}
      ${btn('fcFlag','credit','用命中回费',options.credit!==false)}
      ${btn('fcFlag','roundUp','间隔向上取帧',!!transfer.policy.roundUp)}
      </div>${note('前场先按零返费确认能部署。手动撤退返 '+transfer.wallet.nominal+' 费，扣除触顶溢出，转场比不返费多 '+Number((transfer.limit-transfer.wallet.lower).toFixed(2))+' 费。上船、提前离场与转场不计返费。')}`:'';
    return `${part('术师阿米娅 · 奇美拉',btn('fcReset','','还原全部'))}
      <div class="sFields">
      ${select('fcFirst',one,'第一次')}${select('fcLast',two,'第二次')}
      ${number('fcD1','首次晚下（秒）',0,60,options.firstDelay,.1)}
      ${number('fcD2','再部署晚下（秒）',0,60,options.lastDelay,.1)}
      </div>
      ${note('按当前路线比较普攻和奇美拉射程。先避火再等指定秒数。换格会重算血线、船次、技力和费用。')}
      ${pay}
      ${part('开场与续接')}
      <div class="sInline">${btn('fpTab',4,'改伊桑与回场')}${btn('fpTab',3,'改按键间隔')}${btn('fpThree','','比较提前上三人')}</div>`;
  }
  function tests(){
    const {check:v,rows,source,templates,passed}=answer;
    const cards=rows.map(q=>{
      const result=!q.paid?'未能按时付费':q.left>0?'余 '+num(q.left)+' 血':q.pending?'另有增援':
        q.slips?'风险 '+q.slips+' 生命':q.ok?'通过':'待核';
      return `<div class="fcTest ${q.ok?'':'fcHold'}"><span>${esc(q.name)}</span><b>${result}</b></div>`;
    }).join('');
    const dots=v.flags.map((q,i)=>`<i class="${q?'fcOK':''}" title="第 ${i+1} 组${q?'通过':'未通过'}"></i>`).join('');
    return `${part('固定排法 · 只改决战',btn('fcPane',2,'改条件'))}
      ${stats([['按时部署',v.paid+' / '+v.total],['击倒首领',v.boss+' / '+v.total],['含首批',v.passed+' / '+v.total]])}
      <div class="fcDots" aria-hidden="true">${dots}</div>
      ${note('24 组固定条件改变起手费用、按键、回费和敌人攻击前摇。每格一组，橙色未满足条件。')}
      ${part('单项变化')}${cards}
      ${note(esc(source)+'。'+templates+' 个付得起的候选里，'+passed+' 个达到当前目标。未用上面 24 组的结果选排法。')}`;
  }
  function panel(){
    const back=`<div class="sInline">${btn('fpTab',4,'看 50% 续接')}${btn('fpTab',3,'查条件')}${btn('fpThree','','比较提前上三人')}</div>`;
    if(!view)return `<div class="fcPanel">${warn(esc(fault))}${back}${scene?.ok?btn('fcReset','','恢复建议位置'):''}</div>`;
    const notice=fault?warn(esc(fault))+`<div class="sInline">${btn('fcReset','','恢复参数')}${view.ok?btn('fcRetry','','重算决战'):btn('fcPane',2,'改落点')}</div>`:'';
    const r=view.result,z=view.set.z;
    const count=z.k.spawns.filter(q=>q.phase<2&&!q.ride).length;
    const pending=loading?'<progress aria-label="正在核算决战"></progress>':note('决战以首条生命校时成功为前提。');
    const page=pane===4?cups.panel():pane===0?opening():pane===2?tune():!answer?pending:pane===1?finale():tests();
    const unknown=[...new Set(r.build.moves.filter(m=>!m.spec.u.c.known).map(m=>m.name))];
    return `<div class="fcPanel">
      ${pane===4?'':hero()+cups.warning()}${notice}
      ${note(pane===4?'圣杯只分担首领所受伤害。清杯操作还需另行安排。':'仅核算首领和决战首批。正面 '+count+' 次杂兵出场按路线标出，未扣交火与雷伤。')}
      ${unknown.length?warn('练度待核　'+esc(unknown.join('、'))):''}
      ${group('fcPane',cups.has()?['正面','决战','换部署','复测','圣杯']:['正面','决战','换部署','复测'],pane)}
      ${page}
    </div>`;
  }
  function shortcuts(){
    const {k}=view.set.z;
    const times=view.result.rows.filter(q=>q.met!=null&&q.i<=view.last).map(q=>[q.met,null,stages[q.i]]);
    if(answer)times.push([k.debut,null,'决战'],[view.cap,null,'末帧']);
    return times.map(list=>at(...list)).join('');
  }
  function summary(){
    if(pane===4)return cups.summary();
    return (cups.has()?'先清圣杯 · ':'')+status()+' · 未核实正面清杂与阵雷，不计入战绩';
  }
  function tile(name,t){
    if(!view?.ending||t<view.set.z.k.transfer)return;
    const q=view.ending.stage(t).find(p=>S.coord(p.pos)===name);
    if(q)pick=q.i;
  }
  function legend(t,focus){
    const {k}=view.set.z,q=view.ending.current(t);
    const row=answer.plan.rows[pick],a=q.next;
    const caption=t<k.transfer?'等待转场':q.done?'首领已倒 · 场上 '+q.left+' 个':q.at<0?'尚未现身':'奎隆剩 '+num(q.hp);
    const next=a?(a.manual?'开 ':'')+esc(a.name)+' '+stamp(a.t):'末帧';
    const key=focus&&view.ending.stage(t).find(p=>p.deployed&&S.coord(p.pos)===focus);
    const name=key&&answer.plan.rows[key.i]?.name;
    const html=`<div class="sTime"><b>${caption}</b><span class="sSpace"></span><span>${t<k.transfer?'转场倒计时 '+ft(k.transfer-t):stamp(q.at)+' · 余 '+q.dp+' 费'}</span></div>
      <div class="sTime"><span>${name?'所选 '+esc(name)+' '+esc(focus):'下一步 '+next}</span><span class="sSpace"></span>
      ${row?btn('fcPane',1,'决战操作'):''}</div>`;
    return {html,fast:shortcuts()};
  }

  function jump(){
    if(!view)return;
    const k=view.set.z.k;
    if(pane===1&&answer)move(k.debut+fr(4),'');
    if(pane===4)cups.enter();
    if(pane===0){
      const q=view.result.rows[band];
      const t=band===0?view.events[0]?.t:band===1?view.result.build.repeat?.at:
        band===2?view.one?.choice.at:view.two?.choice.at;
      move(Math.min(t??q.a,view.cap),'');
    }
  }
  function action(k,v){
    if(pane===4&&cups.action(k,v))return true;
    if(!k.startsWith('fc'))return false;
    if(k==='fcReset'){
      undo=null;options=defaults();pane=0;band=2;pick=0;
      rebuild();paint(true);return true;
    }
    if(!view)return true;
    if(k==='fcPane'){pane=+v;jump();paint(true);return true;}
    if(k==='fcBand'){
      if(+v>view.last)return true;
      pane=0;band=+v;jump();paint(true);return true;
    }
    if(k==='fcAt'&&answer){
      const [t,i,key]=v.split('/');
      if(+i>=0)pick=+i;
      move(view.set.z.k.debut+Number(t),key?label(+key):'');
      paint(false,true);return true;
    }
    if(k==='fcHand'){capture();return true;}
    if(k==='fcUndoHand'&&undo){
      options={...options,dp:undo.dp,reserve:undo.reserve,card:undo.card};
      undo=null;finish();
    }
    if(k==='fcRetry')finish();
    if(k==='fcFlag'){
      if(v==='refund')options.refund=options.refund===false;
      if(v==='credit')options.credit=options.credit===false;
      if(v==='wait')options.wait=!options.wait;
      if(v==='roundUp')options.roundUp=!transfer.policy.roundUp;
      finish();
    }
    if(k==='fcUndo'){
      undo=null;options.card={};delete options.dp;delete options.reserve;
      finish();
    }
    paint(false);return true;
  }
  function edit(k,v){
    if(pane===4&&cups.action(k,v))return true;
    if(!k.startsWith('fc'))return false;
    if(!view)return true;
    const key={fcD1:'firstDelay',fcD2:'lastDelay',fcFirst:'firstSite',fcLast:'lastSite'}[k];
    if(key){
      options[key]=v;
      if(k==='fcFirst'||k==='fcD1')delete options.lastSite;
      rebuild();
    }else if(transfer?.ok){
      undo=null;
      if(k==='fcDP')options.dp=v;
      if(k==='fcReserve')options.reserve=v;
      if(k.startsWith('fcFee')){
        const q=transfer.roster[+k.slice(5)];
        if(q)options.card[q.name]=v;
      }
      finish();
    }
    paint(false);return true;
  }
  return {open,clear,panel,action,edit,active:()=>pane===4?cups.active()||view:view,shortcuts,summary,tile,legend,
    shield:t=>pane===4?cups.overlay(t):null,guardGraph:t=>pane===4&&cups.active()?cups.legend(t):null};

};
