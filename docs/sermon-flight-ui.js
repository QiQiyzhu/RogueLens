'use strict';
window.LensSermonFlightUI=function({$,esc,btn,number,group,stats,part,note,warn,ft,sec,pct,num,move,paint,at,playback}){
  const V=window.LensSermonFlight,D=window.LensSermonCup,A=window.LensSermonSky;
  const S=window.LensSchedule,T=window.LensTransit,{fr}=window.LensFerry;
  const name=k=>k==null?'':S.coord(T.cell(k));
  const gates=['75%','50%','25%','首次击倒'];
  const mini=n=>n>=10000?Number((n/10000).toFixed(1))+' 万':num(n);
  const menuItems=['操作','圣杯','输出','换排法','对照'];
  let demoMode,lane,base,order,grid,profile,cfg,pane,chosen,pick,select,load,token,worker,current,rows,fault,job,bank;
  function stop(){
    token={};worker?.terminate();worker=null;load=false;
  }
  function clear(){
    stop();
    lane=base=order=grid=profile=current=rows=null;
    cfg={};pane=chosen=pick=select=0;fault=job='';bank=0;
  }
  clear();
  const q=()=>current?.group?.[pick];
  function focus(i,jump=true){
    const item=current.group[i];
    if(!item)return;
    pick=i;
    const row=V.diary(current,item)[0];
    if(jump)move(item.contacts[0]?.t??row?.t??item.slot.at,name(item.contacts[0]?.from??row?.key));
  }
  function attach(r){
    current=r;
    if(!r.ok){fault=r.reason;return;}
    const {view,answer,transfer}=r;
    if(answer?.ok){
      answer.plan.sweep=true;
      view.ending=playback(()=>({ctx:transfer.ctx,z:transfer.z,options:transfer.policy,
        info:{...answer,rate:transfer.policy.rate},pick:select,r:answer.plan}));
      view.cap=transfer.z.k.debut+answer.plan.until;
    }
    pick=0;
    const i=r.group.findIndex(p=>p.arrival===r.firstLeak&&r.firstLeak!=null);
    const hit=r.shield.events[0];
    const j=r.group.findIndex(p=>p.code===hit?.code);
    if(i>=0||j>=0)pick=i<0?j:i;
    if(pane===1)focus(pick);
    else{
      const sniper=r.actors.find(p=>p.name===cfg.wing);
      move(sniper?.at??hit?.t??view.set.z.k.open,name(sniper?.key??hit?.key));
    }
  }
  function compute(compare=false){
    stop();load=true;fault='';job=compare?'逐案检查相同的队伍和藏品':'核对射程、选敌和船次';
    if(!compare){current=null;select=0;}
    const ticket=token;
    const flight={set:lane,order,cfg:{...cfg},compare};
    function finish(data){
      if(ticket!==token)return;
      stop();
      if(!data)fault='此次推演失败，请重试或更换站位。';
      else if(compare)rows=data.rows;
      else attach(data);
      paint(true);
    }
    function update(p){
      job=p.name+'　'+(p.index+1)+' / '+p.total;
      const box=$('syWork');if(box)box.textContent=job;
    }
    function local(){
      if(ticket!==token)return;
      worker?.terminate();worker=null;
      setTimeout(()=>{
        if(ticket!==token)return;
        try{finish(V.report(flight,window.RLSermonGuideData,update));}catch{finish(null);}
      },35);
    }
    try{
      const rev=document.querySelector('script[src^="sermon-flight-ui.js"]')?.src.match(/\?v=[a-f0-9]{12}$/)?.[0]||'';
      worker=new Worker('sermon-worker.js'+rev);
      worker.onmessage=({data})=>{
        if(ticket!==token)return;
        if(data.info)update(data.info);
        else if(data.report)finish(data.report);
        else local();
      };
      worker.onerror=e=>{e.preventDefault();local();};
      worker.postMessage({flight});
    }catch{local();}
  }
  function choose(i,tab=0){
    const cell=grid.list[i];
    if(!cell)return;
    cfg={...cell.cfg};chosen=i;pane=tab;compute();
  }
  function layout(preset){
    order=preset&&V.eligible(lane)?V.example:base;
    grid=V.index(lane,order);
    profile=grid.menu;rows=null;
    choose(preset?grid.list.length-1:0);
  }
  function open(set,stack,preset=false){
    clear();demoMode=preset;lane=set;base=stack;layout(preset);
  }
  function status(r){
    if(!r?.ok)return fault||'暂未计算';
    if(!r.valid)return r.reason||'操作冲突';
    if(!r.through)return r.reached===4?'需重校时':'未到'+gates[r.i]+' · 差 '+mini(r.left);
    if(r.cost)return '圣杯进门 · 扣 '+r.cost+' 生命';
    if(!r.answer?.ok)return '正面零漏杯';
    if(!r.answer.through)return r.answer.stats.pending?'第二批待核':'决战未清';
    return '两条命已倒 · 零漏杯';
  }
  function headline(r){
    const bad=!r.through||!r.valid||r.cost||!r.answer?.through;
    const limit=bank&&bank<=r.cost;
    const sorted=limit?r.group.filter(p=>p.arrival!=null).sort((a,b)=>a.arrival-b.arrival):[];
    let balance=bank;
    const failure=sorted.find(p=>(balance-=p.slot.r.enemy.lifeCost)<=0);
    const clock=r.time.map((t,i)=>t==null?
      `<span><small>${gates[i]}</small><b>${i===r.i?'未到':'待算'}</b></span>`:
      at(t,null,`<small>${gates[i]}</small><b>${sec(t)} s</b>`)).join('');
    const left=r.through?'转场清除 '+r.rest+' 只':'尚在场 '+r.rest+' 只';
    return `<section class="syTop ${bad?'syRisk':''}">
      <div><b>${esc(status(r))}</b>${btn('syTab',3,esc(chosen<0?'手动调整':grid.list[chosen].name))}</div>
      <div class="syClock">${clock}</div>
      <div><span>${r.total} 只圣杯 · 击落 ${r.down} · 进门 ${r.leaks}</span><span>${left}</span></div>
      </section>${failure?warn('生命与护盾合计 '+bank+'，仅圣杯就会在 '+ft(failure.arrival)+' 耗尽。之后的操作仅供排查。')+at(failure.arrival,null,'查看耗尽时刻'):bank?note('只扣圣杯，剩 '+(bank-r.cost)+' 点生命与护盾。'):''}`;
  }


  function line(t,key,label,hint,style='',i=null){
    return btn(i==null?'fpAt':'syAt',[t,key??'',i??''].join('/'),
      `<time>${ft(t)}</time><b>${esc(label)}</b><small>${esc(hint)}</small>`,false,'fbLine '+style);
  }
  function plan(r){
    const {view,transfer,answer}=r,{k}=view.set.z;
    const steps=[];
    const wallet=transfer?.wallet;
    for(const e of view.events){
      const refund=wallet?.receipts.find(p=>p.t===e.t&&p.name===e.name);
      const actual=wallet?.payments.find(p=>p.t===e.t&&p.name===e.name);
      if(e.kind==='skill')steps.push(line(e.t,e.key,'开 '+e.name,e.label,'fbKey'));
      else if(e.kind==='leave'||e.kind==='removed')steps.push(line(e.t,e.key,
        (e.kind==='leave'?'撤 ':'退场 ')+e.name,refund?'返 '+refund.value+' 费':'离开正面','fbFire'));
      else if(e.kind==='gate')steps.push(line(e.t,null,gates[e.i],e.i===3?'重生开始':'下一帧出船','fbKey'));
      else steps.push(line(e.t,e.key,(e.kind==='boat'?'登船 ':'')+e.name+' '+(e.label||name(e.key)),
        e.fee+' 费 · 余 '+Math.floor((actual?.bank??e.bank)+1e-7)));
    }
    const last=answer?.ok?answer.plan.actions.map(p=>line(k.debut+p.t,p.key,
      (p.manual?'开 ':'')+p.name+(p.manual?'':' '+p.label),p.manual?p.skill:p.cost+' 费 · 余 '+Math.floor(p.bank),
      p.manual?'fbKey':'',p.i)).join(''):'';
    const main=answer?.ok?answer.stats:null;
    const extra=main?`${part('决战 · 继续用整关时钟',at(k.debut,null,'现身 '+ft(k.debut)))}
       ${note('转场有 '+transfer.roster.length+' 人，费用 '+Math.floor(transfer.limit)+'。'+
        (main.down?'第二条命耗时 '+ft(main.fall)+'。':'还差 '+num(main.hp)+' 伤害。')+
        (main.pending?'到达第二批时间，后续未计。':main.arrived?'首批进门风险 '+main.slips+'。':'未到首批出场时刻。'))}
       <div class="fbList">${last}</div>`:'';
    const ally=r.actors.filter(p=>p.name===cfg.wing||p.name==='逻各斯');
    const details=ally.map(p=>p.name+' '+p.label+' '+ft(p.at)).join('，');
    const boundary=r.firstLeak!=null?at(r.firstLeak,null,'首漏 '+ft(r.firstLeak)):
      at(r.cap,null,r.through?'转场前一帧':'停止 '+ft(r.cap));
    return `${part('正面操作',boundary)}
      ${note(esc(details)+(cfg.wing?'。伊桑等第一趟离场再下。':'。')+'时间按一倍速。点击操作定位地图。')}
      ${r.reason?warn(esc(r.reason)):''}
      ${r.cost?note('仅看圣杯，开战生命与护盾之和至少要 '+(r.cost+1)+'。其他漏怪另计。'):''}
      <div class="fbList">${steps.join('')||note('当前没有可执行的操作。')}</div>${extra}`;
  }
  function cups(r){
    const p=q();
    if(!p)return note('截止当前帧，没有飞行圣杯。');
    const timeline=V.diary(r,p);
    const take=p.contacts[0];
    const dots=r.group.map((v,i)=>{
      const state=v.arrival!=null?'漏':v.death!=null?'清':r.through?'转':'在';
      return btn('syCup',i,(i+1)+' '+state,i===pick,v.arrival!=null?'syLost':'');
    });
    const life=p.death!=null?'击落 '+ft(p.death):p.arrival!=null?'进门 '+ft(p.arrival):
      r.through?'转场清除':'还在场';
    const moments=p.contacts.map(w=>line(w.t,w.from,'保护 '+name(w.key),'至 '+ft(w.end),'fbFire'));
    const events=timeline.map(h=>line(h.t,h.key,(h.paid!=null?'分担 ':'直击 ')+h.name,
      mini(h.paid??h.amount)+' · 余 '+mini(h.left),h.left<1?'fbKey':''));
    const arrive=p.death??p.arrival??r.cap;
    const key=p.death!=null?timeline.at(-1)?.key:null;
    return `${part('逐只核对 · '+(pick+1)+' / '+r.total,btn('syLeak','',r.cost?'首个进门':'首个分担'))}
      <div class="syDots">${dots.join('')}</div>
      ${part(esc(p.code),at(arrive,key,life))}
      ${stats([['对空打掉',mini(p.direct)],['分担伤害',mini(p.absorbed)],['剩余',mini(p.life)]])}
      <div class="sInline">${at(p.slot.at,null,'出场 '+ft(p.slot.at))}${take?at(take.t,take.from,'首次保护 '+ft(take.t)):''}
      ${timeline.length?at(timeline[0].t,timeline[0].key,'首次掉血'):''}</div>
      ${note('本体 '+num(p.initial)+' 生命。'+(p.arrival!=null?'无控预计 '+ft(p.slot.eta)+' 进门。':'')+
        (take?'靠近地面首领时，圈内 95% 伤害由一只杯分担。':'没有在可攻击阶段覆盖首领。'))}
      ${moments.join('')}${part('每次掉血','<small>共 '+timeline.length+' 笔</small>')}
      <div class="fbList">${events.join('')||note('没有可记录的伤害。')}</div>`;
  }
  function actors(r){
    const list=r.actors.slice().sort((a,b)=>b.amount-a.amount);
    const cards=list.map(p=>{
      const stars=p.casts.map(q=>at(q.t,q.key??p.key,ft(q.t))).join('');
      const first=p.first!=null?at(p.first,p.key,'首击 '+ft(p.first)):'';
      const who=p.name+' '+p.label;
      return `<div class="syRow"><div><b>${esc(who)}</b>${at(p.at,p.key,'部署 '+ft(p.at))}</div>
        <div class="syBar"><i style="width:${pct(p.amount/Math.max(1,r.damage))}"></i></div>
        <div><span>打杯 ${mini(p.amount)} · ${p.hits} 笔</span><span>打首领 ${mini(p.boss)}</span></div>
        <div class="sInline">${first}${stars?'<small>开技</small>'+stars:''}
        ${p.death!=null?at(p.death,p.key,'倒下 '+ft(p.death)):''}</div></div>`;
    });
    return `${part('干员分工')}${stats([['直接打杯',mini(r.damage)],['杯替首领承伤',mini(r.shield.total)],['分担溢出',mini(r.shield.excess)]])}
      ${note('条长为干员对所有圣杯直接伤害的占比。多段与凋亡逐笔记。打首领已扣除分担，保留跨血线溢出。')}
      ${cards.join('')}`;
  }


  function preset(){
    return `<div class="sInline">${grid.list.map((q,i)=>btn('syPreset',i,q.name,i===chosen)).join('')}</div>`;
  }
  function tune(r){
    const {facing,meds,spare}=profile;
    const list=(k,title,items,value)=>`<label>${title}<select data-sparam="${k}">`+
      items.map(([key,name])=>`<option value="${esc(key)}" ${value===key?'selected':''}>${esc(name)}</option>`).join('')+
      '</select></label>';
    const caps=r?.sites||[];
    const own=order===V.example;
    const hasTime=Number.isFinite(cfg.at);
    return `${part('开场选择')}${preset()}
      ${V.eligible(lane)?`<div class="sInline">${btn('sySource',0,'用压血页选中组合',!own)}${btn('sySource',1,'提前上三人',own)}</div>`:''}
      ${note(esc(order.map(p=>p.name).join('、'))+'。先验证原卡费和预定船次，首段过后按新路线安排伊桑与 Mon3tr。')}
      <div class="sFields">
        ${facing.length?list('syLogo','逻各斯朝向',facing.map(m=>[m,m]),cfg.logo??profile.logo):''}
        ${meds.length?list('syMed','医疗朝向',meds.map(q=>[q.id,q.label]),cfg.med??profile.med):''}
        ${spare.length?list('syWing','左侧 E2 →',[['','不补人'],...spare.map(n=>[n,n])],cfg.wing||''):''}
        ${caps.length?list('sySite','阿米娅第一次',[['','自动选位'],...caps.map(k=>[k,k])],cfg.site||''):''}
        ${hasTime?number('syStart','逻各斯最早开技（秒）',0,300,cfg.at,.1):''}
        ${number('syDelay','第二趟离场后留技（秒）',0,90,cfg.delay||0,.1)}
        ${number('syBank','生命加护盾（0 未知）',0,999,bank)}
      </div>
      <div class="sInline">${facing.length?btn('syEarly','','允许逻各斯对杯开技',hasTime):''}
        ${btn('sySlow','','计入停顿',cfg.slow!==false)}</div>
      ${note('留技只影响阿米娅第一次奇美拉，实际开技还要等技力、攻击范围和操作间隔。改动会从开局重算。')}
      ${!spare.length?note('要补 E2 左路，需空出该高台，保留伊桑，另有可用能天使、二技能提丰或鸿雪。'):''}`;
  }
  function comparison(){
    if(!rows)return `${part('同一队伍 · 从开局重排')}${preset()}
      ${note('固定练度、藏品和开局手牌。对照不同朝向与开技时机对首条生命、圣杯进门的影响。')}
      ${btn('syCompare','','逐套对照')}`;
    return `${part('点一行复现',btn('syCompare','','重算'))}
      ${note('每组停在首次未达标的位置或转场前一帧。用时不同，不能只比漏怪数。')}
      <div class="syTable"><div><span>排法</span><span>首命</span><span>进门</span><span>算到</span></div>
        ${rows.map((v,i)=>btn('syPreset',i,`<b>${esc(v.name)}</b>${v.ok&&v.valid?
          `<span>${v.through?'已倒':v.reached+' / 4'}</span><span>${v.leaks} 只</span><span>${sec(v.cap)} s</span>`:
          `<small>${esc(v.reason||'不可用')}</small>`}`,i===chosen)).join('')}</div>
      ${note('首命一栏表示奎隆已跨过的血线数。过岸后重新核算决战，不给未打到的血线计通过。')}`;
  }
  function panel(){
    const noteScope=note('只模拟首领、飞行圣杯和决战首批。地面杂兵、阵雷和其他漏怪未计。');
    const demo=demoMode&&order===V.example?note('三人提前出场。示例另有老蒲扇、镶金骨骰和“复仇者”，并使用 90 源石锭。'):'';
    const r=current?.ok?current:null;
    if(load)return `<div class="fpBusy" role="status"><b>核算对空与首领血线</b>
      <p id="syWork">${esc(job)}</p><progress></progress></div>${noteScope}`;
    const faultView=fault?warn(esc(fault))+btn('syRetry','','重试'):'';
    if(!r)return `<div class="syPanel">${faultView}${tune(null)}${noteScope}</div>`;
    const body=[plan,cups,actors,tune,comparison][pane](r);
    const unknown=r.view.result.build.moves.filter(q=>!q.spec.u.c.known).map(q=>q.name);
    const show=unknown.length?warn('请先核对练度　'+esc([...new Set(unknown)].join('、'))):'';
    return `<div class="syPanel">${headline(r)}${group('syTab',menuItems,pane)}${noteScope}
      ${faultView}${show}${pane===3?demo:''}${body}</div>`;
  }
  function jump(k,v){
    if(k==='syAt'){
      const [t,key,i]=v.split('/');
      select=Number(i)||0;move(+t,name(key?+key:null));paint(false,true);
      return true;
    }
    if(k==='syCup'){focus(+v);paint(false);return true;}
    if(k==='syLeak'){
      const i=current.group.findIndex(p=>p.arrival===current.firstLeak&&current.firstLeak!=null);
      if(i>=0){
        focus(i,false);move(q().arrival,'');
      }else{
        const h=current.shield.events[0];
        const target=current.group.findIndex(p=>p.code===h?.code);
        if(target<0)focus(0);
        else{focus(target,false);move(h.t,name(h.key));}
      }
      paint(false);return true;
    }
    return false;
  }
  function action(k,v){
    if(!k.startsWith('sy'))return false;
    if(load)return true;
    if(current?.ok&&jump(k,v))return true;
    if(k==='syTab'){
      pane=+v;
      if(pane===1)focus(pick);
      if(pane===4&&!rows)compute(true);
    }
    if(k==='syPreset')choose(+v);
    if(k==='sySource')layout(!!Number(v));
    if(k==='syCompare')compute(true);
    if(k==='syRetry')compute();
    if(k==='syEarly'||k==='sySlow'){
      if(k==='syEarly')cfg.at=Number.isFinite(cfg.at)?null:0;
      if(k==='sySlow')cfg.slow=cfg.slow===false;
      chosen=-1;compute();
    }
    paint(true);return true;
  }
  function edit(k,v){
    const key={syLogo:'logo',syMed:'med',syWing:'wing',sySite:'site',syStart:'at',syDelay:'delay'}[k];
    if(k==='syBank'){bank=v;paint(false);return true;}
    if(!key)return false;
    cfg[key]=v;
    if(key!=='site'&&key!=='delay')delete cfg.site;
    chosen=-1;compute();paint(false);return true;
  }


  function overlay(t){
    if(!current?.ok)return null;
    const shows=[],ids=new Set();
    for(const p of current.group){
      ids.add(p.slot.id);
      const pos=A.position(p,t);
      if(pos)shows.push({pos,code:p.code,selected:p===q()});
    }
    return {ids,shows,radius:D.RADIUS,shots:true};
  }
  function tile(key,t){
    if(!current?.ok)return false;
    const {view}=current;
    if(view.ending&&t>=view.set.z.k.transfer){
      const p=view.ending.stage(t).find(v=>S.coord(v.pos)===key);
      if(p)select=p.i;
      return true;
    }
    const i=current.group.findIndex(p=>{
      const v=A.position(p,t);
      return v&&name(D.tile(v))===key;
    });
    if(i<0)return false;
    const occupied=current.view.result.build.rows.some(e=>name(e.key)===key&&t>=e.at&&t<e.off);
    if(occupied)return false;
    pane=1;focus(i,false);
    paint(true);return true;
  }
  function legend(t,focus){
    const r=current;
    if(!r?.ok)return null;
    const {view,answer}=r,{k}=view.set.z,p=q();
    const final=view.ending&&t>=k.transfer;
    const now=final?view.ending.current(t):null;
    const actions=final?[]:view.events;
    const next=actions.find(e=>e.t>t);
    const units=r.group.filter(p=>p.slot.at<=t);
    const past=units.filter(p=>p.arrival!=null&&p.arrival<=t);
    const down=units.filter(p=>p.death!=null&&p.death<=t);
    let first='出场 '+units.length+' · 击落 '+down.length+' · 进门 '+past.length;
    let right='圣杯';
    let detail=next?'下一步 '+ft(next.t)+' '+(next.kind==='skill'?'开 ':next.kind==='leave'?'撤 ':'')+
      (next.name||gates[next.i]):t>=k.ko?'等待转场':'已无后续操作';
    if(pane===1&&p){
      const last=V.diary(r,p).findLast(v=>v.t<=t);
      const state=V.balance(p,t);
      right='第 '+(pick+1)+' 只 · '+(state||'余 '+mini(last?.left??p.initial));
      detail=p.code+'　'+(last?ft(last.t)+' '+last.name+(last.paid!=null?' 分担 ':' 直击 ')+mini(last.paid??last.amount):'暂无伤害');
    }else if(focus){
      const actor=r.actors.findLast(u=>u.at<=t&&name(u.key)===focus);
      if(actor)right=actor.name+' '+actor.label;
    }
    if(final){
      const a=now.next;
      first=now.done?'首领已倒 · 余敌 '+now.left:now.at<0?'等待首领现身':'首领余 '+num(now.hp);
      detail=a?'下一步 '+ft(k.debut+a.t)+' '+a.name:'决战复算已结束';
      right='余 '+num(now.dp)+' 费';
    }
    const more=final?answer.plan.actions.map(p=>btn('syAt',[k.debut+p.t,p.key??'',p.i].join('/'),esc(p.name),p.i===select)):
      [[p?.slot.at,'出场'],[p?.contacts[0]?.t,'保护'],[p?.death,'击落'],[p?.arrival,'进门']].filter(([v])=>v!=null)
        .map(([t,h])=>at(t,null,'第 '+(pick+1)+' 只'+h));
    const fast=more.slice(0,6).join('')+(final?at(k.open,null,'回正面'):view.ending?at(k.debut,null,'决战'):at(r.cap,null,'末帧'));
    const html=`<div class="sTime"><b>${esc(first)}</b><span class="sSpace"></span><span>${esc(right)}</span></div>
      <div class="sTime"><span>${esc(detail)}</span><span class="sSpace"></span>${btn('syTab',final?0:1,final?'看操作':'逐只看杯')}</div>`;
    return {html,fast};
  }
  const active=()=>current?.ok?current.view:null;
  const summary=()=>load?job:status(current)+' · 单关模拟，未计地面杂兵和阵雷';
  return {open,clear,active,panel,action,edit,summary,overlay,tile,legend};

};
