'use strict';
window.LensReader=function makeReader({watchContext,offerUI,book,ops,items,bridge,target,send,apply,stateOf,esc,opts,$,V,C}){
  const box=$('reader'),field=$('dropField'),file=$('pictureFile');
  const layout=$('readLayout'),message=$('readerMessage'),results=$('candidates'),submit=$('applyImage');
  const rows=$('readRows'),cols=$('readCols'),gap=$('readGap'),preview=$('frameView'),empty=$('noFrame');
  const frame=document.createElement('canvas'),ctx=frame.getContext('2d',{willReadFrequently:true});
  const physical=preview.getContext('2d');
  const modes={hud:'战斗部署栏',cards:'编队横卡',grid:'头像网格',belt:'底栏藏品',offers:'二选一 / 失与得',loot:'中央奖励',items:'藏品网格'};
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const grade=r=>r===10?'专三':r?r+'级':'技能等级待填';
  const family=n=>n.replace(/-[αβγ]$/,'');
  const valid=layout=>Object.hasOwn(modes,layout);
  const families=new Map();
  for(const n of items.keys()){
    const key=family(n);
    if(!families.has(key))families.set(key,[]);
    families.get(key).push(n);
  }
  const RT=window.RLRelicTiers,tiers=RT.create(items.keys());
  const B=window.LensBelt;
  let data=null,rect=[],boxes=[],found=[],kind='operator',model,expert,noisy,partial,portrait,books,anchor,checks;
  let shelf=null,manualBelt=false,eventPanel=null,previewOffers=null;
  const panel=$('offerComparison'),shortcut=$('offerShortcut'),offerRules=window.LensOfferRules;
  const isOffer=()=>layout.value==='offers',choosing=()=>isOffer()&&eventPanel?.kind==='choice';
  function updateShortcut(){
    shortcut.hidden=!eventPanel||isOffer()||!!active||!!staged.kind()||!data;
    shortcut.textContent=eventPanel?.kind==='exchange'?'已发现失与得 · 比较可交换藏品':'已发现两件奖励 · 比较取舍';
    box.dataset.offer=isOffer()?'yes':'no';
  }
  shortcut.onclick=()=>{
    if(shortcut.hidden)return;
    layout.value='offers';selectLayout();run();
  };
  let pointer=null,rev=0,serial=0,request=0,fromTarget='',job=0;
  const tell=(s,level='')=>{message.textContent=s;message.dataset.state=level;};
  const isCards=()=>layout.value==='cards';
  const isGrid=()=>['items','grid'].includes(layout.value);

  function classify(type,crop){
    return type==='relic'?V.identifyRelic(model,expert,crop.image,crop.rect,noisy,books,anchor,checks)
      :V.identifyPortrait(model,portrait,crop.image,crop.rect);
  }
  function describe(h,result,type,recruiting){
    const weak=(result.items[0]?.score??0)<.15;
    const first=weak?'':result.items[0].name;
    const multi=type==='relic'&&(families.get(first)||[]).length>1;
    const candidate=type==='operator'&&!!(h.recruit||recruiting);
    const inconsistent=type==='operator'&&h.phase!==undefined&&!!first&&
      (!book.units[first]?.phases[h.phase]||h.level>book.units[first].phases[h.phase][0]);
    const tier=multi?tiers.recommendation(first,stateOf(),result):null;
    if(type==='relic'&&RT.conflict(first,stateOf().relics))
      result={...result,accepted:false,reason:'已有其他支援，手选后将替换'};
    return {h,result,first,multi:multi&&!tier?.allow,tier,candidate,inconsistent};
  }


  const staged=window.LensObservations.create(),walk=$('walkToggle');
  const namesBox=$('stagedNames'),keep=$('stashFrame');
  let active=null,attached='',hudPlan=null,deployment,redeploy;
  const orders=$('orderBar')&&window.LensOrderView?.({$,esc,desktop:!!bridge,target});
  const hand=window.LensHandView({$,esc,paint,finish});
  // A previously cached entry point may still have the earlier reader shell.
  const watch=window.LensWatchUI&&watchContext&&$('battleWatch')?
    window.LensWatchUI({$,esc,orders,context:watchContext,peek:()=>data&&isHand()?{photo:data,frame}:null}):{clear(){},update(){},example(){}};
  const isHand=()=>layout.value==='hud';
  if($('watchExample'))$('watchExample').onclick=()=>{if(isHand()&&!hudPlan&&!active&&!data)watch.example();};
  const walkMode=()=>['belt','cards','hud'].includes(layout.value);
  function controls(){
    updateShortcut();
    walk.hidden=!bridge||!walkMode();
    walk.disabled=!target();
    walk.setAttribute('aria-pressed',String(!!active));
    walk.textContent=isHand()?(active?'暂停并核对':'连续读数'):active?'停止并核对':'连续收集';
    walk.title=isHand()?'按当前所选窗口刷新部署栏，暂停后才允许带入读数':'仅在识图窗口打开时重复读取已选游戏窗口，连续两帧一致才暂存';
    $('grabWindow').disabled=!!active||!target();
    $('grabFile').disabled=layout.disabled=$('onlySelected').disabled=!!active;
    layout.disabled=!!active||!!hudPlan;
    box.dataset.hand=isHand()?'yes':'no';
    if($('watchExample'))$('watchExample').hidden=!isHand()||!!hudPlan||!!active;
    $('selectedCards').hidden=!bridge||!isCards();
    $('walkInfo').hidden=!active||isHand();
    box.dataset.collecting=active?'yes':'no';
    if(active)empty.hidden=true;
    for(const option of layout.options){
      const type=['cards','grid'].includes(option.value)?'operator':'relic';
      option.disabled=!!staged.kind()&&(option.value==='hud'||option.value==='offers'||type!==staged.kind());
    }
  }
  function tray(){
    const live=staged.values();
    $('staged').hidden=!live.length;
    $('stagedCount').textContent='已暂存 '+live.length+(kind==='operator'?' 位':' 件')+
      (kind==='relic'&&live.some(v=>tiers.expected(v.name,stateOf().d))?' · 请核对 N'+stateOf().d+' 强化档':'');
    namesBox.replaceChildren();
    for(const {name,hit} of live){
      const b=document.createElement('button');
      b.type='button';b.dataset.remove=name;b.textContent=name;
      b.setAttribute('aria-label','移除 '+name);
      const {phase,level,skill,rank}=hit.h;
      if(phase!==undefined){
        const text=document.createElement('span');
        text.textContent='精'+phase+(level?' Lv.'+level:'')+(skill?' S'+skill+' '+grade(rank):'');
        b.append(text);
      }
      namesBox.append(b);
    }
    controls();summary();
  }
  function discard(){
    stopWalk();
    staged.clear();attached='';
    release();tray();
  }
  namesBox.onclick=ev=>{
    const button=ev.target.closest('[data-remove]');
    if(!button)return;
    staged.remove(button.dataset.remove);tray();
    if(active){
      $('walkCount').textContent='第 '+active.frames+' 帧 · 已暂存 '+staged.values().length;
      $('walkNames').textContent='本次收集将跳过已移除的名称。';
    }
  };
  $('removeAll').onclick=()=>{
    stopWalk();staged.clear();attached='';tray();
    tell('暂存已清空。');
  };
  keep.onclick=()=>{
    const picks=chosen();
    if(keep.disabled||isOffer()||!picks.length)return;
    if(fromTarget)attached=fromTarget;
    staged.add(kind,picks);
    release();tray();
    tell('已暂存勾选项。继续导入同类截图，或直接确认合并。','ok');
  };
  function onTargetChange(){
    discard();
    tell('目标窗口已切换，预览已清除。');
  }

  // A walk only operates inside this dialog, never on a background timer.
  // Each frame must finish before a new one can be requested.
  function running(ticket){
    return !!ticket&&active===ticket&&box.open&&target()===ticket.bound&&!document.hidden;
  }
  function stopWalk(note='',error=false){
    if(!active)return;
    clearTimeout(active.timer);
    const last=active;
    active=null;staged.reset();
    if(last.hand){
      last.portraits?.clear();
      if(error||!last.latest||!box.open||target()!==last.bound){
        release();
        tell(error?note:'本次没有可用的战斗画面。','error');
      }else{
        showHand(last.latest,false,{freeze:true});
        if(!last.latest.ambiguous)tell('已暂停在第 '+last.frames+' 帧。请对照截图核对。','ok');
      }
      controls();return;
    }
    empty.hidden=false;preview.hidden=true;
    $('walkNames').textContent='';$('walkCount').textContent='';
    tray();
    if(note)tell(note,error?'error':'ok');
  }
  function nextFrame(ticket){
    if(!running(ticket))return;
    ticket.id=++serial;
    ticket.timer=setTimeout(()=>{
      if(running(ticket))stopWalk(ticket.hand?'窗口读取超时，已清空画面。':'读取超时，已停止。可核对已暂存的结果。',true);
    },12000);
    send('preview:'+ticket.id);
  }
  walk.onclick=()=>{
    if(active){stopWalk('已停止连续收集，请核对已暂存的条目。');return;}
    if(!box.open||document.hidden||!bridge||!target()||!walkMode())return;
    release();staged.reset();
    attached=target();
    active={hand:isHand(),bound:attached,frames:0,id:0,timer:null,only:$('onlySelected').checked};
    controls();
    $('walkCount').textContent='等候第一帧';
    $('walkNames').textContent=kind==='relic'?'请露出收藏品底栏。强化按 N'+stateOf().d+' 推定，遮挡格需手选。':'请打开编队页。不会收集招募页。';
    tell('仅读取所选游戏窗口，已暂停连续文字识别。画面不存盘。');
    nextFrame(active);
  };
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&active)stopWalk('识图窗口不可见，已停止连续收集。请重新开启。');
  });
  window.addEventListener('pagehide',discard);
  async function collect(ticket,event){
    clearTimeout(ticket.timer);ticket.id=0;
    if(!running(ticket))return;
    if(event.error){stopWalk(event.error,true);return;}
    // The native stopwatch and performance.now() have different epochs.
    // Only carry an elapsed duration across the bridge.
    const sampledAt=Number.isFinite(event.age)&&event.age>=0?performance.now()-event.age:null;
    let source,canvas;
    try{
      if(!ready()){
        tell('正在加载识图模型，画面仅在本机处理。');
        const loaded=await prepareWeights();
        if(!running(ticket))return;
        if(!loaded){stopWalk('识图模型加载失败，请检查安装文件后重试。',true);return;}
      }
      const bytes=Uint8Array.from(atob(event.jpg),c=>c.charCodeAt(0));
      source=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
      if(!running(ticket))return;
      const {width,height}=source;
      if(width>2560||height>1600||width<160||height<100)throw Error('窗口尺寸异常，已停止读取。');
      canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      const c=canvas.getContext('2d',{willReadFrequently:true});
      c.drawImage(source,0,0);
      const input=c.getImageData(0,0,width,height);
      source.close();source=null;canvas.width=canvas.height=1;
      if(ticket.hand){
        collectHand(ticket,input,{at:event.at??performance.now(),span:event.span??0,sampledAt});return;
      }
      const belt=kind==='relic'?B.find(input):null;
      const hits=kind==='relic'?(belt?.boxes||[]).slice(0,3).map(box=>({box})):C.findCards(input);
      const readings=[],recruit=hits.some(h=>h.recruit);
      if(hits.length&&!recruit)loadModel(kind==='relic');
      for(let j=0;j<hits.length&&!recruit;j++){
        if(!running(ticket))return;
        const h=hits[j];
        const pixels=belt?B.readPixels(input,belt,j):C.faceInput(input,h);
        const reading=classify(kind,pixels);
        const result=belt?B.guard(belt,V.readShelf(reading,pixels,checks)):reading;
        readings.push(describe(h,result,kind,false));
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(!running(ticket))return;
      ticket.frames++;
      const group=staged.observe(kind,readings,ticket.only);
      if(group.added)tray();
      $('walkCount').textContent='第 '+ticket.frames+' 帧 · 已暂存 '+group.total;
      $('walkNames').textContent=recruit?'招募页已跳过，请切到编队。'
        :!hits.length?(kind==='relic'?'未定位到底栏，请露出完整画面。':'没有完整横卡，请停在编队页。')
        :B.uncertain(belt)?'底栏边缘不清，已暂停暂存。请露出完整底栏或切换到单帧核对。'
        :group.duplicates&&kind==='operator'?'已跳过 '+group.duplicates+' 个重复名称。队伍中同名干员只计一人，请单帧核对。'
        :group.added?'已暂存 '+group.added+' 项，可继续翻页。'
        :group.eligible?'这帧有 '+group.eligible+' 个高分项。等下一帧核对，或已暂存。':'未发现可暂存的新项。';
      ticket.timer=setTimeout(()=>nextFrame(ticket),1300);
    }catch(error){
      if(running(ticket))stopWalk('窗口识图未完成，已停止。请改用静态截图。',true);
    }finally{
      source?.close();if(canvas)canvas.width=canvas.height=1;
    }
  }

  function resetMatches(){
    panel.replaceChildren();panel.onchange=null;panel.hidden=true;previewOffers=null;
    hand.clear();job++;found=[];boxes=[];results.replaceChildren();
    submit.disabled=true;submit.textContent='确认选择';
    $('candidateCount').textContent='待识别';
    $('runModel').disabled=!data;
    $('emptyResults').hidden=isHand();
    $('filterChosen').hidden=true;
    keep.hidden=true;summary();
  }
  function release(){
    watch.clear();orders?.interrupt();
    rev++;request=0;fromTarget='';pointer=null;data=null;rect=[];shelf=null;manualBelt=false;eventPanel=null;updateShortcut();
    frame.width=preview.width=1;frame.height=preview.height=1;
    resetMatches();
    file.value='';empty.hidden=false;preview.hidden=true;field.classList.remove('loaded');
  }
  function show(which='cards',plan=null){
    orders?.clear();discard();hudPlan=which==='hud'?plan:null;
    layout.value=valid(which)?which:'cards';
    rows.value='1';cols.value='4';gap.value='0';
    selectLayout();
    orders?.show(hudPlan);
    $('grabWindow').hidden=!bridge;
    $('grabWindow').disabled=!target();
    $('grabWindow').title=target()?'仅取当前选择的游戏窗口':'先在主界面选择游戏窗口';
    if(!box.open)box.showModal();
    box.scrollTop=0;
  }
  function finish(){
    if(box.open)box.close();
    hudPlan=null;orders?.clear();discard();
  }
  box.onclose=()=>{if(!box.open){hudPlan=null;orders?.clear();discard();}};
  $('escapeImage').onclick=finish;
  $('orderBar')?.addEventListener('click',ev=>{
    if(ev.target.id==='orderBack'&&hudPlan?.kind==='orders')show('hud',hudPlan);
  });
  $('grabFile').onclick=()=>file.click();
  $('openFirst').onclick=()=>file.click();

  // Model bytes are only needed for recognition. Keep one request even
  // when a different picture replaces the first one while it is loading.
  let weights=null;
  const ready=()=>!!(window.RLWeights&&window.RLRelics&&window.RLPortrait&&
    window.RLDeploy&&window.RLRedeploy&&window.RLCorner);
  function prepareWeights(){
    if(ready())return Promise.resolve(true);
    if(!weights){
      weights=new Promise(resolve=>{
        const script=document.createElement('script');
        const src=$('visionSource').dataset.src;
        if(!/^models\.js\?v=[a-f0-9]{12}$/.test(src)){resolve(false);return;}
        function settle(){
          clearTimeout(timeout);
          script.onload=script.onerror=null;
          script.remove();
          resolve(ready());
        }
        const timeout=setTimeout(settle,30000);
        script.onload=script.onerror=settle;
        script.referrerPolicy='no-referrer';
        script.src=src;
        document.head.append(script);
      }).finally(()=>{weights=null;});
    }
    return weights;
  }
  function loadModel(isItem){
    if(!model)model=V.load(Uint8Array.from(atob(window.RLWeights),c=>c.charCodeAt(0)));
    if(isItem&&!expert)expert=V.load(Uint8Array.from(atob(window.RLRelics),c=>c.charCodeAt(0)));
    if(isItem&&!noisy&&window.RLNoisy)noisy=V.load(Uint8Array.from(atob(window.RLNoisy),c=>c.charCodeAt(0)));
    if(isItem&&!books&&window.RLBooks)books=V.load(Uint8Array.from(atob(window.RLBooks),c=>c.charCodeAt(0)));
    if(!isItem&&!portrait&&window.RLPortrait)portrait=V.load(Uint8Array.from(atob(window.RLPortrait),c=>c.charCodeAt(0)));
    if(isItem&&!anchor&&window.RLAnchor)anchor=V.load(Uint8Array.from(atob(window.RLAnchor),c=>c.charCodeAt(0)));
    if(isItem&&!checks&&window.RLContour&&window.RLSupport){
      const support=V.load(Uint8Array.from(atob(window.RLSupport),c=>c.charCodeAt(0)));
      const names=[...expert.names.slice(1),...support.names.slice(1)].map(x=>x[1]);
      const map=window.LensContour.decode(Uint8Array.from(atob(window.RLContour),c=>c.charCodeAt(0)),names);
      const corner=window.RLCorner?V.load(Uint8Array.from(atob(window.RLCorner),c=>c.charCodeAt(0))):null;
      const detail=window.RLDetail?V.load(Uint8Array.from(atob(window.RLDetail),c=>c.charCodeAt(0))):null;
      const clipped=window.RLClipped?V.load(Uint8Array.from(atob(window.RLClipped),c=>c.charCodeAt(0))):null;
      const tray=window.RLTray?V.load(Uint8Array.from(atob(window.RLTray),c=>c.charCodeAt(0))):null;
      checks={support,map,corner,detail,clipped,tray};
    }
    if(isItem&&!partial&&window.RLPartial)partial=B.decode(Uint8Array.from(atob(window.RLPartial),c=>c.charCodeAt(0)),expert.names.slice(1).map(x=>x[1]));
  }

  function hudScan(input){
    loadModel(false);
    if(!deployment)deployment=V.load(Uint8Array.from(atob(window.RLDeploy),c=>c.charCodeAt(0)));
    if(!redeploy&&window.RLRedeploy)redeploy=V.load(Uint8Array.from(atob(window.RLRedeploy),c=>c.charCodeAt(0)));
    return window.LensHUD.read(input,{V,model,expert:portrait,deployment,redeploy,book});
  }
  function showHand(v,live=false,sample={}){
    resetMatches();
    boxes=(v?.cards||[]).map(c=>c.box);
    found=(v?.cards||[]).map(c=>({result:c.hit||{accepted:false}}));
    paint();
    $('runModel').disabled=live;
    watch.update(v,hudPlan,{...sample,live});
    if(v?.ambiguous){
      tell('可能含多个窗口，或游戏只占画面左侧。请单独截取战斗窗口。','error');return;
    }
    if(!v){
      tell('未找到完整的费用和空位区。请露出右下角，截取单个战斗窗口。','error');
      return;
    }
    hand.display(v,frame,hudPlan?.kind==='orders'?null:hudPlan,live);
    const guide=live?'第 '+active.frames+' 帧 · 仅显示最新画面，暂停后核对。':
      hudPlan?.kind==='orders'?'本帧只核对手牌与时机，请自行确认实际部署和技力。':
      hudPlan?'请对照缩略图核实费用和姓名。未选择的乘客保留原值。':
      '仅预览本帧。在「授法 → 火力 → 条件」中可把读数带入试算。';
    tell(guide,'ok');
  }
  function collectHand(ticket,input,sample){
    const raw=hudScan(input);
    if(!running(ticket))return;
    const refs=ticket.portraits??=window.LensRedeploy.session();
    const same=refs.apply(input,raw,sample.at);
    const before=same||(!raw?.meter&&!ticket.previous?.meter)?ticket.previous:null;
    ticket.latest=window.LensHUD.verify(raw,before);
    refs.learn(input,ticket.latest);
    ticket.previous=raw;
    ticket.frames++;
    data=input;
    frame.width=preview.width=input.width;
    frame.height=preview.height=input.height;
    ctx.putImageData(input,0,0);
    preview.hidden=false;empty.hidden=true;
    field.classList.add('loaded');
    showHand(ticket.latest,true,sample);
    ticket.timer=setTimeout(()=>nextFrame(ticket),485);
  }

  function windowPhoto(){
    if(!box.open||!bridge||!target()||active)return;
    release();request=++serial;fromTarget=target();
    tell('正在读取指定窗口…');
    send('preview:'+request);
  }
  $('grabWindow').onclick=windowPhoto;
  function receive(ev){
    if(!box.open)return;
    if(ev.type==='state'){
      if((fromTarget&&target()!==fromTarget)||(attached&&target()!==attached))onTargetChange();
      controls();
    }
    if(ev.type==='preview'&&active?.id&&ev.id===active.id){
      collect(active,ev);return;
    }
    if(ev.type!=='preview'||ev.id!==request||!request||fromTarget!==target())return;
    request=0;
    if(ev.error){tell(ev.error,'error');return;}
    try{
      const bytes=Uint8Array.from(atob(ev.jpg),c=>c.charCodeAt(0));
      decode(new Blob([bytes],{type:'image/jpeg'}),true);
    }catch{tell('预览解码失败，可以改用本地截图。','error');}
  }
  function localFile(picture){
    if(picture&&box.open&&!active)decode(picture,false);
  }
  file.onchange=()=>{localFile(file.files[0]);file.value='';};
  box.addEventListener('paste',ev=>{
    const pic=[...(ev.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));
    if(pic){ev.preventDefault();localFile(pic);}
  });
  field.ondragover=e=>{e.preventDefault();field.classList.add('dragging');};
  field.ondragleave=()=>field.classList.remove('dragging');
  field.ondrop=e=>{
    e.preventDefault();field.classList.remove('dragging');localFile(e.dataTransfer.files[0]);
  };
  async function decode(pic,live){
    const selected=live?fromTarget:'';
    release();fromTarget=selected;
    const id=rev;
    tell('在本机准备截图…');
    let source;
    try{
      if(!pic.size||pic.size>32000000)throw Error('请使用不超过 32 MB 的截图。');
      const sig=new Uint8Array(await pic.slice(0,12).arrayBuffer());
      const ok=(sig[0]===137&&sig[1]===80&&sig[2]===78&&sig[3]===71)||
        (sig[0]===255&&sig[1]===216&&sig[2]===255)||(sig[0]===66&&sig[1]===77)||
        (String.fromCharCode(...sig.slice(0,4))==='RIFF'&&String.fromCharCode(...sig.slice(8,12))==='WEBP');
      if(!ok)throw Error('只支持 PNG、JPEG、WebP 或 BMP 截图。');
      source=await createImageBitmap(pic);
      if(id!==rev||!box.open)return;
      const {width:w,height:h}=source;
      if(w*h>36000000||w>12000||h>12000||Math.min(w,h)<14)throw Error('截图尺寸超出范围，请裁剪后重试。');
      const scale=Math.min(1,4096/Math.max(w,h),Math.sqrt(9500000/(w*h)));
      frame.width=Math.round(w*scale);frame.height=Math.round(h*scale);
      ctx.drawImage(source,0,0,frame.width,frame.height);
      data=ctx.getImageData(0,0,frame.width,frame.height);
      if(Math.max(frame.width,frame.height)>2100){
        const q=2100/Math.max(frame.width,frame.height);
        preview.width=Math.round(frame.width*q);preview.height=Math.round(frame.height*q);
      }else{preview.width=frame.width;preview.height=frame.height;}
      field.classList.add('loaded');empty.hidden=true;preview.hidden=false;
      selectLayout();
      if(!isGrid())await run();
    }catch(e){
      if(rev===id){release();tell(e.name==='Error'?e.message:'无法读取图片，请换一张完整截图。','error');}
    }finally{source?.close();}
  }
  const full=()=>[0,0,data.width,data.height];
  function standard(){
    const w=data.width,h=data.height,s=h/720;
    manualBelt=false;
    const base=['belt','loot','offers'].includes(layout.value)?B.find(data):null;
    eventPanel=base?window.LensOffer.find(data,base):null;
    if(layout.value==='loot'&&eventPanel?.kind==='choice'&&!staged.kind()){
      layout.value='offers';
      $('areaHint').textContent='检测到二选一奖励。先比较，再确认收下哪一件。';
    }
    shelf=layout.value==='belt'?base:null;
    updateShortcut();
    if(isOffer())return full();
    if(shelf){
      const [x,y,,bh]=shelf.boxes[0],last=shelf.boxes.at(-1);
      return [x,y,last[0]+last[2]-x,bh];
    }
    if(layout.value==='belt')return [Math.min(w*.6,231*s),648*s,Math.min(w*.38,246*s),58*s];
    if(layout.value==='loot')return [w*.509-87*s,h*.35-87*s,174*s,174*s];
    return full();
  }
  function selectLayout(){
    watch.clear();
    eventPanel=null;resetMatches();
    kind=isHand()?'hud':layout.value==='grid'||layout.value==='cards'?'operator':'relic';
    controls();summary();
    $('gridInputs').hidden=!isGrid();
    $('keepFrame').hidden=!isGrid();
    $('areaHint').textContent=({
      hud:'截完整战斗窗口，保留顶部计数、倍速和右下角费用。'+(bridge?'连续读数时只保留最新一帧。':''),
      cards:'在编队或招募界面截全图。自动找等级圆环，部分露出的卡片可能跳过。',
      grid:'框住等距头像，填行列。请避开干员名和技能栏。',
      items:'框住藏品矩阵。每格只放一枚图标，尽量去掉文字和边距。',
      belt:'自动定位底栏并校正亮度。右侧遮挡格仅列候选，点开选择或展开藏品后重截。',
      offers:'请截完整的「灵光乍现」双卡页或「失与得」交换页，保留底栏。奖励只能选一件。',
      loot:'适合「若有所悟」中央奖励。其他位置可直接重画选框。'
    })[layout.value];
    if(kind==='relic')$('areaHint').textContent+=' 多元奇物按普通探索 N'+stateOf().d+' 推定，可改。';
    if(!data){tell('不上传截图，关闭后释放预览。');return;}
    rect=standard();
    let remembered=false;
    if(isGrid()){
      try{
        const cfg=JSON.parse(localStorage.getItem('rl2:grid:'+kind));
        if(cfg&&Array.isArray(cfg.rect)&&cfg.rect.length===4){
          const r=cfg.rect.map((v,i)=>v*(i%2?data.height:data.width));
          if(C.validRect(data,r)&&Math.abs(cfg.aspect-data.width/data.height)<.05){
            V.grid(r,cfg.rows,cfg.cols,cfg.gap);
            rows.value=cfg.rows;cols.value=cfg.cols;gap.value=Math.round(cfg.gap*100);
            rect=r;remembered=true;
          }
        }
      }catch{}
    }
    if(!C.validRect(data,rect))rect=full();
    mark();
    tell(remembered?'已恢复同宽高比的选框，请核对后再识别。':'可在图上拖出范围，再点击识别。');
  }
  function cells(){
    if(!data||!rect.length||isHand())return [];
    if(isCards())return [rect];
    if(isOffer())return eventPanel?.boxes||[];
    if(layout.value==='belt')return shelf?shelf.boxes:V.grid(rect,1,4,.06);
    return isGrid()?V.grid(rect,+rows.value,+cols.value,+gap.value/100):[rect];
  }
  function paint(highlight=-1){
    if(!data)return;
    const px=preview.width/data.width;
    physical.setTransform(1,0,0,1,0,0);
    physical.drawImage(frame,0,0,preview.width,preview.height);
    physical.setTransform(px,0,0,preview.height/data.height,0,0);
    const thickness=Math.max(1,data.width/670);
    let count=0;
    for(const [x,y,w,h] of boxes){
      const focus=count===highlight;
      physical.strokeStyle=focus?'#ffffff':found[count]?.result.accepted?'#73f0c8':'#ffb987';
      physical.lineWidth=thickness*(focus?2.5:1.3);
      physical.strokeRect(x,y,w,h);
      if(boxes.length>1&&w>16&&h>16){
        const fs=Math.max(9,Math.min(h*.35,data.width/38));
        physical.font='bold '+fs+'px sans-serif';
        physical.fillStyle='#13171c';physical.fillRect(x,y,fs*1.6,fs*1.22);
        physical.fillStyle=physical.strokeStyle;physical.fillText(String(count+1),x+fs*.12,y+fs*.95);
      }
      count++;
    }
  }
  function mark(){
    resetMatches();
    try{boxes=cells();paint();}
    catch(e){paint();tell(e.message,'error');}
  }
  for(const input of [rows,cols,gap])input.oninput=mark;
  layout.onchange=()=>{selectLayout();if(data&&!isGrid())run();};
  $('fullFrame').onclick=()=>{if(data){rect=standard();if(!C.validRect(data,rect))rect=full();mark();}};
  $('keepFrame').onclick=()=>{
    if(!data||!isGrid())return;
    try{
      cells();
      localStorage.setItem('rl2:grid:'+kind,JSON.stringify({aspect:data.width/data.height,
        rect:rect.map((v,i)=>v/(i%2?data.height:data.width)),rows:+rows.value,cols:+cols.value,gap:+gap.value/100}));
      tell('仅保存选框位置和行列，下一张同宽高比的图可直接识别。','ok');
    }catch{tell('无法保存。请核对行列数和浏览器存储权限。','error');}
  };
  function point(e){
    const r=preview.getBoundingClientRect();
    return [clamp((e.clientX-r.left)*data.width/r.width,0,data.width),clamp((e.clientY-r.top)*data.height/r.height,0,data.height)];
  }
  preview.onpointerdown=e=>{
    if(!data||isHand()||isOffer()||e.button!==0||pointer)return;
    pointer={id:e.pointerId,xy:point(e),original:rect,shelf,manualBelt};preview.setPointerCapture(e.pointerId);
  };
  preview.onpointermove=e=>{
    if(!pointer||pointer.id!==e.pointerId||!data)return;
    const [x,y]=point(e),[u,v]=pointer.xy;
    if(layout.value==='belt'){shelf=null;manualBelt=true;}
    rect=[Math.min(u,x),Math.min(v,y),Math.abs(u-x),Math.abs(v-y)];
    if(rect[2]>1&&rect[3]>1)mark();
  };
  preview.onpointercancel=preview.onpointerup=e=>{
    if(!pointer||pointer.id!==e.pointerId)return;
    if(e.type==='pointercancel'||!C.validRect(data,rect)){
      rect=pointer.original;shelf=pointer.shelf;manualBelt=pointer.manualBelt;
    }
    pointer=null;mark();
  };
  async function run(){
    if(!data||active)return;
    resetMatches();
    const token=job;
    $('runModel').disabled=true;
    try{
      if(!ready()){
        tell('正在加载识图模型，截图仅在本机处理。');
        const loaded=await prepareWeights();
        if(token!==job||!data||!box.open)return;
        if(!loaded){
          if(isHand()){
            showHand(window.LensHUD.read(data));
            tell('头像模型未加载，只核对数字与职业。可点「重新识别」重试。','error');
            return;
          }
          throw Error('识图模型加载失败，请检查网络或本地文件后重新识别。');
        }
      }
      if(isHand()){
        tell('正在读取费用、空位与卡片…');
        await new Promise(resolve=>setTimeout(resolve,12));
        if(token===job)showHand(hudScan(data));
        return;
      }
      const auto=isCards(),readKind=kind;
      loadModel(kind==='relic');
      tell(auto?'正在定位干员卡片…':'正在核对图标…');
      await new Promise(resolve=>setTimeout(resolve,12));
      if(token!==job)return;
      const hits=auto?C.findCards(data,rect):cells().map(box=>({box}));
      if(!hits.length){
        if(isOffer()){
          tell('未确认完整双卡或交换页。请露出底栏，或改用「中央奖励」「藏品网格」手动框选。','error');
          paint();return;
        }
        tell('没有找到完整横卡。请截取游戏全窗，或切到「头像网格」手动框选。','error');
        paint();return;
      }
      boxes=hits.map(h=>h.box);paint();
      const seen=new Set();
      const recruiting=auto&&hits.some(h=>h.recruit);
      for(let i=0;i<hits.length;i++){
        if(job!==token)return;
        const h=hits[i];
        const crop=auto?C.faceInput(data,h):shelf?B.readPixels(data,shelf,i):{image:data,rect:h.box};
        let result;
        if(shelf&&i===3){
          result=B.identify(partial,crop,V,checks?.clipped,anchor);
        }else if(readKind==='relic'){
          result=classify(readKind,crop);
          if(shelf)result=B.guard(shelf,V.readShelf(result,crop,checks));
          if(layout.value==='belt'&&!shelf&&!manualBelt){
            result={...result,accepted:false,reason:'请核对底栏位置'};
          }
        }else result=classify(readKind,crop);
        const row=describe(h,result,readKind,recruiting);
        const id=readKind==='relic'?RT.slot(row.first):row.first;
        const offered=!isOffer()||(!choosing()&&offerRules.eligible(row.tier?.name||row.first));
        row.chosen=offered&&row.result.accepted&&!row.multi&&!row.candidate&&!row.inconsistent&&!seen.has(id);
        if(row.chosen)seen.add(id);
        found.push(row);
        if((i+1)%4===0){tell('在本机识别 '+(i+1)+' / '+hits.length+' 格…');await new Promise(resolve=>setTimeout(resolve,0));}
      }
      if(token!==job)return;
      display(recruiting);
    }catch(e){
      if(token===job){resetMatches();tell(e.name==='Error'?e.message:'识别未完成，请尝试缩小范围。','error');}
    }finally{if(job===token)$('runModel').disabled=false;}
  }
  function display(recruiting){
    paint();const session=stateOf();
    const exact=found.filter(x=>x.result.accepted).length;
    $('candidateCount').textContent=exact+' 个高分 / '+found.length+' 格';
    const acceptedNames=found.filter(x=>x.result.accepted).map(x=>x.first);
    const repeated=kind==='operator'&&new Set(acceptedNames).size<acceptedNames.length;
    const option=(x,text)=>`<option value="${esc(x)}">${esc(text)}</option>`;
    const row=(r,i)=>{
      const {h,result,first,multi,tier,candidate,chosen,inconsistent}=r;
      const tip=tier?'N'+tier.d+' 推定「'+tier.name+'」'+(tier.clash?' · 与已选版本不同，请手选':tier.allow?'':' · 请核对'):(multi?'强化版本需手选':null);
      const hints=[kind==='relic'&&first&&!result.accepted&&!tier?'图形首选「'+first+'」':null,RT.support.has(first)?items.get(first).usage+' · 仅可持有一种支援':null,!first&&result.items.length?'匹配分过低，请重框或手填':null,candidate?'招募候选':null,tip,inconsistent?'等级超限':null,
        !result.accepted&&(!result.items.length||first)?result.reason:null,
        kind==='operator'&&session.squad.includes(first)?'已在队伍':kind==='relic'&&session.relics.includes(tier?.name||first)?'已有':null];
      const options=[];
      const manualChoice=result.obscured||(!result.accepted&&kind==='relic');
      for(const item of result.items){
        if(item!==result.items[0]&&Math.round(item.score*100)===0)continue;
        const list=kind==='operator'?[item.name]:[...(families.get(item.name)||[])];
        const best=kind==='relic'?tiers.expected(item.name,session.d):null;
        if(best)list.sort((a,b)=>Number(b===best)-Number(a===best));
        for(const n of list)options.push(option(n,n+(best===n?' · N'+session.d:'')+' · '+Math.round(item.score*100)+' 分'));
      }
      const meta=h.phase!==undefined?`<small>精 ${h.phase}　${h.level?'Lv.'+h.level+(h.certain?'':' 待核对'):'等级待填'}${h.skill?'　S'+h.skill+' · '+grade(h.rank)+' 候选':''}</small>`:'';
      return `<div class="recognitionRow" data-row="${i}"><label><input type="${choosing()?'radio':'checkbox'}" ${choosing()?'name="pickedReward"':''} data-check="${i}" ${chosen?'checked':''} ${!first?'disabled':''}><span>${String(i+1).padStart(2,'0')}</span></label>
        <canvas width="48" height="48" aria-hidden="true"></canvas><div>
        ${first?`<select data-select="${i}" aria-label="第 ${i+1} 格候选">${multi?option('','请确认本体 / 强化'):manualChoice?option('',result.obscured?'手选遮挡格':'选择候选') :''}${options.join('')}</select>`:''}
        <input type="text" data-manual="${i}" list="pictureNames" aria-label="第 ${i+1} 格手填名称" autocomplete="off" placeholder="输入完整名称" ${first?'hidden':''}>
        ${first?`<button class="bare correctMatch" type="button" data-correct="${i}">手动修正</button>`:''}${meta}
        ${hints.some(Boolean)?`<small class="review">${esc(hints.filter(Boolean).join(' · '))}</small>`:''}</div></div>`;
    };
    const names=kind==='operator'?Object.keys(book.units):[...items.keys()];
    const list=names.sort((a,b)=>a.localeCompare(b,'zh-CN')).map(n=>option(n,n)).join('');
    results.innerHTML=found.map(row).join('')+'<datalist id="pictureNames">'+list+'</datalist>';
    results.querySelectorAll('.recognitionRow').forEach((el,i)=>{
      el.querySelector('canvas').getContext('2d').drawImage(frame,...found[i].h.box,0,0,48,48);
      el.onpointerenter=()=>paint(i);el.onpointerleave=()=>paint();
      el.onfocusin=()=>paint(i);
    });
    $('emptyResults').hidden=true;
    $('filterChosen').hidden=!found.some(c=>c.h.selected)||recruiting;
    const info=isOffer()?choosing()?'二选一 · 两边都可预览。请核对名称，再点所选奖励前的圆钮，只加入已收下的一件。':'失与得 · 勾选的是现有藏品。只补录勾选项，不推断交换结果。'
      :B.uncertain(shelf)?'检测到模糊底栏，候选需逐格手选。可换原图或展开藏品后框选。'
      :shelf?'已定位底栏'+(shelf.gain>1.3?'，已校正暗色遮罩':'')+'。末格仅供手选，其余藏品请展开后框选。'
      :layout.value==='belt'&&!manualBelt?'未确认底栏位置，暂不预选。可重画四格范围再识别。'
      :'同系列只保留你选的版本。分数不代表正确概率。遮挡时请框选完整图标或手填。';
    tell(recruiting?'检测到招募列表。候选默认不加入队伍。':repeated?'发现同名干员。每个名字只能计入一次，请核对保留哪张卡。':kind==='operator'?'只合并你勾选的干员。下一步核对技能与练度。':info,'ok');
    summary();
  }
  function chosen(){
    return [...results.querySelectorAll('input[data-check]:checked')].map(el=>{
      const i=+el.dataset.check;
      const manual=results.querySelector('[data-manual="'+i+'"]');
      return {hit:found[i],name:manual.hidden?results.querySelector('[data-select="'+i+'"]')?.value||'':manual.value.trim()};
    });
  }
  function offerSummary(selected){
    if(!isOffer()||!found.length||!eventPanel)return;
    let uncertain=false;
    const labels=[],slots=[];
    if(choosing()){
      for(const [i,row] of found.entries()){
        const manual=results.querySelector('[data-manual="'+i+'"]');
        if(!manual)return;
        const value=manual.hidden?results.querySelector('[data-select="'+i+'"]')?.value:manual.value.trim();
        if(manual.hidden&&!value&&row.first)uncertain=true;
        labels.push(value||(manual.hidden?row.tier?.name||row.first:''));
        slots.push(i);
      }
    }else for(const v of selected){
      labels.push(v.name);slots.push(found.indexOf(v.hit));
    }
    panel.hidden=false;
    const flags={uncertain,slots};
    if(previewOffers)previewOffers(labels,flags);
    else previewOffers=offerUI.attach(panel,stateOf(),eventPanel.kind,labels,flags);
  }
  function offerError(entries){
    if(!isOffer())return '';
    if(staged.kind())return '请先处理暂存项';
    if(!eventPanel)return '请先读完整截图';
    if(choosing()&&entries.length!==1)return '仅选一件已收下的奖励';
    if(!entries.length)return '勾选画面中持有的物品';
    if(entries.some(v=>!items.has(v.name)||RT.support.has(v.name)))return '请核对藏品名称';
    if(!choosing()&&entries.some(v=>!offerRules.eligible(v.name)))return '含不可交换项，请核对';
    if(choosing()&&entries.some(v=>stateOf().relics.some(n=>RT.slot(n)===RT.slot(v.name))))return '背包已有该系列，请核对';
    return '';
  }
  function summary(){
    const detail=$('mergeDetails');detail.hidden=true;detail.textContent='';
    if(isHand()){hand.summary();return;}
    const selected=chosen(),keys=selected.map(x=>kind==='relic'?RT.slot(x.name):x.name);
    const conflict=new Set(keys).size<keys.length;
    const missing=selected.some(x=>!x.name);
    const entries=staged.merge(kind,selected);
    const count=entries.length;
    const error=offerError(entries);
    offerSummary(selected);
    if(kind==='relic'&&count&&!missing&&!conflict&&!active&&!error){
      const plan=RT.plan(stateOf().relics,entries.map(q=>q.name));
      const swaps=plan.changes.map(x=>x.from+' → '+x.to).join('、');
      detail.textContent='新增 '+plan.added.length+' 件 · 已有 '+plan.kept.length+' 件'+(swaps?' · 将替换 '+swaps:'');
      detail.hidden=false;
    }
    keep.hidden=!found.length||!!active||isOffer();
    keep.disabled=isOffer()||!selected.length||missing||conflict;
    submit.disabled=!!active||!count||missing||conflict||!!error;
    submit.textContent=active?'停止后可合并':conflict?'有重复项，请取消一项':missing?'请选名称或版本':error||
      (isOffer()?(choosing()?'只加入「'+entries[0]?.name+'」':'补录勾选的 '+count+' 件'):
      count?(kind==='operator'?'核对队伍':'加入收藏品')+' · '+count:'确认选择');
  }
  function manualValue(input){
    const check=results.querySelector('[data-check="'+input.dataset.manual+'"]');
    const value=input.value.trim();
    const ok=kind==='operator'?ops.has(book,value):items.has(value);
    input.setAttribute('aria-invalid',String(!!value&&!ok));
    check.disabled=!ok;
    check.checked=ok&&!choosing();
    summary();
  }
  results.onclick=e=>{
    const id=e.target.dataset.correct;
    if(id===undefined)return;
    const input=results.querySelector('[data-manual="'+id+'"]');
    const select=results.querySelector('[data-select="'+id+'"]');
    const check=results.querySelector('[data-check="'+id+'"]');
    input.hidden=!input.hidden;select.hidden=!input.hidden;
    e.target.textContent=input.hidden?'手动修正':'使用候选';
    if(!input.hidden){manualValue(input);input.focus();}
    else{check.disabled=false;check.checked=false;summary();}
  };
  results.oninput=e=>{
    if(isHand()){summary();return;}
    if(e.target.dataset.manual!==undefined)manualValue(e.target);
  };
  results.onchange=e=>{
    if(e.target.dataset.select!==undefined){
      results.querySelector('[data-check="'+e.target.dataset.select+'"]').checked=!choosing()&&!!e.target.value;
    }
    summary();
  };
  $('filterChosen').onclick=()=>{
    for(const el of results.querySelectorAll('input[data-check]')){
      const r=found[+el.dataset.check];
      if(!results.querySelector('[data-manual="'+el.dataset.check+'"]').hidden)continue;
      el.checked=!!(r.h.selected&&!el.disabled&&!r.candidate&&!r.inconsistent&&r.result.accepted);
    }
    summary();
  };
  submit.onclick=()=>{
    if(submit.disabled)return;
    if(isHand()){hand.accept();return;}
    const list=staged.merge(kind,chosen()),type=kind;
    if(offerError(list))return;
    finish();apply(type,list);
  };
  $('runModel').onclick=run;
  return {show,receive,finish,example:(delay,name='授法')=>{show('hud');watch.example(name,delay);}};
};
