'use strict';
window.LensSermonRunUI=function({$,esc,btn,number,check,stats,part,note,warn,fmt,sec,ft,pct,num,draw,move,change}){
  const N=window.LensSermonRun,F=window.LensFerry,T=window.LensTransit,S=window.LensSchedule;
  const {fr}=F,P=window.LensPlanner;
  const presets=['“文明的存续”','光环','《第二经济改革法》','骑士戒律·新编','医者-妙手'];
  const toggles=[...presets,'金酒之杯','《大静谧》','“复仇者”','“苦痛的快乐”'];
  const stamp=t=>(t>0?'+':t<0?'−':'')+ft(Math.abs(t));
  const pages={moves:'操作',damage:'伤害',test:'容错',params:'条件'};
  const box=$('sermonBoard');
  const group=(key,items,current)=>`<div class="sSwitch">${items.map(([v,s])=>btn(key,v,s,v===current)).join('')}</div>`;
  let source,ctx,z,options,report,pane,side,pick,job=0,worker,timer,failed=false,working=false;
  const selection=()=>report?.rows[side];
  const which=()=>selection()?.rows[pick];
  function stop(){
    ++job;clearTimeout(timer);
    worker?.terminate();worker=null;working=false;
    box.dataset.computing='false';
  }
  function clear(){
    stop();ctx=z=source=report=null;failed=false;
  }
  function init(){
    clear();
    options={wave:true,credit:true,wait:false,tap:.3,spacing:.8,wind:1,skip:[],reserve:0,
      roundUp:false,fresh:false,treatOnly:false};
    pane='moves';side=0;pick=0;
  }
  function bind(scene,record,data,cfg){
    if(z===record)return;
    clear();
    ctx=scene;z=record;source=data;
    options={...options,rate:cfg.rate,every:cfg.every,uptime:cfg.uptime,chain:cfg.chain,
      sheet:{active:cfg.active,offsets:cfg.offsets,land:cfg.land}};
    pick=side=0;
  }
  function invalidate(){
    stop();report=null;failed=false;pick=side=0;
  }
  function start(){
    if(!ctx||working||report||failed||!z.final.length)return;
    stop();
    const id=job;
    working=true;box.dataset.computing='true';
    const progress=info=>{
      if(id!==job||!$('sfProgress'))return;
      $('sfProgress').textContent=info.stage+' · 已比较 '+num(info.visits)+' 种排法';
      $('sfDamage').textContent=num(info.damage);
    };
    const done=value=>{
      if(id!==job||!box.open)return;
      stop();
      report=value;failed=!value;
      if(value)move(Math.min(z.k.debut+fr(20.5),z.k.debut+value.rows[0].until));
      draw(true);
    };
    const fallback=()=>{
      if(id!==job||!working)return;
      clearTimeout(timer);worker?.terminate();worker=null;
      // A local file may not have permission to construct a Worker.
      // Retain exactly the same search parameters in this mode.
      timer=setTimeout(()=>{
        if(id!==job)return;
        try{done(N.report(N.prepare(ctx,z,options),{},progress));}catch{done(null);}
      },32);
    };
    try{
      worker=new Worker('sermon-worker.js');
      worker.onmessage=e=>{
        if(e.data.info)progress(e.data.info);
        else if(e.data.failed)fallback();
        else done(e.data.report);
      };
      worker.onerror=e=>{e.preventDefault();fallback();};
      timer=setTimeout(fallback,75000);
      worker.postMessage({ctx,z,options});
    }catch{fallback();}
  }
  function current(t){
    const r=selection();
    if(!r)return null;
    const at=t-z.k.debut,now=Math.min(at,r.until);
    const segment=r.life.findLast(([q])=>q<=now);
    const hp=segment?.[1]??ctx.enemy.health;
    const done=r.fall!=null&&at>=r.fall;
    const live=r.patients.filter(p=>p.t<=now&&now<p.stop);
    const amount=F.D.fire.resistance**live.length;
    const next=r.actions.find(o=>o.t>at);
    const entries=r.actions.filter(q=>!q.manual&&q.t<=now)
      .map(q=>({t:q.t,value:-q.cost})).concat(r.income.filter(q=>q.t<=now).map(q=>({t:q.t,value:q.amount})));
    entries.sort((a,b)=>a.t-b.t||b.value-a.value);
    let dp=report.initial,last=-report.prelude;
    function advance(t){
      dp=Math.min(z.plan.cfg.wallet.cap,dp+Math.max(0,t-last)*report.rate/F.FPS);
      last=t;
    }
    for(const q of entries){advance(q.t);dp+=q.value;}
    advance(now);
    return {at,now,hp,live,done,amount,next,dp:Math.floor(dp+1e-7),over:at>r.until};
  }
  function stage(t){
    const r=selection();
    if(!r)return null;
    const now=t-z.k.debut;
    const list=[];
    for(const [i,p] of r.rows.entries()){
      const cast=p.casts.find(q=>q.start<=now&&now<q.stop);
      const deployed=now>=p.at&&(p.end==null||now<p.end);
      const shift=!!cast&&p.kind==='melt';
      const key=shift?p.core.key:p.key;
      const pos=shift?p.core.pos:p.pos;
      const glyph=i===pick&&!shift?P.ARROW[p.dir]:i+1;
      const shape=new Set(cast?p.active:p.idle);
      list.push({key,pos,deployed,cast,shift,i,glyph,shape,pick:i===pick,core:p.core,pastCore:p.casts.some(q=>q.start<=now)});
    }
    return list;
  }
  function lookup(v,t){
    const r=selection();
    if(!r||v.phase!==2)return t;
    const elapsed=t-z.k.debut;
    const q=r.threat.units.find(p=>p.name===v.r.enemy.name&&p.start===S.coord(v.r.start)&&p.at===v.at-z.k.debut);
    if(!q)return t;
    if(q.death!=null&&fr(q.death)<=elapsed)return null;
    return t-q.pauses.reduce((n,[a,b])=>n+Math.max(0,Math.min(b,elapsed+1)-a),0);
  }
  function graph(s){
    const r=selection();
    const x=t=>fmt(400*t/zDuration()),y=n=>fmt(68-64*n/ctx.enemy.health);
    const trend=r.life.map(([t,n])=>`${x(t)},${y(n)}`).join(' ');
    const keyT=Math.max(0,Math.min(zDuration(),s.at));
    const title=s.done?'首领击倒':s.at<0?'转场部署':s.over?'窗口结束':'奎隆剩余';
    return `<div class="sfHp"><div><b>${title}　${num(s.hp)}</b><span>${stamp(s.at)} · ${s.live.length} 团火</span></div>
      <svg viewBox="0 0 400 77" preserveAspectRatio="none" aria-label="奎隆生命曲线">
        ${[4,36,68].map(m=>`<path d="M0 ${m}H400" stroke="#344148"/>`).join('')}
        ${[10,20,30,40].filter(j=>fr(j)<zDuration()).map(j=>`<path d="M${x(fr(j))} 2V70" stroke="${j===20?'#b9825c':'#545459'}" stroke-dasharray="3 4"/>`).join('')}
        <polyline points="${trend}" fill="none" stroke="#87d9bb" stroke-linejoin="round" stroke-width="2.4"/>
        <path d="M${x(keyT)} 0V75" stroke="#ffe2b4" stroke-width="1.5"/>
        <circle cx="${x(Math.max(0,s.now))}" cy="${y(s.hp)}" r="3.6" fill="#ffe2b4"/></svg>
      <div><small>0 秒</small><small>第 20 秒增援</small><small>${ft(zDuration())}</small></div></div>`;
  }
  const zDuration=()=>z.k.goal-z.k.debut;
  const result=(left,fall)=>fall==null?'剩 '+num(left):ft(fr(fall))+' 击倒';
  function summary(){
    const r=selection();
    if(!r)return '';
    return (r.fall==null?'到终点剩 '+num(r.left):ft(r.fall)+' 击倒首领')+
      (r.rest?' · 尚有 '+r.rest+' 个增援':'')+(r.possible?' · '+r.possible+' 个事件未计':'')+' · 只算第二条生命';
  }


  function moves(){
    const r=selection();
    const plan=r.actions.map(q=>{
      const desc=q.manual?esc(q.skill):esc(q.label.split(' / ')[0]);
      const tail=q.manual?(q.t>q.wanted?'让出 '+ft(q.t-q.wanted):'开技能'):
        q.cost+' 费 · 余 '+Math.floor(q.bank+1e-8);
      return btn('fAction',q.i+'/'+q.t,`<span><strong>${esc(q.name)}</strong>　${desc}</span>
        <span><b>${stamp(q.t)}</b><small>${tail}</small></span>`,q.i===pick,'sLine');
    }).join('');
    const absent=z.final.filter(u=>!r.rows.some(p=>p.name===u.name)).map(u=>esc(u.name));
    return `${part('从奎隆现身起算',`<small>负数为现身前 · 净回费 ${fmt(report.rate)} / 秒</small>`)}
      <div class="sList sfEvents">${plan||note('当前条件下未找到可执行的操作。请检查费用和可用人员。')}</div>
      ${absent.length?note('未排入这轮输出的乘客有 '+absent.join('、')+'。'):''}
      ${note(`起手 ${fmt(report.initial)} 费，实际支出 ${r.cost} 费，命中回费 ${r.income.reduce((a,v)=>a+v.amount,0)} 费。`)}
      ${note('点操作行看对应时间与射程。位置数字按下场顺序标记。每次开技需等上一步操作完成。手动间隔 '+options.tap+' 秒。')}
      ${r.conservative?warn('回费时点与后续部署相互影响，已改用只花自然回复的方案。'):''}
      ${r.ignored.length?warn('费用或位置不足，已跳过 '+r.ignored.map(esc).join('、')):''}`;
  }
  function damage(){
    const r=selection(),p=which();
    const deaths=r.rows.filter(q=>q.dropped);
    return `${part('只统计对奎隆的伤害')}
      <div class="sList">${r.rows.map((q,i)=>btn('fSelect',i,
        `<span>${i+1}　${esc(q.name)} · ${esc(q.label)}<small>${q.dropped?ft(q.end)+' 退场':q.casts.length?'开技 '+q.casts.length+' 次':q.supported?'未开技':'只计普攻'}</small></span>
         <span><b>${num(q.damage)}</b><small>增援 ${num(q.side)}</small></span>
         <i style="width:${pct(q.damage/ctx.enemy.health)}"></i>`,i===pick,'sLine sfBand')).join('')}</div>
      ${p?`${part(esc(p.name)+' · '+esc(p.label))}
        ${stats([['物理',num(p.types.phys||0)],['法术',num(p.types.arts||0)],['真实与元素',num((p.types.true||0)+(p.types.element||0))]])}
        ${note(`首击 ${p.first==null?'无':stamp(p.first)}。${p.earned?'命中回费 '+p.earned+' 点。':''}${p.falls?'离场原因是 '+esc(p.falls)+'。':''}`)}`:''}
      ${part('首批两路增援',`<small>我方退场 ${deaths.length} 人</small>`)}
      ${r.threat.units.length?`<div class="sList">${r.threat.units.map(q=>btn('fTime',q.death!=null?fr(q.death):q.at,
        `<span>${esc(q.name)}　${q.start}</span><span>${q.death!=null?fmt(q.death)+' 秒击倒':q.at>r.until?'尚未出场':q.arrival!=null?'已到终点':'剩 '+num(q.remaining)}</span>`,false,'sLine')).join('')}</div>`:note('未计入首批增援。')}
      ${r.threat.shocks.length?`${part('受击明细')}<div class="sList">${r.threat.shocks.map(q=>btn('fTime',q.t,
        `<span>${ft(q.t)}　${esc(q.target)}<small>${esc(q.enemy)} · ${S.coord(T.cell(q.key))}</small></span><span>−${num(q.damage)}<small>${q.killed?'退场':'剩 '+num(q.hp)}</small></span>`,false,'sLine')).join('')}</div>`:''}
      ${r.harm.length?note('另有 '+r.harm.length+' 次尼卢火范围伤害。'):''}
      ${note('击倒首领或走到目标点就停止核算。'+(options.wave?'已计首批“盛怒”和“妒”的普通攻击。':'本次关闭了首批增援。')+'尚未模拟后续清场或下一艘莲座。')}`;
  }
  function test(){
    const {pairs,scenarios}=report;
    const baseline=report.rows[1];
    return `${part('固定同一排法，改一项条件')}
      <div class="sList">${scenarios.map(q=>`<div class="sfCase ${q.fall==null?'miss':'ok'}"><span>${q.title}</span><b>${result(q.left,q.fall)}</b></div>`).join('')}</div>
      ${part('24 组配对复测')}
      ${stats([['原排击倒',pairs.before.clears+' / 24'],['联排击倒',pairs.after.clears+' / 24'],['联排最差余血',num(pairs.after.worst)]])}
      ${note('射程顺序原条件下'+(baseline.fall==null?'还剩 '+num(baseline.left)+' 生命。':ft(baseline.fall)+' 击倒。')+
        `复测有 ${pairs.gain} 组从未击倒变成击倒，${pairs.loss} 组相反。`)}
      ${note('以上均看联合排位。复测固定名单、格子、方向和等技能的时刻，交叉改变起手费、操作间隔、技能延迟、首批敌人前摇和随机落点。')}
      ${note('默认把攻击间隔换算成每秒 30 帧后四舍五入。向上取帧用于检查结论对一帧误差的敏感程度。')}
      ${warn('这些是人为设定的决战条件。只统计奎隆第二条生命，不统计整局胜率。')}
      ${note(`共比较 ${num(report.visits)} 种排法，另用预设变动重排 ${report.tested} 种候选。射程顺序沿用原排格，遇到冲突按可用射程替换。`)}`;
  }
  function params(){
    const price=options.dp??Math.min(z.plan.cfg.wallet.cap,z.plan.dp+z.plan.cfg.wallet.rate*sec(z.k.transfer-z.k.ko));
    return `${part('转场准备',btn('fRun','','重新试算',true))}
      ${note('修改后点「重新试算」。先按已送达的乘客和登船前的部署次数算再部署费用，进入无忧觉时重置冷却。')}
      <div class="sFields">
      ${number('sf_dp','转场可支配费',0,z.plan.cfg.wallet.cap,price)}
      ${number('sf_reserve','预留部署位',0,ctx.view.cap,options.reserve)}
      ${number('sf_tap','手动操作间隔（秒）',0,1.5,options.tap,.05)}
      ${number('sf_spacing','部署间隔（秒）',.5,4,options.spacing,.1)}
      ${number('sf_wind','增援首击前摇（秒）',.1,3,options.wind,.1)}
      ${number('sf_ore','源石锭',0,999,source.ore||0)}
      ${check('sf_credit','计先锋命中回费',options.credit)}
      ${check('sf_wait','等奎隆现身再部署',options.wait)}
      ${check('sf_wave','计首批两路增援',options.wave)}
      ${check('sf_roundUp','攻击间隔向上取帧',options.roundUp)}
      ${check('sf_treatOnly','Mon3tr 只普攻治疗',options.treatOnly)}
      ${check('sf_fresh','按首次部署费对照',options.fresh)}</div>
      ${part('参与决战的乘客')}
      <div class="sInline">${z.final.map(u=>btn('fWant',u.name,esc(u.name),!options.skip.includes(u.name))).join('')}</div>
      ${part('试算藏品',btn('fPreset','','高配示例'))}
      <div class="sInline">${toggles.map(n=>btn('fItem',n,esc(n),source.relics.includes(n))).join('')}</div>
      ${note('联排会同时考虑费用、开技、射程和首批接敌。默认避开奎隆行进格，不预支未来回费，只购买首个重构体。')}
      ${note('决战以无阻挡抵达时刻为限。尼卢火按这次部署动态计算。未模拟额外留人、落雷、伊内丝对奎隆的束缚和所有控制，忽略首批以后的操船与增援。')}
      ${note('按钮只影响本次推演。请在队伍页标记未送达者，回到校时页可改净回费。')}`;
  }
  function panel(){
    const nav=group('fPanel',Object.entries(pages),pane);
    if(pane==='params')return nav+params();
    if(!z.final.length)return nav+warn('还没有到达无忧觉的乘客。先在队伍页安排送船，或试用高配示例。')+
      `<div class="sInline">${btn('tab','crew','选乘客')}${btn('fPreset','','高配示例')}</div>`;
    if(!report){
      if(failed)return nav+warn('这组条件未能完成试算。请核对参战干员和可用费用。')+btn('fRun','','重新试算');
      start();
      return `${nav}<div class="sfLoading"><b id="sfProgress">正在检查射程、费用与增援…</b>
        <p>当前最高估算伤害　<span id="sfDamage">—</span></p>
        ${note('先比较单人站位，再组合出场顺序和开技时点。最后用不同条件复测。')}</div>`;
    }
    const r=selection();
    const line=group('fSide',report.labels.map((s,i)=>[i,s]),side);
    if(pane==='test')return nav+test();
    return `${nav}${line}
      ${stats([['对奎隆伤害',num(r.damage)],[r.fall==null?'终点剩余':'击倒时刻',r.fall==null?num(r.left):ft(r.fall)],['总支出',r.cost+' 费']])}
      ${r.fall!=null&&(r.rest||r.possible)?warn('只击倒首领。'+(r.rest?'场上还有 '+r.rest+' 个已计增援。':'')+(r.possible?'另有 '+r.possible+' 个事件未计。':'')):''}
      ${pane==='moves'?moves():damage()}`;
  }


  function action(key,v){
    if(!key.startsWith('f')||key==='face'||key==='fire'||key==='fast')return false;
    if(key==='fPanel'){pane=v;draw(true);return true;}
    if(key==='fRun'){invalidate();pane='moves';draw(true);return true;}
    if(key==='fPreset'){change('preset');return true;}
    if(key==='fWant'){
      options.skip=options.skip.includes(v)?options.skip.filter(n=>n!==v):options.skip.concat(v);
      invalidate();draw();return true;
    }
    if(key==='fItem'){change('item',v);return true;}
    if(!report)return true;
    if(key==='fSide'){side=+v;pick=0;move(z.k.debut+Math.min(fr(20.5),selection().until));draw(true);return true;}
    if(key==='fSelect'){
      pick=+v;
      const p=which();
      move(z.k.debut+(p.casts[0]?.start??p.first??p.at));draw();return true;
    }
    if(key==='fAction'){
      const [index,t]=v.split('/').map(Number);pick=index;
      move(z.k.debut+t);draw();return true;
    }
    if(key==='fTime'){move(z.k.debut+ +v);draw();return true;}
    return false;
  }
  function edit(k,v){
    if(!k.startsWith('sf_'))return false;
    const key=k.slice(3);
    if(key==='ore'){change('ore',v);return true;}
    options[key]=v;invalidate();draw();return true;
  }
  return {presets,bind,init,clear,start,action,edit,panel,selection,current,stage,graph,summary,lookup};
};
