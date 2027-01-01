'use strict';
window.LensWatchUI=function({$,esc,context,orders,peek=()=>null}){
  const W=window.LensWatch,T=window.LensTransit,S=window.LensSchedule;
  const P=window.LensPlanner,box=$('battleWatch');
  const fmt=n=>Number(n.toFixed(1)),value=v=>v??'—';
  const chip=(title,content)=>`<span>${title}<b>${esc(content)}</b></span>`;
  const option=(id,label,selected=false)=>`<option value="${esc(id)}"${selected?' selected':''}>${esc(label)}</option>`;
  const seconds=n=>n<=.05?'现在':fmt(n)+' 秒后';
  const note=s=>`<p class="watchHint">${esc(s)}</p>`;
  const tiles=new Set(),cache=new Map(),bars=window.LensOccupancy.session();
  let plan,demo,source,scene,panel,frame,clock,alarm,pulse,refCount;
  let empAt=null;
  const spent=new Set(),Bind=window.LensShackle;
  let sampled,confirmed,lastLife,selected,paired,initialTicks;
  const sight=window.LensSight?.({$,esc,choose:setup,change:key=>{
    bars.toggle(tiles,key);
    paint();
  }});
  function clear(){
    bars.reset();sight?.clear();
    sampled=lastLife=null;confirmed=false;forget();initialTicks=0;
    clearTimeout(alarm);clearTimeout(pulse);
    plan=source=scene=panel=frame=clock=refCount=null;
    demo='';tiles.clear();cache.clear();
    box.hidden=true;box.replaceChildren();
    delete $('reader').dataset.practice;
    delete $('reader').dataset.aim;
    delete $('reader').dataset.watching;
  }
  function template(){
    box.innerHTML=`
      <div class="watchSample" id="watchSample" hidden>
        <div class="between"><strong>出怪演练</strong><div class="row"><button id="watchGate">换到拆东补西</button><button id="watchSwitch"></button></div></div>
        <p>固定手牌与模拟读数。按按钮推进画面，观察出怪、进门和站位提示。不会写入本局。</p>
        <div class="row"><button id="watchAdvance" class="selected">推进现实 5 秒</button>
          <button id="watchRate"></button><button id="watchPause"></button>
          <button id="watchRestart" class="bare">重来</button>
          <button id="watchExit" class="bare">退出演练</button></div>
        <div class="watchPreset" id="watchPreset" hidden>
          <span>回到第 9 秒，比较冷却</span>
          <button data-ticks="85">8.5 秒</button><button data-ticks="110">11 秒</button>
          <button data-ticks="251">25.1 秒</button>
        </div>
      </div>
      <div class="watchReadout" id="watchReadout"></div>
      <div id="watchTune">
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
      <div id="watchSightCandidates" hidden></div>
      <div id="watchFloor" class="watchHint" hidden></div>
      <div class="watchControls">
        <select id="watchAnchor" aria-label="校时参照点"></select>
        <label><input id="watchSeconds" type="number" min="0" max="3600" step="0.1" value="0" aria-label="自参照点经过的游戏秒数"> 秒</label>
        <button id="watchSync" class="selected">按本帧校时</button>
      </div>
      <div id="watchEMP" hidden>
        <div class="row"><b>震撼装置</b><span id="watchGateState"></span></div>
        <div class="row"><button id="watchBlast">记为本帧引爆</button>
          <label>开局后 <input type="number" id="watchAt" min="5" max="3600" step="0.01" required aria-label="B4 引爆的游戏秒数"> 秒</label>
          <button id="watchWhen">按秒数记</button><button id="watchHold" class="bare">撤销记录</button></div>
        <small>只记时间。晚录请填实际按下的时刻，费用以底栏读数为准。</small>
      </div>
      <div id="watchBind" hidden></div>
      </div>
      <div class="watchStatus" id="watchStatus" role="status"></div>
      <div id="watchWarnings"></div>
      <div id="watchResult" hidden>
        <div id="watchTrial" hidden>
          <label>手牌试排
            <select id="watchTrialLevel" aria-label="本帧手牌试排练度">
              <option value="1">最高精一</option><option value="2">最高精二</option><option value="0">关闭</option>
            </select>
          </label>
          <small id="watchTrialNote"></small>
        </div>
        <div id="watchWait" hidden></div>
        <div id="watchDisplay">
        <div id="watchAction"></div>
        <div id="watchSight" hidden>
          <div class="sightHead">
            <b id="sightLabel"></b>
            <div class="row">
            <button class="bare" id="sightTrace" aria-pressed="false">目标路线</button>
            <button class="bare" id="sightDanger" aria-pressed="false" hidden>枷锁预警</button>
            <button class="bare" id="sightRange" aria-pressed="false">常态范围</button>
            </div>
          </div>
          <div class="sightFrame">
            <canvas id="sightFrame" width="1" height="1" aria-hidden="true"></canvas>
            <svg id="sightMarks" role="group" aria-label="部署格，可选中或取消排除"></svg>
          </div>
          <small id="sightRisk" hidden></small>
          <small id="sightBars" hidden></small>
          <small id="sightTrail" hidden></small>
          <small id="sightHelp"></small>
        </div>
        </div>
        <div class="watchGuide">
          <div class="watchMap" id="watchMap"></div>
          <div id="watchNext"></div>
        </div>
        <div id="watchInfo"></div>
        <div class="watchCommand">
          <select id="watchOperator" aria-label="自动核对手牌或指定队员"></select>
          <select id="watchWaitName" hidden aria-label="核对所选冷却卡对应的干员"></select>
          <button id="watchExclude" class="bare">这里已占</button>
          <button id="watchUndo" class="bare">清空排除</button>
        </div>
        <div id="watchTaken"></div>
      </div>
      <details class="watchHelp">
        <summary>如何校时和读图</summary>
        <p>先核对关卡，再用开局、转场或某只敌人的出现作为零点。秒数填从零点到这帧的游戏内时间。若刚看到它，填 0。切换关卡仅影响本页。总数相同的关卡可能有多种。</p>
        <p>连续读取时，按画面中的倍速和暂停按钮估算。卡面保留截图秒数，路线和补位条扣除编码、识别及两帧之间的预计经过时间。时间区间只反映采样和同帧次序。选人慢速、卡顿、切屏及两帧内多次变速均可能偏移，请按出怪重新校时。暂停读取后只看最后一帧。</p>
        <p>点关名核对普通或紧急。校时后，出入口和总数吻合时才会在本地预览上标注。若箭头偏移，先暂停并改用完整战斗画面。预览里的候选格可以逐个排除，再点恢复，操作只影响建议。</p>
        <p>箭头是站位朝向，虚线按未受阻路线推算。正视画面中，蓝条表示疑似已有单位。静态图只自动避开证据较强的格子，连续读数要求两张相邻画面都匹配。识别不到蓝条也可能有人。点格解除自动排除，直到蓝条消失或切换场景。手动排除保留到本分支结束。</p>
        <p>「拆东补西」或含萨卡兹术师的「继承」开启枷锁预警，可查看当前和稍后可能入圈的部署格，最多向前看 24 游戏秒，止于本次目标预计进门。B4 黄框表示装置仍在场。记录引爆会更新绕路和眩晕，确认术师已交会去掉对应风险。实际施放目标、受阻和死亡需看现场。</p>
        <p>本机只检查条形标记，不推断在场干员姓名、实际生命或技能状态。手选假设可以部署，费用优先用已匹配卡片。</p>
        <p>红色圆环内的数字表示剩余游戏秒数。点对应卡片，先按一倍速预留 0.4 秒操作时间，二倍速预留 0.8 秒，再考虑进场准备。每隔 0.1 秒重试同格同朝向，直到第一次错过阻挡或射程。仅比较当前目标，未预测其余干员的攻击、阻挡和回费。灰条表示到进门的剩余时间，红色为冷却，黄色为准备操作，绿色为可延后的范围。</p>
        <p>空编队时，可按本帧头像、职业与费用都相符的卡片临时试排。连续读取要求连续两帧一致，单张截图请自己复核。精英阶段与技能均为假设，已有编队时以编队为准。不会用画面补齐决战转场的乘客。</p>
        <p>有压血或满血藏品时，可确认本帧的目标生命用于当前建议。更换读数即失效。生命上限与开战护盾只取本场手填值。只在本窗口重算，不改本局。</p>
        <p>只看所选序列，未定随机组、召唤与其他分支不并入。阵雷按主场开局推算。试排比较单名目标，未计算全场协同，不能据此判断整局胜率。</p>
      </details>`;
    $('watchStage').onchange=e=>setup(e.target.value);
    $('watchBranch').onchange=e=>branch(Number(e.target.value));
    $('watchOperator').onchange=paint;
    $('watchTrialLevel').onchange=paint;
    $('watchWaitName').onchange=e=>{paired=e.target.value;paint();};
    $('watchWait').onclick=e=>{
      const b=e.target.closest('[data-delay]');
      if(b)choose(+b.dataset.delay);
    };
    $('watchPreset').onclick=e=>{
      const b=e.target.closest('[data-ticks]');
      if(b)example('授法',+b.dataset.ticks);
    };
    $('watchAnchor').onchange=()=>{
      $('watchSeconds').value='0';
      clock=W.stop('已换校时参照，请在对应画面确认');
      paint();
    };
    $('watchSync').onclick=sync;
    $('watchUndo').onclick=()=>{bars.undo(tiles);paint();};
    $('watchExclude').onclick=()=>{
      const key=$('watchExclude').dataset.tile;
      if(key)tiles.add(Number(key));
      paint();
    };
    $('watchGate').onclick=()=>example('拆东补西');
    $('watchBind').onclick=e=>{
      const key=e.target.closest('[data-spent]')?.dataset.spent;
      if(!key)return;
      if(spent.has(key))spent.delete(key);else spent.add(key);
      paint();
    };
    $('watchBlast').onclick=()=>{
      const f=W.forecast(scene,clock,age());
      if(f&&f.part===0&&f.at>=5&&f.at<=3600)record(f.at);
    };
    $('watchWhen').onclick=()=>{
      const field=$('watchAt'),f=W.forecast(scene,clock,age());
      if(!f||f.part!==0)return;
      field.max=String(Math.min(3600,Math.floor(f.at*100)/100));
      if(field.reportValidity())record(field.valueAsNumber);
    };
    $('watchHold').onclick=()=>record(null);
    $('watchSwitch').onclick=()=>example(demo==='授法'?'朝谒':'授法');
    $('watchRestart').onclick=()=>example(demo,initialTicks);
    $('watchExit').onclick=clear;
    $('watchAdvance').onclick=()=>{for(let i=0;i<5;i++)step();paint();};
    $('watchRate').onclick=()=>{step({speed:panel.meter.speed===2?1:2});paint();};
    $('watchPause').onclick=()=>{step({paused:!panel.meter.paused});paint();};
  }

  function forget(){
    selected=null;paired='';
  }
  function choose(index){
    const c=W.clocks(panel,source.crew).find(item=>item.index===index);
    forget();
    if(c)selected=c;
    paint();
  }
  function refresh(v,reading){
    if(!selected||demo)return;
    const c=W.clocks(v,source.crew).find(item=>item.index===selected.index);
    // Names on a dark card are often unavailable. Never carry an explicit
    // guess across a capture or attach it to a newly reordered hand.
    const next={meter:v?.meter,...reading};
    if(paired||!W.consistent(selected,c,frame,next))forget();
    else selected=c;
  }
  function waiting(team,restricted){
    const deck=restricted?[]:W.clocks(panel,team);
    const active=selected&&deck.find(c=>c.index===selected.index);
    const box=$('watchWait'),selector=$('watchWaitName');
    const frozen=!!demo||!frame.live;
    if(!active)forget();
    const choice=!!active&&frozen&&active.menu.length>0&&active.ticks!=null;
    $('watchOperator').hidden=!!active;
    selector.hidden=!choice;
    if(choice){
      selector.innerHTML=option('',active.name?'匹配 · '+active.name:'核对这张卡的干员')+
        active.menu.map(n=>option(n,'手选 · '+n,n===paired)).join('');
    }else selector.replaceChildren();
    box.hidden=!deck.length;
    if(!deck.length){box.replaceChildren();return null;}
    const row=(index,title,label,chosen)=>`<button data-delay="${index}" aria-pressed="${chosen}">
      <b>${esc(title)}</b><span>${esc(label)}</span></button>`;
    const html=row(-1,'现在','看可用手牌',!active)+deck.map(c=>row(c.index,
      c.ticks!=null?(c.ticks/10).toFixed(1)+' 秒':'读数待核',
      (c.index+1)+' · '+(c.name||c.job||'身份待核'),active?.index===c.index)).join('');
    if(box.innerHTML!==html)box.innerHTML=html;
    return active;
  }
  function timing(pick,t){
    const {move,wait,lead,slack,holds}=pick;
    const eta=pick.route.eta-t.at-t.margin;
    const etaPct=n=>Math.max(0,Math.min(100,100*n/eta));
    const press=wait+lead;
    const have=etaPct(wait-.1),deploy=etaPct(press);
    const last=etaPct(press+slack);
    const head=pick.exposure?'需先处理枷锁':holds?'可试阻挡':'只算射程';
    const tone=slack<.8?' tight':'';
    const gap=slack<.1?'余量小于 0.1 秒':'约可再晚 '+slack.toFixed(1)+' 秒';
    const d=move.at-t.at-t.margin;
    const touch=pick.exposure||pick.blockAt==null?'':' · 约 '+seconds(pick.blockAt-t.at)+'尝试阻挡';
    return `<div class="watchWindow${tone}">
      <div><strong>${head}</strong><b>${gap}</b></div>
      <div class="watchGauge" aria-hidden="true"><i style="width:${have}%"></i><i style="width:${deploy-have}%"></i><i style="width:${last-deploy}%"></i></div>
      <div><span>${t.elapsed>0?'预计还需':'冷却'} ${(wait-.1).toFixed(1)} 秒</span><span>约 ${fmt(d)} 秒后落地</span><span>最早 ${fmt(eta)} 秒后进门</span></div>
      </div>${note('按游戏秒计，另留 0.1 秒读数余量和 '+lead+' 秒操作时间'+touch+'。先确认冷却解除，再看费用与格子。')}`;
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
    const {view:v}=source;
    refCount=-1;
    $('watchStage').hidden=!source.choices;
    options(source.crew);
    if(!v?.board){clear();return;}
    const list=[-1,...v.board.extra.keys()];
    $('watchBranch').hidden=!!source.fixed||list.length===1||v.board.id.startsWith('ro4_duel_');
    $('watchBranch').innerHTML=list.map(i=>option(i,T.branchName(v.board,i),i===(source.branch??-1))).join('');
    branch(source.branch??-1);
  }

  function options(crew,trial=false){
    const menu=$('watchOperator'),keep=trial?menu.value:'';
    menu.innerHTML=option('',trial?'自动 · 本帧候选':'自动 · 匹配本局手牌')+
      crew.map(u=>option(u.name,'手选 · '+u.name+'　'+(trial?'精'+u.c.phase+' '+(u.c.skill?'S'+u.c.skill:'无技能'):u.v.dp+' 费'),u.name===keep)).join('');
    menu.disabled=!crew.length;
  }
  function draft(enabled){
    const bar=$('watchTrial');
    bar.hidden=true;
    if(!source.draft)return;
    const names=enabled&&scene.part!=='final'?W.temporary(panel,window.RLProfiles):[];
    bar.hidden=!names.length;
    const level=+$('watchTrialLevel').value;
    const token=[level,...names].join('|');
    if(source.trial===token)return;
    source.trial=token;
    source.crew=source.draft(level?names:[],level);
    if(source.life)source.life.temp=null;
    cache.clear();
    options(source.crew,!!level);
    $('watchTrialNote').textContent=!names.length?'':level?
      names.length+' 张高分卡 · 按该阶段满级、技能最高 7 级估算，不写入编队。':'已关闭，未选编队。';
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

  function record(time){
    if(scene?.board.id!=='ro4_n_2_2'||scene.clock.branch)return;
    empAt=time;
    $('watchAt').value=time==null?'':String(Math.floor(time*100)/100);
    rebuild(clock?.time??0);
    paint();
  }
  // A terrain change does not reset the spawn clock. Preserve an already
  // validated anchor, but discard cached contact times from the old path.
  function rebuild(asOf){
    const previous=scene;
    scene=T.assemble(source.view,{empAt,asOf});
    cache.clear();
    if(clock?.synced&&clock.scene===previous)clock={...clock,scene};
  }
  function branch(trigger){
    spent.clear();bars.reset();
    forget();stageLife();
    tiles.clear();cache.clear();
    const v=source.view;
    empAt=null;
    $('watchAt').value='';
    scene=source.fixed||T.assemble(v,{trigger});
    $('watchOperator').hidden=!!source.fixed;
    $('watchEMP').hidden=!!source.fixed||scene.board.id!=='ro4_n_2_2'||!!scene.clock.branch;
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
    const before=clock?.time;
    Object.assign(panel.meter,delta);
    frame={...frame,at:frame.at+1000};
    clock=W.follow(scene,clock,frame);
    if(!clock.synced||before==null)return;
    for(const c of panel.cards)if(c.cooldown&&c.coolTicks!=null){
      c.coolTicks=Math.max(0,c.coolTicks-Math.round((clock.time-before)*10));
      if(!c.coolTicks){c.cooldown=false;c.coolTicks=null;}
    }
  }
  function example(name='授法',delay=0){
    clear();demo=name;initialTicks=delay;
    $('reader').dataset.practice='yes';
    template();box.hidden=false;
    $('watchSample').hidden=false;
    $('watchPreset').hidden=name!=='授法';
    $('watchGate').hidden=name==='拆东补西';
    $('watchSwitch').textContent=name==='授法'?'换到朝谒':'换到授法';
    const meter={defeated:0,total:name==='授法'?31:name==='拆东补西'?28:65,life:3,speed:1,paused:false};
    panel={meter,dp:38,slots:5,cards:[]};
    frame={meter,live:true,at:0};
    setup();
    panel.cards=source.crew.map(u=>({fee:u.v.dp,hit:{accepted:true,items:[{name:u.name}]},steady:true}));
    if(delay){
      const c=panel.cards[0];
      Object.assign(c,{job:source.crew[0].op.job,cooldown:true,coolTicks:delay});
      selected=W.clocks(panel,source.crew)[0];
      const b=$('watchPreset').querySelector('[data-ticks="'+delay+'"]');
      if(b)b.setAttribute('aria-pressed','true');
    }
    if(name==='朝谒')$('watchAnchor').value=W.anchors(scene).find(r=>r.event.conditional)?.event.key||'';
    $('watchSeconds').value=name==='授法'?'9':name==='拆东补西'?'20':'17';
    sync();
  }
  function update(v,currentPlan,reading){
    if(demo)clear();
    if(!source&&!v?.meter){
      if(currentPlan?.kind==='orders')orders?.reading(null,null,null,'未检测到有效战斗读数，请露出顶部计数和右下角费用',reading?.live);
      return;
    }
    clearTimeout(alarm);clearTimeout(pulse);
    if(source&&!(reading?.freeze&&v===panel))refresh(v,reading);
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
      },Math.max(0,3001-age()));
    }
    paint();
  }

  function age(){
    return frame?.live&&!demo&&Number.isFinite(frame.sampledAt)?
      Math.max(0,performance.now()-frame.sampledAt):0;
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
    const stage=source.choices?(scene.view.hard?'紧急 · ':'')+scene.view.s.name+' · ':'';
    const when=t.origin?'参照点后':scene.clock.branch?'触发后':'开局后';
    const spread=t.margin>=.1?' ± '+fmt(t.margin):'';
    status.textContent=stage+lead+' · '+when+' '+fmt(t.at-t.offset)+spread+' 游戏秒'+
      (t.elapsed>=.05?' · 已推算 '+fmt(t.elapsed)+' 秒':'')+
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
    const delay=age();
    clearTimeout(pulse);
    if(delay>3000){
      frame={...frame,stale:true};
      clock=W.stop('画面更新超时，请重新校时');
    }
    const reason=frame?.stale?'画面更新超时，请重新校时':W.problem(scene,m);
    const pose=sight?.inspect({scene,source,m,demo,ready:!!clock?.synced,
      image:demo||frame?.stale||panel?.ambiguous?null:peek()});
    const invalid=reason||pose?.other&&'出入口与所选关卡不符，请核对画面与候选关名'||
      frame.live&&W.rate(m)==null&&'看不清倍速或暂停状态，请重新校时';
    if(pose?.other)clock=W.stop('关卡画面已变，请重新校时');
    $('watchSync').disabled=!!invalid;
    if(demo){
      $('watchRate').textContent='切至 '+(m.speed===1?2:1)+'×';
      $('watchPause').textContent=m.paused?'继续':'暂停';
    }
    let t=invalid?null:W.forecast(scene,clock,delay);
    const floor=$('watchFloor'),min=invalid?null:W.earliest(scene,m);
    floor.hidden=!min||!!t?.part;
    if(!floor.hidden)floor.textContent='按计数，最早约在开局 '+fmt(min)+' 秒达到 '+m.defeated+'。只作下限。';
    if(W.conflict(scene,t,m)){
      clock=W.stop('本帧计数超过该时刻可能出场的数量。请核对时间、关卡和画面。');
      t=null;
    }
    draft(!invalid&&clock?.synced);
    const team=liveRoster(m,invalid);
    if(!$('watchEMP').hidden){
      const valid=t?.part===0&&t.at>=5&&t.at<=3600;
      $('watchBlast').disabled=!valid||empAt!=null;
      $('watchWhen').disabled=!valid;
      $('watchHold').disabled=empAt==null;
      const after=t?.part===0?t.at-t.margin:-1;
      if(empAt!=null&&t?.part===0&&t.at<empAt-.01){
        empAt=null;$('watchAt').value='';rebuild(after);t=W.forecast(scene,clock,delay);
      }
      const gone=empAt!=null&&after>=empAt+1.5;
      if(!!scene.gateOpened!==gone){
        rebuild(after);
        t=invalid?null:W.forecast(scene,clock,delay);
      }
      $('watchGateState').textContent=empAt==null?'默认 B4 在场 · 下路绕行':
        fmt(empAt)+' 秒已记 · '+(gone?'B4 通路':'约 '+fmt(empAt+1.5)+' 秒通路');
    }
    $('watchBind').hidden=true;
    if(!source.fixed&&Bind.enabled(scene)){
      const wrap=$('watchBind'),mages=Bind.casters(scene);
      if(!t)spent.clear();
      const buttons=t?.part===0?mages.flatMap((r,i)=>{
        if(r.enter>t.at-t.margin){spent.delete(r.event.key);return [];}
        if(r.eta<t.at-t.margin)return [];
        const done=spent.has(r.event.key);
        return ['<button class="'+(done?'selected':'bare')+'" data-spent="'+esc(r.event.key)+'" aria-pressed="'+done+'">'+
          '术师 '+(i+1)+(done?' · 已交':' · 未确认')+'</button>'];
      }):[];
      wrap.hidden=!buttons.length;
      const text='<div class="row">'+buttons.join('')+'</div><small>各自仅施放一次。看到已交枷锁或击倒后点选，优先避开未确认的 3 格圈。</small>';
      if(wrap.innerHTML!==text)wrap.innerHTML=text;
      if(t)t.spent=spent;
    }
    if(t&&frame.live&&clock.speed>0&&Number.isFinite(frame.sampledAt)&&!demo){
      pulse=setTimeout(paint,250);
    }
    status(t,invalid);
    root.hidden=!t;
    const mark=!!t&&!!pose?.geo;
    if(mark)$('reader').dataset.aim='yes';else delete $('reader').dataset.aim;
    const warnings=$('watchWarnings');
    warnings.replaceChildren();
    if(!t){
      if(source.fixed)orders.reading(null,panel,null,invalid||clock?.note,frame.live);
      bars.reset();sight?.drop();
      forget();
      for(const id of ['watchMap','watchNext','watchInfo','watchTaken','watchWait','watchWaitName','watchAction'])$(id).replaceChildren();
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
    const signs=bars.update(pose,scene,frame);
    const excluded=bars.exclude(tiles);
    if(pose)pose.signs=signs;
    const restricted=scene.part==='final'&&(!plan||plan.kind==='ferry');
    const future=source.fixed?null:waiting(team,restricted);
    let state;
    if(source.fixed)state=orders.reading(t,panel,excluded,'',frame.live);
    else if(restricted)state={note:'无忧觉仅可部署已送达的干员。请从授法决战页识图。'};
    else if(future){
      state=W.reserve(scene,t,panel,team,future.index,paired,excluded,cache);
      if(state.why==='operator'&&frame.live&&!demo)state.note='姓名待核，先暂停读数，再按这张卡的职业手选队员。';
    }else state=W.suggest(scene,t,panel,team,$('watchOperator').value,excluded,cache);
    const {pick}=state;
    const move=pick?.move,focus=pick?.route||t.focus;
    sight?.draw(pose,scene,pick,excluded,focus,t);
    const map=$('watchMap');
    if(focus){
      const opts={mini:true,imprints:true,opened:scene.gateOpened,place:move,moves:move?[move]:[],layer:move?'idle':'path',highlight:[...excluded]};
      map.innerHTML=window.LensDiagram.map(scene,focus,opts)+
        `<small>${esc(focus.enemy.name)} · ${S.coord(focus.start)} → ${S.coord(focus.end)}</small>`;
    }else map.replaceChildren();
    const exclude=$('watchExclude');
    exclude.disabled=!pick;
    exclude.dataset.tile=pick?String(move.key):'';
    $('watchUndo').disabled=excluded.size===0;
    $('watchTaken').textContent=excluded.size?'已排除 '+[...excluded].map(k=>S.coord(T.cell(k))).join('、'):'';
    const action=$('watchInfo'),brief=$('watchAction');
    if(source.fixed){
      brief.innerHTML=pick?note('试排 · '+pick.card.name+'　'+S.coord(move.pos)+' 朝'+P.DIR[move.dir]):'';
      action.replaceChildren();return;
    }
    if(!pick){brief.innerHTML=note(state.note);action.replaceChildren();return;}
    const {card,known}=pick;
    const cast=move.cast,castUseful=move.spec.manual&&cast!=null&&cast<door.eta;
    const u=move.spec.u;
    const labels=[source.draft?'手牌试排 · 精'+u.c.phase+' Lv.'+u.c.level+(u.c.skill?' · S'+u.c.skill+' '+u.c.rank+'级':''):card.manual?'手选假设':'手牌匹配',card.fee+' 费',known?'':'练度待核',
      pick.exposure?'需先处理枷锁':pick.holds?'可尝试阻挡':'尝试覆盖路线',move.bursts?.length?'约 '+seconds(move.bursts[0]-t.at)+'凋亡，锁技 15 秒':'',move.aoe?.length?'注意十字火力':'',move.pickup!=null?'可能被莲座带走':''];
    const bind=pick.exposure||pick.edge;
    const risk=bind?Bind.damage(bind.r,move.spec.u.v):null;
    const caution=bind?'<p class="watchAlert">'+(pick.exposure?'术师 '+bind.order+' 枷锁风险 · '+seconds(bind.at-t.at)+
      '入圈，最多 20 秒不能攻击或阻挡。每跳约 '+Math.round(risk.hit)+' 法伤，'+
      (risk.fatal<=20?'满血无治疗约第 '+risk.fatal+' 跳倒下。':'请预留治疗。'):'接近枷锁边界，核对站位与术师状态。')+'</p>':'';
    const skill=castUseful&&!pick.exposure?' · 约 '+seconds(cast-t.at)+'开技':'';
    brief.innerHTML=`<div class="watchOrder">
      <strong>${future?'冷却后试放':'试放'} ${esc(card.name)} · ${S.coord(move.pos)} ${P.ARROW[move.dir]} 朝${P.DIR[move.dir]}</strong>
      <span>${future?'约 '+seconds(move.at-t.at-t.margin)+'落地 · ':''}约 ${seconds(move.first-t.at)}接敌</span>
      </div>`;
    action.innerHTML=caution+(future?timing(pick,t):'')+
      note(labels.filter(Boolean).join(' · ')+skill+'。请核对空格、冷却和在场敌人。');
  }

  return {clear,example,update};
};
