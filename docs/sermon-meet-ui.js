'use strict';
window.LensSermonMeetUI=function({esc,btn,part,stats,note,warn,num,sec,ft,line,jump,coord,compact}){
  const M=window.LensSermonMeet;
  const {FPS}=window.LensFerry;
  const pct=v=>v>=1?'100%':Math.min(99.9,Math.floor(1000*v)/10)+'%';
  const open=m=>m.set.z.k.open;
  const headline=(model,p,v,name)=>{
    const mark=v.met!=null?ft(v.met)+' 到 75%':v.lapse!=null?ft(v.lapse)+' 奎隆进门':'距首船差 '+num(Math.ceil(v.gap))+' 伤害';
    const state=v.ok?'零漏 · 无人倒下':v.lost||v.cost?'漏怪扣 '+v.cost+' · 倒下 '+v.lost+' 人':'观察期内未触发';
    return `<div class="eaTop emHeadline ${v.ok?'':'eaRisk'}">
      <div><strong>${mark}</strong>${name}</div>
      <div class="emTrack" role="img" aria-label="首段伤害 ${pct(v.share)}"><i style="width:${100*v.share}%"></i></div>
      ${stats([['地面击倒',v.down+' / '+p.total],['地面在场',v.left],['击落圣杯',v.cups],['余部署位',model.set.seats-p.build.issued.length+v.lost]])}
      <div><span>${state}</span><span>截止 ${ft(v.until)}</span></div>
    </div>`;
  };
  function chart(model,p){
    const w=open(model),foe=model.set.ctx.enemy;
    const now=M.snapshot(p,w-1),v=p.r.rows[0],u=p.path;
    const change=now.active.map(q=>btn('eaCarry',q.order-1,
      `<b>${q.order} · ${q.kind}</b><small>${q.arrival!=null?'漏 '+sec(q.arrival)+'s':q.death!=null?'倒 '+sec(q.death)+'s':'仍在场'}</small>`,
      false,'eaOne '+(q.arrival!=null?'eaLost':q.death!=null?'':'eaLive'))).join('');
    const links=M.boarding(model,p);
    const t=links?.gate;
    const picker=links?.rows.map(q=>line(t-1,q.key,q.name+' '+q.label,q.selected?ft(q.t)+' 接触':'到格时已满')).join('');
    const gate=links?`${part('若阵容保持到首船',jump(t-1,null,'看压线时站位'))}
      ${note(ft(t)+' 触发，预计 '+ft(links.spawn)+' 出船。只按当前存活干员计算，不含后续撤换、伤亡和增援。')}
      ${picker||note('船道上没有在场干员。')}`:
      note(u.leak!=null?'首领进门，停止计算。':'下一次召唤前仍未压到 75%，停止计算。可改开技和射程再算。');
    const top=p.r.all.filter(x=>x.sum>0).sort((a,b)=>b.sum-a.sum)
      .map(x=>line(x.first,x.key,x.name+' '+x.label+' · '+x.hits+' 次',num(x.sum))).join('');
    const paid=p.r.shield.events.filter(e=>!e.mob);
    const share=paid.reduce((n,q)=>n+q.paid,0);
    const first=paid[0],most=p.r.strikes.reduce((a,b)=>!a||b.credit>a.credit?b:a,null);
    const moves=u.changes.reduce((rows,c)=>{
      if(!rows.length||rows.at(-1).key!==c.key)rows.push(c);
      return rows;
    },[]).map(c=>jump(c.t,c.key,(coord(c.key)||'传送')+' '+sec(c.t)+'s')).join('');
    const windows=u.windows[0];
    const duel=p.duel;
    const caught=duel.catches.map(q=>line(q.t,q.key,'挡住 · '+q.name+' '+coord(q.key),
      '持续 '+ft((q.end??p.end)-q.t),'eaSkill')).join('');
    const strikes=duel.hits.map(q=>line(q.t,q.key,q.source+' → '+q.name,'−'+num(q.damage)+' · 怒目 '+q.flashes,q.died?'eaLost':'')).join('');
    const clash=caught+strikes;
    return `<div class="emCheckpoint">
      ${part('现身时还在场的地面敌人',jump(w-1,null,'回到 '+ft(w-1)))}
      ${note('已击倒 '+now.down+' 只，漏 '+now.lost+' 只。点下方编号可追踪余下 '+now.active.length+' 只的去向。')}
      ${change?`<div class="eaGrid">${change}</div>`:''}</div>
      ${part('第一段伤害',v.first!=null?jump(v.first,p.r.strikes[0]?.key,'首击 '+ft(v.first)):'')}
      ${stats([['需要',compact(v.target)],['计入',compact(v.paid)],['杯分担',compact(share)],['阵雷',compact(p.r.lightning)]])}
      ${top||warn('没有干员命中奎隆。压血时要留意敌人的移动位置和技能结束时刻。')}
      ${note('奎隆生命 '+num(foe.health)+'，先打掉 '+num(v.target)+'。分人统计按实际输出，含其召唤物和末击溢出 '+num(v.over)+'。')}
      <div class="sInline">${first?jump(first.t,first.source,'圣杯首次分担'):''}
      ${most?jump(most.t,most.key,'最大一击 '+most.name+' '+num(most.credit)):''}</div>
      ${gate}
      ${part('奎隆实际经过的格子',jump(w,null,'看现身'))}
      <div class="sInline emPath">${moves}</div>
      ${note('单独束缚 '+ft(windows.locked)+'，减速或停顿 '+ft(windows.slowed)+'，阻挡 '+ft(duel.stopped)+'。同时生效只算一次。')}
      ${part('接敌与反击')}${clash||note('没有挡住奎隆。阻挡取决于接触时的技能、剩余挡数和存活状态。')}
      ${note('最多算到 '+ft(model.end-1)+'，在触发首船、首领进门或下一次召唤前截止。后续战况仍待核对。')}`;
  }
  function shades(p){
    const s=p.shades;
    if(!s)return `${part('魂灵之影')}${note('使用维什戴尔三技能后，这里会列出魂灵之影的落点、迷彩时段和附着残影的目标。')}
      <div class="sInline">${btn('eaPlan',2,'试右路重炮')}${btn('eaPlan',3,'试双狙接力')}</div>`;
    const units=s.deploy.map(q=>line(q.t,q.key,q.name+' · '+coord(q.key),
      (q.grants?'迷彩 · ':'')+q.shots+' 发 · '+(q.end==null?'余 '+num(q.hp):ft(q.end)+' 离场'))).join('');
    const bursts=s.blast.filter(a=>a.active).map(h=>line(h.t,h.key,'余 '+h.ammo+' 弹 · '+coord(h.key),
      h.targets.length+' 个目标 · 引爆 '+h.triggers,'eaSkill')).join('');
    const shots=s.shots.map(h=>{
      const t=p.e.group.find(q=>q.code===h.code);
      return line(h.t,h.key,h.name+' → '+(t?t.order+' '+t.kind:'奎隆'),
        (h.fresh?'新残影 · ':'')+num(h.damage)+' · 返 '+h.earned);
    }).join('');
    return `${part('魂灵之影的落点')}${units||note('暂无可用位置或还没有完成部署。')}
      ${note('可选格依次为 '+(s.sites.map(coord).join('、')||'无')+'，排除当时已占用的格子。场上最多三个。')}
      ${s.missed.length?warn(s.missed.map(q=>ft(q.t)+' 未增加').join('、')):''}
      ${part('维什戴尔的迷彩')}${s.cloaks.length?s.cloaks.map(a=>line(a.t,null,'获得迷彩',ft(a.end)+' 截止')).join(''):
        warn('四邻没有存活的魂灵之影，妒仍能选中她。')}
      ${note('魂灵之影不占部署位，不能被治疗。迷彩不能免除范围伤害。')}
      ${part('三技能每发弹药')}${bursts||note('尚未发射。')}
      ${part('魂灵之影的攻击')}${shots||note('还没有命中。')}
      ${note('每次优先在持有者射程内选未附着残影的地面敌人。基础复算每发返 1 技力，复测改用 0 到 2。普通余震的随机引爆只在复测中抽取。')}`;
  }
  function legend(model,p,t){
    const frame=M.point(model,p,t),v=M.progress(p,t);
    const pct=100*(1-v.paid/model.set.ctx.enemy.health);
    const where=t<open(model)?'入定':coord(frame.key)||frame.kind;
    const trail=v.hit?ft(v.hit.t)+' '+v.hit.name+' −'+num(v.hit.credit):'尚未命中';
    return {right:'奎隆 '+where+' · '+pct.toFixed(2)+'%',
      detail:t<open(model)?'现身还需 '+ft(open(model)-t):frame.kind+' · '+trail+' · '+(v.need>0?'差 '+num(Math.ceil(v.need)):'达到 75%')};
  }
  return {headline,chart,shades,legend};
};
