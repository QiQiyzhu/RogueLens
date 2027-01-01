'use strict';
window.LensSermonCupUI=function({esc,btn,part,note,warn,ft,num,move,paint,at}){
  const D=window.LensSermonCup,A=window.LensSermonBind,U=window.LensSermon;
  const S=window.LensSchedule,T=window.LensTransit;
  const stages=['75%','50%','25%','首次击倒'];
  const name=k=>S.coord(T.cell(k));
  let guide,half,ref,options,preview,run,pick,cleared,newest,fraction;
  function clear(){
    guide=half=ref=options=preview=run=null;
    pick=0;cleared=new Set();newest=false;fraction=1;
  }
  clear();
  function load(start,view,proposed){
    clear();half=start;ref=view;options=proposed;
    if(!view.ok)return;
    preview=D.inspect(ref,A.point);
  }
  const has=()=>!!preview?.danger.length;
  function check(){
    if(!has())return;
    guide=null;
    run=D.examine(half,ref,options,{cleared:[...cleared],newest,fraction});
    if(!run.ok)return;
    const q=run.view;
    q.cap=run.stop;
    q.events=window.LensSermonFront.actions(q).filter(e=>e.t<=q.cap);
    const event=run.shield.events[0];
    const hit=preview.danger[pick].touches[0];
    const chosen=Math.min(hit.t,run.stop);
    const show=event&&hit.t>run.stop?event.t:chosen;
    move(show,name(show===chosen?hit.key:event.key));
  }
  function enter(){
    guide=null;
    if(!run)check();
    if(!run?.ok)return;
    const e=run.shield.events[0];
    move(e?.t??run.stop,e?name(e.key):'');
  }
  function summary(){
    if(guide)return '正在看未扣保护的参考时刻 · 点「回到复算」检查未清时的结果';
    if(!run?.ok)return '圣杯复算待核对';
    return (run.through?'圣杯条件下完成首条生命':'圣杯条件下未到'+stages[run.i])+
      ' · 只核算保护光环，未模拟对空输出';
  }
  function warning(){
    if(!has())return '';
    return btn('fcPane',4,`<b>先核对 ${preview.danger.length} 只圣杯</b><span>若未清，奎隆仅承受 5% 伤害　›</span>`,false,'cpDoor');
  }
  function panel(){
    if(!has())return note('当前命中没有经过圣杯保护区，或前场尚未完成。');
    if(!run?.ok)return warn(esc(run?.reason||'不能复算这组位置'))+btn('cpReset','','重新核算');
    const {shield,i,left,reason,stop,through}=run;
    const misses=shield.events;
    const head=through?'首次击倒 '+ft(stop):i===3?'首条生命未打空':'未到 '+stages[i];
    const total=misses.length;
    const first=misses[0];
    const highlight=through?'接回决战前请看实际余额':left?'还差 '+num(left)+' 伤害':esc(reason);
    const options=preview.danger.map((q,j)=>{
      const on=cleared.has(q.code),a=q.touches[0];
      const info='从 '+q.entrance+' 到 '+name(a.key);
      return `<div class="cpRow">
        ${btn('cpPick',j,`<b>${j+1}　${info}</b><small>${ft(q.slot.at)} 出场 · ${ft(a.t)} 首次重合</small>`,j===pick)}
        ${btn('cpClear',j,on?'已清':'留场',on,'cpMark')}
      </div>`;
    }).join('');
    const current=preview.danger[pick],hit=current.touches[0];
    const duration=hit.t-current.slot.at;
    const due=duration>0?num(Math.ceil(current.max*fraction*30/duration)):'当帧';
    return `<div class="cpPane">
      <div class="cpHero ${through?'cpPass':''}">
        <div><strong>${head}</strong>${at(stop,null,'看末帧')}</div>
        <div><b>${highlight}</b><span>假设清掉 ${cleared.size} / ${preview.danger.length}</span></div>
        <div><span>被分担 ${total} 次 · ${num(shield.due)} 伤害</span>${first?at(first.t,first.key,'看第一击'):''}</div>
      </div>
      ${note('紫圈内只由一只圣杯分担 95% 伤害。假设其余对空伤害已在首次分担前打完。')}
      ${part('按参考排法定位',btn('cpReset','','全部留场'))}
      <div class="sInline">${btn('cpFirst',1,'先清第 1 只')}${preview.danger.length>3?btn('cpFirst',3,'先清前 3 只'):''}${preview.danger.length>6?btn('cpFirst',7,'先清前 7 只'):''}${btn('cpFirst',preview.danger.length,'全部已清')}</div>
      <div class="cpDue"><b>第 ${pick+1} 只　${esc(current.group)}　${num(current.max*fraction)} 生命</b>
        <span>到首次重合 ${ft(duration)} · 每秒至少需 ${due} 有效伤害</span>
        <div class="sInline">${current.slot.at<=stop?at(current.slot.at,T.tileKey(current.slot.r.start),'看出场'):''}
        ${hit.t<=stop?at(hit.t,hit.key,'看重合'):btn('cpRef',pick,'看参考时刻')}</div></div>
      <div class="cpList">${options}</div>
      ${part('留场时还剩多少生命')}
      <div class="sInline">${[1,.5,.25,.1].map(v=>btn('cpLife',v,v*100+'%',fraction===v)).join('')}</div>
      ${part('保护重叠时',btn('cpSwap','',newest?'先分给后到者':'先分给先到者',newest))}
      ${note('按出场先后打破平手，同一目标尽量沿用上一只。点左边定位，点右边切换已清。未清时可能无法到达后面的参考时刻。每秒需求按出场起持续攻击估算，不含抢目标和跑出射程。')}
    </div>`;
  }


  function reference(){
    const q=preview.danger[pick],h=q.touches[0];
    guide={...ref,ending:null,cap:ref.set.z.k.ko-1};
    move(h.t,name(h.key));
  }
  function choose(j){
    pick=j;guide=null;
    const q=preview.danger[j],h=q.touches[0];
    if(h.t>run.stop){reference();return;}
    move(h.t,name(h.key));
  }
  function action(k,v){
    if(!k.startsWith('cp'))return false;
    if(!has())return true;
    if(k==='cpPick'||k==='cpRef'){
      choose(+v);paint(false);return true;
    }
    if(k==='cpReset'){pick=0;cleared.clear();newest=false;fraction=1;}
    if(k==='cpLife')fraction=+v;
    if(k==='cpSwap')newest=!newest;
    if(k==='cpClear'){
      pick=+v;
      const q=preview.danger[pick].code;
      if(!cleared.delete(q))cleared.add(q);
    }
    if(k==='cpFirst'){
      cleared=new Set(preview.danger.slice(0,+v).map(q=>q.code));
      pick=Math.min(+v,preview.danger.length-1);
    }
    check();paint(false);return true;
  }
  function overlay(t){
    if(!run?.ok)return null;
    const list=guide?preview.group:run.shield.group;
    const selected=preview.danger[pick]?.code;
    const shows=[],ids=new Set();
    const affected=new Set(preview.danger.map(q=>q.code));
    for(const q of list){
      if(!affected.has(q.code)&&!q.assigned)continue;
      ids.add(q.slot.id);
      if(!guide&&(cleared.has(q.code)||q.death!=null&&t>q.death))continue;
      const pos=U.where(q.slot,t);
      if(pos)shows.push({pos,selected:q.code===selected,code:q.code});
    }
    return {ids,shows,radius:D.RADIUS};
  }
  function legend(t){
    const subject=preview.danger[pick];
    const {events}=run.shield;
    const cur=events.filter(e=>e.t<=t);
    const q=cur.at(-1);
    const last=cur.findLast(e=>e.code===subject.code);
    const energy=last?.left??subject.max*fraction;
    const first=events[0],when=subject.touches[0];
    const flag=guide?'参考时刻 · 未扣保护':cleared.has(subject.code)?'已按清除计算':
      t<subject.slot.at?'未出场':t>=subject.slot.eta?'已离场':energy<=0?'已耗尽':'剩 '+num(energy);
    const msg=guide?'原排法 '+ft(t):q?'最近分担 '+ft(q.t)+'　'+name(q.key)+' · '+num(q.moved):'尚无分担';
    const html=`<div class="sTime"><b>圣杯 ${pick+1} · ${flag}</b><span class="sSpace"></span>${num(subject.max)} 生命</div>
      <div class="sTime"><span>${msg}</span><span class="sSpace"></span>
      ${guide?btn('cpBack','','回到复算'):btn('cpClear',pick,cleared.has(subject.code)?'恢复留场':'假设已清')}</div>`;
    const cap=guide?guide.cap:run.stop;
    const fast=[[subject.slot.at,null,'出场'],[first?.t,first?.key,'首挡'],[when.t,when.key,'参考重合'],[cap,null,'末帧']]
      .filter(([v])=>v!=null&&v<=cap).map(a=>at(...a)).join('');
    return {html,fast};
  }
  return {clear,has,load,check,action,enter,summary,warning,panel,legend,overlay,active:()=>guide||(run?.ok?run.view:null)};

};
