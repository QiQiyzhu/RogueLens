'use strict';
window.LensOrderView=function({$,esc,desktop,target}){
  const box=$('orderBar'),reader=$('reader');
  const O=window.LensOrders,S=window.LensSchedule;
  const fmt=O.fmt,label=item=>item.cues.map(O.title).join('　／　');
  let sheet=null,at=0,speed=1,running=false,last,timer,selected=-1,stamp='',mode='';
  function stop(){
    clearTimeout(timer);running=false;
    if($('orderPlay'))$('orderPlay').textContent='开始';
  }
  function clear(){
    stop();sheet=null;mode='';box.hidden=true;box.replaceChildren();
    delete reader.dataset.orders;
    $('readerTitle').firstChild.textContent='截图识别 ';
  }
  function when(h){
    return h?fmt(h.at)+' 秒 · '+h.text:'';
  }
  function show(plan){
    clear();
    if(plan?.kind!=='orders')return;
    sheet=plan;mode='drill';at=0;speed=1;selected=-1;stamp='';
    const v=sheet.view,first=sheet.steps;
    reader.dataset.orders=mode;
    $('readerTitle').firstChild.textContent='跟随试排 ';
    box.hidden=false;
    const scope=plan.history?'历史阵容':sheet.demo?'示例阵容':'本次试排';
    const assumptions=[scope,sheet.uncertain?'含 '+sheet.uncertain+' 位预设练度':'',
      sheet.gate?(sheet.pulse?fmt(sheet.pulse.at)+' 秒引爆 B4':'保留 B4'):'',
      sheet.counts.visible?'试排 '+sheet.counts.visible+' 个目标':'',
      sheet.change?'清场后时间为下限':'',Number.isFinite(sheet.risk)?fmt(sheet.risk)+' 秒有漏怪风险':''].filter(Boolean);
    box.innerHTML=`<div class="orderHead">
      <b>${esc((v.hard?'紧急 · ':'')+v.s.name+'　N'+v.d)}</b>
      <small id="orderSource">独立计时</small><button class="bare" id="orderBack" hidden>清图，回练习</button></div>
      <p class="orderAssume">${esc(assumptions.join(' · '))}</p>
      <div class="orderNow"><div><b id="orderTime"></b><small>游戏秒</small></div>
      <div><small id="orderDue"></small><strong id="orderName"></strong><span id="orderNext"></span></div></div>
      <p id="orderRisk"></p><p id="orderCheck"></p>
      <div id="orderDrill">
        <div class="orderStrip">
          <button class="primary" id="orderPlay">开始</button><button id="orderRate" aria-label="切换练习倍速">1×</button>
          <button id="orderPrev">上一步</button><button id="orderNextBtn">下一步</button>
          <button class="bare" id="orderReset">归零</button>
        </div>
        <input type="range" id="orderSeek" min="0" max="${sheet.until}" step="0.01" value="0" aria-label="开局后游戏秒数">
        <div class="orderGrid">
          <div class="orderBoard"><div id="orderChart"></div><p id="orderEnemy"></p></div>
          <div id="orderSteps" aria-label="跳到指定步骤">${first.map((s,i)=>
            `<button data-order-step="${i}"><b>${fmt(s.at)}</b><span>${esc(label(s))}</span></button>`).join('')}</div>
        </div>
        <p class="orderFoot">模拟开局计时，切到后台自动暂停。地图显示试排中的位置和下一手范围，出怪按选定分支估计。${desktop&&!target()?'要连续读数，请先在主界面选择游戏窗口。':'读取战斗画面后会停止练习，改按本帧时间对照。'}</p>
      </div>`;
    $('orderPlay').onclick=()=>{
      if(running){stop();return;}
      if(at>=sheet.until)at=0;
      running=true;last=performance.now();
      $('orderPlay').textContent='暂停';tick();
    };
    $('orderRate').onclick=()=>{
      if(running)advance();
      speed=speed===1?2:1;$('orderRate').textContent=speed+'×';
    };
    $('orderSeek').oninput=ev=>seek(ev.target.valueAsNumber);
    $('orderReset').onclick=()=>seek(0);
    $('orderSteps').onclick=ev=>{
      const b=ev.target.closest('[data-order-step]');
      if(b)seek(first[+b.dataset.orderStep].at);
    };
    $('orderPrev').onclick=()=>seek(first.findLast(s=>s.at<at-.015)?.at??0);
    $('orderNextBtn').onclick=()=>seek(first.find(s=>s.at>at+.015)?.at??sheet.until);
    draw(O.locate(sheet,0));
  }
  function seek(n){
    if(mode!=='drill'||!Number.isFinite(n))return;
    stop();at=Math.min(sheet.until,Math.max(0,n));draw(O.locate(sheet,at));
  }
  function advance(){
    const now=performance.now();
    at=Math.min(sheet.until,at+(now-last)/1000*speed);
    last=now;
  }
  function tick(){
    if(!running||mode!=='drill')return;
    if(document.hidden||!reader.open){stop();return;}
    advance();draw(O.locate(sheet,at));
    if(at>=sheet.until)stop();else timer=setTimeout(tick,80);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  function diagram(result){
    const {item}=result;
    const seq=$('orderSteps'),buttons=seq.children;
    if(selected!==result.n){
      selected=result.n;
      for(let i=0;i<buttons.length;i++)buttons[i].setAttribute('aria-current',String(i===selected));
      const focus=buttons[selected];
      if(focus){
        const top=focus.offsetTop-seq.scrollTop;
        if(top<0||top+focus.offsetHeight>seq.clientHeight)seq.scrollTop=Math.max(0,focus.offsetTop-seq.clientHeight/3);
      }
    }
    const route=sheet.anchors.find(r=>r.event.latest>=at-.01);
    const timing=route?S.coord(route.start)+' → '+S.coord(route.end)+'　'+route.enemy.name+' · '+
      (route.event.conditional?'≥ ':'')+fmt(route.spawn)+' 秒出现':'本段无后续固定出怪';
    const lost=sheet.team.flatMap((p,i)=>p.dead&&p.end!=null&&p.end<=at?[i]:[]);
    const key=[selected,route?.event.key,lost.join(','),sheet.pulse?.opened<=at].join('/');
    if(key===stamp)return;
    stamp=key;
    $('orderEnemy').textContent=timing;
    const c=item?.cues[0],move=c?.move;
    const opts={mini:true,imprints:true,opened:sheet.pulse?.opened<=at,
      moves:sheet.team.filter(p=>p.m.at<=(item?.at??at)+.001).map(p=>p.m),passed:lost,
      layer:c?.type==='skill'?'skill':move?'idle':'path',place:move,selected:move?.key};
    $('orderChart').innerHTML=window.LensDiagram.map(sheet.scene,route,opts);
  }
  function draw(result){
    const {item,delta,next,hazard,blocked,note}=result;
    const due=item&&delta<=.03;
    box.dataset.due=due?'now':item&&delta<=3?'near':'';
    $('orderTime').textContent=Number.isFinite(at)?at.toFixed(1):'—';
    $('orderDue').textContent=blocked?'暂停提示':item?(due?'到点':fmt(Math.ceil(delta*10)/10)+' 秒后')+' · 第 '+
      (result.n+1)+' / '+sheet.steps.length+' 步':'本表已结束';
    $('orderName').textContent=blocked?note:item?label(item):'核对场上剩余敌人';
    $('orderNext').textContent=next?'接着　'+fmt(next.at)+' 秒　'+label(next):'';
    $('orderRisk').textContent=when(hazard);
    const ready=item?.cues?.filter(c=>c.type==='skill'&&Number.isFinite(c.ready))
      .map(c=>c.name+'预计 '+fmt(c.ready)+' 秒回满，等到 '+fmt(c.at)+' 秒再开')||[];
    $('orderCheck').textContent=blocked?'':[...ready,note].filter(Boolean).join(' · ');
    if(mode==='drill'){
      $('orderSeek').value=String(at);
      diagram(result);
    }
  }
  function reading(t,panel,excluded,reason,live=false){
    if(!sheet)return;
    stop();mode='frame';reader.dataset.orders=mode;
    $('orderDrill').hidden=true;$('orderBack').hidden=false;
    $('orderSource').textContent=live?'连续读数 · 待核实操作':'本帧对照 · 待核实操作';
    at=t?.at;
    const result=O.read(sheet,t,panel,excluded,reason);
    draw(result);
    return result;
  }
  return {show,clear,reading,interrupt:()=>{
    if(sheet)reading(null,null,null,'等待完整战斗画面和本帧校时');
  }};
};
