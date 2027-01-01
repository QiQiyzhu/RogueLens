'use strict';
window.LensSermonRunUI=function({$,esc,btn,number,check,stats,part,note,warn,fmt,sec,ft,pct,num,draw,move,change,alter,hand}){
  const N=window.LensSermonRun,F=window.LensFerry,T=window.LensTransit,S=window.LensSchedule;
  const {fr}=F,P=window.LensPlanner;
  const presets=['“文明的存续”','光环','《第二经济改革法》','骑士戒律·新编','医者-妙手'];
  const toggles=[...presets,'金酒之杯','《大静谧》','“复仇者”','“苦痛的快乐”','统帅肖像','投币玩具','折戟-破釜沉舟','老近卫军之锋','损坏的左轮弹巢'];
  const stamp=t=>(t>0?'+':t<0?'−':'')+ft(Math.abs(t));
  const pages={moves:'操作',damage:'伤害',test:'容错',tail:'收尾',guide:'排阵',bolt:'阵雷',rear:'莲座',params:'条件'};
  const Y=window.LensSermonSweep;
  const box=$('sermonBoard');
  const group=(key,items,current)=>`<div class="sSwitch">${items.map(([v,s])=>btn(key,v,s,v===current)).join('')}</div>`;
  let source,ctx,z,options,report,pane,side,pick,job=0,worker,timer,failed=false,working=false;
  let tail,branch=0,details='steps',enemyId=0;
  let undoHand=null;
  let guide,planIndex=0,section='do',last='moves';
  let modelBase=true,demoBolt=false,demoLate=false;
  const lightning=window.LensSermonThunderUI({$,esc,btn,number,stats,part,note,warn,group,fmt,ft,stamp,num,
    verdict,move,draw,stop,start,busy:()=>working,moves});
  const rear=window.LensSermonRearUI({esc,btn,stats,part,note,warn,group,stamp,num,
    move,draw,stop,start,select:i=>{pick=i;},busy:()=>working,moves,change});
  const beam=()=>pane==='bolt'?lightning.map():null;
  const info=()=>pane==='rear'?rear.info():pane==='guide'||pane==='bolt'&&modelBase?guide:report;
  const basis=()=>modelBase?guide?.rows[planIndex]:report?.rows[side];
  const selection=()=>pane==='rear'?rear.current():pane==='bolt'?lightning.current()||basis():pane==='guide'?guide?.rows[planIndex]:
    pane==='tail'&&tail?tail.rows[branch]:report?.rows[side];
  const which=()=>selection()?.rows[pick];
  function stop(){
    ++job;clearTimeout(timer);
    worker?.terminate();worker=null;working=false;
    box.dataset.computing='false';
  }
  function clear(){
    lightning.reset();rear.reset();undoHand=null;
    stop();ctx=z=source=report=tail=guide=null;planIndex=0;section='do';failed=false;branch=0;details='steps';enemyId=0;
  }
  function init(end=false,storm=false,demo=false,late=false){
    clear();modelBase=true;demoBolt=demo;demoLate=late;
    options={card:{},bankLag:0,withhold:0,wave:true,credit:true,wait:false,tap:.3,spacing:.8,wind:1,skip:[],reserve:0,
      roundUp:false,fresh:false,treatOnly:false,reaction:1,slow:true,bindScale:1,inheritWait:false};
    pane=late?'rear':demo?'bolt':storm?'guide':end?'tail':'moves';last=pane;side=0;pick=0;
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
    lightning.reset();rear.reset();stop();report=tail=guide=null;planIndex=0;section='do';failed=false;pick=side=branch=enemyId=0;details='steps';
  }
  function start(finish=false){
    const expert=finish==='guide',bolt=finish?.task?finish:null,late=bolt?.task==='rear';
    if(!ctx||working||!bolt&&(expert?guide:finish?tail||!report:report)||failed||!z.final.length)return;
    const sweep=!bolt&&!expert&&finish?report.outline:null;
    const changes=expert?matchups():[];
    stop();
    const id=job;
    working=true;box.dataset.computing='true';
    const progress=info=>{
      if(id!==job)return;
      if(late){
        if($('srProgress'))$('srProgress').textContent=info.stage+' · '+num(info.visits)+' 次';
        return;
      }
      if(bolt){
        if($('sbProgress'))$('sbProgress').textContent=info.stage+' · '+num(info.visits)+' / '+num(info.total);
        return;
      }
      if(!$('sfProgress'))return;
      $('sfProgress').textContent=info.stage+' · 已比较 '+num(info.visits)+' 种排法';
      $('sfDamage').textContent=num(info.damage);
    };
    const done=value=>{
      if(id!==job||!box.open)return;
      stop();
      if(late){rear.complete(value);draw(true);return;}
      if(bolt){lightning.complete(bolt.task,value);draw();return;}
      if(expert)guide=value;
      else if(finish)tail=value;
      else report=value;
      failed=!value;
      if(value&&expert&&pane==='guide'&&value.rows.length)focusPlan();
      else if(value&&finish&&pane==='tail')focusFinish();
      else if(value&&!finish)move(Math.min(z.k.debut+fr(20.5),z.k.debut+value.rows[0].until));
      draw(true);
    };
    const fallback=()=>{
      if(id!==job||!working)return;
      clearTimeout(timer);worker?.terminate();worker=null;
      // A local file may not have permission to construct a Worker.
      // Retain exactly the same search parameters in this mode.
      timer=setTimeout(()=>{
        if(id!==job)return;
        try{
          const set=N.prepare(ctx,z,options);
          if(bolt){
            const B=window.LensSermonThunder;
            if(late){done(window.LensSermonRear.review(set,B.restore(set,bolt.plan),bolt.cfg,progress));return;}
            done(B[bolt.task](set,B.restore(set,bolt.plan),bolt.cfg,progress));return;
          }
          done(expert?window.LensSermonGuide.recommend(set,window.RLSermonGuideData,changes,progress):
            sweep?Y.recommend(set,Y.resolve(set,sweep),{},progress):N.report(set,{},progress));
        }catch{done(null);}
      },32);
    };
    try{
      const rev=document.querySelector('script[src^="sermon-run-ui.js"]')?.src.match(/\?v=[a-f0-9]{12}$/)?.[0]||'';
      worker=new Worker('sermon-worker.js'+rev);
      worker.onmessage=e=>{
        if(e.data.info)progress(e.data.info);
        else if(e.data.failed)fallback();
        else done(e.data.report);
      };
      worker.onerror=e=>{e.preventDefault();fallback();};
      timer=setTimeout(fallback,75000);
      worker.postMessage({ctx,z,options,sweep,guide:expert,changes,bolt});
    }catch{fallback();}
  }
  // The chained view uses its own re-timed ferry manifest and card prices.
  // Both views read the same hits, pauses, life curve and skill windows.
  function playback(get){
    function current(t){
      const {ctx,z,info,options,pick,r}=get();
      if(!r)return null;
      const at=t-z.k.debut,now=Math.min(at,r.until);
      const segment=r.life.findLast(([q])=>q<=now);
      const hp=segment?.[1]??ctx.enemy.health;
      const done=r.fall!=null&&at>=r.fall;
      const live=r.patients.filter(p=>p.t<=now&&now<p.stop);
      const amount=F.D.fire.resistance**live.length;
      const next=r.actions.find(o=>o.t>at&&(!r.rear||o.t<=r.rear.critical));
      const entries=r.actions.filter(q=>!q.manual&&q.t<=now)
        .map(q=>({t:q.t,value:-q.cost})).concat(r.income.filter(q=>q.t<=now&&options.credit!==false&&!r.conservative).map(q=>({t:q.t,value:q.amount})));
      entries.sort((a,b)=>a.t-b.t||b.value-a.value);
      let dp=info.initial,last=-info.prelude;
      function advance(t){
        dp=Math.min(z.plan.cfg.wallet.cap,dp+Math.max(0,t-last)*info.rate/F.FPS);
        last=t;
      }
      for(const q of entries){advance(q.t);dp=Math.min(z.plan.cfg.wallet.cap,dp+q.value);}
      advance(now);
      const left=r.released?r.threat.units.filter(q=>aliveAt(q,now)).length:0;
      return {at,now,hp,live,done,amount,next,left,dp:Math.floor(dp+1e-7),over:at>r.until};
    }
    function stage(t){
      const {ctx,z,info,options,pick,r}=get();
      if(!r)return null;
      const now=Math.min(t-z.k.debut,r.until);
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
      const {ctx,z,info,options,pick,r}=get();
      if(!r||v.phase!==2)return t;
      const elapsed=t-z.k.debut;
      if(r.rear&&v.r.enemy.name==='托生莲座')return null;
      if(r.fall!=null&&v.shift>z.k.debut+r.fall)return null;
      const q=r.threat.units.find(p=>!p.parent&&p.name===v.r.enemy.name&&p.start===S.coord(v.r.start)&&p.at===v.at-z.k.debut);
      if(!q)return t;
      if(!aliveAt(q,elapsed))return null;
      return t-q.pauses.reduce((n,[a,b])=>n+Math.max(0,Math.min(b,elapsed+1)-a),0);
    }
    function inFlight(t){
      const {ctx,z,info,options,pick,r}=get();
      if(!r?.released)return [];
      const now=Math.min(t-z.k.debut,r.until),out=[];
      if(r.threat.ride){
        const pos=window.LensSermonRear.seatPosition(ctx,r,now);
        if(pos)out.push({r:{id:'lateSeat',ride:true},pos});
      }
      for(const q of r.threat.units){
        if(!q.parent||!aliveAt(q,now))continue;
        const elapsed=now-q.pauses.reduce((n,[a,b])=>n+Math.max(0,Math.min(b,now+1)-a),0);
        const pos=window.LensSermon.where(q.route,elapsed);
        if(pos)out.push({r:{id:'shard'+q.id},pos});
      }
      return out;
    }
    return {current,stage,lookup,inFlight,selection:()=>get().r};
  }
  const {current,stage,lookup,inFlight}=playback(()=>({ctx,z,info:info(),options,pick,r:selection()}));
  function graph(s){
    const r=selection();
    if(r.sweep&&(!r.rear||r.released)&&(pane!=='guide'&&pane!=='bolt'||s.now>=fr(20)&&r.released))return tailGraph(s,r);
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
    if(r.rear)return rear.caption(r)+' · 只核算本次决战';
    if(r.sweep)return verdict(r.stats)+' · 只核算奎隆和首批增援';
    return (r.fall==null?'到终点剩 '+num(r.left):ft(r.fall)+' 击倒首领')+
      (r.rest?' · 尚有 '+r.rest+' 个增援':'')+(r.waiting?' · '+r.waiting+' 个待出场':'')+(r.possible?' · '+r.possible+' 个事件未计':'')+' · 只算第二条生命';
  }


  function aliveAt(q,t){
    return q.at<=t&&(q.death==null||t<fr(q.death))&&(q.arrival==null||t<fr(q.arrival));
  }
  function until(q){return q.death!=null?fr(q.death):q.arrival!=null?fr(q.arrival):null;}
  function focusFinish(){
    const r=selection();
    if(!r?.sweep)return;
    const action=r.actions.find(q=>q.t>r.fall&&q.manual);
    pick=action?.i??Math.max(0,r.rows.findIndex(p=>r.added.includes(p.name)));
    const problem=r.threat.units.find(q=>q.arrival!=null)||
      r.threat.units.slice().sort((a,b)=>(until(b)??r.until)-(until(a)??r.until))[0];
    enemyId=problem?.id||0;
    const at=action?.t??Math.max(r.fall||0,r.until-30);
    move(z.k.debut+Math.max(0,Math.min(at,r.until)));
  }
  function verdict(x){
    if(!x.down)return '奎隆到终点剩 '+num(x.hp);
    if(!x.arrived)return '首批触发前击倒奎隆';
    if(!x.total)return '未计入首批增援';
    const open=x.alive?' · 还有 '+x.alive+' 个未结算':'';
    if(x.entries)return '首批漏 '+x.transport+' 个 · 扣 '+x.entries+' 点目标生命'+open;
    if(!x.clears)return '到 '+ft(x.ended)+' 还有 '+x.alive+' 个未结算';
    return ft(x.ended)+' 清掉首批'+(x.pending?' · 后续已触发':'');
  }
  function hpAt(q,t){
    return Math.max(0,q.initial-q.ledger.reduce((n,v)=>n+(v.t<=t?v.n:0),0));
  }
  function tailGraph(s,r){
    const rows=r.threat.units.filter(q=>!q.parent);
    const start=Math.max(0,Math.min(fr(20),s.now));
    const end=Math.max(fr(25),r.until);
    const x=t=>fmt(65+310*Math.max(0,Math.min(1,(t-start)/(end-start))));
    const mark=x(s.now),height=Math.max(68,rows.length*16+4);
    const bands=rows.map((q,i)=>{
      const t=until(q)??r.until;
      const color=q.seat?'#83c5e0':q.arrival!=null?'#ed897c':q.death!=null?'#7bd3b2':'#e5bb78';
      const short=q.seat?'莲座':q.name.includes('妒')?'妒':q.name.includes('盛怒')?'盛怒':'新硎';
      const y=10+i*16;
      const hits=aliveAt(q,s.now)?Math.ceil(hpAt(q,s.now)*100/q.initial)+'%':s.now<q.at?'等':q.arrival!=null?(q.seat?'出':'漏'):'倒';
      return `<text x="0" y="${y+3}">${q.start} ${short}</text>
        <path d="M${x(q.at)} ${y}H${x(t)}" stroke="${color}" stroke-opacity=".35" stroke-width="7"/>
        <path d="M${x(q.at)} ${y}H${x(Math.max(q.at,Math.min(t,s.now)))}" stroke="${color}" stroke-width="7"/>
        <circle cx="${x(t)}" cy="${y}" r="3.5" fill="${color}"/>
        <text x="408" y="${y+3}" text-anchor="end">${hits}</text>`;
    });
    return `<div class="sfHp sfFinish"><div><b>${s.done?(r.rear?'增援在场 ':'首批在场 ')+s.left+' 个':'奎隆剩余 '+num(s.hp)}</b><span>${stamp(s.at)} · ${s.live.length} 团火</span></div>
      <svg viewBox="0 0 410 ${height}" role="img" aria-label="增援的出场、去向与当前剩余生命">${bands.join('')}
        ${r.fall!=null&&r.fall>=start?`<path d="M${x(r.fall)} 0V${height}" stroke="#e8ba8f" stroke-width="1" stroke-dasharray="2 3"/>`:''}
        <path d="M${mark} 0V${height}" stroke="#ffddb0" stroke-width="1.8"/></svg>
      <div><small>${stamp(start)}</small><small>${r.stats.transport?'红条为漏怪':'虚线为首领击倒时刻'}</small><small>${stamp(end)}</small></div></div>`;
  }


  function aftercare(r){
    const x=r.stats,w=tail.pairs.results[branch];
    const choices=group('fBranch',tail.labels.map((name,i)=>[i,name]),branch);
    const nav=group('fDetail',[['steps',r.fresh?'全套操作':'后续操作'],['units','逐个看敌人'],['checks','比较容错']],details);
    const status=`<div class="sfStatus ${x.clears&&!x.pending?'ok':'warn'}"><strong>${verdict(x)}</strong>
      <span>${x.fall!=null?'首领倒下 '+ft(x.fall):'首领未击倒'}</span></div>`;
    const summary=stats([['总支出',x.cost+' 费'],['我方被击倒',x.lost+' 人'],['无漏复测',w.clean+' / '+tail.pairs.count]]);
    let body='';
    if(details==='steps'){
      const timeline=r.actions.filter(q=>r.fresh||q.t>r.fall);
      const text=r.fresh?('从转场重新摆放。'+(x.clean?'另测减伤、取帧和操作延迟，过了 '+r.cushion+' / 3 组。':'切换其他方案检查风险。')):
        r.added.length?'沿用「联合排位」，击倒奎隆后再补'+r.added.map(esc).join('、')+'。':
        '沿用「联合排位」，继续计算已部署干员的技能和索敌。';
      const list=timeline.map(q=>{
        const key=q.manual?esc(q.skill):esc(q.label.split(' / ')[0]);
        const info=q.manual?'开技能':q.cost+' 费 · 余 '+Math.floor(q.bank+1e-8);
        return btn('fAction',q.i+'/'+q.t,`<span><strong>${esc(q.name)}</strong>　${key}</span>
          <span><b>${stamp(q.t)}</b><small>${info}</small></span>`,q.i===pick,'sLine');
      }).join('');
      const missed=r.threat.units.filter(q=>q.arrival!=null);
      body=`${note(text)}
        ${missed.map(q=>warn(esc(q.name)+' 从 '+q.start+' 出发，'+ft(fr(q.arrival))+' 进 G21，还剩 '+num(q.remaining)+(q.parent?' 次命中。':' 生命。'))).join('')}
        ${list?`<div class="sList sfEvents">${list}</div>`:note('没有后续按键。可点「逐个看敌人」找出最后离场的目标。')}
        ${!r.fresh&&!r.added.length&&r.rows.length>=report.slots&&!x.clears?warn('当前可用席位已占满。需要改变首领倒下前的排法。'):''}
        ${part('以奎隆现身为 0 秒')}
        ${note('负数在转场时操作。点任意一行查看站位。已有部署保持原位，未安排撤退或再上场。')}
        ${r.conservative?warn('回费时刻未收敛，按只花自然回复的顺序估算。'):''}
        ${note(`击倒后等 ${options.reaction} 秒才尝试补人。按未占用席位和余费比较了 ${num(tail.visits)} 组收尾。`)}
        ${tail.templates?note('改排只用已送达者。先比较伤害按 95%、间隔向上取帧、少 9 费且慢 0.5 秒这三组。看「比较容错」核对其余条件。'):''}`;
    }else if(details==='units')body=inspect(r);
    else body=checks();
    return choices+status+summary+nav+
      (x.pending?warn('第二批已触发，未模拟后续莲座和敌人，结果仅供核对首批。'):'')+body+
      note('只核算本段战斗。首领倒下后停止新的周期召唤，已触发的首批继续走完。未计落雷和部分特殊效果。');
  }
  function inspect(r){
    const units=r.threat.units;
    const chosen=units.find(q=>q.id===enemyId)||units[0];
    if(!chosen)return note('此条件下没有可核算的增援。');
    const lines=units.map(q=>{
      const at=until(q),label=at==null?'未结算':q.death!=null?'击倒':'进入终点';
      const end=at!=null?ft(at):q.at>r.until?'待出场':'剩 '+num(q.remaining);
      return btn('fEnemy',q.id,`<span>${q.parent?'↳ ':''}${esc(q.name)} · ${q.start}
        <small>${ft(q.at)} 出场 · ${q.parent?'分裂自 '+q.parent+' 号':q.id+' 号'}</small></span>
        <span><b>${end}</b><small>${label}</small></span>`,q===chosen,'sLine');
    });
    const q=chosen;
    const by=new Map();
    for(const h of q.ledger){
      const f=by.get(h.by)||{sum:0,t:h.t,last:h.t,hits:0};
      f.sum+=h.n;f.last=h.t;f.hits++;
      by.set(h.by,f);
    }
    const acts=[...by.entries()].map(([name,v])=>btn('fTime',v.t,
      `<span>${esc(name)}<small>${stamp(v.t)} 至 ${stamp(v.last)}</small></span>
       <span>${num(v.sum)}${q.parent?' 次有效命中':' 伤害'}<small>${v.hits} 笔</small></span>`,false,'sLine'));
    const effects=r.threat.events.filter(v=>v.id===q.id).map(v=>btn('fTime',v.t,
      `<span>${esc(v.pos)}　${esc(v.kind)}${v.count?' × '+v.count:''} · ${esc(v.name)}</span><span>${stamp(v.t)}</span>`,false,'sLine'));
    return `<div class="sList stEnemy">${lines.join('')}</div>
      ${part(q.id+' 号 · '+esc(q.name),btn('fTime',q.at,'看出场'))}
      ${stats([['原定到达',ft(q.eta)],['束缚停步',ft(q.snared)],['减速延后',ft(q.slow)]])}
      ${note(`最初 ${num(q.initial)}${q.parent?' 次命中':' 生命'}，阻挡、减速和束缚共延后 ${ft(q.lag)}。`)}
      ${q.parent?note('铁矛头不受阻挡，受到一次有效伤害只减 1。示例采用分裂中心，复测改变时间与落点。'):''}
      <div class="sList">${effects.concat(acts).join('')||note('暂无有效命中。')}</div>`;
  }
  function checks(){
    const list=tail.pairs.results.map((q,i)=>btn('fBranch',i,
      `<span>${esc(tail.labels[i])}<small>击倒首领 ${q.down} 组 · 首批漏怪 ${q.leaks} 组</small></span>
       <span><b>${q.clean} / 24</b><small>首批无漏且没触发第二批</small></span>`,i===branch,'sLine'));
    return `${part('相同的 24 组条件')}<div class="sList">${list.join('')}</div>
      ${note('沿用容错页的费用、手速、前摇和种子。无漏组要求击倒奎隆并清掉首批，且未触发第二批。仅为场景计数。')}
      ${part(esc(tail.labels[branch])+' · 每次改一个条件')}
      <div class="sList">${tail.sensitivity[branch].map(q=>`<div class="sfCase ${q.clean?'ok':'miss'}">
        <span>${esc(q.title)}</span><b>${verdict(q)}</b></div>`).join('')}</div>
      ${note('束缚与减速开关只影响伊内丝对增援的作用。保留首次命中的攻击力偷取。')}`;
  }
  function sweepPanel(){
    if(!options.wave)return warn('「条件」里关闭了首批增援。打开后重新试算，才能比较收尾。');
    if(tail)return aftercare(selection());
    if(failed)return warn('收尾计算中断，可按原条件重新计算。')+btn('fRetry','','重试');
    start(true);
    return `<div class="sfLoading"><b id="sfProgress">继续跟踪首批敌人…</b>
      <p>已计首领伤害　<span id="sfDamage">${num(report.rows[0].damage)}</span></p>
      ${note('先跟踪原队，再尝试用送达的乘客补位。首领被击倒前的操作保持不变。')}</div>`;
  }


  function matchups(){
    const p='统帅肖像',c='投币玩具',ore=source.ore||0;
    const none=source.relics.filter(k=>k!==p&&k!==c);
    const changes=['两件都不带','只加统帅肖像','只加投币玩具','两件都带'].map((title,i)=>{
      const extra=[[],[p],[c],[p,c]][i];
      const current=[p,c].every(n=>source.relics.includes(n)===extra.includes(n));
      const crew=alter({relics:none.concat(extra)});
      return {title:title+(current?' · 当前':''),crew};
    });
    for(const step of [-10,10]){
      if(ore+step>=0&&ore+step<=999)
        changes.push({title:'原藏品 · '+(ore+step)+' 锭',crew:alter({ore:ore+step})});
    }
    return changes;
  }
  function focusPlan(){
    const r=selection();
    if(!r)return;
    pick=0;
    enemyId=r.threat.units.find(v=>v.arrival!=null)?.id||r.threat.units[0]?.id||0;
    move(z.k.debut+Math.min(r.until,fr(20.5)));
  }
  function feeInputs(){
    const s=N.prepare(ctx,z,options);
    const fields=z.final.map((u,i)=>{
      const custom=options.card[u.name]!=null;
      const title=esc(u.name)+(custom?' · 实填':' · 估');
      return number('sf_card_'+i,title,0,999,s.prices.get(u.name));
    });
    return `${part('转场后头像费用',btn('fPrices','','恢复估算'))}
      ${note('按当前面板逐人改。实填值优先，按首次费用试算也会保留实填。估算先合并局内加减费，再乘再部署倍率并向下取整。')}
      <div class="sFields">${fields.join('')}</div>`;
  }
  function issue(r){
    if(r.conservative)return warn('回费与开技互相影响，未找到能逐笔支付的完整排法。这套只花自然回费。');
    if(r.settled)return note('开技与下人抢同一时刻。按表中时间延后落地，已复核每笔费用。');
    return '';
  }
  function riskPanel(r){
    const s=r.reserve,c=r.check;
    const fees=s.groups.map(q=>q.from===q.to?q.from:q.from+'–'+q.to).join('、')||'无';
    const rival=guide.rows.find(q=>q.id===guide.fastId);
    const gained=rival?c.flags.filter((v,i)=>v&&!rival.check.flags[i]).length:0;
    const lost=rival?c.flags.filter((v,i)=>!v&&rival.check.flags[i]).length:0;
    return `${part('起手费用逐点复核')}
      <div class="sgFees"><strong>${fees}</strong><small>${s.lo} 到 ${s.hi} 费内，可按本方案通过的整数起手费</small></div>
      ${note('每档都重新安排最早落地和开技。多一费也可能改变时序，按当前档对表。')}
      ${part('每次只改下列条件')}
      <div class="sList">${r.away.map(q=>`<div class="sfCase ${q.ok?'ok':'miss'}">
        <span>${esc(q.title)}</span><b>${q.paid?verdict(q.r):'未能全部落地'}</b></div>`).join('')}</div>
      ${part('24 组交叉复测')}
      ${stats([['按时落地',c.paid+' 组'],['落地并击倒',c.boss+' 组'],['触发后续',c.pending+' 组']])}
      ${note('同时改变起手费、操作时间、增援前摇和落点，最早 0 到 3 点命中回费不动用，到账延后最多 0.46 秒。')}
      ${rival&&rival!==r?note('和击倒优先相比，多过 '+gained+' 组，少过 '+lost+' 组。'):''}
      ${note('预设复测不代表胜率。没按时下完、漏怪、未结算或触发第 40 秒后续都不计通过。')}`;
  }
  function comparePanel(){
    return `${part('固定站位与下人顺序')}
      ${note('按第一套「复测优先」试算。只比较这两件藏品或源石锭的影响，保留其他藏品、已送达的人和起手费用，重新计算开技时间。')}
      <div class="sList">${guide.contrast.map(q=>`<div class="sgItem ${q.ok?'good':''}">
        <span><strong>${esc(q.title)}</strong><small>${q.valid?verdict(q.r):'未能全部落地'}</small></span>
        <b>${q.valid?q.check.passed+' / '+q.check.total:'—'}</b></div>`).join('')}</div>
      ${note('右侧是 24 组交叉复测中通过的组数。仅在此作比较，不更改你的藏品清单。')}
      ${btn('fPanel','params','改藏品或源石锭')}`;
  }


  function kit(p){
    const u=z.final.find(x=>x.name===p.name);
    const {c,v,skill}=u;
    const gear=c.module?esc(c.module.replace('/',' · ')):'未装模组';
    const cost=p.price+' 费'+(options.card[p.name]!=null?'（实填）':'（估算）');
    const rank=c.rank>7?'专精 '+(c.rank-7):c.rank+' 级';
    return `${part('落地面板',`<small>${c.known?'已录入':'含预设值'} · ${cost}</small>`)}
      ${stats([['攻击',num(v.atk)],['攻速',num(v.speed)],['生命',num(v.hp)]])}
      ${note('精英 '+c.phase+' · '+c.level+' 级 · 潜能 '+c.potential+' · 信赖 '+c.trust+' · '+gear)}
      ${note('技能 '+c.skill+' · '+esc(p.skill||'普通攻击')+' · '+rank+(skill&&Number.isFinite(skill.sp)?
        ' · 初始技力 '+fmt(skill.initial)+' / '+fmt(skill.sp):''))}
      ${note('面板已计入局内修正。技能、天赋和临时效果在对应时点计入伤害。')}`;
  }
  function lagPanel(r){
    const table=r.actions.map((q,i)=>{
      const row=r.late[i];
      const cells=row.map(v=>{
        const reason=!v.earlier?'前序变化':v.t==null?'未执行':v.ok?'通过':
          !v.complete?'未下完':v.hp>0?'未倒':v.pending?'后续':'漏怪';
        const time=v.t!=null?' · 实际 '+stamp(v.t):'';
        return `<i class="${v.ok?'ok':v.t==null?'idle':'miss'}" title="${reason+time}">${reason}</i>`;
      });
      return btn('fAction',q.i+'/'+q.t,`<span>${esc(q.name)}<small>${stamp(q.t)} ${q.manual?'开技':esc(q.label.split(' / ')[0])}</small></span>
        ${cells.join('')}`,q.i===pick,'sgStep');
    });
    return `${part('单次操作慢几拍')}
      ${note('固定此前所有操作，只推迟这一手，后面重新计算。点行可定位原计划时刻。')}
      <div class="sgStep sgHeader"><span>计划时间</span><span>+0.3 秒</span><span>+0.6 秒</span><span>+1 秒</span></div>
      <div class="sList">${table.join('')}</div>
      ${note('未倒指奎隆未被击倒，后续指触发了第二批。灰格没有复现这一手，不能据此判断容错。')}`;
  }


  function guidePanel(){
    if(!options.wave)return warn('排阵会检查首批增援。先在「条件」中勾选两路增援。');
    if(!guide){
      if(failed)return warn('本次排阵中断。可重试，或回到「操作」使用联合排位。')+btn('fRetry','','重试');
      start('guide');
      return `<div class="sfLoading"><b id="sfProgress">正在检查排法与费用…</b>
        <p>候选最高伤害　<span id="sfDamage">—</span></p>
        ${note('先排除缺人、错技能或费用不够的方案。模型只用于排序，时间表、复测和藏品对照均在本机重算。')}</div>`;
    }
    if(!guide.rows.length){
      const reason=guide.slots<guide.min?'可用部署位只有 '+guide.slots+' 个，示例库至少要 '+guide.min+' 个。':
        guide.need.length?'候选缺人或技能不符。可检查以下组合中的任一组。':'请检查转场费用、预留席位或可用格。';
      return warn('没有匹配当前条件的完整排法。'+reason)+
        (guide.slots>=guide.min?guide.need.map(x=>note(esc(x.replaceAll(' ','、')))).join(''):'')+
        note('伊内丝用二技能，其余候选用三技能。其他队伍可以去「操作」从头搜索。')+
        `<div class="sInline">${btn('fPanel','moves','联合排位')}${btn('fPanel','params','检查条件')}${btn('fStorm','','载入混乱示例')}</div>`;
    }
    const r=selection(),x=r.stats,q=r.check;
    const status=`<div class="sfStatus ${r.ok?'ok':'warn'}"><strong>${verdict(x)}</strong>
      <span>${x.fall!=null?'奎隆倒下 '+ft(x.fall):'首领未击倒'}</span></div>`;
    const choices=group('fPlan',guide.labels.map((name,i)=>[i,name]),planIndex);
    const tabs=group('fPage',[['do','出手'],['lag','慢按'],['check','容错'],['items','藏品'],['damage','面板'],['units','敌人']],section);
    const data=stats([['支出',x.cost+' 费'],['我方退场',x.lost+' 人'],['复测通过',q.passed+' / '+q.total]]);
    const content=section==='lag'?lagPanel(r):section==='items'?comparePanel():section==='check'?riskPanel(r):section==='damage'?damage():
      section==='units'?(x.arrived?inspect(r):note('首领在第 20 秒前倒下，未触发首批。')):moves();
    const caution=!r.ok?warn(x.pending?'已触发后续增援，当前排法不计通过。':'这套在当前条件下没有清场。可查看「藏品」比较差距。'):
      q.passed<q.total/2?warn('这套在扰动下容易失误。请对照「容错」核实费用和开技时间。'):'';
    return `${choices}${status}${data}${tabs}
      ${section==='do'?note('只算第二条生命和首批增援。复测通过数不代表整局胜率。'):''}
      ${caution}${content}
      ${note('从 '+guide.count+' 套排法中找到 '+guide.visits+' 套能按时落地，当前条件过了 '+guide.accepted+' 套。模型与清场规则共挑出 '+guide.checked+' 套，另做 6 组干扰测试后排序。')}
      ${note('基于 N18 授法的合成数据，「面板」可核对练度，「条件」可修改藏品。没有模拟第 40 秒后续增援和全局探索，可在「阵雷」单独复测落点。')}`;
  }


  function moves(){
    const r=selection();
    const plan=r.actions.filter(q=>!r.rear||q.t<=r.rear.critical).map(q=>{
      const desc=q.manual?esc(q.skill):esc(q.label.split(' / ')[0]);
      const tail=q.manual?(q.t>q.wanted?'让出 '+ft(q.t-q.wanted):'开技能'):
        q.cost+' 费 · 余 '+Math.floor(q.bank+1e-8);
      return btn('fAction',q.i+'/'+q.t,`<span><strong>${esc(q.name)}</strong>　${desc}</span>
        <span><b>${stamp(q.t)}</b><small>${tail}</small></span>`,q.i===pick,'sLine');
    }).join('');
    const absent=z.final.filter(u=>!r.rows.some(p=>p.name===u.name)).map(u=>esc(u.name));
    return `${part('从奎隆现身起算',`<small>负数为现身前 · 净回费 ${fmt(info().rate)} / 秒</small>`)}
      <div class="sList sfEvents">${plan||note('当前条件下未找到可执行的操作。请检查费用和可用人员。')}</div>
      ${absent.length?note('未排入这轮输出的乘客有 '+absent.join('、')+'。'):''}
      ${note(`起手 ${fmt(info().initial)} 费，实际支出 ${r.cost} 费，命中回费 ${r.income.filter(q=>!r.rear||q.t<=r.rear.critical).reduce((a,v)=>a+v.amount,0)} 费。`)}
      ${pane!=='guide'&&pane!=='bolt'&&pane!=='rear'&&r.fall!=null&&options.wave?btn('fPanel','tail','接着看增援与收尾',true):''}
      ${note('点操作行看对应时间与射程。位置数字按下场顺序标记。每次开技需等上一步操作完成。手动间隔 '+options.tap+' 秒。')}
      ${r.rear?note('只列主路结束前的操作。空载莲座后续路线见「莲座」。'):issue(r)}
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
        ${pane==='guide'?kit(p):''}
        ${stats([['物理',num(p.types.phys||0)],['法术',num(p.types.arts||0)],['真实与元素',num((p.types.true||0)+(p.types.element||0))]])}
        ${note(`首击 ${p.first==null?'无':stamp(p.first)}。${p.earned?'命中回费 '+p.earned+' 点。':''}${p.falls?'离场原因是 '+esc(p.falls)+'。':''}`)}`:''}
      ${part('首批两路增援',`<small>我方退场 ${deaths.length} 人</small>`)}
      ${r.threat.units.length?`<div class="sList">${r.threat.units.map(q=>btn('fTime',q.death!=null?fr(q.death):q.at,
        `<span>${esc(q.name)}　${q.start}</span><span>${q.death!=null?fmt(q.death)+' 秒击倒':q.at>r.until?'尚未出场':q.arrival!=null?'已到终点':'剩 '+num(q.remaining)}</span>`,false,'sLine')).join('')}</div>`:note('未计入首批增援。')}
      ${r.threat.shocks.length?`${part('受击明细')}<div class="sList">${r.threat.shocks.map(q=>btn('fTime',q.t,
        `<span>${ft(q.t)}　${esc(q.target)}<small>${esc(q.enemy)} · ${S.coord(T.cell(q.key))}</small></span><span>−${num(q.damage)}<small>${q.killed?'退场':'剩 '+num(q.hp)}</small></span>`,false,'sLine')).join('')}</div>`:''}
      ${r.harm.length?note('另有 '+r.harm.length+' 次尼卢火范围伤害。'):''}
      ${note('击倒首领或走到目标点就停止核算。'+(options.wave?(ctx.chaos?'已计首批“新硎”、“妒”和分裂的铁矛头。':'已计首批“盛怒”和“妒”的普通攻击。'):'本次关闭了首批增援。')+'切换收尾页继续看首批增援，后续莲座未计。')}`;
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

  function previewHand(){
    const record=z,s=N.prepare(ctx,z,options);
    hand({view:ctx.view,fighters:z.final,crew:z.final.map(u=>u.name),prices:s.prices,cap:ctx.view.cap,max:z.plan.cfg.wallet.cap,
      accept(value){
        if(!box.open||z!==record||pane!=='params')return;
        const {card,...changes}=value,n=Object.keys(card).length;
        undoHand={card:options.card,dp:options.dp,reserve:options.reserve,
          label:(value.dp==null?'费用和空位未变':'起手 '+value.dp+' 费 · 预留 '+value.reserve+' 位')+' · 实填 '+n+' 人'};
        options={...options,...changes,card:{...options.card,...card}};
        invalidate();draw(true);
      }});
  }

  function params(){
    const price=options.dp??Math.min(z.plan.cfg.wallet.cap,z.plan.dp+z.plan.cfg.wallet.rate*sec(z.k.transfer-z.k.ko));
    return `${part('转场准备',btn('fRun','','重新试算',true)+btn('fPanel','guide','模型排阵'))}
      ${part('战斗部署栏',btn('fHand','','识图填费'))}
      ${undoHand?note(undoHand.label)+btn('fUndoHand','','撤销上次带入'):note('暂停在无忧觉刚转场的画面，读费用、空位和待部署卡。带入前可逐张核对。')}
      ${note('修改后点「重新试算」。先按已送达的乘客和登船前的部署次数算再部署费用，进入无忧觉时重置冷却。')}
      <div class="sFields">
      ${number('sf_dp','转场可支配费',0,z.plan.cfg.wallet.cap,price)}
      ${number('sf_reserve','预留部署位',0,ctx.view.cap,options.reserve)}
      ${number('sf_tap','手动操作间隔（秒）',0,1.5,options.tap,.05)}
      ${number('sf_spacing','部署间隔（秒）',.5,4,options.spacing,.1)}
      ${number('sf_wind','增援首击前摇（秒）',.1,3,options.wind,.1)}
      ${number('sf_ore','源石锭',0,999,source.ore||0)}
      ${number('sf_reaction','击倒后补位间隔（秒）',0,10,options.reaction,.1)}
      ${number('sf_withhold','留存命中回费',0,99,options.withhold)}
      ${number('sf_bankLag','到账延迟（秒）',0,5,options.bankLag,.05)}
      ${check('sf_credit','计先锋命中回费',options.credit)}
      ${check('sf_wait','等奎隆现身再部署',options.wait)}
      ${check('sf_wave','计首批两路增援',options.wave)}
      ${check('sf_slow','伊内丝减速增援',options.slow)}
      ${check('sf_bind','伊内丝束缚增援',!!options.bindScale)}
      ${ctx.chaos?check('sf_inheritWait','铁矛头继承原地停留',options.inheritWait):''}
      ${check('sf_roundUp','攻击间隔向上取帧',options.roundUp)}
      ${check('sf_treatOnly','Mon3tr 只普攻治疗',options.treatOnly)}
      ${check('sf_fresh','按首次部署费对照',options.fresh)}</div>
      ${feeInputs()}
      ${part('参与决战的乘客')}
      <div class="sInline">${z.final.map(u=>btn('fWant',u.name,esc(u.name),!options.skip.includes(u.name))).join('')}</div>
      ${part('试算藏品',btn('fPreset','','高配示例')+btn('fStorm','','混乱示例'))}
      <div class="sInline">${toggles.map(n=>btn('fItem',n,esc(n),source.relics.includes(n))).join('')}</div>
      ${btn('fLate','','练习第 40 秒莲座与补位')}
      ${note('联排会同时考虑费用、开技、射程和首批接敌。默认避开奎隆行进格，不预支未来回费，只购买首个重构体。')}
      ${note('首领输出以无阻挡抵达时刻为限。击倒后，收尾计算至首批离场或第 95 秒。尼卢火按这次部署动态计算。额外留人、伊内丝对奎隆的控制和首批以后的操船与增援未计。选定排法后可在「阵雷」指定落点，或在「莲座」单独追踪第 40 秒召唤。')}
      ${note('按钮只影响本次推演。请在队伍页标记未送达者，回到校时页可改净回费。')}`;
  }
  function panel(){
    const nav=group('fPanel',Object.entries(pages),pane);
    if(pane==='params')return nav+params();
    if(!z.final.length)return nav+warn('还没有到达无忧觉的乘客。先在队伍页安排送船，或试用高配示例。')+
      `<div class="sInline">${btn('tab','crew','选乘客')}${btn('fPreset','','高配示例')}</div>`;
    if(pane==='guide')return nav+guidePanel();
    if(pane==='rear'){
      if(!options.wave)return nav+warn('复核莲座需要首批增援。请在「条件」中勾选两路增援。');
      if(demoLate||basis()){
        rear.enter(ctx,z,options,demoLate?null:basis(),demoLate,source.ore);
        const origin=demoLate?'':note('按「'+(modelBase?'排阵':esc(report.labels[side]))+'」的首轮站位复算。未叠加阵雷和收尾改排。');
        return nav+origin+rear.panel();
      }
      if(modelBase)return nav+guidePanel();
    }
    if(pane==='bolt'){
      if(!options.wave)return nav+warn('阵雷推演需要首批增援。请在「条件」中勾选两路增援。');
      if(modelBase&&!guide?.rows.length)return nav+guidePanel();
      if(basis()){
        lightning.enter(basis(),ctx,z,options,demoBolt);demoBolt=false;
        return nav+lightning.panel();
      }
    }
    if(!report){
      if(failed)return nav+warn('这组条件未能完成试算。请核对参战干员和可用费用。')+btn('fRun','','重新试算');
      start();
      return `${nav}<div class="sfLoading"><b id="sfProgress">正在检查射程、费用与增援…</b>
        <p>当前最高估算伤害　<span id="sfDamage">—</span></p>
        ${note('先比较单人站位，再组合出场顺序和开技时点。最后用不同条件复测。')}</div>`;
    }
    if(pane==='tail')return nav+sweepPanel();
    const r=selection();
    const line=group('fSide',report.labels.map((s,i)=>[i,s]),side);
    if(pane==='test')return nav+test();
    return `${nav}${line}
      ${stats([['对奎隆伤害',num(r.damage)],[r.fall==null?'终点剩余':'击倒时刻',r.fall==null?num(r.left):ft(r.fall)],['总支出',r.cost+' 费']])}
      ${r.fall!=null&&(r.rest||r.possible||r.waiting)?warn('只击倒首领。'+(r.rest?'场上还有 '+r.rest+' 个已计增援。':'')+(r.waiting?r.waiting+' 个待出场。':'')+(r.possible?'另有 '+r.possible+' 个事件未计。':'')):''}
      ${pane==='moves'?moves():damage()}`;
  }


  function action(key,v){
    if(!key.startsWith('f')||key==='face'||key==='fire'||key==='fast')return false;
    if(pane==='rear'&&rear.action(key,v))return true;
    if(pane==='bolt'&&lightning.action(key,v))return true;
    if(key==='fPanel'){
      const prev=pane;
      if((v==='bolt'||v==='rear')&&prev!==v){
        if(prev==='guide')modelBase=true;
        else if(!['bolt','rear','params'].includes(prev))modelBase=false;
        else if(!guide&&!report)modelBase=true;
        pick=0;
      }
      if(v!==prev){stop();failed=false;}
      pane=v;
      if(v!=='params')last=v;
      if(v==='guide'&&guide?.rows.length)focusPlan();
      if(v==='tail'&&tail)focusFinish();
      if(v==='bolt'&&beam())move(z.k.debut+Math.min(beam().t,selection().until));
      if(v==='rear'&&prev!==v&&rear.current())rear.focus();
      const extra=['tail','guide','bolt','rear'];
      if(extra.includes(prev)&&!extra.includes(v)){
        pick=0;
        if(report&&selection())move(z.k.debut+Math.min(fr(20.5),selection().until));
      }
      draw(true);return true;
    }
    if(key==='fRetry'){failed=false;draw(true);return true;}
    if(key==='fBranch'&&tail){branch=+v;focusFinish();draw(true);return true;}
    if(key==='fDetail'){details=v;draw(true);return true;}
    if(key==='fEnemy'&&(tail||pane==='guide'&&guide)){
      enemyId=+v;
      const q=selection().threat.units.find(x=>x.id===enemyId);
      if(q)move(z.k.debut+Math.max(q.at,(until(q)??selection().until)-1));
      draw();return true;
    }
    if(key==='fRun'){invalidate();pane=['rear','bolt','guide'].includes(last)?last:'moves';draw(true);return true;}
    if(key==='fLate'){change('late');return true;}
    if(key==='fStorm'){change('storm');return true;}
    if(key==='fPlan'){
      planIndex=+v;
      if(section==='items')section='do';
      focusPlan();draw(true);return true;
    }
    if(key==='fPage'){
      section=v;
      if(v==='items'){planIndex=0;focusPlan();}
      draw(true);return true;
    }
    if(key==='fHand'){previewHand();return true;}
    if(key==='fUndoHand'&&undoHand){
      const {card,dp,reserve}=undoHand;
      options={...options,card,dp,reserve};undoHand=null;
      invalidate();draw(true);return true;
    }
    if(key==='fPrices'){undoHand=null;options.card={};invalidate();draw();return true;}
    if(key==='fPreset'){change('preset');return true;}
    if(key==='fWant'){
      options.skip=options.skip.includes(v)?options.skip.filter(n=>n!==v):options.skip.concat(v);
      invalidate();draw();return true;
    }
    if(key==='fItem'){change('item',v);return true;}
    if(!info())return true;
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
    if(pane==='rear'&&rear.edit(k,v))return true;
    if(pane==='bolt'&&lightning.edit(k,v))return true;
    const key=k.slice(3);
    if(key==='ore'){change('ore',v);return true;}
    if(key.startsWith('card_')||key==='dp'||key==='reserve')undoHand=null;
    if(key.startsWith('card_'))options.card[z.final[+key.slice(5)].name]=v;
    else if(key==='bind')options.bindScale=Number(v);
    else options[key]=v;
    invalidate();draw();return true;
  }
  return {presets,bind,init,clear,start,action,edit,panel,beam,playback,selection,current,stage,graph,summary,lookup,inFlight};
};
