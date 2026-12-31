'use strict';
window.LensVoyageUI=function({$,esc,opts,link,dialog,closeModal,toast,stateOf,stageMap,show,activate,inventory,review}){
const V=window.RLVoyage, KEY='rl2:trips';
const pct=x=>x===null?'—':Number((100*x).toFixed(1))+'%';
const label=r=>r.mode==='practice'?'练习':'实战';
const btn=(k,t,c='',v='',disabled=false)=>`<button data-trip="${k}" data-value="${esc(v)}" class="${c}"${disabled?' disabled':''}>${t}</button>`;
const date=stamp=>new Date(stamp).toLocaleString('zh-CN',{hour12:false});
let active=null,rows=[],snapshot=null,error=false,choice='24',build=V.BUILD,limit=8;
function read(){
  try{
    snapshot=localStorage.getItem(KEY);
    if(snapshot){
      const data=JSON.parse(snapshot);
      active=data.active?V.validate(data.active,stageMap,false):null;
      rows=V.merge([],data,stageMap,active);
      if(active){choice=active.target;build=active.build;}
      else if(rows.length)choice=rows[0].target;
    }
  }catch{error=true;}
}
read();
const historic=window.LensHistoryUI({$,esc,opts,local:()=>rows,stageMap,review});
function commit(next,trips=rows){
  if(error){toast('整局档案不可读，未覆盖本地数据');return false;}
  try{
    if(localStorage.getItem(KEY)!==snapshot){
      toast('其他窗口已更新整局档案，请刷新后再操作');return false;
    }
    const checked=next?V.validate(next,stageMap,false):null;
    const merged=V.merge([],{rogueLensTrips:1,trips},stageMap,checked);
    const raw=JSON.stringify({rogueLensTrips:1,trips:merged,active:checked});
    if(new Blob([raw]).size>4000000||merged.length+(checked?1:0)>V.MAX)throw Error('limit');
    localStorage.setItem(KEY,raw);snapshot=raw;active=checked;rows=merged;
    return true;
  }catch(e){
    toast(e.message==='conflict'?'已有同一开局或时间重叠，未改动档案':e.message==='format'?'记录内容或时间顺序异常，未保存':'本地容量不足，请先导出整局档案');
    return false;
  }
}
const current=()=>active||V.begin('0'.repeat(32),1,choice,'practice');
function banner(){
  const host=$('tripHint');
  host.hidden=!active;
  if(!active)return;
  const state=stateOf(),guide=V.guide(active,state.relics);
  const info=guide.warnings[0]||guide.next?.title||'核对结局并结算';
  host.innerHTML=`<div class="between"><span class="tiny">N18　${V.TARGETS[active.target]} · ${label(active)}</span>${btn('go','整局进度 →','bare')}</div>
    <p class="${guide.warnings.length||state.d!==18?'danger':''}">${esc(state.d===18?info:'当前关卡不是 N18，暂停关联')}</p>`;
}
function attach(){
  if(!active)return '';
  if(stateOf().d!==18)return '<p class="tiny">本次难度与整局登记不符，仅记单关。</p>';
  return `<div class="tripAttach"><label><input type="checkbox" id="joinTrip" checked> 同时记到 N18 ${V.TARGETS[active.target]} · ${label(active)}</label>
    <label><input type="checkbox" id="tookPlan"> 这关参考了本工具的站位建议</label></div>`;
}
function record(rec){
  if(!active||!$('joinTrip')?.checked)return true;
  try{
    return commit(V.append(active,rec,$('tookPlan').checked));
  }catch{toast('关联失败，请核对难度、开局时间与记录数');return false;}
}
function currentState(){
  const state=stateOf();
  const mark=(k,t)=>`<label><input type="checkbox" id="trip-${k}" ${active[k]?'checked':''}>${t}</label>`;
  const caution=state.d===18?'':`<p class="danger">当前作战台是 N${state.d}。${btn('restore','切回 N18','bare')}</p>`;
  return `<section class="tripState">
    <div class="between"><h2>本局进度</h2><span class="tiny">${label(active)} · ${active.events.length} 战</span></div>
    ${caution}<div class="pair"><label for="trip-floor">所在层</label><select id="trip-floor">${opts([1,2,3,4,5,6],active.floor,x=>'第 '+x+' 层')}</select></div>
    ${choice!=='2'?`<label class="pair">进节点后构想<input id="trip-thought" type="number" min="0" max="999" placeholder="未知" value="${active.thought??''}"></label>`:''}
    <div class="tripChecks">${choice!=='4'?mark('crown','已互戴冠冕'):''}${choice!=='2'?mark('box','已选一个方盒'):''}</div>
    <h3>持有的路线藏品</h3>
    <div class="row">${V.ITEMS.map(n=>`<button class="tripItem ${state.relics.includes(n)?'yes':''}" data-trip="item" aria-pressed="${state.relics.includes(n)}" data-value="${n}">${n}</button>`).join('')}</div>
    <p class="tiny">勾选实际持有的物品，同步作战台。源石锭按当前面板另填。</p>
    ${btn('finish','登记结局或中止','wide primary')}
    <p class="tiny">开局于 ${date(active.started)} · v${active.build}</p></section>`;
}
function intro(){
  return `<section class="tripState"><h2>从开局开始记录</h2>
    <p>${({2:'打过双王，停在五层结算双王记。',4:'五层关底任选一条，最终完成遁入阇那。',24:'先过朝谒或魂灵朝谒，再完成授法并结算遁入阇那。'})[choice]}</p>
    <div class="tripOpen">${btn('start','登记 N18 实战','primary','live',error)}${btn('start','从中途练习','','practice',error)}</div>
    <p class="tiny">实战从登记时计入分母，失败和放弃都保留。练习只供核路线，独立保存。已有单关复盘不会自动转成整局。</p>
    ${btn('historic','只读查看历史整局','wide')}
    <p class="tiny">本机自报，无法验证漏记或真实游戏画面。请连续登记，不挑选通关局。</p></section>`;
}

function shortGuide(guide){
  const text=guide.warnings[0]||guide.next?.title||'核对结算页';
  return `<div class="tripMini ${guide.warnings.length?'danger':''}" role="status">${esc(text)}</div>`;
}

function leaves(){
  const bag=active?stateOf().relics:[];
  const pair=(r,k)=>{
    const d=V.tailChoice(r,k,true),one=V.tailChoice(r,k,false);
    const here=active&&r===bag.includes('滚动先祖')&&k===bag.includes('阿纳萨羯磨');
    const condition=r&&k?'两件都有':r?'只有滚动先祖':k?'只有阿纳萨羯磨':'两件都没有';
    return `<div class="tailPair${here?' here':''}"><b>${condition}${here?' · 当前':''}</b>
      <div><span>${d.stage}</span><strong>「${esc(d.title)}」</strong></div>
      <div><span>${one.stage}</span><strong>「${esc(one.title)}」</strong></div></div>`;
  };
  return `<details class="tailChoices"><summary>五层「尾页」该点哪一句？</summary>
    <p class="tiny">先看有无滚动先祖和阿纳萨羯磨。每组上行是双王路线，需要巴别塔誓言。二转四还要在进五层关底前拿到阿纳萨羯磨。</p>
    ${pair(false,false)}${pair(true,false)}${pair(false,true)}${pair(true,true)}</details>`;
}

function showGuide(guide){
  const next=guide.next;
  const steps=guide.steps.map((s,i)=>`<li class="${s.done?'cleared':s===next?'pending':''}">
    <span class="tripDot">${s.done?'✓':i+1}</span>
    <div><small>${esc(s.tag)}</small><div class="between"><h3>${esc(s.title)}</h3>
    ${s.stage?btn('stage','看关卡 →','bare',s.stage):''}</div><p>${esc(s.text)}</p></div></li>`).join('');
  return `<section class="tripSteps"><div class="between"><h2>${active?'下一步':'路线预览'}</h2>${link('https://prts.wiki/w/萨卡兹的无终奇语','PRTS 依据','tiny')}</div>
    <p class="tripNext">${esc(next?.title||'核对游戏结算页，登记最终结局')}</p>
    ${guide.warnings.map(t=>`<p class="tripWarn">${esc(t)}</p>`).join('')}
    <ol>${steps}</ol>${leaves()}
    ${choice!=='2'?`<div class="row"><span class="tiny">六层选关</span>${btn('stage','“外道”','','“外道”')}${btn('stage','洞天福地','','洞天福地')}${btn('pair','比较两关','selected')}</div>`:''}
    <p class="tiny">遗愿解读和收集莲瓣可交错。楼层标注是整层生成条件，未保证从当前位置可达。预览关卡沿用当前队伍与藏品。</p></section>`;
}
function events(r){
  if(!r.events.length)return '<p class="tiny">还没有关联战斗，在作战台点「通过」或「失利」后保存。</p>';
  return `<ol class="tripEvents">${r.events.map(e=>`<li><time>${new Date(e.at).toLocaleTimeString('zh-CN',{hour12:false})}</time><span>${esc(e.name)}${e.hard?' · 紧急':''}<small>${e.crew} 人${e.reason?' · '+e.reason:''}${e.planned?' · 参考站位':''}${e.items.length?' · '+e.items.join(' / '):''}</small></span><b class="${e.win?'tone0':'danger'}">${e.win?'通过':'失利'}</b></li>`).join('')}</ol>`;
}

function dashboard(){
  const versions=[...new Set([V.BUILD,...rows.map(x=>x.build),...(active?[active.build]:[])])];
  const picker=versions.length===1?`<small>v${build}</small>`:`<select aria-label="统计版本" id="trip-build">${opts(versions,build,x=>'v'+x)}</select>`;
  const entries=Object.keys(V.TARGETS).map(target=>{
    const s=V.stats(rows,target,build,active);
    const hint=!s.all?'暂无登记的实战':`${s.losses} 败 · ${s.quits} 放弃 · ${s.other} 未达目标 · ${s.unknown} 待核 · ${s.open} 进行中`;
    const width=s.rate===null?0:100*s.rate;
    return `<div class="tripStat" data-target="${target}"><div class="between"><h3>${V.TARGETS[target]}<small>${s.wins} / ${s.all}</small></h3>
      <strong>${s.all>0&&s.all<10?'<small>小样本</small> ':''}${pct(s.rate)}</strong></div>
      <div class="tripScale"><i style="width:${width}%"></i></div>
      <p class="tiny">${hint}</p>
      ${!s.all?'':`<p class="tiny">Wilson 95% 区间 ${s.ci.map(pct).join(' – ')}<br>至少一关参考站位 ${s.planned} 局${s.unknown+s.open?'<br>若待核与进行中全中，至多 '+pct(s.upper):''}</p>`}</div>`;
  }).join('');
  return `<section class="tripNumbers"><div class="between"><h2>N18 目标达成率</h2>${picker}</div>
    ${entries}<details><summary>怎么算的？</summary><p class="tiny">分母是登记时这一版本、同一预定目标的全部实战开局。缺记录和进行中暂按未达成处理。分子要求选择实际结局并按顺序记下相应五层或五、六层关底通过。每局只属于一个目标。竖线为 50% 参照。小样本波动大，自报和选样偏差无法用区间消除。</p>
    <p class="tiny">只有保存单关时主动勾选「参考站位」才统计采用情况。参考与否不是随机分组，无法据此推断因果。离线推演不计入。</p></details></section>`;
}
function archive(){
  const list=rows.slice(0,limit).map(r=>{
    const a=V.assess(r);
    const status=a.unknown?'待核':a.hit?'达成':'未达成';
    return `<details><summary>${date(r.started)}　${V.TARGETS[r.target]} · ${label(r)}　${V.RESULTS[r.result]}　<span class="${a.hit?'tone0':'muted'}">${status}</span></summary>
      <p class="tiny">v${r.build} · ${Math.floor((r.end-r.started)/60000)} 分钟 · ${r.events.length} 战</p>${events(r)}</details>`;
  }).join('');
  return `<section class="tripArchive"><div class="between"><h2>整局档案 · ${rows.length}</h2><div class="row">${btn('historic','历史对照')}${btn('import','导入','', '',error)}${btn('export','导出 JSON','','',!rows.length&&!active)}</div></div>
    <p class="tiny">单关复盘独立存储。导出包括进行中的登记、时间、关卡、失败分类、路线藏品和队伍人数，省略截图、姓名与笔记。导入后核对作战台配置。只在本机保存。</p>
    ${list}${limit<rows.length?btn('more','更多记录','bare'):''}
    ${rows.length&&!active?btn('erase','清空整局档案','bare'):''}</section>`;
}
function render(){
  const guide=V.guide(current(),active?stateOf().relics:[]);
  const targets=Object.keys(V.TARGETS).map(t=>btn('choice',V.TARGETS[t],choice===t?'selected':'',t,!!active&&t!==choice)).join('');
  const track=active?`<section class="tripHistory"><div class="between"><h2>本局战斗</h2>${active.events.length?btn('undo','撤回最近关联','bare'):''}</div>${events(active)}</section>`:'';
  $('voyage').innerHTML=`<div class="tripTitle"><div><small>萨卡兹的无终奇语　/　N18</small><h1>结局路线</h1></div>
      <div class="row" aria-label="本局目标">${targets}</div></div>
    ${error?'<p class="tripWarn">无法读取整局档案。请检查本机存储权限，原始数据未修改。</p>':''}
    ${active?shortGuide(guide):''}
    <div class="tripGrid">
      ${showGuide(guide)}
      <aside class="tripSide">${active?currentState():intro()}
      ${dashboard()}</aside>
      ${track}
    </div>${archive()}`;
  banner();
}
function start(mode){
  const live=mode==='live';
  dialog(`登记 ${V.TARGETS[choice]} · N18 ${live?'实战':'练习'}`,
    `<p>${live?'在第一场战斗前登记。保存后锁定目标，这一局会进入达成率分母。':'中途记录、演练、试用可选练习，排除在实战统计外。'}</p>
     <p>作战台会切到 N18。${live?'默认清空上一局的阵容、藏品和临时设置，保留所有战绩和重构部署位。':'默认保留当前作战台配置。'}</p>
     <label class="pair">沿用当前配置<input type="checkbox" id="trip-keep" ${live?'':'checked'}></label>
     ${btn('begin',live?'确认开局':'开始练习','primary wide',mode)}`);
}
function finish(){
  const r=V.receipt(active),warnings=[];
  if(!r.two)warnings.push('双王记需记录朝谒或魂灵朝谒通过，且未转六层。');
  if(!r.four)warnings.push('遁入阇那需依次记录五层关底与授法通过。');
  if(r.invalid)warnings.push('关底顺序或数量异常，请检查关联记录。');
  dialog('登记实际结局',`<p>N18 ${V.TARGETS[choice]} · ${label(active)} · ${active.events.length} 战</p>
    <label class="pair">结算结果<select id="trip-result"><option value="">请选择</option>${opts(Object.keys(V.RESULTS),'',k=>V.RESULTS[k])}</select></label>
    ${warnings.map(t=>`<p class="tiny">${t}</p>`).join('')}
    <p class="tiny">按实际结算选择。缺关底记录将标记为待核，保留分母。出错可关闭此窗回到作战台检查。结算后锁定。</p>
    <p id="trip-check" role="status"></p>${btn('end','完成结算','primary wide','',true)}`);
}
function exportLog(){
  const raw=JSON.stringify({rogueLensTrips:1,trips:rows,active});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
  a.download='RogueLens-N18-'+new Date().toISOString().slice(0,10)+'.json';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
$('trip-file').onchange=async ev=>{
  const file=ev.target.files[0];ev.target.value='';if(!file)return;
  try{
    if(file.size>4000000)throw Error('limit');
    const content=JSON.parse(await file.text());
    const restored=V.restore(rows,content,stageMap,active),count=restored.trips.length-rows.length;
    const isNew=restored.active&&!active;
    if(commit(restored.active,restored.trips)){
      if(active){choice=active.target;build=active.build;}
      else if(count)build=rows[0].build;
      render();toast('新增 '+count+' 局，'+(isNew?'已恢复登记，请核对配置':'重复项已跳过'));
    }
  }catch(e){
    toast(e.message==='conflict'?'开局冲突或时间重叠，未导入':'整局备份格式不符或超出 4 MB / 2000 局');
  }
};

document.addEventListener('click',ev=>{
  const t=ev.target.closest('button[data-trip]');if(!t)return;
  const k=t.dataset.trip,v=t.dataset.value;
  if(k==='go'){show('voyage');return;}
  if(k==='historic'){historic.open();return;}
  if(k==='choice'&&!active){choice=v;render();return;}
  if(k==='stage'){activate({stage:v});return;}
  if(k==='pair'){activate({pair:true});return;}
  if(k==='start'&&!active){start(v);return;}
  if(k==='begin'&&!active){
    const id=[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');
    if(commit(V.begin(id,Date.now(),choice,v))){
      activate({reset:!$('trip-keep').checked});build=V.BUILD;closeModal();render();toast('已登记，可以回作战台记录每关结果');
    }
    return;
  }
  if(k==='import'){$('trip-file').click();return;}
  if(k==='export'){exportLog();return;}
  if(k==='more'){limit+=15;render();return;}
  if(k==='erase'&&!active){
    dialog('清空本机的整局档案？',`<p>将清除所有 ${rows.length} 局整局记录，保留单关复盘。请先导出备份。</p>${btn('eraseAll','清空全部整局记录','wide no')}`);return;
  }
  if(k==='eraseAll'&&!active){
    if(commit(null,[])){build=V.BUILD;closeModal();render();}
    return;
  }
  if(!active)return;
  if(k==='item'&&V.ITEMS.includes(v)){inventory(v);render();return;}
  if(k==='restore'){activate({reset:false});render();return;}
  if(k==='undo'){
    dialog('撤回最近一次关联？',`<p>从整局时间线移除最近一次关联，保留关卡复盘和整局登记。只用于更正误记。</p>${btn('confirmUndo','撤回关联','wide primary')}`);return;
  }
  if(k==='confirmUndo'){
    if(commit({...active,events:active.events.slice(0,-1)})){closeModal();render();}return;
  }
  if(k==='finish'){finish();return;}
  if(k==='end'){
    const result=$('trip-result').value;
    if(!Object.hasOwn(V.RESULTS,result))return;
    const closed={...active,result,end:Date.now()};
    if(commit(null,[closed,...rows])){
      build=closed.build;closeModal();render();toast('已记录 '+V.RESULTS[result]);
    }
  }
});
document.addEventListener('change',ev=>{
  const el=ev.target;
  if(el.id==='trip-build'){build=el.value;render();return;}
  if(!active)return;
  if(el.id==='trip-result'){
    const result=el.value,check=V.assess({...active,result});
    $('trip-check').textContent=!result?'':check.unknown?'待核 · 不计达成':check.hit?'符合本局目标':'未达本局目标';
    $('modalBody').querySelector('[data-trip=end]').disabled=!result;return;
  }
  if(!['trip-floor','trip-thought','trip-crown','trip-box'].includes(el.id))return;
  const field=el.id.slice(5);
  const value=el.type==='checkbox'?el.checked:el.value===''?null:Math.min(999,Math.max(0,Math.trunc(+el.value)));
  if(commit({...active,[field]:value})){
    if(field==='thought')el.value=active.thought??'';
    const guide=V.guide(active,stateOf().relics);
    $('voyage').querySelector('.tripSteps').outerHTML=showGuide(guide);
    $('voyage').querySelector('.tripMini').outerHTML=shortGuide(guide);
    banner();
  }else render();
});
return {render,banner,attach,record,review:historic.open,duelFloor:()=>active?.floor>=3&&active.floor<=5?active.floor:0,preview:target=>{if(!active&&Object.hasOwn(V.TARGETS,target))choice=target;},ongoing:()=>!!active};
};
