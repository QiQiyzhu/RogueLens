'use strict';
window.LensSermonFrontUI=function({$,esc,btn,number,group,stats,part,note,warn,ft,sec,pct,num,
    move,paint,defender,playback,hand}){
  const W=window.LensSermonFront,T=window.LensTransit,U=window.LensSermon,
    P=window.LensPlanner,S=window.LensSchedule;
  const F=window.LensFerry,{fr,FPS}=F;
  const names=['压血','逐手','风险','调整','续接','两条命','对空'];
  const stages=['75%','50%','25%','击倒'];
  const share=(v,n)=>pct(Math.max(0,Math.min(1,v/n)));
  const ratio=v=>v>0&&v<.0005?'&lt;0.1%':v<1&&v>.9995?'&gt;99.9%':pct(v);
  const short=n=>n<10000?num(n):Number((n/10000).toFixed(2))+' 万';
  const code=(t,key)=>t+'/'+(key??'');
  const at=(t,key,title)=>btn('fpAt',code(t,key),title||ft(t));
  const medName=m=>m?m.u.name+' '+S.coord(m.pos)+P.ARROW[m.dir]:'无专职医疗';
  const continuation=window.LensSermonBindUI({esc,btn,group,part,note,warn,ft,sec,pct,num,move,paint,at});
  const chain=window.LensSermonChainUI({$,esc,btn,number,group,stats,part,note,warn,ft,sec,pct,num,move,paint,at,playback,hand});
  const flight=window.LensSermonFlightUI({$,esc,btn,number,group,stats,part,note,warn,ft,sec,pct,num,move,paint,at,playback});
  let preset=false;
  function resume(){
    if(slot===6){flight.open(set,search.items[choice].order,preset);return;}
    if(slot!==4&&slot!==5)return;
    if(!continuation.active())continuation.open(view);
    if(slot===5)chain.open(continuation.active());
  }
  const secondary=()=>slot===6?flight.active():slot===5?chain.active():slot===4?continuation.active():null;
  const active=()=>secondary()||view;
  const stock=()=>({skip:[],helpers:2,reserve:0,delay:0,tap:.3,guard:true});
  let ctx,z,cfg,set,settings,search,choice,view,r,events,slot,band,worker,task,waiting,error,delays;
  function stop(){
    if(worker)worker.terminate();
    worker=null;waiting=false;
    task={};
  }
  function drop(){
    stop();continuation.clear();chain.clear();flight.clear();
    error='';
    search=set=view=r=events=delays=null;
    choice=0;band=0;
  }
  function clear(){
    drop();settings=stock();slot=0;preset=false;ctx=z=cfg=null;
  }
  clear();
  function bind(c,y,params){
    drop();ctx=c;z=y;cfg=params;slot=0;
  }
  function load(i,reset=true){
    choice=i;continuation.clear();chain.clear();flight.clear();
    const item=search.items[i];
    if(!item){error='当前队伍没有可复看的组合。';return;}
    view=W.follow(set,item.order,{trace:true});
    if(!view){error='队伍和位置发生变化，请重新计算。';return;}
    r=view.result;events=W.actions(view);delays=null;
    if(reset){
      band=0;
      const event=r.events.filter(q=>q.t<view.set.z.k.first).at(-1);
      move(event?.t??view.set.z.k.open,'');
      resume();
    }
  }
  function begin(){
    drop();waiting=true;
    const ticket=task;
    const hold=settings.guard&&z.need.need?defender():null;
    const options={...cfg,...settings,skip:settings.skip.slice()};
    set=W.prepare(ctx,z,hold,options);
    function fail(){
      if(task!==ticket)return;
      stop();error='这次推演没有完成。请重试，或先回到队伍页核对人选。';paint();
    }
    function consume(data){
      if(ticket!==task)return;
      stop();
      try{search=data;load(search.bestIndex);}
      catch(e){error='读取排法失败。请重新核对送船名单。';}
      paint(true);
    }
    function local(){
      if(task!==ticket)return;
      if(worker)worker.terminate();
      worker=null;
      setTimeout(()=>{
        if(task!==ticket)return;
        try{consume(W.report(set));}catch(e){fail();}
      },25);
    }
    try{
      const rev=document.querySelector('script[src^="sermon-front-ui.js"]')?.src.match(/\?v=[a-f0-9]{12}$/)?.[0]||'';
      worker=new Worker('sermon-worker.js'+rev);
      worker.onmessage=({data})=>{
        if(ticket!==task)return;
        if(data.info){
          const n=$('fpProgress');
          if(n)n.textContent='已复算 '+data.info.calls+' 组';
        }else if(data.report)consume(data.report);
        else fail();
      };
      worker.onerror=local;
      worker.postMessage({ctx,z,front:{hold,options}});
    }catch(e){local();}
  }
  function enter(){
    const current=z.need.need&&settings.guard?defender():null;
    if(set&&set.guard!==current)drop();
    if(!set&&!waiting)begin();
    return secondary()?.result.build.repeat?.at??view?.set.z.k.open??z.k.open;
  }
  function summary(){
    if(slot===6)return flight.summary();
    if(slot===5&&chain.active())return chain.summary();
    if(secondary())return continuation.summary();
    if(!r)return '正在核对第一条血与送船时间';
    if(!view.stable||!r.build.ok)return '站位或费用有冲突 · 仅供对照';
    if(r.leak!=null)return '有进门风险 · 后续伤害取决于前段血线';
    return r.first==null?'假定已清杯 · 四段伤害够用，未核全图生存与清怪':
      '第 '+(r.first+1)+' 段伤害不足 · 后续各段只作条件对照';
  }

  function verdict(){
    const q=r.rows[0],base=search.items[0],trial=search.items[choice];
    const ok=q.met!=null;
    const first=view.set.z.k.open;
    const line=!r.build.ok?'部署条件冲突':!view.stable?'校时有变':ok?'首段达到':'首段伤害不足';
    const switcher=search.items.length>1?`<div class="sInline fpVersus">
      ${btn('fpPick',0,'仅留守 · '+short(base.paid),!choice)}
      ${btn('fpPick',search.bestIndex||1,'先出手再上船',!!choice)}</div>`:'';
    const delta=view.adjust?`按命中帧重算，首船提前 ${ft(view.adjust)}。`:'';
    const help=trial.loans?esc(trial.name):'仅用留守干员';
    const clock=ok?at(q.met,null,'解禁后 '+ft(q.met-first)):'时限 '+ft(q.raw);
    return `${switcher}<div class="fpHero ${ok&&r.build.ok&&view.stable?'ok':'bad'}">
       <div><b>${help}</b><strong>${line}</strong></div>
       <div><span>到 75%　${num(q.paid)} / ${num(q.target)}</span>${clock}</div>
       <div class="fpRail"><i style="width:${share(q.paid,q.target)}"></i></div>
       <small>${delta}${ok?r.first==null?'四段名义伤害够用。':'第 '+(r.first+1)+' 段还差 '+num(r.rows[r.first].left)+' 点伤害。':'还差 '+num(q.left)+' 点伤害。'}${trial.loans?'撤回与二次部署见「逐手」。':''}</small>
      </div>
      ${view.why?warn(esc(view.why)):''}
      ${r.build.faults.length?warn(esc(r.build.faults[0].why)+'，'+ft(r.build.faults[0].t)+'。'):''}
      ${r.leak!=null?warn('按当前阻挡，奎隆会在 '+ft(r.leak)+' 到蓝门。'):''}`;
  }
  function aim(){
    const q=r.rows[band];
    const unknown=r.build.moves.filter(o=>!o.spec.u.c.known).map(p=>esc(p.name));
    const phases=r.rows.map(o=>{
      const warn=r.first!=null&&o.i>r.first?'假设':'';
      const stat=o.left>0?'差 '+short(o.left):'已够';
      return btn('fpBand',o.i,`<small>${warn||'到'} ${stages[o.i]}</small><b>${ratio(o.share)}</b>
        <div class="fpRail"><i style="width:${share(o.paid,o.target)}"></i></div><small>${stat}</small>`,o.i===band,o.left?'':'fpPass');
    });
    const power=r.all.slice().sort((a,b)=>b.phases[band]-a.phases[band]);
    const people=power.map(p=>{
      const dmg=p.phases[band],first=r.strikes.find(s=>s.i===band&&s.name===p.name);
      const t=first?.t??p.at;
      const hint=p.off!=null&&p.off<=q.a?'已离场':dmg?'首次命中 '+ft(t):p.at>=q.b?'尚未部署':'本段未打到';
      return btn('fpAt',code(t,p.key),`<span>${esc(p.name)}　${esc(p.label)}<small>${hint}${p.idleOnly?' · 仅普攻':''}</small></span>
        <span>${num(dmg)}<small>${dmg?pct(dmg/q.sum):'—'}</small></span>`,false,'sLine');
    }).join('');
    const cond=r.first!=null&&r.first<band?'下列读数假定之前的血线都按时触发。':'';
    return `${verdict()}${r.rows[0].met!=null?btn('fpTab',4,'续打到 50%　·　看束缚、回场与第二趟 →',false,'fbDoor'):''}${part('四段伤害 · 点一段核对',btn('fpTab',1,'看逐手安排'))}
      <div class="fpBands">${phases.join('')}</div>
      ${note(cond+'有效窗口 '+ft(q.span)+'，传送 '+ft(q.hidden)+'。尼卢火最多 '+q.layers+' 层。'+
        (q.left&&q.direct?'按剩余缺口，每个有效秒还需 '+num(q.direct)+' 点实伤。':''))}
      ${unknown.length?warn('练度待核　'+unknown.join('、')):''}
      ${part('到 '+stages[band]+' · 各人命中量',at(q.a,null,'定位起点'))}
      <div class="sList">${people||note('没有能在这一段打到首领的干员。')}</div>
      ${note('按击中量排序。末击超过阈值的部分不带到下一段。没有把未覆盖的减速、束缚和晕眩换算成额外时间。')}
      ${part('可提前使用的乘客',search.calls+' 组排法')}
      <div class="sList">${search.items.slice(0,8).map((v,i)=>btn('fpPick',i,
        `<span>${esc(v.name)}<small>${v.fault?esc(v.fault.why):v.why?esc(v.why):'开场输出花费 '+v.cost+' 费'}</small></span>
         <span>${!v.ok?'需核对':v.met==null?'差 '+num(q.target-v.paid):ft(v.met-z.k.open)+' 到线'}</span>`,i===choice,'sLine')).join('')}</div>
      ${note('仅保留有代表性的站位。提前使用的乘客在首段后撤回，名单与后两趟原定间隔保持不变。这里的校时只在「压血」页生效。')}`;
  }
  function sequence(){
    const labels={medic:'清火',help:'先上场',leave:'撤退',removed:'已离场',unit:'留守',core:'放重构体',guard:'阻挡',skill:'开技能',boat:'送船'};
    const k=view.set.z.k;
    const plan=events.map(p=>{
      if(p.kind==='gate')return btn('fpAt',code(p.t),`<span>到 ${stages[p.i]} · 解禁后 ${ft(p.t-k.open)}</span><span>${ft(p.t)}</span>`,false,'sLine fpGate');
      const leave=p.kind==='leave'||p.kind==='removed';
      const action=leave?'再部署就绪 '+ft(p.ready)+'，'+ft(p.slot)+' 送船':
        p.kind==='skill'?p.label:(p.label||'')+' · '+p.fee+' 费，余 '+Math.floor(p.bank+1e-7);
      const title=p.kind==='core'?p.name:p.kind==='boat'?stages[p.boat]+' 船 '+p.name:labels[p.kind]+' '+p.name;
      return btn('fpAt',code(p.t,p.key),`<span>${esc(title)}<small>${esc(action)}</small></span>
        <span>${ft(p.t)}<small>${p.t<k.open?'解禁前 '+sec(k.open-p.t):'+'+sec(p.t-k.open)} 秒</small></span>`,false,'sLine');
    });
    return `${part('全场时刻 · 逐手核对',btn('fpTab',0,'回压血表'))}
      ${stats([['解禁',ft(k.open)],['首船余费',Math.floor(r.build.first+1e-7)],['最多占位',r.build.peak+' / '+view.set.seats]])}
      ${r.build.exits.length?note('撤回后按新卡费上船。未计撤退返费。按此方案首次击倒时预计余 '+Math.floor(r.build.finish+1e-7)+' 费，决战仍需核对第三次部署的卡费。'):''}
      ${r.first!=null?warn('第 '+(r.first+1)+' 段伤害不足。该段之后的操作是时间对照。'):''}
      <div class="sList">${plan.join('')}</div>
      ${note('首船余费取第一条血线触发后、下一帧的余额。手牌校准后只下调预算，不用观察值补足虚拟花费。转场与决战另核涨费。')}`;
  }

  function risks(){
    delays??=W.sensitivity(set,search.items[choice].order);
    const a=r.fires,med=view.set.road.file.medic;
    const late=delays.map(q=>{
      const text=q.met==null?'差 '+short(q.short):ft(q.met-z.k.open);
      return btn('fpDelay',q.delay,`<small>晚 ${q.delay} 秒</small><b>${text}</b>`,q.delay===settings.delay,q.met==null?'':'fpPass');
    });
    const danger=a.harm.map(e=>{
      const src=a.patients[e.source];
      return btn('fpAt',code(e.t,src.key),`<span>${esc(e.name)} · ${S.coord(src.pos)} ${e.kind}
        <small>法抗 ${e.res} · ${num(e.damage)} 法伤${e.died?' · 退场':' · 余 '+num(e.hp)}</small></span><span>${ft(e.t)}</span>`,false,'sLine');
    });
    const reduce=a.debuffs.map(q=>btn('fpAt',code(q.at,a.patients[q.source].key),
      `<span>${esc(q.name)}　${num(q.before)} → ${num(q.after)}
         <small>${S.coord(a.patients[q.source].pos)} 熄火 · 至 ${ft(q.end)} 或离场</small></span><span>${ft(q.at)}</span>`,false,'sLine'));
    const missed=search.considered.filter(q=>q.reason).concat(search.skipped);
    return `${part('手动开技延迟 · 首段')}
      <div class="fpLate">${late.join('')}</div>
      ${note('固定人员和站位，按原时限 '+ft(set.z.k.first-set.z.k.open)+' 复算。格内显示解禁后到 75% 的用时或伤害缺口。点一格将该延迟用于本排法。')}
      ${part('清火 · '+esc(medName(med)),a.cast!=null?at(a.cast,med.key,'圣域 '+ft(a.cast)):'')}
      ${stats([['清掉',a.cleared+' 团'],['超时',a.expired+' 团'],['医疗退场',a.death==null?'—':ft(a.death)]])}
      ${note('默认不计闪避。火的十字范围为横竖各两格。守卫的受击单列在「阻挡」。'+(set.guard&&!view.set.guard?'校时后，按现有三段间隔无需额外阻挡。':''))}
      <div class="sList">${danger.join('')||note('本排法下，已计入的医疗与输出没有受到怒目或熄灭伤害。')}</div>
      ${part('熄灭时攻击最高者 · 减攻 50%')}
      <div class="sList">${reduce.join('')||note('无减攻记录。')}</div>
      ${part('未提前安排')}
      ${note(missed.map(p=>esc(p.name)+' '+esc(p.reason)).join('。')||'未设额外排除。')}
      ${note('仍要核对前场漏怪、阵雷落点、操作延迟，以及其他攻击和治疗目标。伤害达到一段的要求不代表能打过整关。')}`;
  }
  function controls(){
    const med=set.road.file.medic;
    const prayer=med?.u.name==='夜莺'&&med.u.c.skill===3;
    const rows=z.left.concat(z.final);
    const guard=set.guard?.data.what;
    return `${part('预留和开技',btn('fpReset','','恢复默认'))}
      <div class="sFields">
        ${number('fpMoney','开局费用',0,set.cap,set.dp)}
        ${number('fpSlots','另留部署位',0,ctx.view.cap,settings.reserve)}
        ${number('fpLimit','最多提前用几人',0,3,settings.helpers)}
        ${number('fpLag','开技延迟（秒）',0,3,settings.delay,.05)}
        ${number('fpTap','按键间隔（秒）',0,1.5,settings.tap,.05)}
      </div>
      <div class="sInline">
       ${z.need.need?btn('fpFlag','guard',guard?'使用'+esc(guard)+'的阻挡':'采用阻挡页设置',settings.guard):''}
       ${prayer?btn('fpFlag','prayer','计划一次圣域',settings.prayer!==false):''}
       ${btn('fpFlag','fixed','固定原血线时刻',!!settings.fixed)}
      </div>
      ${note('默认按首段最后一次命中后的下一帧触发首船，后续仍采用校时页的三段间隔。启用固定时刻可查看两者差异。')}
      ${part('哪些人可以参与输出')}
      <div class="sInline">${rows.filter(q=>q.name!==guard&&q.name!==med?.u.name)
        .map(u=>btn('fpSkip',u.name,esc(u.name)+(z.final.includes(u)?' · 乘客':''),!settings.skip.includes(u.name))).join('')}</div>
      ${note('取消选中会把该干员排除在前场火力之外，原送船名单不变。调整后重新搜索。')}
      ${part('改变原计划')}
      <div class="sInline">${btn('tab','crew','换乘客')}${btn('tab','block','换阻挡')}${btn('tab','fires','调清火')}${btn('tab','clock','校血线')}</div>
      ${note('默认只瞄准奎隆，保留选定守卫和清火者。留守位避开未满员的船道与首领阻挡格。未涵盖全部天赋和目标竞争，不含完整清杂或真实整局胜率。')}`;
  }
  function panel(){
    if(!set&&!error)begin();
    if(error)return warn(error)+btn('fpRetry','','重新计算');
    if(waiting||!r)return `<div class="fpBusy" role="status"><b>正在比较开场站位</b>
       <p id="fpProgress">先检查船道和费用</p><progress></progress></div>
       ${note('首段达到 75% 后会用新的触发时刻重新检查船次与冷却。')}`;
    return `<div class="fpPanel">${group('fpTab',names,slot)}
      ${[aim,sequence,risks,controls,continuation.panel,chain.panel,flight.panel][slot]()}
    </div>`;
  }
  function rerun(){
    begin();paint(true);
  }
  function action(k,v){
    if(slot===6&&flight.action(k,v))return true;
    if(slot===5&&chain.action(k,v))return true;
    if(slot===4&&continuation.action(k,v))return true;
    if(!k.startsWith('fp'))return false;
    if(k==='fpRetry'){rerun();return true;}
    if(!r)return true;
    if(k==='fpAt'){
      const [t,id]=v.split('/');
      move(+t,id?S.coord(T.cell(+id)):'');paint(false,true);return true;
    }
    if(k==='fpTab'){
      if(slot===6&&+v!==6)flight.clear();
      if(slot===5&&+v!==5){
        chain.clear();
        move(continuation.active()?.met??view.set.z.k.open,'');
      }
      if(slot>=4&&+v<4)move(view.set.z.k.open,'');
      slot=+v;
      resume();
    }
    if(k==='fpPick'){load(+v);slot=0;}
    if(k==='fpBand'){
      band=+v;
      move(r.rows[band].first??r.rows[band].a,'');paint(false);return true;
    }
    if(k==='fpDelay'){
      settings.delay=+v;set.opts.delay=settings.delay;
      // Keep the selected allocation fixed when checking a slow input.
      // The comparison cards must use the same delay as the active row.
      search.items=search.items.map(item=>{
        const plan=W.follow(set,item.order);
        return {...item,...W.brief(plan.result),why:plan.why,ok:plan.stable&&plan.result.build.ok};
      });
      load(choice);slot=0;
    }
    if(k==='fpThree'){settings.helpers=3;slot=5;rerun();return true;}
    if(k==='fpReset'){settings=stock();rerun();return true;}
    if(k==='fpFlag'){
      if(v==='prayer')settings.prayer=settings.prayer===false?undefined:false;
      else settings[v]=!settings[v];
      rerun();return true;
    }
    if(k==='fpSkip'){
      settings.skip=settings.skip.includes(v)?settings.skip.filter(s=>s!==v):settings.skip.concat(v);
      rerun();return true;
    }
    paint(true);return true;
  }
  function edit(k,v){
    if(slot===6&&flight.edit(k,v))return true;
    if(slot===5&&chain.edit(k,v))return true;
    if(slot===4&&continuation.edit(k,v))return true;
    const key={fpMoney:'dp',fpSlots:'reserve',fpLimit:'helpers',fpLag:'delay',fpTap:'tap'}[k];
    if(!key)return false;
    settings[key]=v;rerun();return true;
  }

  function state(t){
    const view=active(),r=view?.result;
    if(!view||!r)return null;
    const s=view.set,{k}=s.z,guard=s.guard;
    const cups=slot===6?flight.overlay(t):slot===5?chain.shield(t):null;
    const marks=[];
    for(const e of r.build.rows){
      const off=slot===6&&e.off===k.ko?k.transfer:e.off;
      if(t<e.at||t>=off)continue;
      const q=r.all.find(p=>p.name===e.name&&p.at===e.at);
      const med=e.kind==='medic',boat=e.kind==='boat';
      if(med&&r.fires.death!=null&&t>=r.fires.death)continue;
      if(q&&!boat&&q.off!=null&&t>=q.off)continue;
      if(e.kind==='core'){
        const doc=r.all.filter(p=>p.kind==='melt'&&p.at<=e.at).at(-1);
        const token=doc?.casts[0];
        if(token&&t>=token.t||doc?.off!=null&&t>=doc.off)continue;
      }
      const cast=q?.casts.find(c=>c.t<=t&&(c.end==null||t<c.end)&&c.key!=null);
      const key=boat?e.key:cast?.key??e.key;
      const dir=med?s.road.file.medic.dir:q?.dir;
      const m=slot===6&&q?r.build.moves.find(m=>m.name===e.name&&fr(m.at)===e.at):null;
      const skill=q?.casts.some(c=>c.t<=t&&(c.end==null||t<c.end));
      const shape=med?s.road.file.medic.shape:cast&&m?.core?m.core.active:skill?m?.active:m?.idle;
      const glyph=boat?'船':dir==null?'核':P.ARROW[dir];
      marks.push({name:e.name,key,pos:T.cell(key),glyph,shape,med,boat});
    }
    const cursor=window.LensSermonBind.point(view,t);
    const p=U.walk(ctx,cursor?.age??(U.advance(k,t)-(guard?.holds||[]).reduce((n,q)=>n+Math.max(0,Math.min(q.end,t)-q.t),0)));
    const mobile=t>=k.open&&t<k.ko&&p&&!p.hidden;
    const visible=mobile?p.pos:t<k.open?U.position(ctx,k,t):null;
    const live=r.fires.patients.filter(q=>q.t<=t&&t<q.stop);
    return {marks,cups,live,position:visible,leak:r.leak!=null&&t>=r.leak,status:cursor?.kind};
  }
  function tile(name,t){
    if(slot===6&&flight.tile(name,t)){paint(false,true);return;}
    if(slot===5)chain.tile(name,t);
    paint(false,true);
  }
  function legend(t,focus){
    const view=active(),r=view.result;
    const cup=slot===6?flight.legend(t,focus):slot===5&&chain.guardGraph(t);
    if(cup)return cup;
    if(slot===5&&view.ending&&t>=view.set.z.k.ko)return chain.legend(t,focus);
    const next=(view.events||events).find(q=>q.t>t);
    const mark=focus&&state(t)?.marks.find(p=>S.coord(p.pos)===focus);
    const k=view.set.z.k;
    let i=r.rows.findIndex(q=>q.a<=t&&t<q.b);
    const boat=k.trips.find(w=>t>=w.start&&t<w.stop);
    if(i<0)i=boat?.i??0;
    const hits=r.strikes.filter(q=>q.t<=t&&q.i===i),cur=r.rows[i];
    const value=hits.at(-1)?.total??0;
    const charge=mark?esc(mark.name)+' '+focus:next?ft(next.t)+' '+esc(next.name||'命中血线'):'本段结束';
    const aid=cur.i&&r.first!=null&&r.first<cur.i?'假设':'';
    const title=t<k.open?'解禁前 '+ft(k.open-t):aid+'到 '+stages[i];
    const line=t<k.open?'布防':boat?'莲座在途 · 无敌':'命中 '+hits.length+' 段';
    const html=`<div class="sTime"><b>${title}</b><span>${num(value)} / ${num(cur.target)}</span><span class="sSpace"></span>${line}</div>
       <div class="sTime"><span>${mark?'所选':'下一步'}　${charge}</span><span class="sSpace"></span>
       ${btn('light','',cfg.light?'隐藏火区':'显示火区',cfg.light)}</div>`;
    if(slot===5&&chain.active())return {html,fast:chain.shortcuts()};
    if(view.path)return {html,fast:continuation.shortcuts()};
    return {html,fast:at(k.open,null,'解禁')+r.rows.map(q=>at(q.met??q.b-1,null,stages[q.i]+(q.met==null?' 检查':''))).join('')};
  }
  return {clear,bind,enter,panel,action,edit,state,legend,tile,summary,active,continueToHalf:()=>{slot=4;},
    continueToEnd:()=>{slot=5;settings.helpers=3;},continueToAir:()=>{slot=6;preset=true;settings.helpers=3;}};
};
