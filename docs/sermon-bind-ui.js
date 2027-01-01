'use strict';
window.LensSermonBindUI=function({esc,btn,group,part,note,warn,ft,sec,pct,num,move,paint,at}){
  const A=window.LensSermonBind,T=window.LensTransit,S=window.LensSchedule;
  const label=k=>k==null?'—':S.coord(T.cell(k));
  const defaults=()=>({bindSeed:817,offset:0,misses:0,returnDelay:0,trace:true,frames:true});
  let scene,book,choice,options,pane,view,error,cache;
  function clear(){
    scene=book=view=null;choice=0;pane=0;options=defaults();error='';
    cache=new Map();
  }
  clear();
  const run=(i,extra={})=>{
    const {seat,pair,avoid,control}=book.compare[i];
    const config={...options,avoid,control,...extra};
    const tag=JSON.stringify([i,config]);
    if(!cache.has(tag)){
      const v=A.finish(scene,seat,pair,config);
      v.events=window.LensSermonFront.actions(v).filter(o=>o.t<v.path.stop);
      v.cap=Math.max(0,v.path.stop-1);
      cache.set(tag,v);
    }
    return cache.get(tag);
  };
  function choose(i){
    choice=i;
    view=run(i);
    const r=view.result;
    const dropped=r.build.repeat;
    const on=r.all.find(v=>v.name==='Mon3tr'&&v.at===dropped?.at);
    const hit=r.strikes.find(o=>o.i===1&&o.name==='Mon3tr');
    const at=hit?.t??on?.death??view.path.windows[1].first??r.rows[1].a;
    const key=hit?dropped.low:on?.death!=null?dropped.high:null;
    move(Math.min(view.cap,at),label(key)==='—'?'':label(key));
  }
  function open(q){
    clear();
    scene=A.opening(q);
    book=A.recommend(scene);
    if(!book.ok){error=book.reason;return;}
    choose(0);
  }
  function title(i){
    const c=book.compare[i];
    if(!c.control)return '不计束缚减速';
    if(!c.pair&&book.d.pair)return 'Mon3tr 不回场';
    if(c.custom)return [c.seat?.label,c.pair?.label].filter(Boolean).join(' / ');
    if(c.seat!==book.d.seat)return '换 '+c.seat.label;
    return !c.avoid?'冷却即下':c.pair&&A.danger(scene,c.pair)?'等火灭后下':'按重叠射程';
  }
  function problem(v){
    const r=v.result;
    if(r.build.faults.length)return r.build.faults[0].why;
    if(v.path.failed?.startsWith('前一段'))return v.path.failed;
    if(!v.stable&&v.met!=null)return '血线时刻有变';
    const rep=r.build.repeat;
    if(rep){
      const again=r.all.find(p=>p.name==='Mon3tr'&&p.at===rep.at);
      if(again?.death!=null)return ft(again.death)+' '+(again.death===rep.flare?.t?'熄灭波及':'Mon3tr 倒下');
    }
    return v.path.leak!=null?'奎隆进门':v.path.failed||'核对时刻';
  }
  function score(v){
    const row=v.result.rows[1];
    return v.ok?ft(v.met):v.path.failed?.startsWith('前一段')?'先查 75%':row.met!=null?'需核对':'差 '+num(row.left);
  }
  function resultCard(){
    const {result:r,ok,met,path}=view;
    const {seat}=book.compare[choice];
    const row=r.rows[1],w=path.windows[1];
    const mode=seat?'伊桑 '+esc(seat.label):'沿用留守';
    const heading=ok?'到 50%':row.met!=null?'待核对':'未接上';
    const info=ok?'首船离场后 '+ft(view.spent)+'触发第二趟':esc(problem(view));
    return `<div class="fbHero ${ok?'':'fbFail'}">
      <div><b>${mode}</b><span>${esc(title(choice))}</span></div>
      <div><strong>${heading}</strong><b>${ok?at(met,null,score(view)):score(view)}</b></div>
      <div class="fpRail"><i style="width:${pct(row.share)}"></i></div>
      <div><span>${info}</span><span>束缚 ${ft(w.locked)}</span></div>
    </div>`;
  }
  function line(atFrame,key,name,brief,style=''){
    const v=atFrame+'/'+(key??'');
    return btn('fpAt',v,`<time>${sec(atFrame)} 秒</time><b>${esc(name)}</b><small>${brief}</small>`,false,'fbLine '+style);
  }
  function instructions(){
    const {result:r,path,ok}=view;
    const {seat,pair,control}=book.compare[choice];
    const rep=r.build.repeat;
    const list=[];
    function add(t,key,what,why,style=''){
      if(t==null||t>view.cap)return;
      list.push({t,html:line(t,key,what,why,style)});
    }
    const p=r.build.rows.find(o=>o.name==='伊桑'&&o.kind==='unit');
    if(p&&seat)add(p.at,seat.key,'伊桑 '+seat.label,p.price+' 费');
    if(r.fires.cast!=null)add(r.fires.cast,view.set.road.file.medic.key,'开 夜莺','圣域','fbKey');
    add(scene.ticket,null,'首船离场','恢复移动');
    for(const e of r.events.filter(o=>o.t>=scene.ticket)){
      const what='开 '+e.name;
      const desc=e.name==='伊桑'?label(path.steps.find(o=>o.t===e.t)?.key)+' 进射程':e.name==='Mon3tr'?'转至 '+label(rep?.low):'手动';
      add(e.t,e.key,what,desc,'fbKey');
    }
    if(rep){
      const flare=rep.flare;
      if(flare){
        const q=r.fires.patients.find(o=>o.t<=flare.t&&o.expiry===flare.t&&o.key===flare.key);
        if(q?.saved)add(q.stop,q.key,label(q.key)+' 火已清','提前解除');
        else add(flare.t,flare.key,label(flare.key)+' 火熄灭','波及 '+label(rep.high),'fbFire');
      }
      add(rep.at,rep.high,'Mon3tr '+pair.label.split(' ')[0],rep.price+' 费');
      add(rep.core,rep.low,'重构体 '+label(rep.low),'3 费');
    }
    let body=part('按全场时钟操作',btn('fbPane',1,'比较时机'))+
      `<div class="fbList">${list.sort((a,b)=>a.t-b.t).map(o=>o.html).join('')}</div>`;
    if(rep&&ok){
      body+=note('到 50% 后，'+ft(rep.off)+' 撤回 Mon3tr。若下一段仍按原间隔达标，'+
        ft(rep.slot)+' 送第三趟需 '+rep.total+' 费。');
    }
    if(!control)body+=note('保留伊桑攻击，忽略束缚和减速。');
    if(view.path.failed?.startsWith('前一段'))body+=warn('改站位影响了首段，回「压血」重新核对。');
    const bookAt=scene.ethan?.label;
    if(seat&&seat.label!==bookAt)body+=note('开场就把伊桑从 '+esc(bookAt)+' 改到 '+esc(seat.label)+'。只在此页试算，后续不用原阻挡方案。');
    return body;
  }
  function toggles(key,items,active,show){
    return `<div class="fbAdjust">${items.map(x=>btn(key,x,show(x),x===active)).join('')}</div>`;
  }
  function comparison(){
    const {pair}=book.compare[choice],fire=A.danger(scene,pair);
    const rows=book.compare.map((c,i)=>{
      const v=run(i);
      const desc=v.ok?`束缚 ${ft(v.path.windows[1].locked)}`:esc(problem(v));
      return btn('fbChoice',i,`<span>${esc(title(i))}<small>${desc}</small></span><b>${score(v)}</b>`,i===choice,'sLine');
    });
    const place=book.d.shared.map(label).join('、');
    const active=book.compare[choice];
    const list=book.choices.map((v,i)=>{
      const title=[v.seat&&'伊桑 '+v.seat.label,v.pair&&'Mon3tr '+v.pair.label].filter(Boolean).join(' / ');
      return '<option value="'+i+'"'+(v.seat===active.seat&&v.pair===active.pair?' selected':'')+'>'+esc(title)+'</option>';
    }).join('');
    return `${part('同一随机序列 · 点排法复看',btn('fbReset','','恢复'))}
      <div class="sList fbCompare">${rows.join('')}</div>
      ${list&&book.choices.length>1?'<label class="fbSelect">改用其他重叠站位<select data-sparam="fbSpot"><option value="" disabled>选一个组合</option>'+list+'</select></label>':''}
      ${note('优先让束缚和熔毁射程重叠。'+(book.d.seat&&book.d.pair?'默认重叠格为 '+place+'。':'')+
        (book.earlier&&book.earlier.before.length?'过早控在 '+book.earlier.before.map(label).join('、')+'，可能打不到。':''))}
      ${fire?note('火区覆盖 '+label(pair.key)+'。保守排法等到 '+label(fire.key)+' 的熄灭时刻再多等 0.5 秒。若火已清掉可提前。'):''}
      ${part('回场再等几秒')}
      ${toggles('fbDelay',[0,1,2,3,4,6],options.returnDelay,v=>'+'+v)}
      ${part('前几次束缚必定落空')}
      ${toggles('fbMiss',[0,2,4,6,8,12],options.misses,String)}
      ${part('伊桑起手时还需等待')}
      ${toggles('fbOffset',[0,9,18,27,36],options.offset,v=>ft(v))}
      ${note('固定开场操作与队伍，逐手检查再部署。每次改动都会重新跟踪位置，直到达标、进门或超时。')}`;
  }
  function records(){
    const {path,result:r}=view,rolls=path.rolls.filter(q=>q.i===1);
    const w=path.windows[1],stats=path.rules;
    const trace=rolls.map((q,i)=>btn('fpAt',q.t+'/'+q.key,
      `<span>${sec(q.t)}</span><small>${label(q.key)} ${q.success?'中':'空'}</small>`,
      false,q.success?'fbHit':'')).join('');
    const flow=r.all.filter(p=>p.phases[1]>0).sort((a,b)=>b.phases[1]-a.phases[1]).map(p=>{
      const first=r.strikes.find(q=>q.name===p.name&&q.i===1);
      return line(first.t,p.key,p.name,num(p.phases[1]));
    });
    const risk=stats?note((stats.module?esc(stats.module):'无模组')+' · 平时 '+pct(stats.base)+
      '，开技 '+pct(stats.skill)+'，束缚 '+ft(stats.duration)+'。'+(stats.slow?'范围内移速 −'+pct(stats.slow)+'。':'')+
      '续上时只计算多争取的时间。'):'';
    return `${part('第二段伤害','合计 '+num(r.rows[1].sum))}
      <div class="fbList">${flow.join('')}</div>
      ${note('门槛 '+num(r.rows[1].target)+'。最后一击溢出 '+num(r.rows[1].over)+'。')}
      ${part('逐次束缚',btn('fbSeed','','换一组'))}
      ${risk}
      ${note('成功 '+w.rolls+' / '+w.attacks+' 次，最多连续落空 '+w.furthest+' 次。随机种子 '+options.bindSeed+'。')}
      <div class="fbRolls">${trace}</div>
      ${note('每格为全场秒数、首领位置和判定。点选可在地图定位。')}`;
  }
  function panel(){
    if(error)return `<div class="fbPanel">${warn(esc(error))}${btn('fpTab',0,'回压血表')}</div>`;
    const unknown=view.result.build.moves.filter(m=>!m.spec.u.c.known).map(m=>m.name);
    return `<div class="fbPanel">
      ${resultCard()}
      ${group('fbPane',['逐手','时机对照','束缚记录'],pane)}
      ${unknown.length?warn('练度待核　'+esc([...new Set(unknown)].join('、'))):''}
      ${[instructions,comparison,records][pane]()}
      ${note('只算到 50%，假定圣杯已清。点「两条命 → 圣杯」核对保护圈。未计随机落雷、完整清杂或后续船次。')}
    </div>`;
  }
  function action(k,v){
    if(!k.startsWith('fb'))return false;
    if(!book?.ok)return true;
    if(k==='fbPane'){pane=+v;paint(true);return true;}
    if(k==='fbChoice')choice=+v;
    if(k==='fbSeed')options.bindSeed=(Math.imul(options.bindSeed,1103515245)+12345)>>>0;
    if(k==='fbReset'){options=defaults();choice=0;book=A.recommend(scene);}
    if(k==='fbMiss')options.misses=+v;
    if(k==='fbDelay')options.returnDelay=+v;
    if(k==='fbOffset')options.offset=+v;
    if(k!=='fbChoice')cache.clear();
    choose(choice);paint(false);return true;
  }

  function edit(k,v){
    if(k!=='fbSpot'||!book?.ok)return false;
    const picked=book.choices[+v];
    if(!picked)return true;
    book=A.recommend(scene);
    const match=book.compare.findIndex(o=>o.seat===picked.seat&&o.pair===picked.pair&&o.avoid&&o.control);
    if(match<0)book.compare.push({seat:picked.seat,pair:picked.pair,control:true,avoid:true,custom:true});
    cache.clear();choose(match<0?book.compare.length-1:match);paint(false);return true;
  }
  function summary(){
    const s=view.ok?'已到 50% · 后两段仍需另算':problem(view)+' · 未确认到 50%';
    return s+' · 仅本次排法，不改变战绩';
  }
  function shortcuts(){
    const r=view.result,w=view.path.windows[1],rep=r.build.repeat;
    const c=rep?r.events.find(q=>q.name==='Mon3tr'&&q.t>=rep.at):null;
    const out=[[scene.ticket,null,'船离场'],[w.first,null,'伊桑'],[rep?.flare?.t,rep?.flare?.key,'火区'],[rep?.at,rep?.high,'回场'],
      [c?.t,rep?.low,'熔毁'],[view.cap,null,view.ok?'50%':'末帧']];
    return out.filter(([t])=>t!=null&&t<=view.cap).map(v=>at(...v)).join('');
  }
  return {open,clear,action,edit,panel,active:()=>view,summary,shortcuts};
};
