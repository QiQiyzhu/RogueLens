'use strict';
window.LensFerryRepairUI=function({esc,btn,number,stats,part,warn,note,ft,sec,fmt,group,tags,hand,get,replace,look,draw}){
  const R=window.LensFerryRepair,F=window.LensFerry,U=window.LensSermon;
  const stack=[];
  let visible=false,tab='plan',warning='';
  const top=()=>stack.at(-1);
  const active=()=>visible&&!!top();
  const signed=t=>t<0?'早 '+ft(-t):t?'晚 '+ft(t):'时间不变';
  const stamp=t=>'+'+ft(t);
  const toggle=(a,n)=>a.includes(n)?a.filter(x=>x!==n):a.concat(n);
  function clear(){
    stack.length=0;visible=false;warning='';tab='plan';
  }
  function fingerprint(base){
    const {crew,...settings}=base.plan.cfg;
    return JSON.stringify([base.k.first,settings,crew.map(u=>[u.name,u.op.high]),base.plan.waves.map(w=>w.lane.speed)]);
  }
  function process(entry,ctx,cfg){
    const {original,i,index,opts}=entry;
    const result=R.repair(ctx,original.plan,i,index,opts);
    const preview=U.pass(ctx,cfg,result.after);
    const {cp}=result;
    return {...entry,result,preview,cases:null,
      opts:{...opts,now:cp.now,wait:cp.wait,margin:cp.margin}};
  }
  // A new facing or medic should not erase a paid deployment. Check
  // inputs, then re-run with fresh references to the roster.
  function rebase(ctx,cfg,base){
    if(!stack.length)return base;
    if(stack[0].fingerprint!==fingerprint(base)){
      clear();warning='送船条件已改变，已按新条件从首船重排。';
      return base;
    }
    let previous=base;
    for(const [n,entry] of stack.entries()){
      stack[n]=process({...entry,original:previous},ctx,cfg);
      previous=stack[n].preview;
    }
    return previous;
  }
  function begin(index,trip=get().trip,hazard=null){
    const {ctx,cfg,z}=get();
    const saved=top()?.opts;
    const opts={blocked:[],priority:saved?.priority.slice()||[],excluded:[],
      wait:saved?.wait??F.fr(.8),margin:saved?.margin??F.fr(.3)};
    if(hazard)Object.assign(opts,{now:z.plan.waves[trip].people[index].time,wait:0,guards:[hazard]});
    const entry=process({i:trip,original:z,index,opts,hazard,fingerprint:fingerprint(z)},ctx,cfg);
    stack.push(entry);visible=true;warning='';tab='plan';place(true);
  }
  function place(reset){
    const {i,result,preview}=top(),{cp,due}=result;
    replace(preview,i,cp.now,due[0]?.name||'',reset);
  }
  function revise(fields,reset=false){
    const entry=top(),{ctx,cfg}=get();
    try{
      stack[stack.length-1]=process({...entry,notice:'',opts:{...entry.opts,...fields}},ctx,cfg);
    }catch(e){
      if(!(e instanceof RangeError))throw e;
      entry.notice=e.message+'。已保留调整前的数值。';draw();return;
    }
    place(reset);
  }
  function undo(){
    const old=stack.pop(),q=old.original.plan.waves[old.i].people[old.index];
    visible=false;warning='';
    replace(old.original,old.i,q.time,q.name,true);
  }

  const riskList=()=>{
    const {ctx,z}=get();
    return R.risks(ctx,z);
  };
  function dangers(first,only=false){
    const e=top();
    const list=riskList().map((h,id)=>({...h,id})).filter(h=>h.boat>=first&&(!only||h.boat===first)&&
      (!e||h.boat>e.i||h.boat===e.i&&h.index>=e.index));
    if(!list.length)return '';
    const row=h=>{
      const {q,fire,storm}=h;
      const kind=h.kinds.join('、');
      const lethal=fire>=h.hp;
      const head=tags[h.boat]+' '+esc(q.u.name)+' '+h.site;
      const info=fire?`${kind}　${fire.toLocaleString('zh-CN')} 法伤 / ${h.hp.toLocaleString('zh-CN')} 生命`:
        '阵雷同帧，需核对预警范围';
      return `<div class="rpRisk ${lethal?'hot':''}">
        ${btn('rpJump',h.boat+'/'+h.at+'/'+h.site,`<b>${head}　${stamp(h.at)}</b>
          <small>${info}${lethal?' · 可能倒下':''}</small>`,false,'rpTarget')}
        ${btn('rpDodge',h.id,storm&&!fire?'若命中，试躲':'试躲这帧')}</div>`;
    };
    const fire=list.filter(h=>h.fire),thunder=list.filter(h=>!h.fire);
    return `<section class="rpRisks">${part('等船期间的伤害')}
      ${fire.map(row).join('')}
      ${thunder.length?`<details class="sDetail"><summary>${thunder.length} 次阵雷重合 · 落点未知</summary>${thunder.map(row).join('')}</details>`:''}
      ${note('按清火页的医疗估算。阵雷需自己对照十字预警。试躲会固定前面的操作，从这一手原定时刻起重排。')}</section>`;
  }
  function dodge(id){
    const h=riskList()[id];
    if(!h)return;
    begin(h.index,h.boat,{at:h.at,site:h.site,kind:h.kinds.join('、')});
  }

  function entryButtons(trip,wave){
    const old=top()?.result.cp;
    const options=wave.people.flatMap((q,j)=>{
      if(old&&(trip<old.i||trip===old.i&&j<old.fixed.length))return [];
      return [btn('rpMiss',j,esc(q.u.name)+' · '+q.name)];
    });
    return `${warning?warn(warning):''}${dangers(trip,true)}${options.length?`${part('哪一步还没放下？')}
      <div class="sInline rpOpen">${options.join('')}</div>
      ${note('保留前面的部署。从错过这格的第一帧开始重算，也可手填当前时间。')}`:''}`;
  }
  function ribbon(){
    if(!top())return '';
    const {cp}=top().result;
    return `<div class="rpRibbon">${btn('rpBack','','重排中 · '+tags[cp.i]+' '+esc(cp.missed.u.name))}
      ${btn('rpUndo','','撤销本次')}</div>`;
  }
  const card=(q,primary=false)=>{
    const {k}=top().preview,clock=k.trips[q.boat].start+q.time;
    const balance=Math.floor(q.bank+1e-8);
    return btn('rpJump',q.boat+'/'+q.time+'/'+q.name,
      `<span><b>${esc(q.u.name)}　${q.name}</b><small>${tags[q.boat]} 血线后 ${ft(q.time)} · 全场 ${ft(clock)}</small></span>
      <span>${q.price} 费 · 余 ${balance}<small>${stamp(q.depart)} 离场</small></span>`,false,'sLine'+(primary?' rpPrimary':''));
  };

  function future(entry){
    const {original,result,preview}=entry;
    const {cp,after,moves,end,delay,due}=result;
    const next=due[0]||after.waves.slice(cp.i+1).flatMap(w=>w.people)[0];
    const missing=after.missed.map(o=>esc(o.u.name));
    const cue=next?due.length?'下一手 · '+ft(next.time-cp.now)+'后落地':
      '本趟不再放人 · 等 '+tags[next.boat]+' 血线':'没有待部署的乘客';
    const stampSeat=q=>q?`${tags[q.boat]} ${q.name}`:'未排';
    const altered=moves.map(q=>{
      const from=stampSeat(q.a),to=stampSeat(q.b);
      const diff=q.a&&q.b&&from===to;
      const title=diff?to+'　'+stamp(q.a.time)+' → '+stamp(q.b.time):from+' → '+to;
      const text=`<span>${esc(q.u)}<small>${title}</small></span><span>${q.b?stamp(q.b.time):'留守'}</span>`;
      return q.b?btn('rpJump',q.b.boat+'/'+q.b.time+'/'+q.b.name,text,false,'sLine'):`<div class="sLine">${text}</div>`;
    });
    const risk=cp.old.filter(item=>!item.boarded).map(item=>
      esc(item.u)+' '+item.site+' 原定 '+stamp(item.time)+'，'+(item.late?'已经赶不上操作。':'原安排下最晚 '+stamp(item.closes)+'。'));
    const first=cp.fixed.map(p=>esc(p.u.name)+' '+p.name).join('、');
    const stat=after.count+' / '+after.cfg.crew.length;
    return `<div class="rpNext ${missing.length?'thin':''}"><div><strong>${cue}</strong>${btn('rpNow','','定位现在')}</div>
      ${next?`<div class="sList">${card(next,true)}</div>`:''}
      ${due.length?note(next.name+' 最晚 '+stamp(next.deadline)+' 可接触。计划至少留 '+ft(cp.margin)+' 余量。'):''}</div>
      ${after.count>preview.final.length?warn('另有 '+(after.count-preview.final.length)+' 人已在队伍页标记未送达。决战可用 '+preview.final.length+' 人。'):''}
      ${missing.length?warn('未排上船　'+missing.join('、')+'。保留关键人可点「校准」。'):''}
      ${stats([['排入三趟',stat],['本趟结束',stamp(end)],['转场变化',signed(delay)]])}
      ${dangers(cp.i)}
      ${part('哪几手变了',btn('rpTab','all','全部顺序'))}
      <div class="sList rpMoves">${altered.join('')||note('其余安排可以保留。')}</div>
      ${risk.length?warn(risk.join(' ')):''}
      ${note('已保留前 '+cp.i+' 趟'+(first?'和本趟的 '+first:'')+'。转场预计由 '+ft(original.k.transfer)+' 变为 '+ft(preview.k.transfer)+'。')}
      ${note('按干员还在手上、未花费、莲座能抵达估计。进「校准」核对时间、余费、占格和保人优先级。')}`;
  }
  // Offer only the unpaid suffix. Never apply a reader result after the
  // user has changed trips, undone this checkpoint or left the board.
  function candidates(entry){
    const {cp}=entry.result;
    return cp.cfg.crew.filter((u,j)=>!cp.paid.has(j)&&!entry.original.plan.receipt?.gone.includes(u.name));
  }
  function scan(entry){
    const view=get(),{cp}=entry.result;
    const crew=candidates(entry).filter(u=>!cp.gone.includes(u.name)).map(u=>u.name);
    const prices=new Map(cp.cfg.crew.map((u,j)=>[u.name,cp.cfg.prices[j]]));
    hand({kind:'ferry',cap:cp.cfg.cap,max:cp.cfg.wallet.cap,pending:cp.pending,prices,crew,
      at:tags[cp.i]+' 血线后 '+ft(cp.now),view:view.ctx.view,fighters:view.ctx.crew,
      accept(delta){
        const live=get();
        if(top()!==entry||!live.open||live.z!==view.z||!active())return;
        const fields={card:{...entry.opts.card,...delta.card}};
        if(delta.dp!=null)Object.assign(fields,{dp:delta.dp,slots:cp.cfg.cap-delta.reserve});
        revise(fields);
      }});
  }
  function tune(entry){
    const {opts,result}=entry,{cp,after}=result;
    const people=candidates(entry),prior=entry.original.plan.receipt;
    const changed=Object.entries(opts.card||{}).filter(([n])=>!cp.gone.includes(n)).map(([n,v])=>esc(n)+' '+v+' 费');
    const free=cp.slots??Math.max(0,cp.limit-cp.pending);
    const auto=!cp.custom&&cp.slots==null&&!Object.keys(opts.card||{}).length;
    const roster=(key,arr)=>people.map(u=>btn(key,u.name,esc(u.name),arr.includes(u.name))).join('');
    const notHere=after.missed.map(p=>esc(p.u.name)).join('、');
    const sites=cp.flight.sites.filter(p=>p.x>(cp.fixed.at(-1)?.pos[0]??-1)&&p.out+cp.w.lane.spawn>cp.now&&
      !cp.cfg.locked[cp.i].includes(p.name)&&!(prior?.i===cp.i&&prior.blocked.includes(p.name)));
    return `${stats([['当前可用',Math.floor(cp.money+1e-8)+' 费'],['排入三趟',after.count+' 人'],['下一格',result.due[0]?.name||'—']])}
      <div class="sInline">${btn('rpHand','','从部署栏校准')}${btn('rpWallet','','撤销本次读数',auto)}</div>
      ${changed.length?note('本次核对　'+changed.join('、')):''}
      <div class="sFields">
      ${number('rpNow',tags[cp.i]+' 血线后（秒）',sec(cp.missed.time),sec(cp.flight.finish),sec(cp.now),.01)}
      ${number('rpMoney','当前可支配费',0,cp.cfg.wallet.cap,Math.floor(cp.money+1e-8))}
      ${number('rpSlots','剩余部署位'+(cp.slots==null?'（估）':''),0,cp.cfg.cap,free)}
      ${btn('rpAlign','','用时间轴校时')}
      ${number('rpWait','再等几秒开始',0,10,sec(cp.wait),.1)}
      ${number('rpMargin','提前量下限（秒）',0,1.5,sec(cp.margin),.1)}</div>
      ${note('本趟最多同时用 '+cp.limit+' 位'+(cp.pending?'，其中 '+cp.pending+' 位在等船':'')+'。后续船次恢复原上限 '+cp.cfg.flex+' 位。')}
      ${note((cp.custom?'从当前费用重新起算。':'按先前费用与自然回复估计，保留小数。')+'时间从本趟血线起算。其余收支、冷却需手动核对。')}
      ${part('优先保人')}
      <div class="sInline">${roster('rpWant',opts.priority)}</div>
      ${notHere?warn('当前未排上　'+notHere):note('指定船次和上船人数相同时，优先保住所选乘客。')}
      ${sites.length?part('本趟哪些格子被占了')+`<div class="sInline">${sites.map(p=>btn('rpBlock',p.name,p.name,opts.blocked.includes(p.name))).join('')}</div>`:''}
      ${part('不再上船的干员')}
      <div class="sInline">${roster('rpSkip',cp.gone)}</div>
      ${note('若已下场却没有登船，请手填实际余费，并排除这名干员。默认他已经撤走，未归还费用或占格需自行扣除。')}`;
  }

  function delays(entry){
    const {original,i,index,opts,result}=entry;
    if(!entry.cases)entry.cases=R.compare(get().ctx,original.plan,i,index,opts);
    const lines=entry.cases.map(r=>{
      const desc=r.next?esc(r.next.name)+' '+r.next.at+' '+stamp(r.next.time):'本趟不再落地';
      return btn('rpDelay',r.wait,`<span>再等 ${ft(r.wait)}<small>${desc}</small></span>
        <span>${r.count} 人<small>${r.missed.length?'少 '+r.missed.map(esc).join('、'):'可排齐'}</small></span>`,
      r.wait===result.cp.wait,'sLine');
    });
    return `${note('每档都保留已确认的部署和当前余费，再重排尚未上船的人。点一档采用该等待时间。')}
      <div class="sList rpDelays">${lines.join('')}</div>`;
  }
  function schedule(entry){
    const {after,cp}=entry.result;
    return after.waves.map((w,i)=>{
      const start=entry.preview.k.trips[i].start;
      return `${part(tags[i]+' 血线 · 全场 '+ft(start),i<cp.i?'已保留':w.people.length+' / 3 人')}
        ${w.people.length?`<div class="sList">${w.people.map(q=>card(q)).join('')}</div>`:note('这趟空船。')}`;
    }).join('');
  }
  function panel(){
    const entry=top(),{cp}=entry.result;
    return `<div class="rpPanel">
      ${part(tags[cp.i]+' · '+esc(cp.missed.u.name)+' '+cp.missed.name+(entry.hazard?' 避让':' 没放下'),btn('rpKeep','','看送船表'))}
      ${entry.hazard?note('保留这一步之前的操作，避开 '+entry.hazard.site+' '+stamp(entry.hazard.at)+' '+entry.hazard.kind+'。若延后到伤害后落地，留 0.3 秒。'):''}
      <div class="rpClocks">${btn('rpNow','',tags[cp.i]+' 后 '+ft(cp.now))}<span>${cp.custom?'已校准':'估算'} ${Math.floor(cp.money+1e-8)} 费</span>
        <span>再等 ${ft(cp.wait)}</span></div>
      ${group('rpTab',['重排','校准','手速','三趟'],['plan','tune','speed','all'].indexOf(tab))}
      ${entry.notice?warn(esc(entry.notice)):''}
      ${tab==='plan'?future(entry):tab==='tune'?tune(entry):tab==='speed'?delays(entry):schedule(entry)}
      ${note('调整只影响这次推演。换队伍、船速或送船条件会重新排三趟。没有模拟临时阵亡或船被击破。')}
      <div class="sInline">${entry.preview.need.need?btn('tab','block','正面差 '+ft(entry.preview.need.need)+' · 核对阻挡'):''}
        ${btn('tab','fight','用这批乘客核算决战')}${btn('rpUndo','','撤销本次重排')}</div></div>`;
  }
  function action(key,v){
    if(!key.startsWith('rp'))return false;
    if(key==='rpMiss'){begin(+v);return true;}
    if(key==='rpDodge'){dodge(+v);return true;}
    if(key==='rpJump'){
      const [i,t,name]=v.split('/');look(+i,+t,name);return true;
    }
    if(!top())return true;
    const {opts,result}=top(),{cp}=result;
    if(key==='rpBack'){visible=true;tab='plan';place(true);}
    if(key==='rpUndo')undo();
    if(key==='rpKeep'){visible=false;place(true);}
    if(key==='rpTab'){
      tab=v==='all'?v:['plan','tune','speed','all'][+v];draw(true);
    }
    if(key==='rpNow')look(cp.i,cp.now,result.due[0]?.name||'');
    if(key==='rpHand')scan(top());
    if(key==='rpWallet')revise({dp:null,slots:null,card:{}});
    if(key==='rpAlign'){
      const {clock,z}=get();
      const now=clock-z.k.trips[cp.i].start;
      revise({now:Math.max(cp.missed.time,Math.min(cp.flight.finish,now))});
    }
    if(key==='rpWant')revise({priority:toggle(opts.priority,v)});
    if(key==='rpSkip')revise({excluded:toggle(opts.excluded,v)});
    if(key==='rpBlock')revise({blocked:toggle(opts.blocked,v)});
    if(key==='rpDelay'){tab='plan';revise({wait:+v},true);}
    return true;
  }
  function edit(key,v){
    if(!key.startsWith('rp')||!top())return false;
    if(key==='rpMoney')revise({dp:v});
    if(key==='rpSlots')revise({slots:v});
    if(key==='rpNow')revise({now:Math.round(v*F.FPS)});
    if(key==='rpWait')revise({wait:Math.round(v*F.FPS)});
    if(key==='rpMargin')revise({margin:Math.round(v*F.FPS)});
    return true;
  }
  const blocked=(i,name)=>top()?.i===i&&top().result.cp.blocked.has(name);
  function close(){visible=false;}
  return {clear,active,close,begin,rebase,panel,banner:ribbon,entryButtons,action,edit,blocked};
};
