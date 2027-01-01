'use strict';
window.LensOfferView=function({$,esc,Engine,Field,Ops,book,rules,db,items,relicInfo,stateOf,dialog,close,baseState,pick,read}){
  const M=window.LensOfferRules,Life=window.LensLifeUI;
  const model=M.create({Engine,Field,Ops,book,rules,db});
  const T=window.RLRelicTiers,tiers=T.create(items.keys());
  const options=(list,current)=>list.map(([v,label])=>`<option value="${esc(v)}"${v===current?' selected':''}>${esc(label)}</option>`).join('');
  const control=(id,title,values,v)=>`<label>${esc(title)}<select data-cfg="${id}">${options(values,v)}</select></label>`;
  const point=(index,swap)=>swap?'格 '+String(index+1).padStart(2,'0'):index===0?'左':'右';
  const timeLabel=M.time;
  function forecast(r,goal){
    const w=M.between(r,goal);
    if(!w||(!w.count&&!w.arrivals.some(row=>row.length)))return '';
    const eta=w.arrivals.map((rows,i)=>{
      const side=w.arrivals.length>1?(i?'右 · ':'左 · '):'';
      return rows.slice(0,4).map(x=>`<div class="${x.type==='cross'?'urgentEta':''}"><b>${side}${esc(x.name)} × ${x.n} → ${esc(x.cell)}</b>
        <span>${timeLabel(x.earliest)}${x.last>x.earliest?' 至 '+timeLabel(x.last):''}</span></div>`).join('')+
        (rows.length>4?`<small>另有 ${rows.length-4} 组</small>`:'');
    }).join('');

    const list=w.groups.slice(0,4).map(g=>`<div><b>${esc(g.name)} × ${g.n}</b><span>${timeLabel(g.first)}${g.last>g.first?' 至 '+timeLabel(g.last):''}</span></div>`).join('');
    return `<section class="offerWave"><strong>提前 ${Number((w.hi-w.lo).toFixed(2))} 秒能赶上什么</strong>
      ${list||'<small>这段时间内没有新的固定出场记录。</small>'}${w.groups.length>4?`<small>另有 ${w.groups.length-4} 类</small>`:''}
      <small>上方是最早出场时间。${w.groups.some(g=>g.conditional)?'清场和分波条件可能推迟出场。':''}</small>
      ${eta?`<strong>预计抵达目标点</strong>${eta}
      <small>按未阻挡、未击杀估算，含出场动作与等待。${w.arrivals.some(v=>v.some(x=>x.type==='cross'))?'橙色敌人有可能在两种方案的时差内抵达。':''}</small>`:''}</section>`;
  }

  function bars(result,goal){
    if(result.mode!=='choice'||result.lifePending||result.lines.length!==2||result.lines.some(r=>r.blocked)||
        result.hasInspiration&&!result.before.field.inspiration)return '';
    const rows=result.lines.map(row=>{
      const value=M.metric(row,result.before.line.picks[0]?.name,goal);
      return {name:row.name,value};
    });
    const max=Math.max(...rows.map(row=>row.value));
    if(!rows.every(row=>Number.isFinite(row.value))||!(max>0))return '';
    const attr=M.stat(goal);
    const title=goal==='skill'?'首人技能就绪':goal==='again'?'首人第二轮就绪':attr?'首人面板'+attr[1]:'所选干员全部到位';
    return `<div class="offerBars"><div>${title} · ${attr?'越高越好':'越短越早'}</div>${rows.map((row,i)=>
      `<div class="offerMeter"><span>${i?'右':'左'}　${esc(row.name)}</span><span class="offerTrack"><i style="width:${(row.value/max*100).toFixed(2)}%"></i></span><b>${attr?row.value:timeLabel(row.value)}</b></div>`).join('')}</div>`;
  }

  function teamChange(delta){
    if(!delta.table.length)return '';
    const rows=delta.table.map(u=>`<div class="offerUnit"><b>${esc(u.name)}${u.known?'':' *'}</b><span>${esc(u.entries.map(x=>x.text).join(' · '))}</span></div>`);
    return rows.slice(0,3).join('')+(rows.length>3?`<details><summary>另有 ${rows.length-3} 人变化</summary>${rows.slice(3).join('')}</details>`:'');
  }
  function timing(v,again){
    if(!v.picks.length)return '';
    return `<div class="offerClock">${v.picks.map((p,i)=>`<div><span>${i+1}　${esc(p.name)} · ${p.cost} 费</span>
      <b>${p.reason?esc(p.reason):timeLabel(p.at)}</b></div>`).join('')}
      ${v.picks[0]?.ready!=null?`<small>${esc(v.picks[0].name)} 首次技能就绪 ${timeLabel(v.picks[0].ready)}</small>`:''}
      ${again&&v.picks[0]?.again!=null?`<small>首次结束后等 ${+v.picks[0].wait.toFixed(2)} 秒 · 第二轮就绪 ${timeLabel(v.picks[0].again)}</small>`:''}</div>`;
  }
  function renderItem(row,r,advice,details,goal){
    const {name,blocked,index}=row,swap=r.mode==='exchange';
    const badge=advice.indices?.includes(index)?' favorable':'';
    const heading=`<span>${point(details.slots?.[index]??index,swap)}</span>${esc(name||'待选')}`;
    if(blocked)return `<div class="offerCard limited"><h4>${heading}</h4><p>${esc(blocked)}</p></div>`;
    const {delta,after}=row;
    const change=swap&&r.before.line.end!=null&&after.line.end!=null&&r.before.line.end!==after.line.end;
    const extra=[...row.notes];
    if(change)extra.unshift('换出后下齐时间 '+timeLabel(r.before.line.end)+' → '+timeLabel(after.line.end));
    const tags=extra.length?`<p class="offerNote">${esc(extra.join('。'))}</p>`:'';
    const facts=`<p class="offerRule">${esc(relicInfo(items.get(name)))}</p>`;
    const body=(delta.stage.length?`<div class="offerStage">${esc(delta.stage.join(' · '))}</div>`:'')+teamChange(delta);
    const caution=!body&&row.kind==='held'?`<small>${row.calculated?'已算项目中未见面板变化，请核对触发条件。':'此项只作提示，战斗影响未量化。'}</small>`:'';
    const stream=swap?`<details${badge||extra.length||body?' open':''}><summary>${body?'查看换出后的差额':'效果和条件'}</summary>${facts}${body}${caution}</details>`:
      `${facts}${timing(after.line,goal==='again')}${body}${caution}`;
    return `<article class="offerCard${badge}"><h4>${heading}</h4>${tags}${stream}</article>`;
  }

  function attach(host,state,mode,names,meta={}){
    const swap=mode==='exchange',team=state.squad.slice();
    const fields={inspiration:state.field?.inspiration||'',ore:state.ore||0,goal:meta.goal||'start',
      first:team[0]||'',second:team[1]||''};
    const choices=team.map(n=>[n,n]);
    const keyRows=team.length?control('first','先部署',choices,fields.first)+
      (team.length>1?control('second','再部署',[['','只看第一人'],...choices],fields.second):''):'';
    const target=!swap&&team.length?control('goal','优先比较',[['start','入场时间'],['skill','首人开技'],['again','首人第二轮就绪'],['attack','首人攻击'],['hp','首人生命'],['defense','首人防御'],['resist','首人法抗'],['speed','首人攻速']],fields.goal):'';
    host.classList.add('offerTools');
    host.innerHTML=`<div class="offerHead"><b>${swap?'失与得 · 逐件换出':'灵光乍现 · 二选一'}</b>
      <span>${esc(state.name)}${state.hard?' · 紧急':''}　N${state.d}</span></div>
      <div class="offerFields">${keyRows}${target}
        ${control('inspiration','入场灵感',[['','待核对'],['no','没用'],['yes','用了']],fields.inspiration)}
        <label hidden>首轮打完弹药用时（秒）<input type="number" inputmode="decimal" step="any" min="0.1" max="600" placeholder="开技到打完" data-ammo-time></label>
        <label>当前源石锭<input type="number" min="0" max="999" value="${fields.ore}" data-cfg="ore"></label>
      </div>
      ${Life.controls(state.field?.life,'offer')}
      <label class="lifeGain" hidden><input type="checkbox" data-immediate>拿到藏品就开战，计入新获得的生命和护盾</label>
      <div data-decision></div>`;
    const cfg=key=>host.querySelector('[data-cfg="'+key+'"]');
    let labels=names.slice(),details=meta;
    const selected=host.querySelector('[data-decision]');
    function refresh(){
      const order=[fields.first,fields.second].filter(Boolean);
      if(cfg('second')){
        for(const opt of cfg('second').options)opt.disabled=opt.value===fields.first;
      }
      const life=Life.read(host),instant=host.querySelector('[data-immediate]');
      const duration=host.querySelector('[data-ammo-time]');
      const ammoSeconds=fields.goal==='again'?duration.valueAsNumber:null;
      const result=model.compare(state,mode,labels,{...fields,life,order,ammoSeconds,immediate:instant.checked,invalidLife:Life.invalid(host)});
      duration.parentElement.hidden=fields.goal!=='again'||!result.before.line.picks[0]?.ammo;
      instant.parentNode.hidden=!result.canProject;
      Life.update(host,result.report,life,esc);
      const r=result,advice=M.advise(result,fields.goal),{a}=r.before;
      cfg('inspiration').parentElement.hidden=!r.hasInspiration||!team.length;
      cfg('ore').parentElement.hidden=!team.length||![...r.bag,...labels].some(n=>items.has(n)&&(items.get(n)?.m.speed||rules[n]?.some(q=>q.stack==='gold')));
      const desc=details.uncertain?'有待核对的名称。先按首选预览，收下前请核对。':'';
      const open=swap?'按当前背包加选中项计算，每次只交出一件。':'左右分别从同一个背包出发。';
      const baseline=`${a.dp??'未知'} 起手费 · ${a.cap??'未知'} 部署位`+(r.before.line.end!=null?' · 原先下齐 '+timeLabel(r.before.line.end):'');
      const why=team.length?'按所选顺序首次部署，只算自然回费。未计先锋产费、占位例外、操作耗时和敌人干扰。技能就绪只算可确定的暖机与冻结。':
        '还没选择干员。可先看藏品和关卡差额，再录入实际队伍。';
      const para=r.unknown.length?'* 待核对练度 · '+r.unknown.join('、')+'。':'';
      const headsup=state.name==='授法'?'按关卡起手试算，无忧觉决战请单独核对送达名单和余费。':'';
      selected.innerHTML=`<div class="offerHint">${esc(open+' '+baseline)}</div>${desc?`<p class="offerWarn">${esc(desc)}</p>`:''}
        <div class="offerVerdict" role="status"><b>${esc(advice.title)}</b><p>${esc(advice.reason)}</p></div>
        ${bars(r,fields.goal)}
        ${fields.goal==='again'?'<p class="offerHint">按首次就绪即开计算。'+(!duration.parentElement.hidden?'假设两边用同样时长打完弹药，攻速和接敌有变化时请重填。':'技能持续到自然结束。')+'第二轮充满后仍要等敌人进入射程。未计天赋回技、凋亡、手动延迟或提前关技。</p>':''}
        ${forecast(r,fields.goal)}
        <div class="offerList${swap?' swaps':''}">${r.lines.map(row=>renderItem(row,r,advice,details,fields.goal)).join('')}</div>
        <small class="offerLimit">${esc(para+headsup+why+' 只在这里试算，源石锭和条件不会写回本局。')}</small>`;
      return r;
    }
    Life.bind(host,refresh);
    host.oninput=e=>{if(e.target.matches('input[data-life],[data-ammo-time]'))refresh();};
    host.onchange=e=>{
      if(e.target.matches('[data-life],[data-immediate]')){refresh();return;}
      const k=e.target.dataset.cfg;
      if(!k||!Object.hasOwn(fields,k))return;
      const last=fields.first;
      fields[k]=k==='ore'?Math.min(999,Math.max(0,Math.floor(+e.target.value||0))):e.target.value;
      if(k==='ore')cfg(k).value=String(fields[k]);
      if(k==='first')host.querySelector('[data-ammo-time]').value='';
      if(k==='first'&&fields.first===fields.second){
        fields.second=last;cfg('second').value=last;
      }
      refresh();
    };
    refresh();
    return (newLabels,info={})=>{labels=newLabels.slice();details=info;return refresh();};
  }


  function lifeSample(){
    const s={...baseState(),name:'朝谒',depth:5,d:18,
      relics:['国王的新枪','国王的延伸','魔王的旗帜','魔王的床榻','魔王的祭器','湖中神盾'],
      squad:['伊内丝','逻各斯','维什戴尔','黍','山','夜莺']};
    for(const name of s.squad)s.details[name]={phase:2,level:90,skill:['伊内丝','山'].includes(name)?2:3,
      rank:10,potential:1,trust:100,known:true};
    s.field.life={current:1,max:1,shield:'yes'};
    return s;
  }

  function scenario(){
    const s={...baseState(),name:'朝谒',depth:5,d:18,relics:['巴别塔誓言'],ore:35,
      squad:['锏','维什戴尔','夜莺']};
    for(const name of s.squad)s.details[name]={phase:2,level:90,skill:3,rank:10,potential:1,trust:100,known:true};
    s.field.inspiration='no';
    return s;
  }
  function open(mode='choice',demo=false){
    const sample=mode==='life',again=mode==='again';
    if(sample||again){mode='choice';demo=true;}
    const swap=mode==='exchange';
    const state=sample?lifeSample():demo?scenario():stateOf();
    if(again){
      state.squad=['逻各斯','玛恩纳','维什戴尔','伊内丝'];
      state.relics=[];state.details={};
      for(const name of state.squad)state.details[name]={phase:2,level:90,skill:name==='伊内丝'?2:3,rank:10,potential:1,trust:100,known:true};
    }
    const example=['古怪的长笛','微缩舞台模型','无主的回忆','红色蝴蝶结','魔王的祭器','“小格兰法洛”','药枚','羽兽肝酱','美愿时代的留恋','热水壶'];
    const list=again?['衣卡兹','叙拉古人的愤怒']:sample?['诸王的冠冕','老蒲扇']:swap?(demo?example:state.relics.filter(n=>!T.support.has(n))):(demo?['老近卫军之锋','原始痕迹']:['','']);
    const choices=[...items.keys()].filter(n=>!T.support.has(n)&&(!tiers.expected(n,state.d)||tiers.expected(n,state.d)===n))
      .sort((a,b)=>a.localeCompare(b,'zh-CN'));
    const editable=swap?'':
      `<div class="offerInputs">${list.map((n,i)=>`<label>${i?'右':'左'}侧藏品<input type="text" autocomplete="off" maxlength="90" placeholder="输入名称，或从列表选择" value="${esc(n)}" list="lootNames" data-side="${i}"></label>`).join('')}</div>
      <datalist id="lootNames">${options(choices.map(n=>[n,n]),'')}</datalist>`;
    dialog(demo?'藏品取舍 · 独立示例':'藏品取舍',`<div id="offerManual">
      <div class="offerSwitch"><button type="button" data-mode="choice" aria-pressed="${!swap&&!sample&&!again}">二选一</button>
        <button type="button" data-mode="exchange" aria-pressed="${swap}">失与得</button>
        <button type="button" data-mode="again" aria-pressed="${again}">再开技能</button>
        <button type="button" data-health aria-pressed="${sample}">压血示例</button>
        <button type="button" data-other>${demo?'用我的队伍':'看 N18 示例'}</button>
        <button type="button" data-photo>读截图</button></div>
      <p class="tiny">${again?'先看逻各斯第二次充满时的出怪，再换首人为伊内丝或维什戴尔。示例精二 90、潜一、信赖 100、无模组，伊内丝二技能，其余三技能，均专三。':sample?'把目标生命从 1/1 改成 2/3，看看哪件能提高攻击。六职业队伍精二 90、潜一、信赖 100，伊内丝和山用二技能，其余三技能，均专三。':demo?'示例队伍精二 90、信赖 100、潜一、三技能专三，无模组，持有巴别塔誓言。不会改动本局。':
        swap?'只在背包里试算。实际可交换的物品请以画面为准。':'已选难度的常规版本列在下拉框里，其他版本可填完整名称。'}</p>
      ${editable}<div id="trialOffers"></div><div id="saveOffer" class="row"></div></div>`);
    const el=$('offerManual');
    el.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>open(b.dataset.mode,demo));
    el.querySelector('[data-health]').onclick=()=>open('life');
    el.querySelector('[data-other]').onclick=()=>open(mode,!demo);
    el.querySelector('[data-photo]').onclick=()=>{close();read();};
    if(swap&&!list.length){
      $('trialOffers').innerHTML='<p class="offerHint">背包还没有收藏品。可以先读失与得截图，或试试 N18 示例。</p>';return;
    }
    const update=attach($('trialOffers'),state,mode,list,{goal:again?'again':sample?'attack':'start'});
    if(!swap){
      const current=list.slice();
      const refresh=()=>{
        const r=update(current);
        $('saveOffer').replaceChildren();
        if(demo)return;
        for(const line of r.lines){
          if(line.blocked)continue;
          const btn=document.createElement('button');
          btn.type='button';btn.textContent='只加入「'+line.name+'」';
          btn.onclick=()=>{
            if(stateOf()!==state||state.relics.some(n=>T.slot(n)===T.slot(line.name)))return;
            close();pick(line.name);
          };
          $('saveOffer').append(btn);
        }
      };
      el.querySelectorAll('[data-side]').forEach(input=>{
        input.oninput=()=>{
          const name=input.value.trim().slice(0,90);
          input.setAttribute('aria-invalid',String(!!name&&(!items.has(name)||T.support.has(name))));
          current[+input.dataset.side]=name;refresh();
        };
      });
    }
  }
  return {attach,open};
};
