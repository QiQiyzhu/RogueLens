'use strict';
window.LensSermonBlockUI=function({esc,btn,number,select,stats,part,warn,note,ft,sec,fmt,group,tags,draw,move}){
  const B=window.LensSermonBlock,U=window.LensSermon,S=window.LensSchedule;
  const tabs=['布防','受击','容错','条件'];
  const direction=q=>q.seat.name==='F10'?'↑':'→';
  const style=q=>q===0?'bad':q===3?'ok':'mid';
  const num=n=>n==null?'—':Math.round(n).toLocaleString('zh-CN');
  const act=(t,s)=>btn('bhAt',t,s||ft(t));
  const blank={health:1,skill:true,arm:true,spent:false,prepaid:false};
  let ctx,z,cfg,model,rows,tab,preferred,picked,mode,r,fixed,perUnit,common,lastGrid,slice;
  function clear(){
    ctx=z=cfg=model=rows=picked=r=lastGrid=null;
    tab=0;slice=null;preferred='';mode=1;
    fixed=new Map();perUnit=new Map();common={clear:2,lead:.8,busy:0,bolt:false};
  }
  clear();
  function unslice(){
    if(slice)mode=slice.priorMode;
    slice=null;
  }
  function bind(c,y,opts){
    ctx=c;z=y;cfg=opts;model=rows=picked=r=lastGrid=null;
    fixed.clear();unslice();
  }
  function options(u,seat){
    const id=u.name+'/'+seat.name;
    const prior=z.plan.cfg.before[z.plan.cfg.crew.indexOf(u)]||0;
    return {prior,...blank,...common,...perUnit.get(u.name),at:fixed.get(id)};
  }
  function refresh(){
    if(!model)model=B.study(ctx,z,cfg);
    if(!rows)rows=B.solve(model,options);
    if(!picked)picked=rows.find(a=>a.id===preferred)||rows[0];
    if(picked&&!r)r=B.test(model,picked.data,picked.seat,{...options(picked.u,picked.seat),...slice},B.scenarios[mode],true);
    return r;
  }
  function time(){
    const v=refresh();
    return v?Math.min(v.end,v.drop):z.k.open;
  }
  function reset(options={}){
    if(options.resolve){
      if(picked)preferred=picked.id;
      rows=null;
    }
    r=picked=lastGrid=null;
    const aim=time();
    move(aim,r?.seat.name||'');
    draw(!!options.top);
  }
  function tune(){
    if(!lastGrid)lastGrid=B.tune(model,picked,options(picked.u,picked.seat));
    return lastGrid;
  }
  function selectRow(id){
    if(!rows.some(a=>a.id===id))return;
    preferred=id;unslice();tab=0;reset({top:true});
  }
  function tile(name){
    const q=rows?.find(a=>a.seat.name===name&&a.u===picked?.u)||rows?.find(a=>a.seat.name===name);
    if(q)selectRow(q.id);
    return !!q;
  }
  function relative(t){
    if(t<z.k.open)return '解禁前 '+ft(z.k.open-t);
    const prior=z.k.trips.filter(a=>a.start<=t).at(-1);
    if(!prior)return '解禁后 '+ft(t-z.k.open);
    const gap=t-prior.stop;
    return tags[prior.i]+' 船离场'+(gap<0?'前 ':'后 ')+ft(Math.abs(gap));
  }
  function actor(q){
    return esc(q.u.name)+'　'+q.seat.name+direction(q);
  }
  function bill(){
    const e=r.bill;
    if(!e.ok)return warn(ft(e.when)+'　'+esc(e.failure)+(e.short?'，缺 '+e.short+' 费':'')+'。本次结果只作对照。');
    return note((e.prepaid?'已经另留 '+e.fee+' 费':e.fee+' 费落地，余 '+Math.floor(e.bank+1e-8)+' 费')+
      '。与送船合用 '+e.spare+' 位，保留后续乘客的原定时刻。');
  }
  function before(){
    const d=picked.data,m=r.seat,x=options(picked.u,m);
    const why= r.first==null?(r.slots<(ctx.enemy.minBlock||1)?'剩余阻挡不足':r.misses?'小怪占位':'未接到首领'):
      '全场 '+ft(r.first)+' 接敌';
    const once=r.g.death!=null?' · '+ft(r.g.death)+' 退场':'';
    const anchor=z.k.trips[0]?.start;
    const since=anchor!=null&&r.drop>=anchor?'75% 血线后 '+ft(r.drop-anchor)+'。':'';
    const wall=d.placed.homeBase?'城墙之子生效 · ':'';
    const alarm=r.concealed.length?warn('第 '+r.concealed.map(q=>q+1).join('、')+' 段在传送中触发。先调整血线。'):'';
    const statsTop=stats([['需争取',ft(z.need.need)],['当前争取',ft(r.total)],['还差',ft(r.left)]]);
    const skill=r.g.interrupted?'换替身打断蓄技':d.duration&&x.skill&&r.g.skill<Math.min(r.end,r.g.death??Infinity)?
      act(r.g.skill,ft(r.g.skill)+' 开 '+esc(d.u.skill.name)):'';
    const cue=z.need.need>0?r.ok?'本档时长够用':r.bill.ok?'这档有风险':'先核费用和空位':'原路线时间已够';
    return `<div class="bhTop ${r.ok?'ok':'bad'}">
      <div><strong>${actor(picked)}</strong>${act(r.drop,'全场 '+ft(r.drop)+' 放')}</div>
      <div><span>${relative(r.drop)}</span><b>${cue}</b></div>
      ${skill?`<div class="sInline">${skill}</div>`:''}
      <small>${since}${why}${once}。${wall}${num(d.cap)} 生命 · 可挡 ${r.slots}</small>
    </div>${statsTop}${bill()}${alarm}
    ${r.settled?'':warn('五轮复算后火焰时序仍有分歧，请核对受击和医疗。')}
    ${r.first!=null&&r.first>r.drop&&d.gates.length&&!x.spent?note('依赖紧急除颤。若先前受击已触发，请到「条件」改成已用。'):''}
    ${r.data.u.c.known?'':warn('练度未核实。请先在队伍面板补齐等级、潜能与模组。')}
    ${r.thunder.length&&!x.bolt?note('等候和接敌期间有 '+r.thunder.length+' 轮阵雷，未假设命中。'):''}`;
  }

  function candidates(){
    const lines=rows.map(o=>{
      const fit=o.pass+' / 3';
      const desc=o.mid.bill.failure?esc(o.mid.bill.failure):o.low===o.high?ft(o.low):sec(o.low)+'–'+ft(o.high);
      return btn('bhPick',o.id,`<span><b>${actor(o)}</b><small>${ft(o.mid.drop)} 放 · ${o.data.fee} 费</small></span>
        <span>${desc}<small class="bhFit ${style(o.pass)}">${fit} 档够时</small></span>`,picked===o,'sLine');
    }).join('');
    const trials=btn('bhTab',2,'看提前几秒更稳');
    return `${before()}
      ${part('留守干员 · 可多挡多久',trials)}
      <div class="sList bhCandidates">${lines}</div>
      <div class="sInline">${btn('tab','front','核对正面四段伤害')}</div>
      ${note('先比较三档出手节奏下够时的次数，再比较最差表现。箭头指向来路，未计算朝向带来的输出。')}`;
  }
  function playback(){
    const events=r.log.map(e=>{
      const damage=e.kind==='damage';
      const title=esc(e.title)+(e.action?' · '+esc(e.action):'');
      const desc=damage?`${e.type==='physical'?'物理':e.type==='arts'?'法术':'真实'} ${num(e.amount)}`+
        (e.blocked?'　抵消 '+num(e.blocked):''):'';
      const rest=e.hp==null?'':'余 '+num(e.hp)+(e.shield?' · 盾 '+e.shield:'');
      return btn('bhAt',e.t,`<span>${title}${desc?`<small>${desc}</small>`:''}</span>
        <span>${ft(e.t)}${rest?`<small>${rest}</small>`:''}</span>`,false,'sLine bh'+e.kind);
    }).join('');
    const gaps=r.holds.map(h=>`${ft(h.t)} 到 ${ft(h.end)}，贡献 ${ft(h.end-h.t)}`).join('。');
    return `${stats([['挡住首领',ft(r.total)],['首领出手',r.strikes.length+' 段'],['额外怒目',r.flashes+' 次']])}
      ${note(gaps||'没有挡住奎隆。')}${r.misses?warn('有 '+r.misses+' 次阻挡检查时空位不够。'):''}
      ${part('逐次受击',btn('bhAt',r.drop,'定位落地'))}
      <div class="sList bhTimeline">${events||note('此时仍未落地。')}</div>
      ${note('表中伤害已扣防御、法抗和已计减伤。护盾、屏障、锁血与回复会改变实际损失。')}
      ${part('附近经过的小怪')}
      ${note('以下按无阻挡路线列进入范围的前六次。若提前击杀，实际在场更少。')}
      <div class="sList">${r.seat.pressure.filter(s=>s.end>r.drop&&s.at<r.end).slice(0,6).map(s=>
        btn('bhAt',s.at,`<span>${esc(s.s.r.enemy.name)}</span><span>${ft(s.at)} 进入</span>`,false,'sLine')).join('')||note('本时段没有重合。')}</div>`;
  }
  function stress(){
    const {base,best,rows:choices}=tune();
    const change=base!==best;
    const aim=best.grid[0].variants[0].step;
    const heads=base.late.map(l=>`<span>+${sec(l)} 秒</span>`).join('');
    const rows=base.clear.map(clear=>{
      const line=base.grid.filter(e=>e.clear===clear).map(e=>btn('bhCell',clear+'/'+e.late,`${e.pass}/3`,false,'bhFit '+style(e.pass))).join('');
      return `<b>${clear?clear+' 秒':'已清'}</b>${line}`;
    }).join('');
    const leads=choices.slice().sort((a,b)=>a.grid[0].variants[0].step-b.grid[0].variants[0].step).map(q=>{
      const t=q.grid[0].variants[0].step;
      return btn('bhLead',t,`<span>${ft(t)} 放<small>${relative(t)}</small></span>
        <span>${q.pass} / ${q.total}<small>${q===base?'当前 · ':q===best?'建议 · ':''}最少 ${ft(q.low)}</small></span>`,q===base,'sLine');
    });
    return `<div class="bhTop ${base.pass===base.total?'ok':'bad'}"><div>
      <strong>${base.pass} / ${base.total} 组够时</strong><span>最少 ${ft(base.low)}</span></div>
      ${change?`<div><span>${ft(aim)} 放 · ${best.pass} / ${best.total}</span>${btn('bhLead',aim,'采用这一步')}</div>`:
        note('这些时刻里，当前落地时间表现最好或并列。')}</div>
      ${note('每格显示三种出手节奏下能多留够时间的档数。横向是操作延迟，纵向是接触到的小怪占位多久。点一格可复看。')}
      <div class="bhGrid"><span>占位</span>${heads}${rows}</div>
      ${part('只改落地时间')}
      <div class="sList bhCandidates">${leads.join('')}</div>
      ${note('固定当前队伍、血线和其他条件。两个时刻够时次数相同，优先三档都够的格子更多、最短阻挡时间更长的时刻。这是压力测试，各格没有概率权重。')}`;
  }

  function controls(){
    const d=picked.data,op=options(picked.u,picked.seat),cap=ctx.view.cap;
    const flag=(name,text)=>btn('bhFlag',name,text,op[name]);
    const reset=btn('bhReset','','恢复默认');
    return `${part('全场假设',reset)}
      <div class="sFields">
        ${number('bhClear','小怪占位（秒）',0,30,op.clear,.5)}
        ${number('bhBusy','另扣阻挡数',0,8,op.busy)}
        ${number('bhSlots','给阻挡和送船留几位',0,cap,r.bill.spare)}
        ${number('bhLag','统一提前量（秒）',0,60,op.lead,.1)}
      </div>
      <div class="sInline">${flag('bolt','假设每轮阵雷命中一次')}</div>
      ${note('小怪设 0 表示已清。其他值假设经过的敌人活到贴身，接触后占位到指定时长，期间会攻击。另扣的阻挡数用于场上其他敌人。')}
      ${part(esc(d.what)+' · 仅这名干员')}
      <div class="sFields">
        ${number('bhHealth','落地生命（%）',1,100,Math.round(op.health*100))}
        ${number('bhPrior','此前部署次数（2 为上限）',0,2,op.prior)}
        ${number('bhDrop',r.seat.name+' 落地（全场秒）',0,sec(z.k.ko),sec(r.drop),.01)}
        ${btn('bhAuto','','按接敌倒推',!fixed.has(picked.id))}
        ${d.doll?number('bhAnimation','每次切换估时（秒）',0,4,op.animation??.5,.1):''}
      </div>
      <div class="sInline">${flag('spent','一次性保护已用')}${flag('prepaid','另留了部署费')}
        ${r.bill.failure?.includes('冷却')||r.bill.failure?.includes('待核')||op.available?flag('available','已核实在手可用'):''}
        ${d.duration?flag('skill','使用二技能')+flag('arm','为开技提前落地'):''}</div>
      ${note('另留费用时，这笔钱已在首船初始余额或实测余额之外。默认一次性保护可用，剩余生命按所选比例估计。统一提前量会清空手动时刻。')}
      ${d.doll?note('切换期间按无敌估计。替身保持 20 秒，仍占用部署位，按零阻挡、满血、同防御计算。未计替身减速、额外技力或二次开技。'):''}
      ${part('核对队伍和时间')}
      <div class="sInline">${btn('tab','crew','看留守名单')}${btn('tab','clock','调整血线')}${btn('tab','fires','核对医疗')}</div>`;
  }
  function panel(){
    refresh();
    if(!r)return `${part('核算正面阻挡')}
      ${note(!model.seats.length?'本次到达第一条生命终点前，没有经过可用的直接阻挡格。':'留守队伍中没有常态能阻挡奎隆的地面干员。已送上船的人不会再次排在正面。')}
      <div class="sInline">${btn('tab','crew','调整乘客')}${btn('tab','clock','核对血线')}</div>`;
    const who=tab?part(actor(picked),btn('bhTab',0,'换人或换格')):'';
    const bands=tab<2?group('bhBand',B.scenarios.map(p=>p.name),mode):'';
    const info=slice?warn('复看 · 小怪占位 '+slice.clear+' 秒，晚放 '+ft(slice.late)+'。'+btn('bhRestore','','回到原条件')):'';
    return `<div class="bhPanel">${group('bhTab',tabs,tab)}${who}${bands}${info}
      ${[candidates,playback,stress,controls][tab]()}
      <details class="sDetail"><summary>时间能否用到实战</summary>
        ${note('默认小怪占位 2 秒，考察留守队伍中一名新部署的地面干员。假设血线按时触发，船会抵达。不包含全队输出、全图清怪和完整治疗。')}
        ${note('承三身期间解除阻挡，阵雷落点未知。三档追击按 0、0.5、1 秒前摇和不同的连击间隔估计，实际伤害帧要对照录像。')}
        ${note('自动读取部分保命天赋。只为幽灵鲨、归溟幽灵鲨安排一次二技能。其余手动技能、闪避、其他人给的护盾与回血未计。')}
      </details></div>`;
  }
  function action(key,v){
    if(!key.startsWith('bh'))return false;
    if(key==='bhAt'){move(+v,r.seat.name);draw(false,true);return true;}
    if(key==='bhTab'){
      tab=+v;
      if(slice){unslice();reset({top:true});}
      else draw(true);
    }
    if(key==='bhBand'){mode=+v;r=null;refresh();move(r.first??r.drop,r.seat.name);draw();}
    if(key==='bhPick')selectRow(v);
    if(key==='bhCell'){
      const [clear,late]=v.split('/').map(Number);
      slice={clear,late,priorMode:mode};tab=1;
      const q=lastGrid.base.grid.find(q=>q.clear===clear&&q.late===late);
      const bad=q.variants.findIndex(o=>!o.ok);
      mode=bad<0?1:bad;
      reset({top:true});
    }
    if(key==='bhRestore'){tab=2;unslice();reset({top:true});}
    if(key==='bhLead'){preferred=picked.id;fixed.set(preferred,+v);unslice();tab=0;reset({resolve:true,top:true});}
    if(key==='bhReset'){
      const state=[ctx,z,cfg];clear();bind(...state);reset({top:true});
    }
    if(key==='bhAuto'){fixed.delete(picked.id);reset({resolve:true});}
    if(key==='bhFlag'){
      const set=v==='bolt'?common:unit();
      set[v]=!set[v];reset({resolve:true});
    }
    return true;
  }
  function unit(){
    if(!perUnit.has(picked.u.name))perUnit.set(picked.u.name,{...blank});
    return perUnit.get(picked.u.name);
  }
  function edit(key,v){
    if(!key.startsWith('bh'))return false;
    if(key==='bhHealth')unit().health=v/100;
    if(key==='bhPrior')unit().prior=v;
    if(key==='bhAnimation')unit().animation=v;
    if(key==='bhClear')common.clear=v;
    if(key==='bhBusy')common.busy=v;
    if(key==='bhSlots')common.slots=v;
    if(key==='bhLag'){fixed.clear();common.lead=v;}
    if(key==='bhDrop')fixed.set(picked.id,Math.round(30*v));
    reset({resolve:true});return true;
  }
  function state(t){
    if(!r||!model)return null;
    const p=B.position(model,r,t);
    const up=r.drop<=t&&t<Math.min(r.end,r.g.death??Infinity);
    const live=r.holds.find(h=>t>=h.t&&t<h.end);
    return {r,up,live,form:up?B.formAt(r.g,t):'',position:p&&!p.hidden?p.pos:null,arrow:direction(picked),seats:model.seats};
  }
  return {clear,bind,action,edit,panel,time,tile,state,current:()=>refresh()||null};

};
