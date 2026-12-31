'use strict';
window.LensWatchUI=function({$,esc,context}){
  const W=window.LensWatch,T=window.LensTransit,S=window.LensSchedule;
  const P=window.LensPlanner,box=$('battleWatch');
  const fmt=n=>Number(n.toFixed(1)),value=v=>v??'—';
  const chip=(title,content)=>`<span>${title}<b>${esc(content)}</b></span>`;
  const option=(id,label,selected=false)=>`<option value="${esc(id)}"${selected?' selected':''}>${esc(label)}</option>`;
  const seconds=n=>n<=.05?'现在':fmt(n)+' 秒后';
  const note=s=>`<p class="watchHint">${esc(s)}</p>`;
  const tiles=new Set(),cache=new Map();
  let plan,demo,source,scene,panel,frame,clock,alarm,refCount;
  let sampled,confirmed,lastLife;
  function clear(){
    sampled=lastLife=null;confirmed=false;
    clearTimeout(alarm);
    plan=source=scene=panel=frame=clock=refCount=null;
    demo='';tiles.clear();cache.clear();
    box.hidden=true;box.replaceChildren();
    delete $('reader').dataset.practice;
    delete $('reader').dataset.watching;
  }
  function template(){
    box.innerHTML=`
      <div class="watchSample" id="watchSample" hidden>
        <div class="between"><strong>出怪演练</strong><button id="watchSwitch"></button></div>
        <p>固定手牌与模拟读数。按按钮推进画面，观察出怪、进门和站位提示。不会写入本局。</p>
        <div class="row"><button id="watchAdvance" class="selected">推进现实 5 秒</button>
          <button id="watchRate"></button><button id="watchPause"></button>
          <button id="watchRestart" class="bare">重来</button>
          <button id="watchExit" class="bare">退出演练</button></div>
      </div>
      <div class="watchReadout" id="watchReadout"></div>
      <div class="watchLife" id="watchLife" hidden>
        <div class="lifeHint" id="watchLifeNote"></div>
        <button id="watchLifeApply" class="selected"></button>
        <button id="watchLifeRestore" class="bare">撤销本帧</button>
      </div>
      <div class="watchStage">
        <strong id="watchName"></strong>
        <select id="watchStage" aria-label="仅切换提醒关卡"></select>
        <select id="watchBranch" aria-label="选择战场或分支"></select>
      </div>
      <div class="watchControls">
        <select id="watchAnchor" aria-label="校时参照点"></select>
        <label><input id="watchSeconds" type="number" min="0" max="3600" step="0.1" value="0" aria-label="自参照点经过的游戏秒数"> 秒</label>
        <button id="watchSync" class="selected">按本帧校时</button>
      </div>
      <div class="watchStatus" id="watchStatus" role="status"></div>
      <div id="watchWarnings"></div>
      <div id="watchResult" hidden>
        <div class="watchGuide">
          <div class="watchMap" id="watchMap"></div>
          <div id="watchNext"></div>
        </div>
        <div id="watchAction"></div>
        <div class="watchCommand">
          <select id="watchOperator" aria-label="自动核对手牌或指定队员"></select>
          <button id="watchExclude" class="bare">这里已占</button>
          <button id="watchUndo" class="bare">清空排除</button>
        </div>
        <div id="watchTaken"></div>
      </div>
      <details class="watchHelp">
        <summary>如何校时和读图</summary>
        <p>先核对关卡，再用开局、转场或某只敌人的出现作为零点。秒数填从零点到这帧的游戏内时间。若刚看到它，填 0。切换关卡仅影响本页。总数相同的关卡可能有多种。</p>
        <p>连续读取时，按相邻画面的倍速和暂停按钮估算。时间区间只反映采样和同帧次序。选人慢速、卡顿、切屏及两帧内多次变速均可能偏移，请按出怪重新校时。暂停读取后只看最后一帧。</p>
        <p>箭头是站位朝向，虚线是所示路线。按目标仍存活、没有阻挡时的速度估计进门。不会读取场上血条、已有站位或技能。手选假设可以部署，费用优先用已匹配卡片。排除的格子只在本次当前分支有效。</p>
        <p>有压血或满血藏品时，可确认本帧的目标生命用于当前建议。更换读数即失效。生命上限与开战护盾只取本场手填值。只在本窗口重算，不改本局。</p>
        <p>只看所选序列，未定随机组、召唤与其他分支不并入。阵雷按主场开局推算。试排比较单名目标，未计算全场协同，不能据此判断整局胜率。</p>
      </details>`;
    $('watchStage').onchange=e=>setup(e.target.value);
    $('watchBranch').onchange=e=>branch(Number(e.target.value));
    $('watchOperator').onchange=paint;
    $('watchAnchor').onchange=()=>{
      $('watchSeconds').value='0';
      clock=W.stop('已换校时参照，请在对应画面确认');
      paint();
    };
    $('watchSync').onclick=sync;
    $('watchUndo').onclick=()=>{tiles.clear();paint();};
    $('watchExclude').onclick=()=>{
      const key=$('watchExclude').dataset.tile;
      if(key)tiles.add(Number(key));
      paint();
    };
    $('watchSwitch').onclick=()=>example(demo==='授法'?'朝谒':'授法');
    $('watchRestart').onclick=()=>example(demo);
    $('watchExit').onclick=clear;
    $('watchAdvance').onclick=()=>{for(let i=0;i<5;i++)step();paint();};
    $('watchRate').onclick=()=>{step({speed:panel.meter.speed===2?1:2});paint();};
    $('watchPause').onclick=()=>{step({paused:!panel.meter.paused});paint();};
  }
  function candidates(){
    const total=panel?.meter?.total;
    if(!source.choices||total===refCount)return;
    refCount=total;
    const likely=[],rest=[];
    for(const {id,name,hard,ref} of source.choices){
      const hit=W.matches(ref,total)===true;
      const text=(hard?'紧急 · ':'')+name+' · '+(ref||'?');
      (hit?likely:rest).push(option(id,text,id===source.code));
    }
    $('watchStage').innerHTML=(likely.length?`<optgroup label="总数相符，需核实">${likely.join('')}</optgroup>`:'')+
      `<optgroup label="其他关卡">${rest.join('')}</optgroup>`;
  }
  function setup(code){
    source=context(plan,demo,code);
    const {view:v,crew}=source;
    refCount=-1;
    $('watchStage').hidden=!source.choices;
    $('watchOperator').innerHTML=option('','自动 · 匹配本局手牌')+
      crew.map(u=>option(u.name,'手选 · '+u.name+'　'+u.v.dp+' 费')).join('');
    $('watchOperator').disabled=!crew.length;
    if(!v?.board){clear();return;}
    const list=[-1,...v.board.extra.keys()];
    $('watchBranch').hidden=list.length===1||v.board.id.startsWith('ro4_duel_');
    $('watchBranch').innerHTML=list.map(i=>option(i,T.branchName(v.board,i),i===(source.branch??-1))).join('');
    branch(source.branch??-1);
  }

  function stageLife(){
    const val=source.life;
    sampled=null;
    confirmed=false;
    $('watchLife').hidden=!val;
    if(!val)return;
    $('watchLifeApply').hidden=!val.report.needs.some(g=>g!=='shield');
    $('watchLifeApply').onclick=()=>{
      const now=panel?.meter?.life;
      if(!Number.isInteger(now)||now<1||$('watchLifeApply').disabled)return;
      sampled=now;confirmed=true;
      cache.clear();paint();
    };
    $('watchLifeRestore').onclick=()=>{sampled=null;confirmed=false;cache.clear();paint();};
  }
  // Read-only overlay for this exact reading. A mismatch, lost frame,
  // scene change or new life total invalidates any previous confirmation.
  function liveRoster(m,reason){
    if(!source.life)return source.crew;
    const ref=source.life,{raw,report}=ref;
    const hp=report.needs.some(key=>key!=='shield');
    const v=m?.life,valid=Number.isInteger(v)&&v>0&&v<=999&&!reason;
    if(confirmed&&(!valid||sampled!==v)){
      sampled=null;cache.clear();
    }
    const bad=valid&&raw.max!=null&&v>raw.max;
    const conflict=valid&&hp&&v!==raw.current;
    const lost=confirmed&&sampled==null;
    const differing=!sampled&&(lost||conflict);
    const current=sampled??(differing?null:raw.current);
    if(lastLife!==current){lastLife=current;cache.clear();}
    if(ref.temp?.raw?.current!==current)ref.temp=source.roster(current);
    const info=ref.temp;
    $('watchLifeApply').disabled=!valid||bad||sampled===v;
    $('watchLifeApply').textContent=sampled?'已用本帧生命 '+sampled:'按本帧生命重算';
    $('watchLifeRestore').hidden=!confirmed;
    const summary=(hp?'目标生命 '+(current??'?')+'/'+(raw.max??'?')+' · ':'')+
      (bad?'读数超过上限，先核对上限。':sampled?'只对当前读数生效。':
        differing?'生命变化或未读清，暂停相关加成。':'使用本场手填条件。');
    $('watchLifeNote').innerHTML=esc(summary)+window.LensLifeUI.status(esc,info.report);
    return info.crew;
  }

  function branch(trigger){
    stageLife();
    tiles.clear();cache.clear();
    const v=source.view;
    scene=T.assemble(v,{trigger});
    const routes=W.anchors(scene),part=W.segments(scene);
    const label=trigger<0?'本场开局':'此分支触发';
    const list=routes.map(r=>{
      const e=r.event;
      return option(e.key,(part(r)>0?'待清场 · ':'')+'第 '+(e.wave+1)+' 波 · '+
        r.enemy.name+' '+S.coord(r.start)+' · '+(part(r)>0?'≥':'')+fmt(r.spawn)+' 秒');
    });
    $('watchAnchor').innerHTML=option('',label)+list.join('');
    $('watchSeconds').value='0';
    clock=W.stop('选择参照点，填已过秒数，再按本帧校时');
    paint();
  }
  function sync(){
    const id=$('watchAnchor').value,seconds=$('watchSeconds').valueAsNumber;
    clock=W.follow(scene,clock,frame,{id,seconds});
    paint();
  }
  function step(delta={}){
    Object.assign(panel.meter,delta);
    frame={...frame,at:frame.at+1000};
    clock=W.follow(scene,clock,frame);
  }
  function example(name='授法'){
    clear();demo=name;
    $('reader').dataset.practice='yes';
    template();box.hidden=false;
    $('watchSample').hidden=false;
    $('watchSwitch').textContent=name==='授法'?'换到朝谒':'换到授法';
    const meter={defeated:0,total:name==='授法'?31:65,life:3,speed:1,paused:false};
    panel={meter,dp:38,slots:5,cards:[]};
    frame={meter,live:true,at:0};
    setup();
    panel.cards=source.crew.map(u=>({fee:u.v.dp,hit:{accepted:true,items:[{name:u.name}]},steady:true}));
    if(name==='朝谒')$('watchAnchor').value=W.anchors(scene).find(r=>r.event.conditional)?.event.key||'';
    $('watchSeconds').value=name==='授法'?'9':'17';
    sync();
  }
  function update(v,currentPlan,reading){
    if(demo)clear();
    if(!source&&!v?.meter)return;
    clearTimeout(alarm);
    panel=v;plan=currentPlan;
    frame={meter:v?.meter,...reading};
    if(!source){
      $('reader').dataset.watching='yes';
      template();box.hidden=false;
      setup();
    }else if(reading?.freeze&&clock?.synced){
      clock={...clock,live:false};
    }else{
      clock=W.follow(scene,clock,frame);
    }
    if(reading?.live){
      alarm=setTimeout(()=>{
        frame={...frame,stale:true};
        clock=W.stop('画面更新超时，请重新校时');paint();
      },3100);
    }
    paint();
  }

  function moment(r,t,door=false){
    const dt=(door?r.eta:r.spawn)-t.at;
    const early=dt-t.margin,late=dt+t.margin+r.event.latest-r.spawn;
    const text=late-early<.09?seconds(dt):early<.05?'现在至 '+seconds(late):
      fmt(early)+'–'+fmt(late)+' 秒后';
    const path=S.coord(r.start)+' → '+S.coord(r.end);
    return `<div><span>${door?'若未拦住':'下一只'}</span><strong>${text}${door?'进门':'出现'}</strong>
      <p>${esc(r.enemy.name)} · ${path}${r.air?' · 飞行':''}</p></div>`;
  }
  function status(t,reason){
    const status=$('watchStatus');
    status.dataset.good=t?'yes':'no';
    if(!t){status.textContent=reason||clock?.note||'请校时';return;}
    const lead=demo?'演练':frame.live?'连续读数':'定格';
    const when=t.origin?'参照点后':scene.clock.branch?'触发后':'开局后';
    const spread=t.margin>=.1?' ± '+fmt(t.margin):'';
    status.textContent=lead+' · '+when+' '+fmt(t.at-t.offset)+spread+' 游戏秒'+
      (t.origin?' · '+t.origin.enemy.name+' '+S.coord(t.origin.start):'');
  }
  function paint(){
    if(!scene)return;
    const v=source.view,m=panel?.meter;
    const root=$('watchResult');
    candidates();
    const progress=m?.total?m.defeated+' / '+m.total:'—';
    const run=m?.paused===true?'已暂停':m?.speed&&m?.paused===false?m.speed+'×':'待核';
    $('watchReadout').innerHTML=chip('目标进度',progress)+chip('目标生命',value(m?.life))+
      chip('速度',run)+chip('费用 / 空位',value(panel?.dp)+' / '+value(panel?.slots));
    $('watchName').textContent=(source.choices?'':v.s.name+' · ')+'N'+v.d+' · '+
      (scene.board.karma?'羯磨 · ':'')+(W.reference(scene).inferred?'推算 ':'参考 ')+(W.field(scene)||'—');
    const reason=frame?.stale?'画面更新超时，请重新校时':W.problem(scene,m);
    const invalid=reason||frame.live&&W.rate(m)==null&&'看不清倍速或暂停状态，请重新校时';
    $('watchSync').disabled=!!invalid;
    const team=liveRoster(m,invalid);
    if(demo){
      $('watchRate').textContent='切至 '+(m.speed===1?2:1)+'×';
      $('watchPause').textContent=m.paused?'继续':'暂停';
    }
    const t=invalid?null:W.forecast(scene,clock);
    status(t,invalid);
    root.hidden=!t;
    const warnings=$('watchWarnings');
    warnings.replaceChildren();
    if(!t){
      for(const id of ['watchMap','watchNext','watchAction','watchTaken'])$(id).replaceChildren();
      return;
    }
    const storm=W.storm(scene,t);
    if(storm){
      const lock=storm.lock<=0?'请核对预警格':seconds(storm.lock)+'选格';
      warnings.innerHTML=`<p class="watchAlert">阵雷 · ${lock} · 约 ${seconds(storm.strike)}落雷，避开十字范围</p>`;
    }
    if(t.change){
      const r=t.change;
      const button=document.createElement('button');
      button.className='bare';
      button.textContent='换波看到 '+r.enemy.name+'（'+S.coord(r.start)+'）时点此校时';
      button.onclick=()=>{
        $('watchAnchor').value=r.event.key;$('watchSeconds').value='0';sync();
      };
      warnings.append(button);
    }
    const next=t.next[0],door=t.door;
    const warningsText=(t.random?'随机组未定，按默认分支排时。':'')+(t.change?'清场后的敌人暂不倒计时。':'');
    $('watchNext').innerHTML=(next?moment(next,t):note('本段无后续固定出怪'))+
      (door?moment(door,t,true):note('本段没有可估算的进门目标'))+
      (warningsText?note(warningsText):'');
    const state=scene.part==='final'&&(!plan||plan.kind==='ferry')?{note:'无忧觉仅可部署已送达的干员。请从授法决战页识图。'}:
      W.suggest(scene,t,panel,team,$('watchOperator').value,tiles,cache);
    const {pick}=state;
    const move=pick?.move,focus=pick?.route||t.focus;
    const map=$('watchMap');
    if(focus){
      const opts={mini:true,imprints:true,place:move,moves:move?[move]:[],layer:move?'idle':'path',highlight:[...tiles]};
      map.innerHTML=window.LensDiagram.map(scene,focus,opts)+
        `<small>${esc(focus.enemy.name)} · ${S.coord(focus.start)} → ${S.coord(focus.end)}</small>`;
    }else map.replaceChildren();
    const exclude=$('watchExclude');
    exclude.disabled=!pick;
    exclude.dataset.tile=pick?String(move.key):'';
    $('watchUndo').disabled=tiles.size===0;
    $('watchTaken').textContent=tiles.size?'已排除 '+[...tiles].map(k=>S.coord(T.cell(k))).join('、'):'';
    const action=$('watchAction');
    if(!pick){action.innerHTML=note(state.note);return;}
    const {card,known}=pick;
    const cast=move.cast,castUseful=move.spec.manual&&cast!=null&&cast<door.eta;
    const labels=[card.manual?'手选假设':'手牌匹配',card.fee+' 费',known?'':'练度待核',
      move.held?'可尝试阻挡':'尝试覆盖路线',move.bursts?.length?'约 '+seconds(move.bursts[0]-t.at)+'后凋亡，锁技 15 秒':'',move.aoe?.length?'注意十字火力':'',move.pickup!=null?'可能被莲座带走':''];
    const skill=castUseful?' · 约 '+seconds(cast-t.at)+'开技':'';
    action.innerHTML=`<div class="watchOrder">
      <strong>试放 ${esc(card.name)} · ${S.coord(move.pos)} ${P.ARROW[move.dir]} 朝${P.DIR[move.dir]}</strong>
      <span>约 ${seconds(move.first-t.at)}接敌${skill}</span>
      </div>${note(labels.filter(Boolean).join(' · ')+'。请核对空格、冷却和在场敌人。')}`;
  }

  return {clear,example,update};
};
