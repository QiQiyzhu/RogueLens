'use strict';
window.LensCrownGuardUI=function({$,esc,box,num,sec,fmt,place,clamp,apply}){

  const G=window.LensCrownGuard,Q=window.LensCrown,S=window.LensSchedule,T=window.LensTransit,P=window.LensPlanner;
  const ft=t=>sec(t/30),label=r=>r.orb?'第 '+(r.i+1)+' 球':'第 '+(r.i+1)+' 刀 '+P.ARROW[r.dir];
  const stamp=r=>label(r)+'　'+fmt(r.start/30)+'s';
  const action=(k,v,t,on=false)=>`<button type="button" data-guard="${k}" data-gv="${esc(v)}" aria-pressed="${on}">${t}</button>`;
  const select=(k,values,id)=>`<select id="g_${k}" data-gfield="${k}">${values.map(([v,s])=>
    `<option value="${esc(v)}" ${String(v)===String(id)?'selected':''}>${esc(s)}</option>`).join('')}</select>`;
  const check=(k,label)=>`<label class="eCheck"><input type="checkbox" data-gfield="${k}" ${opt[k]?'checked':''}>${label}</label>`;
  const field=(k,label,min,max,step=1)=>`<label>${label}<input id="g_${k}" data-gfield="${k}" type="number" min="${min}" max="${max}" step="${step}" value="${opt[k]}"></label>`;
  const kv=(s,v)=>`<div><span>${s}</span><b>${v}</b></div>`;
  const quote=s=>`<p class="eAdvice">${s}</p>`;
  const warn=s=>`<p class="eBlast">${s}</p>`;
  const empty=(t='暂无可用格')=>`<p class="eAdvice">${t}</p>`;
  let ctx,row,settings,opt,clock,policy,actual,free,page,index,mode,cell,r,cur,who,view,aim,shot,bad,why;
  function fresh(){
    opt={budget:32,choice:'',lead:1.2,delay:2.5,arrive:2.5,estimate:false,skill:false,
      offset:0,exitsText:'',cleared:{},fixes:{},friends:[],marks:{},hold:[],offGuide:false};
    mode='inspect';page='field';index=1;cell='';who='';why='';
  }
  function status(i){
    return opt.marks[i]??(policy.rows[i]?'yes':'no');
  }
  const crew=n=>ctx.crew.find(u=>u.name===n);
  const reservations=()=>row.shot.deploy.list.map(p=>p.u.name);
  const near=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
  function exits(){
    const lines=opt.exitsText.trim().split(/[,，、\s]+/).filter(Boolean);
    let prev=-1;
    const values=lines.flatMap(t=>{
      const m=t.match(/^(\d{1,3}(?:\.\d{1,2})?)[*x×](\d{1,3})$/i);
      if(!m||+m[1]>=settings.killed||+m[2]<1||+m[1]<=prev)return [];
      prev=+m[1];return [[prev,+m[2]]];
    });
    bad=values.length!==lines.length;
    return bad?[]:values;
  }
  function recalc(){
    clock=G.opening(ctx,{...opt,killed:settings.killed});
    const reserved=[...reservations(),...opt.hold,...opt.friends.map(o=>o.name)];
    const credit={arrive:opt.arrive,clear:settings.clear,exits:exits()};
    policy=G.assign(ctx,clock,{...opt,...credit,reserved,compare:true});
    if(policy.mask!==opt.choice)opt.choice='';
    actual=G.ledger(ctx,clock,clock.orbs.map(a=>status(a.i)==='yes'),credit);
    free=G.ledger(ctx,clock,[],credit);
    inspect();
  }
  function inspect(){
    index=clamp(index,0,Math.max(0,clock.events.length-1));
    r=clock.events[index];
    if(!r)return;
    cur=G.cutoff(ctx,clock,r,opt);
    const pick=r.orb?policy.rows[r.i]:null;
    const u=crew(who)||pick?.u||crew('逻各斯')||ctx.crew[0];
    who=u?.name||'';
    shot=r.orb?policy.cases[r.i]:null;
    view=r.orb?null:G.lanes(ctx,r,u,cur);
    const tiles=r.orb?shot.out:view.spots;
    const first=pick?.space||shot?.options[0]||view?.ranked[0]||tiles[0];
    if(!cell||!tiles.some(o=>o.at===cell))cell=first?.at||'';
    const focus=tiles.find(o=>o.at===cell)||first;
    aim={u,pick,tiles,focus,p:cur.pos||r.pos,k:(shot||view).k,
      fit:view?.ranked.find(o=>o.at===cell),d:cur.dir??r.dir};
    if(r.orb){
      const friends=cur.friends.slice();
      if(pick)friends.push({at:pick.space.at,pos:pick.space.pos,name:pick.u.name});
      aim.first=G.first(...G.segment(aim.p,ctx.map.sage),friends);
    }
  }
  function read(next,record,config,rebuild){
    if(!opt||ctx?.board.id!==next.board.id||rebuild)fresh();
    ctx=next;row=record;settings=config;recalc();
    return sidebar();
  }
  function paint(){
    const panel=$('gVisual');
    if(!r){
      panel.innerHTML=empty('当前打空时刻前没有完整挥砍或卫护。到「条件」修改时间。');
      return;
    }
    const ghosts=G.shades(ctx,r.start,cur.removed,opt.offset);
    const fixes=Object.keys(opt.fixes).length;
    const detail=shot?(shot.guide.length?'攻略参考':'几何估计'):'剑气叠线';
    const source=cur.pos?'手动位置':S.coord(aim.p)+' 附近';
    const meter=`<span>相距 ${fmt(aim.k.d)} 格</span><span>伤害 ×${aim.k.outgoing}</span><span>物法承伤 ${Math.round(aim.k.taken*100)}%</span>`;
    panel.innerHTML=`<div class="eHead"><div class="gStepper">${action('step',-1,'上一招')}
      ${select('event',clock.events.map((q,i)=>[i,stamp(q)]),index)}${action('step',1,'下一招')}</div><span>${detail}</span></div>
      <div class="cMapBox"><div id="gMap">${draw(ghosts)}</div></div>
      <div id="gReading" class="cReading"><b>${r.orb?ft(r.start):ft(r.end)} ${r.orb?'起手':'斩出'}</b>${meter}</div>
      <div class="cOffset" id="gOffset">尊主 ${source} · ${ghosts.length} 处残影 · ${r.orb?'预计 '+ft(r.start+Math.ceil(opt.arrive*30-1e-8))+' 抵达':'本体 '+P.ARROW[aim.d]+'，蓄力始于 '+ft(r.start)}</div>
      <div class="gModes">${[['inspect','查格'],['place','摆人'],['boss','校正尊主'],['clear','清残影']].map(([v,t])=>action('mode',v,t,v===mode)).join('')}
        ${action('undo',0,'清空标记'+(fixes?' ('+fixes+')':''))}</div>
      <div class="gHelp">${esc(why||({inspect:'点格子查看承伤或挡球条件。双王与残影的图标不占用点击。',place:'点格子摆放'+(aim.u?.name||'当前干员')+'，再点已占格可移走。标记从本招开始生效。',boss:'点地面格校正本招位置。此招起停用攻略表，之后每招仍需按实况核对。',clear:'点箭头标记残影已清，再点恢复。后续边路刷新会重新出现。'})[mode])}</div>`;
  }


  function draw(ghosts){
    const grid=ctx.board.grid,w=grid[0].length,h=grid.length;
    const text=(str,cls='')=>`<text class="${cls}" y=".01">${str}</text>`;
    const at=(p,s)=>`<g transform="translate(${p[0]} ${p[1]})">${s}</g>`;
    const line=(a,b,c)=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="${c}"/>`;
    const mark=(pos,cls,v)=>at(pos,`<g class="${cls}"><circle r=".32"/>${text(v)}</g>`);
    let base='',marks='',paths='',buttons='';
    const body=aim.tiles,tags=new Map(body.map(q=>[q.at,q]));
    for(let i=0;i<w;i++)base+=at([i,-.93],text(i+1,'axis'));
    for(let j=0;j<h;j++){
      if(/^#+$/.test(grid[j]))continue;
      base+=at([-1,j],text(String.fromCharCode(65+j),'axis'));
      for(let i=0;i<w;i++){
        const v=grid[j][i];if(v==='#')continue;
        const p=[i,j],key=T.tileKey(p),t=S.coord(p),q=tags.get(t);
        let cls=({'^':'high','_':'off',G:'exit',S:'entrance',b:'pad'})[v]||'';
        let label=({G:'终',S:'入',b:'＋','^':'·'})[v]||'';
        if(aim.fit?.shape.has(key))cls+=' reach';
        if(q&&r.orb){
          if(q.eligible){cls+=' best';label=q.listed?'接':'试';}
          else if(q.contact!=null){cls+=' edge';label='?';}
        }else if(q?.hits.length){
          cls+=q.boss?' fatal':' risk';label=String(q.hits.length);
        }
        if(cur.removed.includes(t))label='清';
        if(cell===t)cls+=' focus';
        base+=at(p,`<rect class="${cls}" x="-.46" y="-.46" width=".92" height=".92" rx=".105"/>${text(label,'gridText')}`);
        const detail=q&&r.orb&&q.eligible?'可试挡球':q?.hits?.length?q.hits.length+' 道剑气':'';
        buttons+=`<rect class="gTarget" data-guard="at" data-gv="${t}" x="${i-.5}" y="${j-.5}" width="1" height="1"><title>${t} ${detail}</title></rect>`;
      }
    }
    const s=ctx.map.sage;
    if(r.orb){
      const seg=G.segment(aim.p,s);
      paths+=line(aim.p,s,'bodyAxis')+line(...seg,'ball');
      for(let j=1;j<=3;j++){
        const p=seg[0].map((v,i)=>v+(seg[1][i]-v)*j*.25);
        paths+=at(p,'<circle r=".07" fill="#ffdd99"/>');
      }
    }else{
      for(const l of view.lines){
        const [x,y]=l.pos,b=[[w-.6,y],[x,h-1.6],[-.4,y],[x,-.4]][l.dir];
        paths+=line(l.pos,b,l.boss?'cut bossCut':'cut');
      }
    }
    for(const g of ghosts)marks+=mark(g.pos,g.hidden?'side':'ghost',P.ARROW[g.dir]);
    if(aim.fit)marks+=mark(aim.fit.pos,'target',P.ARROW[aim.fit.dir]);
    if(r.orb&&aim.pick)marks+=mark(aim.pick.space.pos,'target','挡');
    for(const f of cur.friends)marks+=mark(f.pos,'friend',esc(f.name.slice(0,1)));
    marks+=mark(s,'saint','贤')+mark(aim.p,'lord',r.orb?'尊':P.ARROW[aim.d]);
    const caption=r.orb?'绿格可选 · 黄线拟合球路 · ? 仅擦边或待核':'红线尊主 · 橙线残影 · 数字为重叠数';
    return `<svg viewBox="-1.6 -1.53 ${w+1.4} ${h+0.28}" role="img" aria-label="双王开局 ${stamp(r)} ${caption}">${base}${paths}${marks}${buttons}</svg>
      <div class="cCaption"><b>${esc(cell)} ${aim.fit?P.ARROW[aim.fit.dir]:''}</b><span>${caption}</span></div>`;
  }
  function unitPick(){
    const opts=ctx.crew.map(u=>[u.name,u.name+' · '+(u.op.high?'高台':'地面')+(u.c.known?'':' *')]);
    return `<div class="gPick">${select('who',opts.length?opts:[['','暂无干员']],who)}
      ${select('cell',aim.tiles.map(p=>[p.at,p.at+' · '+(p.type==='high'?'高台':'地面')]),cell)}</div>`;
  }
  function editStrip(){
    return `<div class="gTurns">${r.orb?'':P.ARROW.map((d,i)=>action('dir',i,d,aim.d===i)).join('')}
      ${action('resetPos',0,'还原本招')}${cur.pos?'已校正至 '+S.coord(cur.pos):''}</div>`;
  }


  function sphere(){
    const {pick,u,focus:q,k}=aim;
    const hit=u?G.art(shot.power,u):Math.round(shot.power);
    const outcome=u&&hit>=u.v.hp?'仅靠面板扛不住。':'';
    const before=actual.moves.find(w=>w.t>=r.start&&w.inputs.some(i=>i.kind==='orb'&&i.i===r.i));
    const role=pick?esc(pick.u.name)+' · '+pick.space.at:shot.guide.length?'待安排':'看球路';
    const planned=pick?'在 '+ft(pick.time)+' 放 '+esc(pick.u.name)+'，花 '+pick.price+' 费。若能存活，约 '+ft(pick.depart)+' 再撤。':
      !r.complete?'预计转场前动作来不及完成，这颗球先留作待核。':
      shot.uncertain&&!opt.estimate?'没有可直接套用的攻略点位。按实况核对黄线，默认不把估计格当作已挡。':
      '费用、空格、冷却或预留人员不足。切到「排班」调整。';
    const audit=shot.guide.length?'常规朝谒参考 '+shot.guide.join(' / '):
      '估计格 '+(shot.options.map(w=>w.at).join(' / ')||'暂无');
    const lead=aim.first.map(o=>esc(o.name)+' '+o.at).join(' / ');
    return `<div class="eCompare gSummary">${kv('挡球安排',role)}${kv('最晚预摆',ft(r.start-Math.ceil(30*opt.lead-1e-8)))}${kv('圣贤回技',before?'+35':status(r.i)==='yes'?'+0':'待核')}</div>
      ${quote(planned)}
      <div class="gTitle"><b>${audit}</b>${action('page','schedule','看完整排班')}</div>
      ${shot.missing.length?warn(shot.missing.join(' / ')+' 仍被占用。先核实残影或己方站位。'):''}
      ${lead?quote('按当前标记，黄线路径上最先接触的可能是 '+lead+'。'):''}
      ${unitPick()}
      <div class="gDetail"><b>${esc(cell)} · ${q?.eligible?q.listed?'攻略点位':'拟合候选':q?.blocked?'已有干员':q?.contact!=null?'需核对发射点':'偏离当前球路'}</b>
        <span>${q?.support??0}/3 种偏移能碰到</span></div>
      ${q?.cross?warn('紧贴尊主，提前放下可能阻挡并改变下次挥砍。'):''}
      ${q&&u&&u.op.high!==(q.type==='high')?warn(esc(who)+' 无法按常规部署在这个地块。'):''}
      ${quote((u?esc(who)+' · '+num(u.v.hp)+' 生命 · '+u.v.res+' 法抗，':'未选择干员，')+'若被命中约受 '+num(hit)+' 法伤。'+outcome)}
      ${quote('按尊主攻击 '+num(ctx.enemy.power)+' × '+k.outgoing+' 估算，未算护盾、法闪或锁血。几何线向上校正 '+G.lift+' 格，再上下各试 0.15 格。')}
      ${editStrip()}`;
  }
  function slash(){
    const {u,focus:q,fit}=aim;
    const alive=q?.alive?(q.damage?'可承受':'避开剑气'):'有倒下风险';
    const safe=view.ranked.filter(w=>!w.damage);
    const labels=q?.hits.map(l=>l.boss?'尊主':l.at+P.ARROW[l.dir]).join('、');
    const count=q?.hits.length||0;
    const whoText=u?esc(u.name)+' · '+num(u.v.hp)+' 生命 · '+num(u.v.def)+' 防御':'使用零防御作参考';
    const best=view.ranked.slice(0,5);
    return `${unitPick()}
      <div class="eCompare">${kv(cell+' · 剑气',count+' 道')}${kv('估计物伤',num(q?.damage||0))}${kv('满血判断',u?alive:'未选人')}</div>
      ${quote(whoText+'。'+(count?'可能受击来源为 '+labels+'。':'当前格不在射线上。'))}
      ${count&&q.low<q.damage?warn('边缘判定敏感。仅算 0.5 格剑气半径，则约 '+num(q.low)+' 伤害。'):''}
      ${q&&!q.possible?warn('该干员的部署类型与所选格不符。'):''}
      ${fit?quote('在 '+place(fit)+' 的范围内'+(!view.attack.attack?view.attack.heal?'有 '+fit.team.length+' 位标记的队友。':'当前状态不主动攻击。':
        (fit.aimed?'有尊主和 ':'有 ')+fit.covers.length+' 处残影。')):''}
      ${check('skill','按技能期间的范围选朝向')}
      <div class="gTitle"><b>${safe.length} 个避线位置</b><span>仅对照本次挥砍</span></div>
      <div class="gRows">${best.map(p=>action('cell',p.at,`<b>${place(p)}</b>
        <span>${view.attack.attack?(p.aimed?'尊主 + ':'')+p.covers.length+' 残影':view.attack.heal?'可治疗 '+p.team.length+' 人':'当前不攻击'}</span>
        <span>${p.damage?num(p.damage)+' 伤':'避开'}</span>`,cell===p.at)).join('')||empty()}</div>
      ${quote('先筛存活和避线，再看射程。未计算技能就绪、仇恨、分火及提前击杀。')}
      ${editStrip()}`;
  }
  function friends(){
    if(!cur.friends.length)return '';
    return `<div class="gTitle"><b>已摆的干员</b><span>点格移走</span></div><div class="gRows">`+
      cur.friends.map(f=>{
        const u=crew(f.name);
        if(!u)return '';
        const dmg=r.orb?(aim.first.some(x=>x.at===f.at)?G.art(shot.power,u):0):G.swordRisk(view.lines,f.pos,u).damage;
        return action('friend',f.at,`<b>${f.at}</b><span>${esc(f.name)}</span><span>${dmg?num(dmg)+' 伤':'—'}</span>`);
      }).join('')+`</div>`+quote('标记只核对占格和可能受击，不自动扣费、退场或判定已挡。');
  }

  function comparisons(){
    if(policy.list.length<2)return '';
    return `<div class="gTitle"><b>想给转场省几费？</b><span>点一行换排法</span></div>
      <div class="gRows gTrade">${policy.list.map(p=>action('choice',p.mask,
        `<b>${p.spent} 费 · 挡 ${p.plan.guarded}</b><span>${p.previous} 震荡 · 余 ${p.sp} 技力</span><span>+${fmt(p.first/30)}s</span>`,
        p.mask===policy.mask)).join('')}</div>
      ${quote('末列是第二条血可选中后，若不拉开、没有额外退场，首轮震荡的时间。比较时暂不使用逐球实况标记。')}`;
  }

  function order(){
    const keep=reservations();
    const spare=ctx.crew.filter(u=>!keep.includes(u.name));
    return `<div class="eCompare">${kv('已排球数',policy.guarded+' / '+clock.orbs.length)}${kv('费用 / 预算',policy.spent+' / '+policy.limit)}${kv('攻略有记录',policy.evidence+' 球')}</div>
      <div class="eMatch">${field('budget','留给挡球的总费用',0,999)}${field('lead','提前放人（秒）',1,4,.1)}</div>
      <div class="gRows">${clock.orbs.map((z,i)=>{
        const p=policy.rows[i],guide=policy.cases[i].guide;
        return action('event',z.index,`<b>${i+1} · ${ft(p?p.time:z.start)}</b><span>${p?esc(p.u.name)+' '+p.space.at+(p.estimated?' ?':''):guide.join('/')||'看实况'}</span><span>${p?p.price+' 费'+(p.ko?' · 高危':''):'未排'}</span>`,r===z);
      }).join('')||empty('此时刻前没有卫护。')}</div>
      ${comparisons()}
      ${quote('已排的时间是预摆时刻，未排显示起手时刻。高危按满血面板判定。场上留一个空位，独立计算开场费和自然回费，无撤退返费。')}
      ${check('estimate','也允许在仅有推算的位置挡球')}
      <div class="gTitle"><b>挡球可用人选</b><span>点名字切换</span></div>
      <div class="gTurns">${spare.map(u=>action('allow',u.name,esc(u.name)+' '+u.v.dp+' 费',policy.team.includes(u))).join('')||'无空闲干员'}</div>
      ${quote('优先留给第二条血的有 '+(keep.map(esc).join('、')||'暂无')+'。已标记在场者也不重复使用。')}
      ${quote('这里只比较用谁接球。没有扣除你另行花掉的费用，转场费用仍到「条件」填实际值。')}`;
  }


  function relay(){
    return `<div class="eCompare">${kv('震荡',actual.previous+' 次')}${kv('本阶段增援',actual.adds+' 人')}${kv('带入技力',actual.sp+' / 100')}</div>
      ${settings.sp!==actual.sp||settings.previous!==actual.previous?warn('当前第二条血使用 '+settings.sp+' 技力和 '+settings.previous+' 次震荡。如需覆盖，点下方重算。'):''}
      ${quote('若一球不挡，按当前条件共 '+free.previous+' 次震荡，带入 '+free.sp+' 技力。每个漏球回复 35，萨卡兹退场每人回复 3。')}
      <div class="gMark">${clock.orbs.map((v,i)=>{
        const choose=opt.marks[i]||'plan';
        return `<div>${action('event',v.index,stamp(v))}
          ${select('orb'+i,[['plan',policy.rows[i]?'按排班 · 接住':'按排班 · 未挡'],['yes','已接住'],['no','漏了']],choose)}</div>`;
      }).join('')}</div>
      ${actual.pending?warn('还有 '+actual.pending+' 球的预计抵达时间不早于转场，先不回技。'):''}
      <label class="gInput">额外萨卡兹退场（秒 × 人数）
        <input id="g_exitsText" data-gfield="exitsText" maxlength="300" placeholder="如 25×2, 51.5×3" value="${esc(opt.exitsText)}"></label>
      ${bad?warn('按时刻递增填写，用逗号分隔，须早于第一条血打空。不完整的输入整行都未计入。'):''}
      ${quote(settings.clear?'增援中的萨卡兹已按出场后 '+settings.clear+' 秒退场。上面不要重复填。':'未自动加入增援退场。')}
      <div class="gRows">${actual.moves.map(p=>`<div><b>${ft(p.t)}</b><span>${p.inputs.some(q=>q.kind==='orb')?'卫护':'退场'} +${p.gain}</span><span>${p.pulse?'震荡 '+p.pulse.damage+' 伤':'余 '+p.sp}</span></div>`).join('')||empty('还没有回技事件。')}</div>
      <button id="gApply" type="button" data-guard="apply" class="eOpen" ${bad||clock.exit!=null?'disabled':''}>用 ${actual.sp} 技力和 ${actual.previous} 次震荡重算第二条血</button>
      ${quote('仅传入技力和已震荡次数。按同帧汇总、满 100 立刻触发并归零，未计动画中断、禁技窗口和转场时尚未结清的增援。')}`;
  }
  function details(){
    const selected=G.speedItems.filter(n=>ctx.scene.view.relics.some(q=>q.name===n));
    return `<div class="gTitle"><b>行走 ${fmt(ctx.enemy.move*1000)/1000} 格／秒</b><span>${selected.map(esc).join(' · ')||'无固定变速藏品'}</span></div>
      ${quote('以下藏品也会影响第二条血。切换后清空开局标记，不更改本局记录。')}
      <div class="gTurns">${G.speedItems.map(n=>action('speed',n,esc(n),selected.includes(n))).join('')}</div>
      <div class="eMatch gInputs">
        ${field('killed','首条血打空时刻（秒）',0,250)}
        ${field('delay','卫护动作时长（秒）',.5,5,.1)}
        ${field('arrive','卫护起手至抵达（秒）',0,10,.1)}
        ${field('offset','边路残影延后（秒）',0,60,.5)}</div>
      ${check('offGuide','已发生阻挡或额外减速，停用攻略格')}
      ${quote('开场等 3 秒，挥砍蓄力约 9 秒，收招后冷却 10 秒。卫护首次 18 秒，收招后冷却 18 秒。动作期间不走路。卫护动作及球的飞行按假设输入，显示的时刻是估计值。')}
      ${quote('默认行走时沿关卡路径。初始残影约 250 秒退场，边路按每 10 秒刷一处估算。延迟只整体平移边路刷新的时间。')}
      ${quote('常规图攻略格来自 IS Central，适用于未移位的四组固定变速条件。其他情况使用拟合线，仅作候选。没有推算临时减速、阻挡普攻或隐匿效果。')}
      ${quote('残影基础攻击 1,500。剑气按攻击力的 1.5 倍先结算防御，再给尊主计入双生倍率。未计减伤、闪避或环境伤害。')}
      <div class="gTurns">${action('reset',0,'重置开局试算')}</div>`;
  }
  function sidebar(){
    opt.killed=settings.killed;
    return `<div class="eTabs gTabs">${[['field','查站位'],['schedule','排班'],['relay','转场技力'],['params','校正']].map(([key,t])=>action('page',key,t,key===page)).join('')}</div>
      ${clock.exit!=null?warn('无阻挡时，约 '+ft(clock.exit)+' 抵达终点，早于假定击破。请改首条血打空时刻。'):''}
      ${page==='params'?details():page==='relay'?relay():page==='schedule'?order():
       r?(r.orb?sphere():slash())+friends():empty('当前时间内没有可检查的招式。')}`;
  }


  function show(top=false,left=false){
    const target=$('cPage'),y=target.scrollTop;
    target.innerHTML=sidebar();
    target.scrollTop=top?0:y;
    paint();
    if(left&&window.innerWidth<=860)$('gVisual').parentElement.scrollTop=0;
  }
  function jump(to){
    index=to;cell='';who='';why='';page='field';mode='inspect';
    inspect();show(true,true);
  }
  function tap(v){
    const pos=G.addr(v),terrain=ctx.board.grid[pos[1]]?.[pos[0]];
    if(!terrain||terrain==='#')return;
    const slot=aim.tiles.find(p=>p.at===v);
    if(mode==='clear'){
      if(opt.cleared[v]!=null)delete opt.cleared[v];
      else if(G.shades(ctx,r.start,[],opt.offset).some(g=>g.at===v))opt.cleared[v]=r.start;
      else why='这里目前没有残影。请点残影的方向箭头。';
    }else if(mode==='boss'){
      if(T.surface(terrain)==='high'||v===S.coord(ctx.map.sage)){
        why='请选择可通行地面。';return;
      }
      opt.fixes[r.index]={pos,dir:aim.d};cell='';
    }else if(mode==='place'){
      if(opt.friends.some(o=>o.at===v)){
        opt.friends=opt.friends.filter(o=>o.at!==v);return;
      }
      if(!slot||!aim.u||aim.u.op.high!==(slot.type==='high')){
        why='当前无法放在这里，先核对干员类型、占格与残影。';return;
      }
      if(near(pos,aim.p)<.55){why='尊主站在这里，可能将他挤开。请先校正位置。';return;}
      if(opt.friends.length>=ctx.scene.view.cap&&!opt.friends.some(o=>o.name===who)){
        why='已达到当前部署位上限。';return;
      }
      opt.friends=opt.friends.filter(o=>o.name!==who);
      opt.friends.push({name:who,pos,at:v,since:r.start});cell=v;
    }else if(slot){cell=v;page='field';}
    else why='此格暂不可用。残影被清除后，可用「清残影」标记。';
  }
  function act(e){
    const node=e.target.closest('[data-guard]');
    if(!node)return false;
    const {guard:k,gv:v}=node.dataset;
    why='';
    if(k==='apply'){
      if(!bad&&clock.exit==null)apply('sp',actual);
      return true;
    }
    if(k==='speed'&&G.speedItems.includes(v)){apply(k,v);return true;}
    if(k==='event'||k==='step'){jump(k==='step'?index+(+v):+v);return true;}
    if(k==='mode')mode=v;
    if(k==='at'&&r)tap(v);
    if(k==='choice'){opt.choice=v;cell='';who='';}
    if(k==='page')page=v;
    if(k==='allow'){
      opt.hold=opt.hold.includes(v)?opt.hold.filter(n=>n!==v):[...opt.hold,v];
      if(opt.friends.some(o=>o.name===v))why='这个干员已标记上场，先从地图移走。';
    }
    if(k==='reset')fresh();
    if(k==='undo'){
      opt.fixes={};opt.cleared={};opt.friends=[];cell='';mode='inspect';
    }
    if(k==='cell')cell=v;
    if(k==='friend')opt.friends=opt.friends.filter(o=>o.at!==v);
    if(k==='dir'&&r)opt.fixes[r.index]={pos:aim.p,dir:+v};
    if(k==='resetPos'&&r)delete opt.fixes[r.index];
    recalc();show(k==='page'||k==='reset',k==='cell');return true;
  }
  function edit(e){
    const el=e.target,k=el.dataset.gfield,v=el.value;
    why='';
    if(k==='event'){jump(+v);return;}
    if(k==='who'){who=v;cell='';}
    if(k==='cell')cell=v;
    if(k==='killed'){apply(k,Math.round(clamp(+v,0,250)));return;}
    if(/^orb\d+$/.test(k)){
      const i=+k.slice(3);
      if(v==='plan')delete opt.marks[i];
      else opt.marks[i]=v;
    }else if(Object.hasOwn(opt,k)){
      opt[k]=el.type==='checkbox'?el.checked:el.type==='number'?clamp(+v,+el.min,+el.max):v;
      if(k==='delay'||k==='offset'){
        opt.cleared={};opt.friends=[];opt.fixes={};cell='';
        why='时刻已改变，请按新顺序重新标记。';
      }
    }
    recalc();show();
  }
  function drop(){ctx=row=settings=opt=clock=policy=actual=free=r=cur=view=aim=shot=null;}
  return {read,paint,act,edit,drop};

};
