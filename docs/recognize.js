'use strict';
window.LensReader=function makeReader({book,ops,items,bridge,target,send,apply,stateOf,esc,opts,$,V,C}){
  const box=$('reader'),field=$('dropField'),file=$('pictureFile');
  const layout=$('readLayout'),message=$('readerMessage'),results=$('candidates'),submit=$('applyImage');
  const rows=$('readRows'),cols=$('readCols'),gap=$('readGap'),preview=$('frameView'),empty=$('noFrame');
  const frame=document.createElement('canvas'),ctx=frame.getContext('2d',{willReadFrequently:true});
  const physical=preview.getContext('2d');
  const modes={cards:'编队横卡',grid:'头像网格',belt:'底栏藏品',loot:'中央奖励',items:'藏品网格'};
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const family=n=>n.replace(/-[αβγ]$/,'');
  const valid=layout=>Object.hasOwn(modes,layout);
  const families=new Map();
  for(const n of items.keys()){
    const key=family(n);
    if(!families.has(key))families.set(key,[]);
    families.get(key).push(n);
  }
  let data=null,rect=[],boxes=[],found=[],kind='operator',model,expert;
  let pointer=null,rev=0,serial=0,request=0,fromTarget='',job=0;
  const tell=(s,level='')=>{message.textContent=s;message.dataset.state=level;};
  const isCards=()=>layout.value==='cards';
  const isGrid=()=>['items','grid'].includes(layout.value);
  function resetMatches(){
    job++;found=[];boxes=[];results.replaceChildren();
    submit.disabled=true;submit.textContent='确认选择';
    $('candidateCount').textContent='待识别';
    $('runModel').disabled=!data;
    $('emptyResults').hidden=false;
    $('filterChosen').hidden=true;
  }
  function release(){
    rev++;request=0;fromTarget='';pointer=null;data=null;rect=[];
    frame.width=preview.width=1;frame.height=preview.height=1;
    resetMatches();
    file.value='';empty.hidden=false;preview.hidden=true;field.classList.remove('loaded');
  }
  function show(which='cards'){
    release();
    layout.value=valid(which)?which:'cards';
    rows.value='1';cols.value='4';gap.value='0';
    selectLayout();
    $('grabWindow').hidden=!bridge;
    $('grabWindow').disabled=!target();
    $('grabWindow').title=target()?'仅取当前选择的游戏窗口':'先在主界面选择游戏窗口';
    if(!box.open)box.showModal();
    box.scrollTop=0;
  }
  function finish(){
    if(box.open)box.close();
    release();
  }
  box.onclose=()=>{if(!box.open)release();};
  $('escapeImage').onclick=finish;
  $('grabFile').onclick=()=>file.click();
  $('openFirst').onclick=()=>file.click();
  function loadModel(isItem){
    if(!model)model=V.load(Uint8Array.from(atob(window.RLWeights),c=>c.charCodeAt(0)));
    if(isItem&&!expert)expert=V.load(Uint8Array.from(atob(window.RLRelics),c=>c.charCodeAt(0)));
  }
  function windowPhoto(){
    if(!box.open||!bridge||!target())return;
    release();request=++serial;fromTarget=target();
    tell('正在读取指定窗口…');
    send('preview:'+request);
  }
  $('grabWindow').onclick=windowPhoto;
  function receive(ev){
    if(!box.open)return;
    if(ev.type==='state'){
      if(fromTarget&&target()!==fromTarget){release();tell('目标窗口已切换，预览已清除。');}
      $('grabWindow').disabled=!target();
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
    if(picture&&box.open)decode(picture,false);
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
    if(layout.value==='belt')return [Math.min(w*.6,231*s),648*s,Math.min(w*.38,246*s),58*s];
    if(layout.value==='loot')return [w*.509-87*s,h*.35-87*s,174*s,174*s];
    return full();
  }
  function selectLayout(){
    resetMatches();
    kind=layout.value==='grid'||layout.value==='cards'?'operator':'relic';
    $('gridInputs').hidden=!isGrid();
    $('keepFrame').hidden=!isGrid();
    $('areaHint').textContent=({
      cards:'在编队或招募界面截全图。自动找等级圆环，部分露出的卡片可能跳过。',
      grid:'框住等距头像，填行列。请避开干员名和技能栏。',
      items:'框住藏品矩阵。每格只放一枚图标，尽量去掉文字和边距。',
      belt:'按标准游戏画面定位底部四格。最右格常被遮住，请核对。',
      loot:'适合「若有所悟」中央奖励。其他位置可直接重画选框。'
    })[layout.value];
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
    if(!data||!rect.length)return [];
    if(isCards())return [rect];
    if(layout.value==='belt')return V.grid(rect,1,4,.06);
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
    if(!data||e.button!==0||pointer)return;
    pointer={id:e.pointerId,xy:point(e),original:rect};preview.setPointerCapture(e.pointerId);
  };
  preview.onpointermove=e=>{
    if(!pointer||pointer.id!==e.pointerId||!data)return;
    const [x,y]=point(e),[u,v]=pointer.xy;
    rect=[Math.min(u,x),Math.min(v,y),Math.abs(u-x),Math.abs(v-y)];
    if(rect[2]>1&&rect[3]>1)mark();
  };
  preview.onpointercancel=preview.onpointerup=e=>{
    if(!pointer||pointer.id!==e.pointerId)return;
    if(e.type==='pointercancel'||!C.validRect(data,rect))rect=pointer.original;
    pointer=null;mark();
  };
  async function run(){
    if(!data)return;
    resetMatches();
    const token=job;
    $('runModel').disabled=true;
    try{
      const auto=isCards(),readKind=kind;
      loadModel(kind==='relic');
      tell(auto?'正在定位干员卡片…':'正在核对图标…');
      await new Promise(resolve=>setTimeout(resolve,12));
      if(token!==job)return;
      const hits=auto?C.findCards(data,rect):cells().map(box=>({box}));
      if(!hits.length){
        tell('没有找到完整横卡。请截取游戏全窗，或切到「头像网格」手动框选。','error');
        paint();return;
      }
      boxes=hits.map(h=>h.box);paint();
      const seen=new Set();
      const recruiting=auto&&hits.filter(h=>h.recruit).length*2>=hits.length;
      for(let i=0;i<hits.length;i++){
        if(job!==token)return;
        const h=hits[i];
        const crop=auto?C.faceInput(data,h):{image:data,rect:h.box};
        const result=readKind==='relic'?V.identifyRelic(model,expert,crop.image,crop.rect):V.identify(model,crop.image,crop.rect,'operator');
        // Rank scores are evidence, not calibrated probabilities. Don't display
        // a guessed name as the default for a heavily occluded or blank cell.
        const weak=(result.items[0]?.score??0)<.15;
        const first=weak?'':result.items[0].name;
        const multi=kind==='relic'&&(families.get(first)||[]).length>1;
        const candidate=auto&&(h.recruit||recruiting);
        const inconsistent=auto&&first&&(!book.units[first]?.phases[h.phase]||h.level>book.units[first].phases[h.phase][0]);
        const chosen=result.accepted&&!multi&&!candidate&&!inconsistent&&!seen.has(first);
        if(chosen)seen.add(first);
        found.push({h,result,chosen,first,multi,candidate,inconsistent});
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
    const option=(x,text)=>`<option value="${esc(x)}">${esc(text)}</option>`;
    const row=(r,i)=>{
      const {h,result,first,multi,candidate,chosen,inconsistent}=r;
      const hints=[!first&&result.items.length?'匹配分过低，请重框或手填':null,candidate?'招募候选':null,multi?'强化版本需手选':null,inconsistent?'等级超限':null,
        !result.accepted&&(!result.items.length||first)?result.reason:null,
        kind==='operator'&&session.squad.includes(first)?'已在队伍':kind==='relic'&&session.relics.includes(first)?'已有':null];
      const options=[];
      for(const item of result.items){
        const list=kind==='operator'?[item.name]:families.get(item.name)||[];
        for(const n of list)options.push(option(n,n+' · '+Math.round(item.score*100)+' 分'));
      }
      const meta=h.phase!==undefined?`<small>精 ${h.phase}　${h.level?'Lv.'+h.level+(h.certain?'':' 待核对'):'等级待填'}${h.skill?'　S'+h.skill+' 候选':''}</small>`:'';
      return `<div class="recognitionRow" data-row="${i}"><label><input type="checkbox" data-check="${i}" ${chosen?'checked':''} ${!first?'disabled':''}><span>${String(i+1).padStart(2,'0')}</span></label>
        <canvas width="48" height="48" aria-hidden="true"></canvas><div>
        ${first?`<select data-select="${i}" aria-label="第 ${i+1} 格候选">${multi?option('','请确认本体 / 强化'):''}${options.join('')}</select>`:''}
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
    tell(recruiting?'检测到招募列表。候选默认不加入队伍。':kind==='operator'?'只合并你勾选的干员。下一步核对技能与练度。':'同系列只保留你选的版本。分数不代表正确概率。遮挡时请框选完整图标或手填。','ok');
    summary();
  }
  function chosen(){
    return [...results.querySelectorAll('input[data-check]:checked')].map(el=>{
      const i=+el.dataset.check;
      const manual=results.querySelector('[data-manual="'+i+'"]');
      return {hit:found[i],name:manual.hidden?results.querySelector('[data-select="'+i+'"]')?.value||'':manual.value.trim()};
    });
  }
  function summary(){
    const selected=chosen(),keys=selected.map(x=>family(x.name));
    const conflict=new Set(keys).size<keys.length;
    submit.disabled=!selected.length||selected.some(x=>!x.name)||conflict;
    submit.textContent=conflict?'有重复项，请取消一项':selected.some(x=>!x.name)?'请先确认强化版本':(kind==='operator'?'核对队伍':'加入收藏品')+' · '+selected.length;
  }
  function manualValue(input){
    const check=results.querySelector('[data-check="'+input.dataset.manual+'"]');
    const value=input.value.trim();
    const ok=kind==='operator'?ops.has(book,value):items.has(value);
    input.setAttribute('aria-invalid',String(!!value&&!ok));
    check.disabled=!ok;
    check.checked=ok;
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
    if(e.target.dataset.manual!==undefined)manualValue(e.target);
  };
  results.onchange=e=>{
    if(e.target.dataset.select!==undefined){
      results.querySelector('[data-check="'+e.target.dataset.select+'"]').checked=!!e.target.value;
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
    const list=chosen(),type=kind;
    finish();apply(type,list);
  };
  $('runModel').onclick=run;
  return {show,receive,finish};
};
