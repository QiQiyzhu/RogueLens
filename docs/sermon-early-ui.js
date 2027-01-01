'use strict';
window.LensSermonEarlyUI=function({$,esc,btn,number,select,group,part,stats,note,warn,num,ft,sec,move,paint,swap}){

  const U=window.LensSermon,E=window.LensSermonEarly,Y=window.LensSermonSky,C=window.LensSermonCup;
  const S=window.LensSchedule,T=window.LensTransit,N=window.LensSermonRun,P=window.LensPlanner;
  const {fr,FPS}=window.LensFerry;
  const panels=['操作','地面怪','受击','阵雷','调阵','复测'];
  const coord=k=>k==null?'':S.coord(T.cell(k));
  const key=s=>T.tileKey([Number(s.slice(1))-1,s.charCodeAt(0)-65]);
  const jump=(t,k,text,style='')=>btn('eaAt',t+'/'+(k??''),text||ft(t),false,style);
  const compact=n=>n>=10000?Number((n/10000).toFixed(2))+' 万':num(n);
  const role=name=>name+' S'+E.skill(name);
  const unitTitle=q=>q.order+' · '+q.kind+'　'+S.coord(q.from)+' → '+S.coord(q.slot.r.end);
  const code=i=>String(i+1).padStart(2,'0');
  let input,model,source,demo,p,main,variant,missing,pane,plan,controls,cur,records,activeIndex;
  let busy,task,worker,failed,result,options,forecast,index,choice,enemy,track,rows,matches;
  function abort(){
    task={};busy=0;worker?.terminate();worker=null;
  }
  function clear(){
    abort();input=model=source=p=main=plan=controls=cur=records=result=null;
    pane=variant=forecast=choice=index=0;enemy=null;activeIndex=-1;track=0;
    demo=failed='';rows=[];matches=null;
  }
  clear();
  function bind(ctx,z,opts,state,example){
    clear();input={ctx,z,opts};source=state;demo=example;
  }
  function direct(){
    return {street:{wind:controls.wind,flight:controls.flight},roundUp:controls.roundUp,
      bolts:E.bolts(model,controls.cells,controls.merge)};
  }
  function attach(batch=null){
    activeIndex=batch??-1;
    cur=activeIndex<0?direct():E.draw(model,records[batch].seed,options);
    p=activeIndex<0?main:E.simulate(model,plan,cur);
    result=E.metric(p);
    if(!p.ok){rows=[];enemy=null;return;}
    rows=p.e.group.filter(a=>a.slot.at<=p.e.until);
    enemy=rows.find(q=>q.code===result.code)||rows[index]||rows[0];
    index=rows.indexOf(enemy);
  }
  function update(){
    abort();failed='';records=matches=null;
    main=E.simulate(model,plan,direct());attach();
  }
  function choose(i){
    const cell=E.select(model,i);
    variant=i;missing=cell.missing;plan=cell.rows;
    index=choice=track=0;update();
  }
  function enter(){
    if(!model){
      model=E.desk(input);
      controls={cells:E.times(model).map(()=>[]),wind:12,flight:9,roundUp:false,merge:false};
      choose(source.ore>=85?1:0);
    }
    const when=p.ok?E.actions(p).find(v=>v.name==='逻各斯'&&v.type==='cast'):null;
    const t=when?.t??Math.min(model.end-1,fr(20));
    move(t,coord(when?.key));return t;
  }
  function run(){
    abort();failed='';records=null;attach();busy=1;
    const ticket=task;
    const seeds=E.samples(32);
    options={weather:true,cells:controls.cells.map(a=>a.slice()),merge:controls.merge};
    const data={...input,options,plan,seeds};
    function done(rows){
      if(ticket!==task)return;
      abort();
      if(!rows)failed='复测未完成，请重试。';
      else records=rows;
      paint(true);
    }
    function progress(n){
      if(ticket!==task)return;
      busy=n+1;
      const bar=$('eaBar');
      if(bar)bar.value=n;
    }
    function local(){
      if(ticket!==task)return;
      worker?.terminate();worker=null;
      const series=[];
      function step(){
        if(ticket!==task)return;
        try{
          series.push(E.check(model,plan,options,seeds[series.length]));
          if(series.length===seeds.length){done(series);return;}
          progress(series.length);setTimeout(step,0);
        }catch{done(null);}
      }
      setTimeout(step,15);
    }
    try{
      const rev=document.querySelector('script[src^="sermon-early-ui.js"]')?.src.match(/\?v=[a-f0-9]{12}$/)?.[0]||'';
      worker=new Worker('sermon-worker.js'+rev);
      worker.onmessage=({data})=>{
        if(ticket!==task)return;
        if(data.info)progress(data.info.at);
        else if(data.report)done(data.report.rows);
        else local();
      };
      worker.onerror=e=>{e.preventDefault();local();};
      worker.postMessage({early:data});
    }catch{local();}
  }

  function title(){
    if(!p?.ok)return '先核对可用卡片';
    if(!plan.length)return '未部署 · 查看原始路线';
    if(result.ok)return '现身前零漏 · 无人倒下';
    if(result.when!=null&&(result.first==null||result.when<result.first))return ft(result.when)+'　'+result.who+'倒下';
    return ft(result.first)+'　首只进门';
  }
  function headline(){
    const a=activeIndex>=0?'复测 '+code(activeIndex):variant<0?'自定时刻':E.plans()[variant].name;
    return `<div class="eaTop ${result.ok?'':'eaRisk'}">
      <div><strong>${title()}</strong>${btn(activeIndex<0?'eaTab':'eaHome',activeIndex<0?4:'',a+(activeIndex>=0?'　返回':''))}</div>
      ${p.ok?stats([['地面出场',p.total],['已击倒',p.e.down],['已进门',p.e.arrivals],['仍在场',p.left]]):warn(esc(p.reason))}
      <div><span>${ft(model.end)} 奎隆现身前截止</span><span>${p.ok?'扣 '+p.cost+' 生命 · 倒下 '+p.deaths.length+' 人':''}</span></div>
    </div>`;
  }
  function line(t,k,title,detail,style=''){
    return jump(t,k,`<time>${sec(t)}s</time><b>${esc(title)}</b><small>${esc(detail)}</small>`,'eaStep '+style);
  }
  function steps(){
    const a=E.actions(p);
    const list=a.filter(e=>e.type!=='auto').map(e=>{
      const drop=e.type==='drop';
      const detail=drop?e.price+' 费 · 余 '+Number(e.bank.toFixed(1)):
        model.cards.get(e.name)?.u.skill?.name||'开技能';
      return line(e.t,e.key,drop?e.name+' '+e.label:'开 '+e.name,detail,drop?'':'eaSkill');
    });
    const auto=a.filter(q=>q.type==='auto');
    const ferry=p.build.rows.filter(q=>q.depart).map(q=>q.name+' '+q.label);
    const first=result.first!=null?btn('eaFirst','','查第一只漏怪'):result.when!=null?
      btn('eaTab',2,'查首次倒下'):btn('eaLast','','查余下 '+p.left+' 只');
    return `${part('按一倍速操作',first)}
      <div class="eaList">${list.join('')}</div>
      ${auto.length?note(auto.map(v=>v.name+' '+ft(v.t)).join('、')+' 自动开技。'):''}
      ${ferry.length?note(esc(ferry.join('、'))+' 在船道。压到 75% 前核对乘客，避免误上船。'):''}
      ${note('按实际费用推迟落地。点操作行看绿色射程，点地图查当前占位。')}
      ${part('适用范围')}
      ${note('从空场开局，沿用编队练度。地面只算现身前的阿咬和妒。前摇和弹速采用估计，未计逻各斯消弹、能天使分给队友的祝福、后续船次和首领交火。')}
      ${note('未选中的雷区不扣血。点「阵雷」录入画面里的预警，点「复测」查看时间与落点变化。')}`;
  }
  function aim(i,t){
    const q=rows[i];
    if(!q)return;
    index=i;enemy=q;
    const a=p.e.spells.find(h=>h.code===q.code);
    const b=p.e.hits.find(h=>h.code===q.code);
    move(t??a?.t??b?.t??q.slot.at,'');
  }
  const left=q=>q.arrival==null&&q.death==null;
  const drawMob=q=>q.arrival!=null?'进门':q.death!=null?'击倒':'在场';
  function mobs(){
    const list=['全部','阿咬','妒','在场','进门'];
    const choose=(q,i)=>{
      const state=drawMob(q);
      if(track&&q.kind!==list[track]&&state!==list[track])return '';
      return btn('eaPick',i,`<b>${code(i)} ${q.kind}</b><small>${S.coord(q.from)} · ${state}</small>`,enemy===q,'eaOne '+(q.arrival!=null?'eaLost':left(q)?'eaLive':''));
    };
    const picks=rows.map(choose).join('');
    const filters=group('eaFilter',list,track);
    const q=enemy;
    if(!q||!picks)return filters+note('当前没有符合条件的敌人。');
    const listA=p.e.hits.filter(h=>h.code===q.code),listB=p.e.spells.filter(h=>h.code===q.code);
    const first=listA[0],end=q.arrival??q.death??p.e.until;
    const timeline=listB.map(a=>line(a.t,a.key,'瞄准 '+a.name+' · '+coord(a.key),
      a.damage==null?a.state:ft(a.land)+'　−'+num(a.damage),a.died?'eaLost':'')).join('');
    const keys=new Map();
    for(const h of listA){
      if(!keys.has(h.name))keys.set(h.name,{...h,sum:0,binds:0});
      const b=keys.get(h.name);b.sum+=h.amount;b.binds+=+(h.hold>0);
    }
    const hits=[...keys.values()].map(a=>line(a.t,a.source,a.name+(a.binds?' · 束缚 '+a.binds+' 次':''),'合计 '+num(a.sum))).join('');
    return `${filters}<div class="eaGrid">${picks}</div>
      ${part(unitTitle(q),jump(q.slot.at,null,'看出场'))}
      ${stats([['出场 / 秒',sec(q.slot.at)],['初始生命',compact(q.initial)],['杯代偿',compact(q.absorbed)],[drawMob(q)+' / 秒',sec(end)]])}
      <div class="sInline">${first?jump(first.t,first.source,'首次命中'):''}
        ${jump(end,null,q.arrival!=null?'查进门':q.death!=null?'查击倒':'现身前一帧')}
        ${jump(Math.max(q.slot.at,end-30),null,'提前一秒')}</div>
      ${note(q.slot.r.enemy.name+'，攻 '+num(q.slot.r.enemy.power)+'，防 '+num(q.slot.r.enemy.armor)+'，抗 '+q.slot.r.enemy.resistance+
        '。'+(q.arrival!=null?'进门剩 '+num(q.life)+' 生命。':q.death!=null?'最后一击来自'+esc(q.killer)+'。':'截止时剩 '+num(q.life)+' 生命。'))}
      ${timeline?part(q.kind==='妒'?'抬手 → 法弹命中':'接触 → 近战受击')+timeline:''}
      ${hits?part('谁打到了它 · 点首次命中')+hits:note('在这段时间内没有受到直接伤害。')}`;
  }
  function survival(){
    const list=E.agenda(p);
    const any=p.deaths[0];
    const button=any?jump(any.t,p.build.rows.find(a=>a.name===any.name)?.key,'首位倒下'):btn('eaTab',3,'查落雷');
    const team=p.build.rows.map(v=>{
      const at=list.filter(h=>h.name===v.name);
      const worst=at.reduce((a,h)=>!a||a.hp>h.hp?h:a,null);
      const c=model.cards.get(v.name);
      const level='精'+c.u.c.phase+' · Lv.'+c.u.c.level;
      return line(worst?.t??v.at,v.key,v.name+' '+v.label+'　'+level,
        worst?'最低 '+num(worst.hp):'无受击',worst?.died?'eaLost':'');
    }).join('');
    const events=list.map(v=>line(v.t,v.key,v.name+' ← '+v.source,
      (v.avoid?'闪避':'−'+num(v.damage))+'　余 '+num(v.hp),v.died?'eaLost':'')).join('');
    return `${part('最危险的一击',button)}${team}
      ${note('最低值按每次受击后记录。未启用随机复测时不计闪避收益。')}${part('按命中时刻查看')}
      ${events||note('暂无受击记录。')}`;
  }

  function remedy(){
    if(activeIndex>=0||!p.ok)return null;
    const t=cur.bolts[forecast]?.t;
    return t==null?null:E.repair(model,plan,cur,p,t);
  }
  function beam(){
    if(pane!==3||!p?.ok)return null;
    const cells=cur.bolts[forecast]?.cells||[];
    const snap=p.e.bolts[forecast]?.snapshot||[];
    function mark(k){
      const center=cells.includes(k),n=cells.filter(a=>N.covers(k,a)).length;
      const same=snap.filter(q=>q.key===k&&q.type==='ally');
      const hot=same.some(q=>q.down),injured=same.some(q=>q.raw);
      const cl=[center?'sbMark':'',n?'sbCross'+n:'',hot?'sbHot':injured?'sbLoss':''].join(' ');
      const info=(center?' 预警中心':'')+(n?' 覆盖 '+n+' 次':'');
      return {center,n,hot,injured,cl,info};
    }
    return {mark};
  }
  function storms(){
    const stamps=cur.bolts;
    const b=stamps[forecast];
    if(!b)return note('这段时间没有预警。');
    const {warning,t,cells}=b;
    const snap=p.e.bolts.find(q=>q.t===t)?.snapshot||[];
    const targets=snap.filter(q=>q.n);
    const list=targets.map(q=>line(t,q.key,q.name+' '+coord(q.key)+' × '+q.n,
      '−'+num(q.raw)+'　余 '+num(q.after),q.down?'eaLost':'')).join('');
    const a=remedy();
    const active=activeIndex>=0;
    let advice='';
    if(a){
      const v=E.metric(a.next);
      const worth=v.lost<result.lost&&v.cost<=result.cost||v.cost<result.cost&&v.lost<=result.lost;
      const change=a.changed.map(x=>x.name+'延至 '+ft(x.at)).join('，');
      advice=part('预警后还能改的操作',worth?btn('eaSafe','','按此延后'):'' )+
        note(change+'。重算后进门扣 '+v.cost+' 生命，倒下 '+v.lost+' 人。'+(worth?'此前操作保持不变。':'目前没有明确改善。'));
    }else if(targets.some(v=>v.type==='ally'&&v.down)){
      advice=warn('预警时已经在场，无法靠晚下这张卡挽回。请另备替补。');
    }
    return `${group('eaStorm',stamps.map(b=>sec(b.t)+' 秒'),forecast)}
      ${part(ft(warning)+' 预警 → '+ft(t)+' 落雷',jump(t,null,'看命中'))}
      ${note(active?'当前在复看抽样。回到原排法可点选预警格。':'点地图选 1 到 3 个中心，再点一次取消。地图外或对这一侧无影响的预警可以不填。')}
      <div class="sInline">${cells.length?cells.map(k=>btn('eaCell',coord(k),coord(k),true)).join(''):'<span>尚未标记中心</span>'}
      ${active?btn('eaHome','','返回原排法'):btn('eaClear','','清空本轮')+btn('eaMerge','',controls.merge?'重叠只计一次':'重叠分别扣血',controls.merge)}</div>
      ${part('十字范围内每次 1,500 真伤')}${list||note('没有覆盖到场上单位。')}${advice}
      ${!active&&plan.some(q=>q.name==='逻各斯'&&q.label.startsWith('E6'))?
        part('双雷示例',btn('eaDouble','','试 E5、E6 双雷'))+note('仅改这份模拟。先看 35 秒下逻各斯的后果，再试等雷落下。'):''}`;
  }
  function compare(){
    if(matches)return matches;
    const opts=direct();
    matches=E.plans().map((label,i)=>{
      const q=E.select(model,i);
      if(q.missing.length)return {name:q.name,reason:'缺 '+q.missing.map(role).join('、')};
      const c=E.simulate(model,q.rows,{...opts,trace:false});
      const status=E.metric(c);
      return {name:q.name,reason:status.fault||'',...status};
    });
    return matches;
  }
  function tune(){
    const panel=compare().map((row,i)=>btn('eaPlan',i,
      `<b>${esc(row.name)}</b><small>${row.reason?esc(row.reason):'扣 '+row.cost+' 生命 · 倒下 '+row.lost+' 人 · 在场 '+row.left+' 只'}</small>`,variant===i,'eaPlan')).join('');
    const options=plan.map((p,i)=>btn('eaCard',i,p.name,i===choice)).join('');
    const row=plan[choice],ref=row&&model.cards.get(row.name);
    const actor=ref?ref.u:null;
    const details=actor?note(esc(actor.name)+'　精'+actor.c.phase+' Lv.'+actor.c.level+'　'+esc(actor.skill?.name||'普通攻击')+
      '　攻 '+num(actor.v.atk)+'　防 '+num(actor.v.def)+'　抗 '+actor.v.res+'　生命 '+num(actor.v.hp)+'　'+actor.v.dp+' 费。'):'';
    const card=row?`<div class="eaInputs">${select('eaLabel','站位 · 朝向',[...ref.places.keys()],row.label)}
      ${number('eaDrop','最早部署 / 秒',0,95,row.at,.1)}
      ${ref.spec.manual||ref.medic?number('eaCast','首次开技 / 秒',0,180,row.press,.1):''}</div>`:'';
    const gear=source.relics.map(n=>esc(n)).join('、');
    return `${part('同一队伍与落雷 · 比较开局')}${panel}
      ${note('对空开局只保留最早四人。切换排法会覆盖手调时刻。')}
      ${part('调整站位和时刻')}<div class="sInline">${options}</div>${details}${card}
      ${row?note('按原先后顺序排队。费用或技力不足会顺延。部署与开技都可以填 0，届时按条件尽早执行。'):''}
      ${part('操作假设 · 每秒 30 帧')}
      <div class="eaInputs">${number('eaWind','敌方前摇 / 帧',0,60,controls.wind)}${number('eaFlight','法弹飞行 / 帧',0,60,controls.flight)}</div>
      <div class="sInline">${btn('eaRound','',controls.roundUp?'间隔向上取帧':'间隔就近取帧',controls.roundUp)}
      ${btn('eaTab',0,'查看新时刻')}</div>
      ${part('编队条件')}${note('起始 '+model.set.dp+' 费 · '+model.set.seats+' 个部署位。'+(gear||'未选藏品'))}
      ${demo?`<div class="sInline">${btn('eaPack',40,'40 锭 · 6 件')}${btn('eaPack',60,'60 锭 · 6 件')}${btn('eaPack',90,'90 锭 · 11 件')}</div>`:''}`;
  }
  function study(){
    if(busy)return `${part('逐组复算攻击和落雷',btn('eaCancel','','停止'))}<progress id="eaBar" value="${busy-1}" max="32"></progress>`;
    let block='';
    if(records){
      const wins=records.filter(a=>a.ok).length;
      const faults=records.filter(a=>a.fault).length;
      const drops=records.filter(a=>a.cost>0).length;
      const fall=records.filter(a=>a.lost>0).length;
      const items=records.map((q,i)=>btn('eaCase',i,'<b>'+code(i)+'</b><small>'+(q.ok?'守住':q.fault?'卡费':q.who?'倒下':'进门')+'</small>',
        activeIndex===i,'eaOne '+(!q.ok?'eaLost':''))).join('');
      block=stats([['守住',wins+' / '+records.length],['进门',drops],['倒下',fall],['排不出',faults]])+
        note('点编号回看当时的位置、掉血和三轮预警。“守住”需零漏且无人倒下，截止时仍可能有在场敌人。')+
        `<div class="eaGrid eaCases">${items}</div>`;
    }
    const sample=activeIndex>=0?note('样本 '+code(activeIndex)+' · 开技反应 '+ft(fr(cur.delay))+'，前摇 '+cur.street.wind+
      ' 帧，法弹 '+cur.street.flight+' 帧。'+(cur.roundUp?'间隔向上取帧。':'间隔就近取帧。')):'';
    return `${part('32 组合成条件',btn('eaRun','',records?'重新复测':'开始复测'))}${failed?warn(failed):''}
      ${sample}${block}${note('从当前时刻表抽样，每人落地晚 0–0.67 秒，开技反应 0–0.8 秒。改变法弹、前摇、攻击间隔取帧、束缚、闪避和额外攻击。')}
      ${note('已标雷区保持不变，其余轮次从含屏外的 200 格中等权抽 3 格作为压力测试。未取得官方抽样权重。')}
      ${note('相同输入可复现。样本只覆盖开局，不能据此估计整局胜率。')}`;
  }

  function panel(){
    if(!model)enter();
    const absent=missing.length?warn('缺少匹配的 '+missing.map(role).join('、')+'，当前只用其余卡片。'+
      (demo?'':btn('eaPack',60,'试五人示例'))):'';
    const read=activeIndex>=0&&pane===4?note('调阵将退出抽样，恢复手动预警。'):'';
    return `<div class="eaPanel">${headline()}${group('eaTab',panels,pane)}${absent}${read}
      ${!p.ok&&pane!==4&&pane!==5?btn('eaTab',4,'核对卡片和位置'):[steps,mobs,survival,storms,tune,study][pane]()}</div>`;
  }
  function toEnemy(kind){
    pane=1;track=kind;let i;
    if(kind===4)i=rows.findIndex(q=>q.code===result.code);
    else if(kind===3)i=rows.findIndex(left);
    else i=rows.findIndex(q=>!kind||q.kind===(kind===1?'阿咬':'妒'));
    if(i>=0)aim(i,kind===4?rows[i].arrival:kind===3?p.e.until:null);
  }
  function switchBolt(i){
    const item=cur.bolts[i];
    if(item){
      pane=3;forecast=i;move(item.t,'');
    }
  }
  function highlight(i){
    attach(i);
    if(!p.ok)return;
    if(result.first!=null&&(result.when==null||result.first<=result.when))toEnemy(4);
    else if(result.when!=null){
      pane=2;move(result.when,coord(p.build.rows.find(q=>q.name===result.who)?.key));
    }else move(model.end-1,'');
  }
  function action(k,v){
    if(!k.startsWith('ea'))return false;
    const i=+v;
    let reset=false;
    if(k==='eaAt'){
      const [t,x]=v.split('/');
      move(+t,x?coord(+x):'');paint(false,true);return true;
    }
    if(k==='eaPack'){swap(i);return true;}
    if(k==='eaPlan'){choose(i);reset=true;enter();}
    if(k==='eaCard')choice=i;
    if(k==='eaTab'){
      pane=i;reset=true;
      if(p.ok&&i===1){
        if(result.first!=null)toEnemy(4);
        else{track=0;aim(Math.max(index,0));}
      }
      if(i===3)switchBolt(forecast);
    }
    if(k==='eaFilter')toEnemy(i);
    if(k==='eaPick')aim(i);
    if(k==='eaLast'){toEnemy(3);reset=true;}
    if(k==='eaFirst'){toEnemy(4);reset=true;}
    if(k==='eaStorm'){switchBolt(i);reset=true;}
    if(k==='eaDouble'){
      controls.cells[0]=[260,261];controls.merge=false;
      for(const r of plan)if(r.name==='逻各斯')r.at=35;
      variant=-1;update();switchBolt(0);reset=true;
    }
    if(k==='eaMerge'){controls.merge=!controls.merge;update();}
    if(k==='eaClear'){controls.cells[forecast]=[];update();}
    if(k==='eaCell')return tile(v);
    if(k==='eaSafe'){
      const a=remedy();
      if(a){
        plan=a.rows;variant=-1;update();reset=true;
        move(a.changed[0].at,coord(a.changed[0].key));
      }
    }
    if(k==='eaRound'){controls.roundUp=!controls.roundUp;update();}
    if(k==='eaRun')run();
    if(k==='eaCancel')abort();
    if(k==='eaCase'){highlight(i);reset=true;}
    if(k==='eaHome'){attach();reset=true;enter();}
    paint(reset);return true;
  }
  function edit(k,v){
    if(!k.startsWith('ea'))return false;
    if(k==='eaWind')controls.wind=v;
    if(k==='eaFlight')controls.flight=v;
    const prop={eaLabel:'label',eaDrop:'at',eaCast:'press'}[k];
    if(prop&&plan[choice]){
      plan[choice][prop]=v;variant=-1;
    }
    update();
    const row=p.build.rows[choice];
    if(prop&&row)move(row.at,coord(row.key));
    paint(false);return true;
  }
  function tile(id,t){
    if(pane===3){
      if(activeIndex>=0)return true;
      const n=key(id),cells=controls.cells[forecast];
      if(!cells)return true;
      const j=cells.indexOf(n);
      if(j>=0)cells.splice(j,1);
      else if(cells.length<3)cells.push(n);
      else return true;
      update();switchBolt(forecast);paint(false);
      return true;
    }
    if(p.ok){
      const place=state(t).marks.find(q=>coord(q.key)===id);
      const n=rows.findIndex(q=>{
        const pos=Y.position(q,t);
        return pos&&coord(C.tile(pos))===id;
      });
      if(n>=0&&!place){
        track=0;pane=1;aim(n,t);paint(true);return true;
      }
    }
    paint(false,true);return true;
  }
  function state(t){
    const {ctx,z}=model.set;
    const position=U.position(ctx,z.k,t);
    const marks=[],shows=[],ids=new Set(),mobs=[];
    const cups={ids,shows,radius:C.RADIUS,shots:true};
    if(!p.ok)return null;
    for(const a of p.build.rows){
      if(a.at>t||p.deaths.some(h=>h.name===a.name&&h.t<=t))continue;
      const med=a.kind==='medic',m=med?p.build.medic:p.build.moves.find(q=>q.name===a.name);
      const hero=p.r.all.find(h=>h.name===a.name);
      const on=hero?.casts.some(h=>h.t<=t&&(h.end==null||h.end>t));
      const wide=med&&p.r.fires.cast!=null&&p.r.fires.cast<=t&&t<p.r.fires.end;
      const shape=med?wide?P.keys(ctx.board,m.u.active,m.pos,m.dir):m.shape:on?m.active:m.idle;
      marks.push({name:a.name,key:a.key,med,pos:m.pos,glyph:P.ARROW[m.dir],shape});
    }
    for(const q of p.r.shield.group){
      ids.add(q.slot.id);
      const pos=Y.position(q,t);
      if(pos&&q.death!==t)shows.push({code:q.code,pos});
    }
    let victim=null;
    for(const q of rows){
      ids.add(q.slot.id);
      const pos=Y.position(q,t);
      if(!pos||q.death===t)continue;
      const hot=pane===1&&q===enemy;
      mobs.push({pos,hot,glyph:q.kind==='妒'?'妒':'咬'});
      if(hot)victim=p.e.spells.find(h=>h.code===q.code&&h.t<=t&&t<=(h.end??h.land));
    }
    const live=p.r.fires.patients.filter(q=>q.t<=t&&t<q.stop);
    const route=pane===1&&enemy?.slot.r;
    return {marks,cups,position,live,mobs,victim,route};
  }
  function legend(t,focus){
    if(!p.ok)return {html:warn(esc(p.reason)),fast:''};
    const visible=rows.filter(q=>q.slot.at<=t);
    const down=visible.filter(q=>q.death!=null&&q.death<=t);
    const leak=visible.filter(q=>q.arrival!=null&&q.arrival<=t);
    const title='地面出场 '+visible.length+' · 击倒 '+down.length+' · 进门 '+leak.length;
    const next=E.actions(p).find(v=>v.t>t&&v.type!=='auto');
    let item=focus&&state(t).marks.find(q=>coord(q.key)===focus);
    let right=item?item.name+' '+focus:'地面在场 '+(visible.length-down.length-leak.length);
    let line=next?'下一步　'+ft(next.t)+' '+(next.type==='cast'?'开 '+next.name:next.name+' '+next.label):'核对在场敌人，再看首船';
    if(pane===1&&enemy){
      const q=enemy,h=p.e.hits.findLast(v=>v.code===q.code&&v.t<=t);
      const state=q.slot.at>t?'未出场':q.arrival!=null&&q.arrival<=t?'进门':
        q.death!=null&&q.death<=t?'击倒':'剩 '+compact(h?.left??q.initial);
      right='第 '+q.order+' 只 · '+state;
      line=unitTitle(q)+(h?'　'+h.name+' −'+num(h.amount):'　'+ft(q.slot.at)+' 出场');
    }else if(pane===3){
      const b=cur.bolts[forecast];
      if(b)line=ft(b.warning)+' 预警　'+ft(b.t)+' 落雷　'+(b.cells.map(coord).join('、')||'点地图选中心');
    }else if(pane===2){
      const a=E.agenda(p).findLast(v=>v.t<=t&&(!item||v.name===item.name));
      if(a)line=ft(a.t)+'　'+a.name+' 受 '+a.source+' 伤害 '+num(a.damage)+'，余 '+num(a.hp);
    }
    const html=`<div class="sTime"><b>${title}</b><span class="sSpace"></span><span>${esc(right)}</span></div>
      <div class="sTime"><span>${esc(line)}</span></div>`;
    const fast=(result.first!=null?btn('eaFirst','','首次进门'):jump(rows[0]?.slot.at||0,null,'首只出场'))+
      cur.bolts.map((a,i)=>btn('eaStorm',i,sec(a.t)+'s 雷',pane===3&&forecast===i)).join('')+
      btn('eaLast','','现身前');
    return {html,fast};
  }
  const summary=()=>title()+' · '+(activeIndex>=0?'合成样本 '+code(activeIndex):cur.bolts.some(q=>q.cells.length)?'已按标记落雷':'未标记雷区')+' · 未计后续交火';
  const active=()=>model?{set:model.set,cap:model.end-1}:null;
  return {bind,enter,clear,action,edit,panel,active,state,legend,summary,tile,beam};
};
