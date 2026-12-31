'use strict';
window.LensCrownUI=function({$,esc,opts,read,example,make,roster}){
  const Q=window.LensCrown,J=window.LensCrownFire,T=window.LensTransit;
  const S=window.LensSchedule,P=window.LensPlanner,box=$('crownBoard');
  const num=n=>Math.round(n).toLocaleString('zh-CN');
  const sec=n=>n==null?'—':Number(n.toFixed(2))+' 秒';
  const ft=n=>n==null?'—':sec(n/Q.FPS);
  const pct=n=>Number((n*100).toFixed(1))+'%';
  const fmt=n=>Number(n.toFixed(2));
  const place=m=>S.coord(m.pos)+(m.dir!=null?P.ARROW[m.dir]:'');
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,Number.isFinite(n)?n:a));
  const btn=(k,v,title,on=false)=>`<button type="button" data-cmd="${k}" data-value="${esc(v)}" aria-pressed="${on}">${title}</button>`;
  const input=(key,label,lo,hi,step=1)=>`<label>${label}<input type="number" data-param="${key}" min="${lo}" max="${hi}" step="${step}" value="${settings[key]}"></label>`;
  const check=(key,label)=>`<label class="cCheck"><input type="checkbox" data-param="${key}" ${settings[key]?'checked':''}> ${label}</label>`;
  const field=(key,caption,values,label=x=>x)=>`<label>${caption}<select data-param="${key}">${opts(values,settings[key],label)}</select></label>`;
  const maps=['朝谒','魂灵朝谒'];
  let source,demo,name,settings,ctx,plan,side,view,job=0,worker=null,timer,tab,frame,watch=0;
  let pick=null;
  const selected=()=>plan[side].variants?.[pick]?.row||plan[side];
  function reset(data){
    return {dp:40,reserve:1,tactics:true,protect:demo==='relay'?6:2,allowExit:true,charged:false,hit:1,angel:true,until:160,previous:0,sp:0,clear:0,
      recover:0,count:12,carriers:true,karma:demo==='relay'||data.relics.includes('阿纳萨羯磨'),pull:'',tile:'',wait:0,killed:80,
      growth:data.field?.growth?.atk||0,ore:data.ore||0,confusion:!!data.confusion};
  }
  function stop(){
    ++job;clearTimeout(timer);
    worker?.terminate();worker=null;
  }
  function clear(){
    stop();
    source=ctx=plan=view=settings=null;
    box.replaceChildren();
  }
  function open(sample=false){
    const state=read();
    name=maps.includes(state.name)&&!sample?state.name:maps[0];
    demo=sample;
    source=sample?example():structuredClone(state);
    settings=reset(source);
    if(demo)settings.clear=6;
    plan=null;side='base';tab='moves';watch=0;
    shell();
    if(!box.open)box.showModal();
    run(true);
  }
  function shell(){
    box.innerHTML=`<div class="cShell">
      <div class="cTop">
        <h2 id="cHeading">双王转场</h2><div class="cSwitch" id="cWhich"></div>
        <div class="cSpacer"></div>
        <button type="button" data-cmd="source">${demo?'用本局队伍':'试 N18 示例'}</button>
        <button type="button" data-cmd="close" aria-label="关闭双王转场" class="bare">关闭　×</button>
      </div>
      <div id="cBands" class="cBands"></div>
      <div class="cBody">
        <div class="cVisual">
          <div class="cCompare" id="cCompare"></div>
          <div class="cMapBox"><div id="cMap"></div></div>
          <div class="cReading" id="cReading"></div>
          <div class="cOffset" id="cOffset"></div>
          <div class="cTime"><input type="range" min="0" step="1" value="0" id="cSeek" aria-label="从尊主可选中时开始，逐帧查看">
            <div id="cMarks"></div></div>
          <div class="cJump" id="cJump"></div>
        </div>
        <div class="cSide">
          <div class="cNav" id="cNav"></div>
          <div id="cPage"></div>
        </div>
      </div>
      <div class="cFooter"><span id="cStatus" role="status"></span>
        <span>只算第二条血。假设对准尊主，未计小怪分火和伤害。</span></div>
    </div>`;
    $('cSeek').oninput=e=>{frame=+e.target.value;paint();};
  }
  function selectTab(next,rebuild=false){
    const changed=tab!==next;
    tab=next;
    $('cNav').innerHTML=[['moves','部署'],['shift','拉位'],['waves','震荡'],['opts','条件']]
      .map(([k,t])=>btn('tab',k,t,k===tab)).join('');
    const scroll=$('cPage');
    const top=changed||rebuild?0:scroll.scrollTop;
    scroll.innerHTML=({moves:deployment,shift:shiftPage,waves:pulses,opts:controls})[tab]();
    scroll.scrollTop=top;
  }
  function run(first=false){
    stop();
    const local=job;
    const values={...source,name,depth:5,hard:false,confusion:settings.confusion,ore:settings.ore};
    values.relics=[...source.relics.filter(n=>n!=='阿纳萨羯磨'),...(settings.karma?['阿纳萨羯磨']:[])];
    if(demo)values.field={...source.field,growth:Object.fromEntries(['hp','atk','def'].map(k=>[k,settings.growth]))};
    view=make(values);
    const scene=T.assemble(view),crew=roster(values,view);
    ctx=Q.prepare(scene,crew,{confusion:values.confusion});
    const who=Q.pullers(crew);
    if(!who.some(u=>u.name===settings.pull))settings.pull=who[0]?.name||'';
    settings.reserve=clamp(settings.reserve,0,view.cap);
    $('cWhich').innerHTML=maps.map(n=>btn('map',n,n,n===name)).join('');
    $('cBands').innerHTML=`<b>${demo?'独立示例':'本局试算'}</b><span>N${view.d} · 第五层${view.board.karma?' · 阿纳萨羯磨':''}${values.confusion?' · 混乱':''}</span>
      <span>尊主 ${num(ctx.enemy.health)} 生命</span><span>防 ${num(ctx.enemy.armor)} · 抗 ${ctx.enemy.resistance}</span>
      <span>${view.cap} 部署位 · ${crew.length} 位干员</span>`;
    $('cStatus').textContent='正在比较可行的落点…';
    $('crownBoard').dataset.busy='true';
    const command={...settings,showChoices:true,clear:settings.clear||null};
    function finish(out){
      if(local!==job||!box.open)return;
      clearTimeout(timer);worker?.terminate();worker=null;
      plan=out;side=out.prefer;watch=0;pick=null;
      present(first);
    }
    function fallback(){
      if(local!==job||!box.open)return;
      clearTimeout(timer);worker?.terminate();worker=null;
      try{finish(J.solve(ctx,command));}catch{
        box.dataset.busy='error';
        $('cStatus').textContent='未能完成推演，请核对编队和练度。';
      }
    }
    try{
      worker=new Worker('crown-worker.js');
      worker.onerror=e=>{e.preventDefault();fallback();};
      worker.onmessage=e=>e.data.error?fallback():finish(e.data);
      timer=setTimeout(fallback,30000);
      worker.postMessage({ctx,options:command});
    }catch{fallback();}
  }


  function outcome(r){
    if(r.shot.cut)return '拉位可能中断';
    if(!r.moves.length)return '待选输出';
    const s=r.shot;
    return s.fall===null?'余 '+num(s.remaining):sec(s.fall)+' 击破';
  }
  function people(row){
    const {set}=row;
    const final=Object.fromEntries(row.final.map(p=>[p.name,p]));
    return row.shot.deploy.list.map(({u,at,bank,ready},i)=>{
      const isPull=u.name===set.path.loc?.u.name;
      const p=row.shot.party.find(p=>p.u.name===u.name);
      const life=p||row.shot.support.find(p=>p.u.name===u.name);
      const m=isPull?set.path.loc:p?.m||row.angel;
      const label=isPull?'钩索':p?'输出':'减重';
      const cast=isPull?set.path.order.hit-1:p?p.casts[0]?.at:
        ctx.seconds?set.path.order.angelAt:null;
      return {i,name:u.name,u,m,p,life,isPull,label,at,bank,ready,cast,end:final[u.name]};
    });
  }
  function present(first=false){
    const r=selected(),path=r.set.path;
    const lead=r.shot.deploy.list.findIndex(p=>r.shot.party.some(q=>q.u.name===p.u.name));
    if(r.set.changes.length&&lead>=0)watch=lead;
    box.dataset.busy='false';
    $('cCompare').innerHTML=['base','chosen'].filter(k=>plan[k]).map(k=>{
      const v=side===k?r:plan[k],loc=v.set.path.loc;
      return btn('side',k,`<span>${loc?place(loc)+' · '+esc(loc.u.name):'不拉开'}${plan.prefer===k&&plan.chosen&&(k!==side||pick==null||plan[k].variants[pick]?.active)?'　优先试':''}</span>
        <b>${outcome(v)}</b>`,side===k);
    }).join('');
    $('cStatus').textContent=(demo?'示例不修改本局':'仅本次试算')+' · '+(plan.table.length?
      '比较 '+plan.table.length+' 个拉位，复算 '+plan.compared+' 个拉位的队伍':'未选择有效钩索位');
    const line=r.set.line;
    const at=path.hooks[0]?.t||0,settle=Math.min(path.path.length-1,at+2*Q.FPS);
    frame=clamp(Math.max(5*Q.FPS,settle,Math.round((r.shot.first||0)*30)+30),0,line.until);
    const seek=$('cSeek');seek.max=line.until;
    $('cMarks').innerHTML=line.pulses.filter(v=>r.shot.fall==null||v.t<=r.shot.fall*30+.01).map(p=>
      `<i style="left:${p.t/line.until*100}%" title="${ft(p.t)} 震荡"></i>`).join('');
    const events=[[0,'可选中'],...(path.hooks.length?[[path.hooks[0].t,'首钩'],[path.path.length-1,'落点']]:[])];
    if(r.shot.count)events.push([line.pulses[0].t,'震荡']);
    events.push([r.shot.fall==null?line.until:Math.round(30*r.shot.fall),r.shot.fall==null?'终点':'击破']);
    $('cJump').innerHTML=events.map(([t,n])=>btn('jump',t,n+' '+fmt(t/30)+'s')).join('');
    selectTab(tab,first);paint();
  }
  function paint(){
    const row=selected(),{line,path}=row.set;
    const t=frame,pos=Q.reportAt(line,t),[x,y]=pos.pos;
    const crew=people(row),fit=crew[watch]||crew[0],shape=fit?.m?.active||fit?.m?.shape;
    const life=row.shot.life.findLast(p=>p.t<=frame);
    const cleared=row.shot.fall!=null&&row.shot.fall<=t/30+.001;
    const isEnd=cleared||t===line.until;
    $('cSeek').value=t;
    $('cSeek').setAttribute('aria-valuetext',ft(t));
    let cells='',marks='',axis='';
    const at=(x,y,p)=>`<g transform="translate(${x} ${y})">${p}</g>`;
    const tx=(v,cls='')=>`<text y=".013" class="${cls}">${v}</text>`;
    const {grid}=ctx.board,[a,b]=ctx.map.sage;
    const [mx,my]=ctx.map.blink;
    for(let i=0;i<grid[0].length;i++)axis+=at(i,-.99,tx(i+1,'axis'));
    for(let j=0;j<grid.length;j++){
      if(!/^#+$/.test(grid[j]))axis+=at(-1,j,tx(String.fromCharCode(65+j),'axis'));
      for(let i=0;i<grid[j].length;i++){
        const c=grid[j][i],k=T.tileKey([i,j]);
        if(c==='#')continue;
        const cl=c==='b'?'pad':c==='^'?'high':c==='S'?'entrance':c==='G'?'exit':c==='_'?'off':'';
        const cover=shape?.has(k)?' covered':'';
        const txt=c==='S'?'入':c==='G'?'终':c==='b'?'＋':c==='^'?'·':'';
        cells+=at(i,j,`<rect x="-.465" y="-.465" width=".93" height=".93" rx=".1" class="square ${cl}${cover}"/>${tx(txt,'minor')}`);
      }
    }
    for(const p of crew){
      if(!p.m)continue;
      const [cx,cy]=p.m.pos;
      const hint=`${place(p.m)} ${esc(p.name)} ${p.at<=0?'已下':sec(p.at)+' 入场'}`;
      const facing=p.m.dir==null?'':`<path transform="rotate(${90*p.m.dir})" d="M.347 -.117 L.473 0 .347 .117Z" fill="#d6ffee"/>`;
      const cl=(p.life?.dead||p.life?.withdrew)&&t>=p.life.end*30-.01?'gone':t<p.at*30?'waiting':p.isPull?'hook':'';
      marks+=at(cx,cy,`<g class="pin ${cl}${p.i===watch?' focus':''}" data-person="${p.i}">
        <title>${hint}</title><circle r=".32"/>${tx(p.i+1)}${facing}</g>`);
    }
    const trail=path.hooks.flatMap(q=>[q.start,...q.path]).map(p=>p.join(',')).join(' ');
    const dot=`<path d="M0 -.4L.4 0 0 .4 -.4 0Z" fill="#e0bdff"/>${tx('圣','bossText')}`;
    const boss=`<circle r=".34" fill="#ff9a65" stroke="#412312" stroke-width=".04"/>${tx(cleared?'✓':'尊','bossText')}`;
    const svg=`<svg viewBox="-1.5 -1.42 ${grid[0].length+1.18} ${grid.length+.12}" role="img" aria-label="黑冠圣贤 ${S.coord(ctx.map.sage)}，尊主 ${S.coord(T.center(pos.pos))}，相距 ${fmt(pos.span.d)} 格">
      ${axis}${cells}${marks}
      ${trail?`<polyline points="${trail}" fill="none" stroke="#fbbe82" stroke-width=".071" stroke-dasharray=".12 .11"/>`:''}
      <line x1="${a}" y1="${b}" x2="${x}" y2="${y}" stroke="#ffb28b" stroke-width=".05" stroke-dasharray=".1 .08"/>
      <circle cx="${mx}" cy="${my}" r=".39" fill="none" stroke="#efa27f" stroke-width=".035"/>
      ${at(a,b,dot)}${at(x,y,boss)}</svg>`;
    $('cMap').innerHTML=svg+`<div class="cCaption">${fit?`<b>${fit.i+1}　${esc(fit.name)}　${place(fit.m)}</b>
      <span>${fit.life?.withdrew&&t>=fit.life.end*30-.01?'已撤回':fit.life?.dead&&t>=fit.life.end*30-.01?esc(fit.life.fallsTo):shape?'浅绿为技能范围':'减重覆盖全场'}</span>`:'<span>紫色为圣贤，橙色为尊主</span>'}</div>`;
    const span=Q.bucket(pos.pos,ctx.map.sage);
    $('cReading').innerHTML=`<b>${ft(t)}</b><span>${fmt(span.d)} 格</span>
      <span>物法承伤 ${pct(span.taken)}</span><span>${row.moves.length?'余 '+num(life.remaining):'回技 '+span.rate+'/秒'}</span>`;
    $('cOffset').textContent='尊主可选中后 '+ft(t)+'　·　第一条血归零后 +'+fmt((t+Q.targetFrames)/30)+'s　·　开场 '+sec(settings.killed+(t+Q.targetFrames)/30);
    if(isEnd)seekStatus(cleared?'已击破':'窗口结束');
  }
  function seekStatus(note){
    $('cSeek').setAttribute('aria-valuetext',ft(frame)+' '+note);
  }


  function note(text,type=''){return `<p class="cNote ${type}">${text}</p>`;}

  function switcher(){
    const modes=plan[side].variants||[];
    if(modes.length<2)return '';
    const options=modes.map(({swap,cut,fall,remaining,active},i)=>{
      const name=!swap.length?'都留场':swap.length===2?'两位都撤':'撤'+swap[0];
      const value=cut?'可能中断':fall==null?'余 '+num(remaining):fmt(fall)+'s 击破';
      return btn('policy',i,`<span>${esc(name)}${active?' · 优先':''}</span><b>${value}</b>`,
        pick==null?active:i===pick);
    });
    return `<div class="cChoices" role="group" aria-label="换人对比">${options.join('')}</div>`;
  }

  function protectNote(r){
    if(!r.set.rides.length||!settings.protect)return '';
    const q=r.evac;
    if(!q)return r.shot.party.some(p=>p.carrier!=null)?
      note(`没有找到符合 ${settings.protect}% 血量预算的少装载方案。请看下方装载时刻。`,'amber'):'';
    const to=n=>n==null?'超时':fmt(n)+'s';
    const change=q.fall==null?'余血 '+num(q.before)+' → '+num(r.shot.remaining):
      '击破 '+to(q.fall)+' → '+to(r.shot.fall);
    return note(`预计被装载的输出从 ${q.old} 人减到 ${q.count} 人。${change}。提前撤退不再出手，本页不使用这笔返费。`);
  }
  function leavePlan(r,crew,trace){
    const events=crew.map((p,i)=>({at:p.at,html:trace[i]}));
    for(const q of r.set.changes){
      const p=crew.find(u=>u.name===q.name);
      if(!p||q.at>settings.until||r.shot.fall!=null&&q.at>r.shot.fall)continue;
      const amount=p.life?.withdrew?'返 '+q.refund+' 费':'提前离场';
      const at='+'+fmt(q.at+Q.targetFrames/30)+'s';
      events.push({at:q.at,html:`<button class="cWithdraw" type="button" data-cmd="exit" data-value="${p.i}">
        <b>${at}</b><span>撤 ${esc(q.name)} · ${place(p.m)}</span><b>${amount}</b></button>`});
    }

    for(const p of crew){
      if(!p.p?.withdrew)continue;
      const t=p.p.m.leave;
      if(t==null)continue;
      const at='+'+fmt(t+(settings.charged?0:Q.targetFrames/30))+'s';
      events.push({at:t,html:`<button class="cWithdraw" type="button" data-cmd="exit" data-value="${p.i}">
        <b>${at}</b><span>撤 ${esc(p.name)} · ${place(p.m)}</span><b>避开莲座</b></button>`});
    }
    return events.sort((a,b)=>a.at-b.at).map(e=>e.html).join('');
  }
  function deployment(){
    const r=selected(),crew=people(r),records=r.shot.party;
    const trace=crew.map(p=>{
      const pp=p.p,loss=p.life;
      const at=settings.charged?'已在场':'+'+fmt(p.at+Q.targetFrames/30)+'s';
      const cost=settings.charged?'':` · 余 ${Math.floor(p.bank+.0001)} 费`;
      const cast=p.cast==null?'':p.cast+Q.targetFrames/30;
      const when=settings.charged?fmt(p.cast||0):fmt(cast||0);
      const action=p.cast==null?p.label==='减重'?'在场减重':'未开技':
        `S${p.u.c.skill} · +${when}s${pp?.casts.length>1?' ×'+pp.casts.length:''}`;
      return `<button type="button" class="cStep" data-cmd="who" data-value="${p.i}" aria-pressed="${p.i===watch}">
        <i>${p.i+1}</i><span><b>${esc(p.name)}</b><small>${at}${cost}</small></span>
        <span><b>${place(p.m)}</b><small>${action}</small></span>
        <span><b>${pp?num(pp.damage):p.label}</b><small>${loss?.withdrew?'计划撤退':loss?.dead?'+'+fmt(loss.end+(settings.charged?0:Q.targetFrames/30))+'s '+(loss.carrier!=null?'被带走':'倒下'):pp?'总伤害':p.isPull?'首钩 +'+fmt((r.set.path.hooks[0]?.t||0)/30+(settings.charged?0:Q.targetFrames/30))+'s':'全图'}</small></span></button>`;
    });
    const names=r.set.ctx.crew.filter(u=>!J.canUse(u)&&!crew.some(p=>p.name===u.name)).map(u=>u.name);
    const pending=crew.filter(p=>!p.u.c.known).map(p=>p.name);
    const head=`<h3>${settings.charged?'已在场，按第一轮技能就绪算':'一阶段击倒后，按序部署'}</h3>
      <p class="cHint">${settings.charged?'在场就绪模式。表内 + 秒数与地图都从尊主可被选中起算。':'表内 + 秒数从第一条血打空起算，地图下方可对照两种计时。'}
      ${r.cost?'共 '+r.cost+' 费。':''}${r.set.changes.length?'拉稳后撤人，点黄色行查看时间。':''} ${r.set.reserve?'为其他队友留 '+r.set.reserve+' 位。':''}</p>`;
    const first=records.length?switcher()+protectNote(r)+head+`<div class="cSteps">${leavePlan(r,crew,trace)}</div>`:
      note(!ctx.crew.length?'本局还没有干员。可先试 N18 示例，或关闭后用「识图」导入队伍。':
        r.set.count===0?'已无可用输出位，请调低预留人数或取消减重。':
        '当前队伍没有本页支持的输出技能，仍可查看拉位和震荡时钟。','amber')+
        (trace.length?`<div class="cSteps">${trace.join('')}</div>`:'');
    const focus=crew[watch];
    const selectedText=focus?.p?`<div class="cHint cDetail">${esc(focus.name)} · ${focus.p.casts.length?
      '开技 '+focus.p.casts.map(c=>sec(c.at)).join('、'):'未开技'}。${focus.p.first!=null?'首伤 '+sec(focus.p.first)+'。':''}按地图时间。</div>`:'';
    const group=r.samples.map(({name,shot})=>`<div><span>${name}</span><b>${shot.cut?'计划中断':shot.fall==null?'余 '+num(shot.remaining):sec(shot.fall)}</b></div>`).join('');
    const ending=r.final.filter(p=>!p.live).map(p=>esc(p.name));
    const summary=r.shot.cut?note('辅助提前离场或换人无效，请改用其他组合。当前伤害为上限。','amber'):!records.length?'':r.shot.fall==null?
      note('到 '+settings.until+' 秒还缺 '+num(r.shot.remaining)+' 伤害。'+(r.shot.party.some(p=>p.carrier!=null)?'莲座带走了输出，请检查装载时间。':r.shot.party.some(p=>p.dead)?'震荡已造成减员，请检查生存。':'可检查技能覆盖或加长时间。'),'amber'):
      note(`收尾还有 ${ctx.end.count} 个敌人。${ending.length?'按剩余生命，'+ending.join('、')+' 扛不住最后一次全屏法伤。请留撤退或保护。':'留意最后一次全屏法伤。'}`,ending.length?'amber':'');
    const removed=[...r.shot.party,...r.shot.support].filter(p=>p.carrier!=null);
    const ride=ctx.board.karma?note((!settings.carriers?'已假设莲座都在接触前被击破。':
      '按莲座存活估算。'+(removed.length?removed.map(p=>esc(p.u.name)+' 在 '+sec(p.end)+' 被带走').join('、')+'。':'未发现装载损失。'))+
      (r.shot.cut?'功能位提前离场，当前拉位失效，伤害只作上限参考。':''),'amber'):'';
    return first+selectedText+ride+summary+
      (records.length?`<h3>同一落位再试一次</h3><div class="cFacts">${group}</div>`:'')+
      (pending.length?note(esc(pending.join('、'))+' 仍有预设练度。','amber'):'')+
      (names.length?note('未计入输出　'+esc(names.join('、'))):'')+
      note('假设第一形态已过。已计安洁莉娜在场加速、停技回血和歌蕾蒂娅自身回复。两人只算辅助作用。未扣除小怪分火，不能用于推断整局通关率。');
  }
  function shiftPage(){
    const r=selected(),path=r.set.path;
    const hook=path.loc,list=Q.pullers(ctx.crew),meta=plan.chosen?.set.path;
    const labelled=list.map(u=>u.name);
    const selector=labelled.length?
      field('pull','钩索师',labelled,n=>{
        const u=list.find(q=>q.name===n);
        return n+' · S'+u.c.skill+' '+(u.c.rank>7?'专'+(u.c.rank-7):u.c.rank+'级')+(u.gear?' · '+u.gear.code:'');
      }):note('请选择暗索、崖心、歌蕾蒂娅、雪雉或杏仁的一、二技能。','amber');
    const locs=plan.table.map(z=>z.id);
    const tile=locs.length?field('tile','换个拉位',['',...locs],v=>{
      const row=plan.table.find(q=>q.id===v);
      return row?place(row)+'　承伤 '+pct(row.taken)+'　'+fmt(row.d)+' 格':'比较后推荐';
    }):'';
    const angel=(ctx.seconds||ctx.passive)?check('angel','安洁莉娜到场'+(ctx.passive?' · ISW-A':'')+(ctx.seconds?' · 三技能 '+ctx.seconds+' 秒':'')):
      '<p class="cHint">未带可用的全场减重。安洁莉娜的三技能、ISW-A 模组可分别减重。</p>';
    const preview=hook?path:meta;
    const rows=preview?.hooks.map((q,i)=>{
      const b=Q.bucket(q.pos,ctx.map.sage);
      return `<div><button data-cmd="jump" data-value="${q.t}">${fmt(q.t/30)}s · 第 ${i+1} 钩</button><span>${q.ballistic}+${q.terrain}−${q.weight}</span>
        <b>${fmt(q.delta)} 格 → ${pct(b.taken)}</b></div>`;
    }).join('')||'';
    const pressure=preview&&plan.chosen?.set.line;
    return `<h3>拉开后能否跨档</h3><div class="cFields">${selector}${tile}</div>${angel}
      ${plan.why?note(plan.why,'amber'):''}
      ${preview?`<h3>${place(preview.loc)} · ${esc(preview.loc.u.name)}${hook?'':'（对照）'}</h3>
      <p class="cHint">各钩按弹道力度 + 地块加成 − 重量。最右是单钩位移和物法承伤。距离实时更新，歌蕾蒂娅 Y 模组只在距离大于 2.5 格时加力。</p><div class="cFacts">${rows}</div>
      ${preview.skips.length?note('部分钩次未生效。'+esc(preview.skips[0][1])):''}
      ${pressure?note('最后落点 '+S.coord(T.center(preview.pos))+'，相距 '+fmt(preview.landed.d)+' 格。若距离再近 0.1 格，承伤为 '+pct(Q.scaled(preview.pos,ctx.map.sage,.1).taken)+'。'):''}`:''}
      <h3>双生距离档位</h3>
      <div class="cFacts">${['≤ 1','≤ 1.5','≤ 2.5','≤ 3.5','> 3.5'].map((label,i)=>`<div class="${path.landed.z===i?'current':''}">
      <span>${esc(label)} 格</span><b>承伤 ${pct(Q.D.taken[i])}</b><span>${Q.D.rates[i]} 技力/秒</span></div>`).join('')}</div>
      ${note('高台与地面都可放钩索师，金色加号为力度地块。只算一次技能，假设技能各钩都选中尊主。敌人抢钩、碰撞和地形滑动都可能改变落点。')}`;
  }


  function pulses(){
    const row=selected(),clock=row.set.line,shot=row.shot,final=row.final;
    const active=clock.pulses.slice(0,shot.count);
    const list=rows=>`<div class="cFacts">${rows.map(r=>`<div><span>${esc(r.name)} ×${r.count}</span><b>${fmt(r.first)}${r.last>r.first?'–'+fmt(r.last):''} 秒</b></div>`).join('')}</div>`;
    const time=Q.targetFrames/30;
    const total=shot.count*ctx.normal.count+(shot.fall==null?0:ctx.end.count);
    const b=plan.base.set.line.pulses[0],first=clock.pulses[0];
    const t=frame=>frame==null?'窗口外':ft(frame);
    return `<h3>意志震荡 · 全屏法伤</h3>
      <p class="cHint">若一直不击破，首轮从 ${t(b?.t)} 变为 ${t(first?.t)}。每次退场的萨卡兹会给圣贤回复 ${Q.D.pulse.gain} 技力。</p>
      ${note('按当前推演有 '+active.length+' 次震荡和 '+total+' 个条件增援，另有固定波次。'+(settings.clear?'假设震荡增援均在出场 '+settings.clear+' 秒后退场。':'未加入增援退场回技。'))}
      <div class="cFacts">${active.map(p=>`<div><button data-cmd="jump" data-value="${p.t}">${ft(p.t)}</button><span>${num(p.damage)} 法伤</span><b>+${ctx.normal.count} 敌人</b></div>`).join('')}</div>
      <h3>每次震荡后 · ${ctx.normal.count} 个敌人</h3>${list(ctx.normal.groups)}
      <h3>击破后 · ${ctx.chaos?'混乱':'通常'}增援 ${ctx.end.count} 个</h3>${list(ctx.end.groups)}
      ${final.length?`<p class="cHint">终场 5,000 法伤，按仍然在场的干员剩余生命和法抗估算。未计护盾、闪避和锁血。</p>
        <div class="cFacts">${final.map(z=>`<div><span>${esc(z.name)}</span><span>承受 ${num(z.hit)}</span><b>${z.live?'可承受':'需保护'}</b></div>`).join('')}</div>`:''}
      <h3>固定波次 · 从闪现起算</h3>
      <p class="cHint">假设第一条血在开场 ${settings.killed} 秒打空。约 ${sec(settings.killed+Q.blinkFrames/30)} 闪现，${sec(settings.killed+time)} 可选中，${sec(settings.killed+12.3)} 圣贤开始回技。</p>
      ${list(ctx.change)}
      ${note('以上增援行的秒数为触发后出场时间。第二阶段持续 500 秒仍未击破，会扣除 99 点目标生命。固定波次的退场时间没有可靠依据，未自动计入回技。')}`;
  }
  function controls(){
    const inventory=demo?'强化矛头 +20%，历史重构部署位 +1，金酒之杯和《大静谧》。示例均精二满级、满潜、满信赖。':'使用本局的阵容、练度、藏品、模组和分队。这里的修改不影响作战台。';
    const party=ctx.crew.map(u=>`<div><span>${esc(u.name)}${u.c.known?'':' *'}</span><small>${esc(window.LensOps.describe(u))}</small></div>`).join('');
    return `<h3>计算条件</h3>${note(inventory)}
      <div class="cFields">
        ${input('killed','第一条血打空时刻（秒）',0,250)}
        ${field('until','观察时长（秒）',[60,100,160,200,300,500])}
        ${input('dp','转场时剩余费用',0,99)}
        ${input('reserve','预留部署位',0,view.cap)}
        ${input('hit','首钩不早于（秒）',0,120,.1)}
        ${input('count','单次技能最多钩数',1,30)}
        ${input('wait','输出首轮不早于（秒）',0,240,.1)}
        ${input('ore','已有源石锭',0,999)}
        ${input('sp','圣贤初始技力',0,99)}
        ${input('previous','已震荡次数',0,30)}
        ${field('clear','增援多久退场',[0,3,6,10,20,40],s=>s?'出场 '+s+' 秒后':'不模拟退场')}
        ${input('recover','每人每秒额外治疗量',0,1500)}
        ${demo?input('growth','重构攻防生命（%）',0,30):''}
      </div>
      ${check('charged','已部署且首轮就绪，忽略转场费用')}
      ${settings.charged?'':check('allowExit','拉稳后允许撤人换输出')}
      ${check('confusion','思维混乱')}
      ${check('karma','带阿纳萨羯磨，接第四结局')}
      ${settings.karma?check('carriers','莲座未击破，扣除装载后的输出'):''}
      ${settings.karma&&settings.carriers?
        '<div class="cFields">'+field('protect','保人预算',[0,2,6],n=>n?'可少打 '+n+'% 最大生命':'不提前撤退')+'</div>'+
        note('按莲座接触前至少 1.5 秒安排撤退。每个对照场景原本能击破时须保持击破，其余场景限制额外剩余的领袖生命。') :''}
      <button class="cReset" data-cmd="reset">恢复初始条件</button>
      <h3>干员 · 星号含预设练度</h3><div class="cFacts">${party||'暂无干员'}</div>
      ${note('治疗量按每人在场时每秒实际收到的数值计算。预留位仅扣格数，队友消耗的费用请先扣除。默认不计额外治疗。')}`;
  }
  function action(e){
    const marker=e.target.closest('[data-person]');
    if(marker&&box.dataset.busy==='false'){
      watch=+marker.dataset.person;selectTab('moves');paint();return;
    }
    const target=e.target.closest('[data-cmd]');
    if(!target)return;
    const {cmd,value}=target.dataset;
    if(cmd==='close'){box.close();return;}
    if(cmd==='source'){open(!demo);return;}
    if(cmd==='map'&&maps.includes(value)){name=value;settings.tile='';run(true);return;}
    if(box.dataset.busy!=='false')return;
    if(cmd==='tab'){selectTab(value);return;}
    if(cmd==='who'){watch=+value;selectTab(tab);paint();return;}
    if(cmd==='side'){side=value;watch=0;pick=null;present();return;}
    if(cmd==='policy'){
      pick=+value;watch=0;present(true);return;
    }
    if(cmd==='exit'){
      watch=+value;
      const entry=people(selected())[watch];
      if(entry?.life?.end!=null)frame=clamp(Math.round(entry.life.end*30),0,selected().set.line.until);
      selectTab('moves');paint();return;
    }
    if(cmd==='jump'){frame=clamp(+value,0,selected().set.line.until);paint();return;}
    if(cmd==='reset'){
      settings=reset(source);if(demo)settings.clear=6;run(true);
    }
  }
  box.addEventListener('click',action);
  box.addEventListener('change',e=>{
    const el=e.target,key=el.dataset.param;
    if(!key||!Object.hasOwn(settings,key))return;
    const n=el.type==='checkbox'?el.checked:el.type==='number'?
      clamp(Number(el.value),+el.min,+el.max):['tile','pull'].includes(key)?el.value:Number(el.value);
    settings[key]=el.type==='number'?Math.round(n/(+el.step))*(+el.step):n;
    if(['pull','angel'].includes(key))settings.tile='';
    run();
  });
  box.addEventListener('close',()=>{if(!box.open)clear();});
  return {open};
};
