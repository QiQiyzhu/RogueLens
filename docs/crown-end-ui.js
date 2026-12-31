'use strict';
window.LensCrownEndUI=function({$,esc,box,num,sec,fmt,place,clamp}){
  const X=window.LensCrownEnd,T=window.LensTransit,S=window.LensSchedule;
  const offset=n=>n==null?'未定':'+'+fmt(n)+'s';
  const tile=p=>S.coord(T.center(p)),frame=t=>Math.ceil(t*30-1e-7);
  const tag=r=>'#'+(r.id+1)+' '+r.enemy.name;
  const action=(k,v,label,on=false)=>`<button type="button" data-end="${k}" data-ev="${esc(v)}" aria-pressed="${on}">${label}</button>`;
  const jump=(t,label)=>action('at',frame(t),label||offset(t));
  const select=(k,list,id,describe)=>`<select id="e_${k}" data-scope="${k}">${list.map((a,i)=>`<option value="${esc(a.id)}" ${String(a.id)===String(id)?'selected':''}>${esc(describe(a,i))}</option>`).join('')}</select>`;
  const check=(key,label)=>`<label class="eCheck"><input data-scope="${key}" type="checkbox" ${opt[key]?'checked':''}>${label}</label>`;
  const field=(key,min,max,step)=>`<input id="e_${key}" type="number" min="${min}" max="${max}" step="${step}" value="${opt[key]}" data-scope="${key}">`;
  const range=vs=>vs?[...new Set(vs.map(fmt))].join(' – '):'—';
  let ctx,row,opt,x,t,who,forms,form,fit,slot,page,stats;
  function fresh(){
    opt={key:'end',order:'script',collect:true,ready:8,rate:8000,manual:false,form:'marks',reveal:false};
    page='defend';slot=0;t=0;
  }
  function read(next,record,rebuild){
    if(!opt||ctx!==next||row!==record||rebuild){
      ctx=next;row=record;
      fresh();
      forms=X.profiles(ctx);
      refresh(true);
    }
    left();
    return sidebar();
  }
  function refresh(first){
    const id=who?.id;
    x=X.scene(ctx,row,opt);
    opt.key=x.batch.key;
    who=(!first&&x.rows[id])||x.vessel||x.arrivals[0]||x.rows[0];
    stats=null;
    if(first)t=frame(x.covered?x.at:Math.min(who.out-.1,who.enter+12));
    t=clamp(t,0,Math.max(1,frame(x.until)-1));
    compute();
  }
  function compute(){
    slot=0;
    form=forms.find(q=>q.id===opt.form)||forms[0];
    fit=X.placements(x,row,who,form,opt);
  }
  function left(){
    const optGroups=x.batches.map(b=>({id:b.key,name:b.name,when:b.when,count:b.list.length}));
    const absolute=x.batch.when;
    const subtitle=absolute==null?'仅看触发后，整关时间未定':
      '预计开场 '+sec(absolute)+' 触发';
    const controls=[[0,'触发'],[who.enter,'出场']];
    if(x.vessel){
      controls.push([x.vessel.waits[0].start,'圣杯停'],[x.at,'保护峰值'],[x.vessel.waits[0].end,'再移动']);
    }else controls.push([x.crowd,'最多在场']);
    const focus=fit.items[slot];
    if(focus)controls.push([focus.at,'可打']);
    const times=controls.sort((a,b)=>a[0]-b[0]).filter((v,i,a)=>!i||frame(v[0])!==frame(a[i-1][0]));
    const marks=new Set(x.rows.map(r=>r.spawn));
    $('eVisual').innerHTML=`<div class="eHead">
      <label>查看波次 ${select('key',optGroups,x.batch.key,b=>b.name+' · '+b.count+' 人')}</label>
      <span>${subtitle}</span></div>
      <div class="cMapBox"><div id="eMap"></div></div>
      <div class="cReading" id="eReading"></div><div id="eOffset" class="cOffset"></div>
      <div class="cTime"><input id="eSeek" type="range" min="0" max="${frame(x.until)-1}" value="${t}" step="1" aria-label="波次触发后的时间">
        <div id="eMarks">${[...marks].map(at=>`<i style="left:${at/x.until*100}%" title="${sec(at)} 出场"></i>`).join('')}</div></div>
      <div class="cJump">${times.map(([s,l])=>jump(s,l+' '+fmt(s)+'s')).join('')}</div>`;
    $('eSeek').oninput=e=>{t=+e.target.value;paint();};
    paint();
  }
  function paint(){
    const now=t/30,shot=X.snapshot(x,now),m=fit.items[slot],pos=X.where(who,now);
    $('eSeek').value=t;
    $('eSeek').setAttribute('aria-valuetext',sec(now));
    const active=x.vessel&&X.where(x.vessel,now);
    const when=pos&&who.marked?X.blast(x,who,now,m):null;
    const line=pos?'当前在 '+tile(pos):now<who.enter?'尚未出场':who.pick&&x.picked?'已被拾取':'已离场';
    $('eReading').innerHTML=`<b>${sec(now)}</b><span>在场 ${shot.visible.length}</span>
      <span>${x.vessel?'受保护 '+shot.sheltered.length:'带标记 '+shot.visible.filter(a=>a.r.marked).length}</span>
      <span>${shot.first?'下次抵达 '+offset(shot.first.eta):'无后续抵达'}</span>`;
    $('eOffset').textContent=(shot.absolute==null?'波次独立计时':'开场 '+sec(shot.absolute))+'　·　'+tag(who)+' '+line+
      (pos&&X.protectedAt(who,now)?' · 圣杯分摊':'');
    const visible=m&&pos&&m.area.has(T.tileKey(pos))&&m.inside.some(w=>w.start<=now+1e-7&&w.end>now+1e-7);
    const cap=`<b>${m?place(m)+'　'+(visible?'射程内':'候选范围'):'查看轨迹'}</b><span>${when?
      '此刻击倒，'+offset(when.at)+' 溅射'+(when.exposed?' · 会命中候选位':''):x.vessel?'紫圈为圣杯保护区':'红角为恐卡兹标记'}</span>`;
    $('eMap').innerHTML=draw(shot,m,active,when)+`<div class="cCaption">${cap}</div>`;
    if($('eNow'))$('eNow').textContent=line;
    if($('eBlast'))$('eBlast').textContent=when?'若在 '+tile(when.pos)+' 击倒，约 '+offset(when.spawn)+' 召唤恐卡兹，'+offset(when.at)+' 对九格造成法伤并留下 30 秒年代印痕。'+(when.exposed?'候选位会被波及。':''):'在目标行进时拖动时间，查看假设此刻击倒的范围。';
  }


  function draw(shot,m,cup,blast){
    const grid=ctx.board.grid,w=grid[0].length,h=grid.length;
    const at=(p,content)=>`<g transform="translate(${p[0]} ${p[1]})">${content}</g>`;
    const msg=(str,cls='')=>`<text class="${cls}" y=".01">${str}</text>`;
    let ground='',lines='',markers='';
    for(let i=0;i<w;i++)ground+=at([i,-.88],msg(i+1,'axis'));
    for(let j=0;j<h;j++){
      if(!/^#+$/.test(grid[j])||x.rows.some(a=>a.start[1]===j))ground+=at([-.96,j],msg(String.fromCharCode(65+j),'axis'));
      for(let i=0;i<w;i++){
        const p=[i,j],k=T.tileKey(p),v=grid[j][i];
        if(v==='#'){
          if(x.rows.some(q=>q.start[0]===i&&q.start[1]===j))
            ground+=at(p,'<circle r=".28" class="eAir"/>'+msg('空','air'));
          continue;
        }
        const c=v==='S'?'enter':v==='G'?'exit':v==='^'?'high':v==='_'?'off':'road';
        const held=m?.area.has(k)?' reach':'',red=blast&&X.adjacent(p,blast.pos)?' flash':'';
        const label=v==='S'?'入':v==='G'?'终':v==='^'?'·':k===T.tileKey(ctx.map.sage)?'圣':'';
        ground+=at(p,`<rect class="${c}${held}${red}" x="-.46" y="-.46" width=".92" height=".92" rx=".12"/>${msg(label,'minor')}`);
      }
    }
    for(const q of who.track)if(q.dx||q.dy){
      lines+=`<line x1="${q.a[0]}" y1="${q.a[1]}" x2="${q.b[0]}" y2="${q.b[1]}" class="ePath"/>`;
    }
    if(cup)lines+=at(cup,`<circle class="eHalo" r="${X.D.radius}"><title>圣杯保护范围 ${X.D.radius} 格</title></circle>`);
    if(m){
      markers+=at(m.pos,`<g class="eTower"><title>${place(m)} · ${esc(form.name)}</title>
        <rect x="-.39" y="-.39" width=".78" height=".78" rx=".18"/>
        <path transform="rotate(${90*m.dir})" d="M.29 0 L-.18 -.24 L-.07 0 L-.18 .24 Z" fill="#15392e"/></g>`);
    }
    // Keep the selected target at its continuous position. Other units
    // sharing a cell are clustered; their exact paths remain selectable.
    const groups=new Map();
    for(const q of shot.visible){
      const k=T.tileKey(q.pos);
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(q);
    }
    const selected=[];
    for(const [key,arr] of groups){
      const has=arr.some(q=>q.r===who);
      const a=has?arr.find(q=>q.r===who):arr.find(q=>q.r===x.vessel)||arr[0];
      const {pos,r}=a;
      const fill=r.kind==='vessel'?'cup':a.shield?'safe':r.kind==='wisp'?'wisp':r.kind==='seat'?'seat':'unit';
      const cn=r.kind==='vessel'?'杯':r.kind==='laser'?'棱':r.kind==='caster'?'骸':r.kind==='maw'?'吞':
        r.kind==='wisp'?'涡':r.kind==='seat'?'座':r.kind==='assassin'?'死':r.kind==='cart'?'车':'·';
      const lab=arr.length>1&&!has?arr.length:cn;
      const radius=has ? .31 : arr.length>1 ? .29 : .235;
      const pin=`<g data-end="id" data-ev="${r.id}" class="eDot ${fill} ${has?'picked':''}">
        <title>${esc(arr.map(v=>tag(v.r)).join(' · '))}</title>
        ${has?'<circle class="eRing" r=".415"/>':''}<circle r="${radius}"/>${msg(lab)}
        ${arr.some(q=>q.r.marked)?'<path d="M.05 -.32 L.35 -.32 .35 -.04 Z" fill="#ff7559"/>':''}
        ${has&&arr.length>1?'<text x=".36" y="-.37" class="eN">×'+arr.length+'</text>':''}</g>`;
      if(has)selected.push(at(pos,pin));
      else markers+=at(arr.length>1?T.cell(key):pos,pin);
    }
    return `<svg viewBox="-1.5 -1.32 ${w+1.14} ${h+.86}" role="img" aria-label="${esc(tag(who))} 的路线，${sec(shot.time)}在场 ${shot.visible.length} 人">
      ${ground}${lines}${markers}${selected.join('')}</svg>`;
  }
  const rowBtn=(v,i)=>action('place',i,`<span>${place(v)}</span><span>${fmt(v.active)} 秒</span><span>${num(v.need)}/秒</span>`,i===slot);

  function deadline(){
    if(!form.u||!fit.valid)return '';
    const c=fit.clock;
    if(!c||!Object.hasOwn(c,'locked'))return '';
    const notes=[];
    if(c.locked)notes.push('原位 '+place(fit.locked));
    else{
      if(c.bank)notes.push('收尾余 '+Math.floor(c.bank.dp+1e-7)+' 费');
      notes.push((c.prior?'再部署 ':'部署 ')+c.price+' 费');
      if(c.cool>0)notes.push('冷却 '+sec(c.cool));
    }
    if(c.ongoing>0)notes.push('当前技能还剩 '+sec(c.ongoing));
    if(Number.isFinite(c.ready))notes.push((c.ongoing?'下一轮最早 ':'最早可用 ')+offset(c.ready));
    const known=!!form.duration&&!c.locked;
    return `<div class="eLedger">${notes.join('　·　')}</div>`+
      (known?check('manual','用我填的开技时刻，仍检查费用和冷却'):'')+
      (known&&!c.manual&&form.u.name==='阿米娅'?
        '<p class="eAdvice">仅算自然回技。实际普攻击回会提前就绪，可按实测开技时间调整。</p>':'');
  }
  function defend(){
    const m=fit.items[slot];
    const header=`<div class="eMatch"><label>预备位或干员 ${select('form',forms,form.id,a=>a.name)}</label>
      <label>最早出手（秒）${field('ready',0,500,.1)}</label></div>
      ${who.kind==='assassin'?check('reveal','已确认可以全程反隐'):''}${deadline()}`;
    if(!m)return header+`<p class="cNote amber">${esc(fit.reason)}</p>`;
    const value=X.requirement(m,who,opt.rate);
    const result=value.time==null?'还差 '+num(value.left):offset(value.time)+' 打空';
    const mode=m.ongoing?'接续在场技能':form.duration?'单次技能 '+sec(form.duration):'常规射程';
    const note=fit.locked?'使用预计存活的站位，需确认技能状态。':fit.valid?'已排除预计存活者的占位。':'按独立空场比较。';
    const accounting=who.kind==='touch'?'仁慈之触的 90% 物法减伤应先行扣除。':who.kind==='assassin'?'请先扣除闪避造成的损失。':'';
    return header+`
      <div class="eCompare"><div><span>${fit.locked?'留场位':'候选位'}</span><b>${place(m)}</b></div>
        <div><span>可攻击</span><b>${fmt(m.active)} 秒</b></div>
        <div><span>单人需秒伤</span><b>${num(m.need)}</b></div></div>
      <div class="eCalc"><label>假设有效秒伤 ${field('rate',0,1000000,1)}</label>
        <strong>${result}</strong></div>
      <p class="cHint">${mode}，从 ${offset(m.at)} 起。${note}${accounting}
        按满血集中打这一个目标。请输入结算防抗后的秒伤，圣杯分摊由本页另算。</p>
      ${value.redirected>0?`<p class="cNote">预计转给圣杯 ${num(value.redirected)} 伤害。此处假设它一直在场，若先击破，目标实际承伤会更高。</p>`:''}
      <div class="ePick"><div><span>朝向</span><span>窗口合计</span><span>需求</span></div>
        ${fit.items.slice(0,4).map(rowBtn).join('')}</div>
      <h3>射程内时段</h3>
      <div class="cFacts">${m.inside.map(a=>`<div>${jump(a.start)}<span>至 ${offset(a.end)}</span><b>${a.taken===1?'直打':'承伤 5%'}</b></div>`).join('')}</div>
      <p class="cHint">仅比较范围。未计抢目标、停火、敌人位移或减速。预备位只按手填时刻。成功收尾后按已模拟的退场记录检查该干员的一次再部署，不知道转场前的部署次数。其他波次独立计算。</p>`;
  }


  function facts(){
    const got=x.taken.filter(w=>w.a===who.id||w.b===who.id);
    const pickup=got.map(q=>{
      const other=x.rows[q.a===who.id?q.b:q.a];
      return `<div>${jump(q.t)}<span>${tile(q.at)}</span>${action('id',other.id,esc(tag(other)))}</div>`;
    });
    const bounds=stats?.peaks;
    const vessel=x.vessel;
    const picked=x.picked?'按拾取后离场':'按不拾取';
    return `<div class="cFacts">
      <div><span>生命</span><b>${num(who.enemy.health)}</b><span>防 ${num(who.enemy.armor)} · 抗 ${who.enemy.resistance}</span></div>
      <div><span>${tile(who.start)} 出场</span>${jump(who.spawn)}<span>时段 ${range([who.event.lo/30,who.event.hi/30])} 秒</span></div>
      <div><span>${who.pick&&x.picked?'预计被拾取':tile(who.end)+' 抵达'}</span>${jump(who.out)}</div></div>
      ${vessel?`<h3>圣杯保护</h3>
      <p class="cHint">${picked}。${x.rows.filter(r=>r.zones.length).length} 人经过保护区。${jump(x.at,'峰值 '+x.covered+' 人')}。紫色为受保护目标，虚线圈半径 ${X.D.radius} 格。</p>
      <div class="cFacts">${who===vessel?vessel.waits.filter(w=>!w.hidden).map(w=>`<div><span>停留</span>${jump(w.start)}<b>至 ${offset(w.end)}</b></div>`).join(''):
        who.zones.map(w=>`<div>${jump(w.start)}<b>至 ${offset(w.end)}</b><span>分摊中</span></div>`).join('')||'<div>该目标在选定路线中未进入保护圈。</div>'}</div>`:''}
      ${pickup.length&&x.picked?`<h3>涡流拾取</h3><div class="cFacts">${pickup.join('')}</div>`:''}
      <h3>出场顺序</h3>
      <p class="cHint">同一时刻多名敌人会按队列逐帧出场。下方可把同批敌人的先后顺序调换，检查建议对顺序的依赖。</p>
      <div class="eOrder">${action('order','script','表中顺序',opt.order==='script')}${action('order','reverse','同批反序',opt.order==='reverse')}
        ${action('sample',0,'复算 96 次')}</div>
      ${stats?`<div class="cNote" id="eStats">96 组同批换序。最早抵达 ${range(stats.first)} 秒。${vessel?'受保护峰值 '+range(bounds)+' 人，出现于 '+range(stats.time)+' 秒。':''}${x.picked&&x.possible.length?'拾取 '+range(stats.got)+' 个。':''}这是出场误差检查。</div>`:''}
      <p class="cHint">单独看本波。直线按公开路径点连接，转向、阻挡、击杀、被控都会改变到达时刻。涡流只取首次三层，未推断技能释放后再次拾取。数字标记表示同格数量。</p>`;
  }
  function table(){
    const rows=x.rows.slice().sort((a,b)=>a.spawn-b.spawn||a.id-b.id);
    return `<p class="cHint">均从本波触发起算。最右为走到终点或被拾取的时刻。点一行定位到出场位置。</p>
      <div class="eRoster"><div><span>入场</span><span>敌人 / 入口</span><span>离场</span></div>
      ${rows.map(r=>action('id',r.id,`<span>${offset(r.spawn)}</span>
        <span>${esc(tag(r))} · ${tile(r.start)}${r.marked?'<i>恐</i>':''}</span>
        <span>${r.pick&&x.picked?'拾 ':''}${fmt(r.out)}s</span>`,who===r)).join('')}</div>`;
  }
  function sidebar(){
    return `<label class="eSelect">追踪目标 ${select('target',x.rows,who.id,r=>tag(r)+' · '+tile(r.start)+' '+offset(r.spawn))}</label>
      <div class="eLine"><span>生命 ${num(who.enemy.health)}</span><span>入口 ${tile(who.start)}</span>${jump(who.enter,'出场 '+offset(who.enter))}</div>
      <p class="eAdvice">${esc(X.info(x,who))}</p>
      ${who.marked?'<div class="eBlast" id="eBlast"></div>':''}
      ${x.possible.length?check('collect','涡流接近至 0.25 格时按前三层拾取'):''}
      <div class="eTabs">${[['defend','布防'],['facts','机制'],['table','出场表']].map(([id,name])=>action('page',id,name,id===page)).join('')}</div>
      ${page==='table'?table():page==='facts'?facts():defend()}`;
  }
  function render(top=false,focusMap=false){
    const root=$('cPage'),pos=root.scrollTop;
    root.innerHTML=sidebar();
    root.scrollTop=top?0:pos;
    left();
    if(focusMap&&window.innerWidth<=860)$('eVisual').parentElement.scrollTop=0;
  }
  function act(e){
    const el=e.target.closest('[data-end]');
    if(!el)return false;
    const {end:k,ev:v}=el.dataset;
    if(k==='at'){
      t=clamp(+v,0,frame(x.until)-1);paint();
      if(window.innerWidth<=860)$('eVisual').parentElement.scrollTop=0;
      return true;
    }
    if(k==='id'){
      who=x.rows[+v]||who;compute();
      const fromMap=el.closest('#eMap');
      if(!fromMap)t=frame(who.enter);
      page='facts';
      render(true,!fromMap);
      return true;
    }
    if(k==='page'){page=v;render(true);return true;}
    if(k==='order'){opt.order=v;refresh(false);}
    if(k==='place'){slot=+v;t=frame(fit.items[slot].at);}
    if(k==='sample')stats=X.samples(x,96);
    render(false,k==='place');
    if(k==='sample')$('eStats').scrollIntoView({block:'nearest'});
    return true;
  }
  function edit(e){
    const el=e.target,k=el.dataset.scope;
    if(!k)return;
    if(k==='target'){
      who=x.rows[+el.value];compute();t=frame(who.enter);
    }else if(Object.hasOwn(opt,k)){
      if(k==='form'||k==='key')opt.manual=false;
      opt[k]=el.type==='checkbox'?el.checked:el.type==='number'?
        clamp(+el.value,+el.min,+el.max):el.value;
      if(k==='key'||k==='collect')refresh(k==='key');
      else if(k!=='rate')compute();
    }
    render(k==='key');
  }
  function drop(){ctx=row=opt=x=who=forms=form=fit=stats=null;}
  return {read,edit,act,paint,drop};
};
