'use strict';
window.LensSermonUI=function({$,esc,opts,read,example,make,roster,hand}){
  const U=window.LensSermon,F=window.LensFerry,T=window.LensTransit;
  const S=window.LensSchedule,P=window.LensPlanner,box=$('sermonBoard');
  const {fr,FPS,D}=F;
  const tabNames={early:'开局',ride:'送船',block:'阻挡',front:'压血',crew:'队伍',adds:'出怪',fires:'清火',end:'射程',fight:'火力',clock:'校时'};
  const filters=['光环','“苦痛的快乐”','滚动先祖','锈刃-久居','阿纳萨羯磨','城墙之子'];
  const fmt=x=>Number(x.toFixed(2)),sec=x=>fmt(x/FPS),ft=x=>sec(x)+' 秒';
  const num=n=>n==null?'—':Math.round(n).toLocaleString('zh-CN');
  const pct=n=>Number((n*100).toFixed(1))+'%';
  const coord=p=>S.coord(p.pos)+P.ARROW[p.dir];
  const unitNames=a=>a.map(u=>esc(u.name)).join('、')||'无';
  const limit=(n,lo,hi)=>Math.min(Math.max(n,lo),hi);
  const tags=['75%','50%','25%'];
  const areas=['正面','无忧觉'];
  const btn=(k,v,label,on=false,style='')=>`<button type="button" class="${style}" data-sact="${k}" data-sv="${esc(v)}" aria-pressed="${on}">${label}</button>`;
  const group=(k,labels,q)=>`<div class="sSwitch">${labels.map((s,i)=>btn(k,i,s,i===q)).join('')}</div>`;
  const number=(key,name,lo,hi,value,step=1)=>`<label>${name}<input data-sparam="${esc(key)}" min="${lo}" max="${hi}" step="${step}" type="number" value="${esc(fmt(value))}"></label>`;
  const select=(key,name,values,chosen,show=v=>v)=>`<label>${name}<select data-sparam="${esc(key)}">${opts(values,chosen,show)}</select></label>`;
  const check=(k,name,value)=>`<label class="sCheck"><input type="checkbox" data-sparam="${esc(k)}" ${value?'checked':''}>${name}</label>`;
  const warn=s=>`<div class="sWarn">${s}</div>`;
  const note=s=>`<p class="sNote">${s}</p>`;
  const stats=vals=>`<div class="sStats">${vals.map(([name,v])=>`<span><small>${name}</small><b>${v}</b></span>`).join('')}</div>`;
  const part=(name,right='')=>`<div class="sPart"><h3>${name}</h3>${right}</div>`;
  const jump=(t,title)=>btn('at',t,title||ft(t));
  const switchItem=(a,x)=>a.includes(x)?a.filter(n=>n!==x):a.concat(x);
  const included=(u)=>cfg.wanted.includes(u.name);
  const cargo=i=>ctx.boats[i].sites;
  let sample,source,cfg,ctx,z,deploy,tab,clock,trip,zone,edit,row,focus,track,mode,face,activeSite;

  const lab=window.LensSermonRunUI({$,esc,hand,btn,number,check,stats,part,note,warn,fmt,sec,ft,pct,num,
    alter(mods){
      const alt={...source,...mods};
      return roster(alt,make(alt));
    },
    draw(reset=false){if(tab==='fight')paint(reset);},move(t){if(tab==='fight')clock=t;},
    change(k,v){
      if(k==='late'){open('late');return;}
      if(k==='preset'||k==='storm'){open(k==='storm'?'storm':'power');return;}
      if(k==='item')source.relics=switchItem(source.relics,v);
      if(k==='ore')source.ore=v;
      refresh();
    }});

  const blocker=window.LensSermonBlockUI({esc,btn,number,select,stats,part,warn,note,ft,sec,fmt,group,tags,
    move(t,name){clock=t;focus=name;},
    draw(reset=false,only=false){if(only)seek(clock);else paint(reset);}});
  const pressure=window.LensSermonFrontUI({$,esc,btn,number,group,stats,part,note,warn,ft,sec,pct,num,
    move(t,p){clock=t;focus=p;},
    defender:()=>blocker.current(),playback:lab.playback,hand,
    paint(reset=false,only=false){if(tab==='front'){if(only)seek(clock);else paint(reset);}}});
  const opening=window.LensSermonEarlyUI({$,esc,btn,number,select,group,part,stats,note,warn,num,ft,sec,
    move(t,name){clock=t;focus=name;},
    paint(reset=false,only=false){if(tab==='early'){if(only)seek(clock);else paint(reset);}},
    swap(ore,extended){open(extended?'meet':'early',ore);}});
  const repair=window.LensFerryRepairUI({esc,btn,number,stats,part,warn,note,ft,sec,fmt,group,tags,hand,
    get:()=>({ctx,cfg,z,clock,trip,open:box.open}),
    replace(value,i,t,site,reset){
      z=value;tab='ride';trip=i;focus=site;mode='look';track=null;zone=0;
      clock=z.k.trips[i].start+t;
      sync(false,reset);
    },
    look(i,t,site){trip=i;focus=site;clock=z.k.trips[i].start+t;seek(clock);},
    draw:reset=>paint(reset)});

  function init(){
    repair.clear();blocker.clear();pressure.clear();opening.clear();
    lab.init(sample==='sweep',sample==='storm',sample==='thunder',sample==='late');
    const v=make({...source,name:'授法',depth:6,hard:false});
    ctx=U.prepare(T.assemble(v),roster(source,v),{chaos:source.confusion});
    const wanted=(sample==='power'||sample==='sweep'||sample==='storm'||sample==='thunder'||sample==='late'||sample==='recover'||sample==='hold'||sample==='front'||sample==='early'||sample==='meet')?['伊内丝','玛恩纳','维娜·维多利亚','Mon3tr','阿米娅','蕾缪安','维什戴尔']:sample?['Mon3tr','蕾缪安','逻各斯','维什戴尔','伊内丝','玛恩纳','伊桑']:U.formation(ctx);
    cfg={wanted,pins:sample?{Mon3tr:{boat:2,at:'D7'}}:{},prior:{},ready:{},missing:[],
      first:sample==='recover'||sample==='hold'||sample==='front'||sample==='early'||sample==='meet'?18:10,gaps:[10,10,10],extend:0,pause:false,stacks:0,flex:1,funds:40,reserve:0,lead:1.5,spacing:.8,
      shadow:[[],[],[]],locked:[[],[],[]],meds:['',''],every:0,uptime:1,chain:true,pure:0,
      mainAt:22,finalAt:0,light:true,active:true,offsets:{},land:{},seconds:65.5,change:3,hold:false};
    tab='ride';clock=0;trip=0;zone=0;edit=wanted[0]||'';row=0;focus='';track=null;mode='look';face='';activeSite='';
  }
  function open(standalone=false,ore=standalone==='meet'?90:60,extend=standalone==='meet'){
    const early=standalone==='early'||standalone==='meet';
    const sky=standalone==='sky',chained=standalone==='chain',continuation=standalone==='bind'||chained||sky;
    sample=continuation?'front':standalone;
    source=sample?example(sky||early):structuredClone(read());
    if(early){
      const E=window.LensSermonEarly;
      source.ore=ore;
      source.relics=ore>=85?E.light.concat(E.plus):[...E.light];
    }
    source.name='授法';source.depth=6;source.hard=false;
    if((sample==='power'||sample==='sweep'||sample==='storm'||sample==='thunder'||sample==='late'||sample==='recover'||sample==='hold'||sample==='front')){source.ore=sample==='late'||sample==='recover'||sample==='hold'||sample==='front'?90:95;source.relics.push(...lab.presets);}
    if(sample==='storm'||sample==='thunder'){source.confusion=true;source.relics.push('统帅肖像','投币玩具');}
    init();cfg.meet=extend;
    if((sample==='power'||sample==='sweep'||sample==='storm'||sample==='thunder'||sample==='late'))tab='fight';
    box.innerHTML=`<div class="sShell">
      <div class="sTop"><h2 id="sHeading">授法</h2><span id="sSource">${standalone==='meet'?'N18 开局至首船':early?'N18 现身前防守':sky?'N18 圣杯分路防守':chained?'N18 两条生命联排':continuation?'N18 束缚接力示例':sample==='front'?'N18 正面压血示例':sample==='hold'?'N18 正面阻挡示例':sample==='recover'?'N18 送船重排示例':sample==='late'?'N18 莲座收尾示例':sample==='thunder'?'N18 阵雷示例':sample==='storm'?'N18 混乱示例':(sample==='power'||sample==='sweep')?'N18 真伤示例':sample?'N18 示例':'本局队伍'}</span>
        <div class="sSpace"></div>${btn('source','',sample?'用本局队伍':'试 N18 示例')}${btn('close','','关闭　×',false,'bare')}</div>
      <div class="sStrip" id="sStrip"></div>
      <div class="sWork">
        <section class="sChart" aria-label="两区路线与计时">
          <div class="sBar" id="sBar"></div>
          <div class="sMap" id="sMap"></div>
          <div id="sRead"></div>
          <div class="sTrack">
            <div class="sTime"><b id="sNow"></b><span id="sMode"></span><span class="sSpace"></span>
            ${btn('nudge',-30,'−1 秒')}${btn('nudge',30,'+1 秒')}</div>
            <input id="sSeek" aria-label="按战斗帧定位" min="0" step="1" type="range">
            <div id="sMarkers"></div>
          </div>
          <div id="sFast"></div>
        </section>
        <div class="sControls"><div id="sTabs" aria-label="选项"></div><div id="sPanel"></div></div>
      </div>
      <div class="sFoot"><span id="sMessage" role="status"></span><span>单关条件推演 · 不会改动本局</span></div>
    </div>`;
    if(!box.open)box.showModal();
    refresh(true);
    if(sample==='recover'||sample==='hold'||sample==='front')repair.begin(0);
    if(sample==='hold')section('block');
    if(early)section('early');
    if(sky)pressure.continueToAir();
    else if(chained)pressure.continueToEnd();
    else if(continuation)pressure.continueToHalf();
    if(sample==='front')section('front');
  }
  function refresh(jumpBoat=false){
    const v=make(source);
    ctx=U.prepare(T.assemble(v),roster(source,v),{chaos:source.confusion});
    z=repair.rebase(ctx,cfg,U.pass(ctx,cfg));
    sync(jumpBoat);
  }
  function sync(jumpBoat=false,reset=false){
    deploy=U.deploy(ctx,z,cfg);
    lab.bind(ctx,z,source,cfg);
    blocker.bind(ctx,z,cfg);pressure.bind(ctx,z,cfg);opening.bind(ctx,z,cfg,source,sample);
    if(jumpBoat)clock=tab==='fight'?z.k.debut:target(trip);
    if(tab==='fight'&&clock<z.k.transfer)clock=z.k.debut;
    if(!deploy.list.some(a=>a.u.name===face))face=deploy.list[0]?.u.name||'';
    if(!cfg.wanted.includes(edit))edit=cfg.wanted[0]||'';
    if(row>=z.k.batches.length)row=0;
    if(track!=null&&!z.k.batches[row].list.some(p=>p.id===track))track=null;
    const {k,plan}=z;
    $('sStrip').innerHTML=`<b>N${ctx.view.d} · 第六层</b><span>奎隆 ${num(ctx.enemy.health)} × 2</span>
      <span>防 ${num(ctx.enemy.armor)} · 抗 ${ctx.enemy.resistance}</span><span>${ctx.view.cap} 部署位 · ${ctx.crew.length} 人</span><span>${source.ore||0} 源石锭</span>
      <span>${ctx.chaos?'思维混乱':'无混乱'}${source.relics.includes('阿纳萨羯磨')?' · 羯磨':''}</span>${repair.banner()}`;
    $('sSeek').max='';
    $('sMessage').textContent=`拟送 ${plan.count} 人 · 决战可用 ${z.final.length} 人 · `+
      (z.need.need?'正面需留住奎隆至少 '+ft(z.need.need):z.need.hides.length?'部分触发点落在传送中':'按无阻挡路线校时');
    paint(reset);
  }
  function target(i){
    const w=z.k.trips[i];
    return w.start+(w.people[0]?.time??w.lane.spawn);
  }
  function currentFace(){
    const item=deploy.list.find(a=>a.u.name===face);
    const free=item?.choices.filter(p=>!item.blocked.includes(p.key))||[];
    const pick=free.find(p=>p.id===activeSite)||item?.pick||free.find(p=>p.reaches>0);
    return {item,free,pick};
  }
  function paint(reset=false){
    $('sTabs').innerHTML=Object.entries(tabNames).map(([id,s])=>btn('tab',id,s,id===tab)).join('');
    const p=$('sPanel'),scroll=reset?0:p.scrollTop;
    box.dataset.sermon=tab;
    if(tab==='early'&&(sample==='early'||sample==='meet'))$('sSource').textContent=opening.extended()?'N18 开局至首船':'N18 现身前防守';
    if(tab!=='fight')$('sMessage').textContent='拟送 '+z.plan.count+' 人 · 决战可用 '+z.final.length+' 人 · '+
      (z.need.need?'正面需留住奎隆至少 '+ft(z.need.need):z.need.hides.length?'部分触发点落在传送中':'按无阻挡路线校时');
    else $('sMessage').textContent=lab.summary()||('转场预估 '+fmt(z.plan.dp)+' 费 · '+(source.ore||0)+' 源石锭 · 只核算决战');
    p.innerHTML=({early:opening.panel,ride,block:blocker.panel,front:pressure.panel,crew,adds,fires,end,fight:lab.panel,clock:calibrate})[tab]();
    p.scrollTop=scroll;
    seek(clock);
  }


  function draw(zone,t,live,visible,boss,movie,clock){
    const beam=tab==='early'?opening.beam():tab==='fight'&&zone&&lab.beam();
    const a=zone?16:0,b=zone?24:13,scale=40,w=(b-a+2)*scale+8,h=(beam?9:8)*scale+6;
    const x=c=>(c-a+1.15)*scale,y=r=>(r+1.15)*scale;
    const final=zone===1,road=final?ctx.last.routes[0]:ctx.boss;
    const sel=tab==='adds'&&track!=null?z.k.spawns.find(r=>r.id===track):null;
    const wave=z.k.trips[trip],preview=tab==='ride'||tab==='crew';
    const show=tab==='end'?currentFace().pick:tab==='fires'?z.files[zone].medic:null;
    const power=final&&movie?.selection();
    const formation=power?movie.stage(t):null;
    const guard=tab==='block'&&!final&&blocker.state(t);
    const teams=tab==='early'?opening.state(t):tab==='front'&&!final&&pressure.state(t);
    const area=teams?.cups?.shots&&teams.marks.find(q=>S.coord(q.pos)===focus)?.shape;
    const keyList=power?formation.find(q=>q.pick)?.shape:area||show?.shape;
    let tiles='',labels='',edges='',marks='';
    const text=(p,s,cl='sGlyph')=>`<text class="${cl}" x="${fmt(x(p[0]))}" y="${fmt(y(p[1]))}">${esc(s)}</text>`;
    const dot=(p,label,cl='mSmall',r=12)=>`<g class="${cl}"><circle cx="${fmt(x(p[0]))}" cy="${fmt(y(p[1]))}" r="${r}"/>${text(p,label,'sGlyph')}</g>`;
    for(let i=a;i<=b;i++)labels+=text([i,-.81],i+1,'sAxis');
    for(let i=0;i<=(beam?7:6);i++){
      labels+=text([a-.81,i],String.fromCharCode(i+65),'sAxis');
      for(let j=a;j<=b;j++){
        const c=ctx.board.grid[i][j],pos=[j,i],key=T.tileKey(pos),name=S.coord(pos);
        const high=c==='^',water=preview&&!final&&i===wave.lane.y;
        if(c==='#'&&!water&&!beam)continue;
        const bolt=beam?beam.mark(key):null;
        if(bolt?.n){
          marks+=`<text class="sbCount" x="${x(j)+12}" y="${y(i)-12}">${bolt.n}</text>`;
        }
        if(bolt?.hot||bolt?.injured)marks+=`<circle class="${bolt.hot?'sbHigh':'sbLow'}" cx="${x(j)-12}" cy="${y(i)-12}" r="3.7"/>`;
        const available=(final?ctx.last:ctx.base).spaces.find(p=>p.key===key);
        const enabled=water&&cargo(trip).some(q=>q.name===name);
        const stop=enabled&&(cfg.locked[trip].includes(name)||repair.blocked(trip,name)),shade=water&&cfg.shadow[trip].includes(j);
        const cross=cfg.light&&live.some(q=>U.touches(q,pos));
        const tile=available?(high?'high':'floor'):({S:'in',A:'in',G:'out',I:'out',U:'in',O:'exit'}[c]||'other');
        const front=guard&&guard.seats.some(q=>q.key===key);
        const cl=[tile,front?(guard.r.seat.key===key?'bhHere':'bhOption'):'',water?'rowOn':'',enabled?'seat':'',shade?'shade':'',cross?'cross':'',keyList?.has(key)?'reach':'',
          focus===name?'focus':'',beam&&c==='#'?'sbOuter':'',bolt?.cl||''].join(' ');
        const symbol=stop?'×':available?(high?'▪':'·'):({S:'入',G:'终',A:'船',I:'出',U:'入',O:'始'}[c]||'');
        const action=front||teams&&(!!available||tab==='early')||enabled||beam||(tab==='end'||power)&&available;
        tiles+=`<g class="sTile ${cl}" data-sact="cell" data-sv="${name}" ${action?'role="button" tabindex="0"':''} aria-label="${name} ${high?'高台':available?'地面':symbol}${bolt?.info||''}" ${bolt?'aria-pressed="'+bolt.center+'"':''}>
          <rect x="${x(j)-18}" y="${y(i)-18}" width="36" height="36" rx="4"><title>${name} ${high?'高台':available?'地面':''}${stop?' 已禁用':''}${cross?' 尼卢火十字范围':''}${bolt?.info||''}</title></rect>
          ${text(pos,symbol,stop?'sStop':'sCell')}</g>`;
      }
    }
    function trail(r,cl){
      if(!r)return;
      for(const v of r.segments){
        if(v.a[0]<a||v.b[0]>b)continue;
        edges+=`<path d="M${fmt(x(v.a[0]))} ${fmt(y(v.a[1]))} L${fmt(x(v.b[0]))} ${fmt(y(v.b[1]))}" class="${cl}"/>`;
      }
    }
    if(tab!=='early')trail(road,'sPath');
    if(teams?.route)trail(teams.route,'sTrace');
    const danger=power?.rear&&power.threat.ride;
    if(danger)trail(ctx.sets[danger.branch].routes[0],'sLatePath');
    if(sel)trail(sel.r,'sTrace');
    if(preview&&!final){
      edges+=`<path d="M${x(0)} ${y(wave.lane.y)} H${x(13)}" class="sSail"/>`;
      for(const [i,q] of wave.people.entries())marks+=dot(q.pos,i+1,'mOrder');
    }
    const chalices=teams?.cups;
    if(chalices)for(const cup of chalices.shows){
      const [a,b]=cup.pos;
      edges+='<circle class="'+(cup.selected?'cpRange cpFocus':'cpRange')+'" cx="'+fmt(x(a))+
        '" cy="'+fmt(y(b))+'" r="'+fmt(chalices.radius*scale)+'"/>';
      marks+=dot([a-.27,b-.3],'杯',cup.selected?'mCup cpChosen':'mCup',10);
    }

    if(teams?.mobs){
      const event=teams.victim;
      if(event){
        const target=T.cell(event.key);
        edges+=`<path class="eaAim" d="M${x(event.origin[0])} ${y(event.origin[1])} L${x(target[0])} ${y(target[1])}"/>`;
        if(event.arts)edges+=`<circle class="eaRange" cx="${x(event.origin[0])}" cy="${y(event.origin[1])}" r="${2.5*scale}"/>`;
      }
      for(const m of teams.mobs){
        const [u,v]=m.pos;
        marks+=dot([u+.24,v-.23],m.glyph,'eaFoe'+(m.hot?' eaTarget':''),m.hot?12:9);
      }
    }
    const shadows=new Map();
    for(const {r,pos} of visible){
      if(chalices?.ids.has(r.id)||r.ride||r.id===track&&tab==='adds')continue;
      const cell=pos.map(Math.round),k=T.tileKey(cell);
      const v=shadows.get(k)||{p:cell,n:0};
      v.n++;shadows.set(k,v);
    }
    for(const {p,n} of shadows.values()){
      const at=[p[0]+.23,p[1]-.23];
      if(p[0]>=a&&p[0]<=b)marks+=dot(at,n>1?n:'','mMob',n>1?9:5);
    }
    for(const q of live)marks+=dot(q.pos,'火','mFire',12);
    if(tab==='end'&&final)for(const [j,p] of deploy.list.entries()){
      if(p.pick&&p.u!==show?.u&&p.pick.key!==show?.key)marks+=dot(p.pick.pos,j+1,'mOrder',12);
    }
    const medic=z.files[zone].medic;
    if(medic&&(tab==='fires'||tab==='end'))marks+=dot(medic.pos,medic.dir===3?'↑':P.ARROW[medic.dir],'mMed',13);
    if(show)marks+=dot(show.pos,P.ARROW[show.dir],'mPlace',14);
    if(sel){
      const p=visible.find(o=>o.r.id===sel.id)?.pos;
      if(p&&!sel.ride)marks+=dot(p,'敌','mTrack',13);
    }

    if(power){
      for(const item of formation){
        if(!item.deployed)continue;
        const cls=item.pick?'mPlace':item.cast?'mMed':'mOrder';
        marks+=dot(item.pos,item.glyph,cls,item.pick?14:12);
        if(item.core&&t-clock.debut>=fr(item.core.at)&&!item.shift&&!item.pastCore)
          marks+=dot(item.core.pos,'核','mCore',12);
      }
    }


    if(teams)for(const q of teams.marks){
      if(!teams.mobs){
        marks+=dot(q.pos,q.glyph,q.med?'mMed':q.boat?'mOrder':q.glyph==='核'?'mCore':'mPlace',13);
        continue;
      }
      const hp=q.health;
      const percent=hp?Math.max(0,Math.min(1,hp.hp/hp.cap)):1;
      const state=percent<=0?' out':q.shade?' spirit':q.active?' skill':'';
      const label=q.shade?q.glyph:q.name.slice(0,1)+q.glyph;
      const desc=q.name+' '+S.coord(q.pos)+q.glyph+(hp?' 生命 '+num(hp.hp)+' / '+num(hp.cap):'');
      marks+=`<g class="emUnit${state}" transform="translate(${fmt(x(q.pos[0]))},${fmt(y(q.pos[1]))})" role="img" aria-label="${esc(desc)}">
      <rect width="34" height="32" x="-17" y="-16" rx="7"/>
      <text x="0" y="-2">${esc(label)}</text>
      <path d="M-11 10h22" class="meter"/>
      ${percent>0?`<path d="M-11 10h${fmt(22*percent)}" class="life${percent<.35?' low':''}"/>`:''}</g>`;
    }
    if(guard){
      const p=guard.r.seat.pos;
      const kind=guard.live?'mHold':guard.up?'mPlace':'mGhost';
      marks+=dot(p,guard.up?(guard.form?guard.form.charAt(0):guard.arrow):t<guard.r.drop?'候':'退',kind,12);
    }
    if(boss&&boss[0]>=a&&boss[0]<=b)marks+=dot(boss,'奎','mBoss',14);
    for(const {r,pos} of visible)if(r.ride)marks+=dot(pos,'舟','mBoat',14);
    return `<svg viewBox="0 0 ${w} ${h}" role="group" aria-label="${areas[zone]}路径和点位">${tiles}
      <g class="sInk">${edges}${labels}${marks}</g></svg>`;
  }
  function seek(t){
    const early=tab==='early';
    const surface=early?opening:pressure;
    const attack=early?opening.active():tab==='front'&&pressure.active();
    const {k,need}=attack?attack.set.z:z;
    const movie=tab==='fight'?lab:attack?.ending;
    const tail=movie?.selection()?.sweep?movie.selection():null;
    const cap=attack?(attack.cap??k.ko-1):tail?k.debut+tail.until:k.end;
    if(+$('sSeek').max!==cap){
      $('sSeek').max=cap;
      $('sMarkers').innerHTML=k.trips.filter(w=>w.start<cap).map((w,i)=>`<i style="left:${pct(w.start/cap)};width:${pct((Math.min(w.stop,cap)-w.start)/cap)}">${tags[i]}</i>`).join('')+
        (k.debut<cap?`<i class="sLast" style="left:${pct(k.debut/cap)};right:0">决战</i>`:'');
    }
    t=clock=limit(Math.round(t),0,cap);
    zone=+(t>=k.transfer);
    const fight=zone&&movie?.current(t);
    const guard=tab==='block'&&!zone&&blocker.state(t);
    const fp=attack&&!zone&&(t<k.ko||attack.air)&&surface.state(t);
    const file=guard?guard.r.file:z.files[zone],live=fp?fp.live:fight?fight.live:file.lights.filter(q=>q.t<=t&&q.stop>t);
    const cursor=fight?Math.min(t,k.debut+fight.now):t;
    const visible=[];
    for(const r of k.spawns){
      if(r.at>cursor)break;
      const sample=fight?movie.lookup(r,cursor):cursor;
      const path=tail&&r.phase===2?{...r,stop:r.eta}:r;
      const pos=sample==null?null:U.where(path,sample);
      if(pos&&pos[0]>=zone*16&&(zone||pos[0]<14))visible.push({r,pos});
    }
    if(fight)visible.push(...movie.inFlight(cursor));
    const boss=fp?fp.position:guard&&cursor>=k.open?guard.position:fight?.done?null:U.position(ctx,k,cursor,cfg.hold?need.need:0);
    const boat=k.trips.find(w=>t>=w.start&&t<w.stop);
    const stage=t<k.open?'入定':t<k.ko?boat?'承三身 '+tags[boat.i]:'自在':t<k.transfer?'重生':t<k.debut?'转场':'无忧觉';
    const relative=zone?t-k.debut:boat?t-boat.start:0;
    const upcoming=k.storms.find(p=>p.hit>=t&&p.hit<k.end);
    const arrival=guard?guard.r.leak!=null&&cursor>=guard.r.leak:!cfg.hold&&!zone&&t<k.ko&&U.advance(k,t)>=need.raw||zone&&t>=k.goal&&!fight?.done;
    const bolt=fight&&tab==='fight'&&lab.beam();
    const note=early?opening.beam()?'点选预警中心，最多三格':'点操作看射程 · 点怪看路线':fp?.cups?'先看保护圈与分担时刻':fp?fp.leak?'已到蓝门':'点部署格查看干员':guard?arrival?'奎隆已到蓝门':guard.live?'阻挡中 · 奎隆停步':guard.form?guard.form+' · 暂停阻挡':guard.up?'在场 · 等待接敌':cursor<guard.r.drop?'描边格可切换站位':'阻挡者已退场':bolt?(relative<bolt.warning?'预警还有 '+ft(bolt.warning-relative):relative<bolt.t?'落雷倒计时 '+ft(bolt.t-relative):
      relative===bolt.t?'本轮落雷':'落雷后 '+ft(relative-bolt.t)):tail?.rear&&relative>tail.rear.critical?'主路已结束 · 仅作轨迹参考':
      fight&&tail?(fight.done?'已击倒首领 · 继续看增援去向':'点操作或敌人查看时间'):fight?(fight.over?'已停止，停在结算帧':fight.done?'击倒首领 · 尚需清场':'点操作行定位开技与站位'):arrival?'无阻挡时已到终点':upcoming&&upcoming.t<=t?'落雷倒计时 '+ft(upcoming.hit-t):
      tab==='ride'||tab==='crew'?['点击格子查看','点可登船格禁用或恢复','点船道标记减速'][['look','lock','shade'].indexOf(mode)]:
      tab==='adds'?'橙线为所选路径':tab==='end'?'绿格为所选射程':'棕格为火焰十字范围';
    $('sSeek').value=t;
    $('sNow').textContent=ft(t);
    $('sMode').textContent=stage+(relative>0?' +'+ft(relative):'');
    $('sBar').innerHTML=group('zone',areas,zone)+`<span>${esc(note)}</span>`;
    const msg=early?'咬 · 阿咬　妒 · 法术　金框开技 · 血条为推演值':tail?.rear?.second?'蓝线为莲座路线 · 进门不扣生命':zone?'C20 → C21 停 15 秒 → G21':'C7 → A7 传送 → D10 → F10 → F7';
    const bar=early?'紫圈为圣杯保护范围 · 橙线为选中路线':fp?.cups?.shots?'紫圈为圣杯保护范围 · 绿格为所选射程':fp?.cups?'紫圈为圣杯保护范围 · 高亮为所选圣杯':fp?.status?'奎隆'+(fp.status==='束缚'?'被缚':fp.status)+' · 杂兵按无阻挡路线标出':fp?'箭头为朝向 · 红点按无阻挡路线标出':guard?'亮框可换格 · 箭头朝来路 · 红点按无阻挡标出':bolt?(bolt.heat?'红点为失守组合　黄点为新增倒下':'亮框为中心　角标为覆盖次数'):fight?'箭头为所选位置　红点为增援':tab==='end'?'数字为席位　箭头为朝向':tab==='ride'||tab==='crew'?'数字为登船顺序　亮框可登船':'红点为敌人　数字为同格数量';
    $('sMap').classList.toggle('sbBoard',!!bolt||!!(early&&opening.beam()));
    $('sMap').innerHTML=draw(zone,cursor,live,visible,boss,movie,k)+`<div><span>${msg}</span><span>${bar}</span></div>`;
    const cell=focus&&ctx.board.grid[focus.charCodeAt(0)-65]?.[Number(focus.slice(1))-1];
    const danger=focus&&live.filter(q=>U.touches(q,[Number(focus.slice(1))-1,focus.charCodeAt(0)-65]));
    const desc=focus?focus+(cell==='^'?' 高台':'')+' · 受 '+danger.length+' 团火影响':
      upcoming?'下次落雷 '+ft(upcoming.hit)+' · 随机 3 格':'当前区间末段';
    $('sRead').innerHTML=`<div class="sTime"><b>${areas[zone]} · ${live.length} 团火</b><span>物法保留 ${pct(U.ratio(file,t))}</span>
      <span class="sSpace"></span><span>在途 ${visible.filter(v=>!v.r.ride).length}</span></div>
      <div class="sTime"><span>${esc(desc)}</span><span class="sSpace"></span>
      ${btn('light','',cfg.light?'隐藏火区':'显示火区',cfg.light)}</div>`;
    $('sFast').innerHTML=jump(k.open,'解禁')+k.trips.map((w,i)=>btn('trip',i,tags[i]+' 船',boat===w)).join('')+
      jump(k.transfer,'转场')+jump(k.debut,'决战')+jump(k.goal-1,'终点前');

    if(guard){
      const r=guard.r,log=r.log.filter(e=>e.t<=t&&e.hp!=null).at(-1);
      const label=guard.live?'阻挡中':guard.form?guard.form:guard.up?'已落地':t<r.drop?'等待部署':t>=r.end?'推演结束':'已退场';
      const held=r.holds.reduce((n,q)=>n+Math.max(0,Math.min(t,q.end)-q.t),0);
      $('sMode').textContent=stage+' · '+label;
      $('sRead').innerHTML=`<div class="sTime"><b>${esc(r.data.what)}　${r.seat.name}${guard.arrow}</b><span>${guard.up&&log?'上次记录 '+num(log.hp)+' 生命':label}</span>
        <span class="sSpace"></span><span>已争取 ${ft(held)}</span></div>
        <div class="sTime"><span>${esc(desc)}</span><span class="sSpace"></span>${btn('light','',cfg.light?'隐藏火区':'显示火区',cfg.light)}</div>`;
      const head=r.log.find(e=>e.kind==='damage');
      $('sFast').innerHTML=[[r.drop,'落地'],[r.g.skill<(r.g.death??r.end)?r.g.skill:null,'开技'],[r.first,'接敌'],[head?.t,'受击'],[r.holds[0]?.end,'解除'],[r.g.death,'退场'],[r.end,'末帧']]
        .filter(([n])=>n!=null&&Number.isFinite(n)&&n<=r.end).map(([n,txt])=>btn('bhAt',n,txt)).join('');
      $('sMessage').textContent='正面额外需要 '+ft(need.need)+' · '+(r.bill.failure|| (!r.settled?'待核对火区':r.leak!=null?'到达蓝门，还差 '+ft(r.left):r.concealed.length?'血线与传送冲突':'本档阻挡时间够用'))+' · 未核实压血输出';
    }
    if(attack){
      const a=surface.legend(t,focus);
      $('sRead').innerHTML=a.html;
      $('sFast').innerHTML=a.fast;
      $('sMessage').textContent=surface.summary();
    }
    const started=tab==='fight'&&zone&&lab.selection();
    if(started){
      const s=lab.current(t);
      const next=s.next;
      const at=next?next.t-s.at:null;
      const cue=next?`${ft(at)} 后　${esc(next.name)} ${next.manual?'开技':esc(next.label)}`:
        tail?(s.done?'首领已倒 · 场上 '+s.left+' 个增援':'已列操作全部完成'):
        s.done?`首领倒下时仍有 ${started.rest} 个已计增援`:'已列操作全部完成';
      $('sRead').innerHTML=lab.graph(s)+`<div id="sfNext"><span>${cue}</span><span>余 ${s.dp} 费 · 物法 ${pct(s.amount)}</span></div>`;
      const marks=tail?[[-z.k.debut+z.k.transfer,'转场'],[0,'现身'],[fr(20),'增援'],[tail.fall??tail.until,'首领'],[tail.until,'末帧']]:
        [[-z.k.debut+z.k.transfer,'转场'],[0,'现身'],[fr(10),'首团火'],[fr(20),'增援'],[started.until,'看结果']];
      if(started.rear?.second){
        marks.splice(0,marks.length,[0,'现身'],[fr(40),'召唤'],[started.threat.ride?.spawn??fr(43),'莲座'],
          [started.rear.critical,'主路'],[started.until,'末帧']);
      }
      if(bolt)marks.splice(1,2,[Math.max(k.transfer-k.debut,bolt.warning),'预警'],[bolt.t,'落雷']);
      $('sFast').innerHTML=marks.map(([n,w])=>btn('fTime',n,w)).join('');
      $('sMessage').textContent=lab.summary();
    }

  }


  function ride(){
    if(repair.active())return repair.panel();
    const {plan,k}=z,w=k.trips[trip],p=plan.cfg;
    const hint=F.jump(w.lane,w.people.map(q=>({at:q.name,deployed:q.time-w.lane.spawn})),{stacks:p.stacks,shadow:p.shadow[trip],seconds:cfg.seconds,change:cfg.change});
    const modeButtons=[['look','查格'],['lock','禁用登船格'],['shade','标减速区']].map(([a,b])=>btn('mode',a,b,mode===a)).join('');
    const lines=w.people.map((q,i)=>btn('at',w.start+q.time,
      `<span><strong>${i+1}　${esc(q.u.name)}</strong>　<b>${q.name}</b><small>${q.price} 费 · 剩 ${Math.floor(q.bank+1e-8)} 费</small></span>
       <span><b>+${ft(q.time)} 放</b><small>+${sec(q.contact)} 接触 · +${sec(q.depart)} 离场</small></span>`,false,'sLine')).join('');
    const missed=plan.missed.map(p=>esc(p.u.name)).join('、');
    const next=hint?.next;
    return `${part('按血线送人',group('trip',tags,trip))}
      ${stats([['触发时刻',ft(w.start)],['装载',w.people.length+' / 3'],['退场时刻',ft(w.stop)]])}
      ${part((trip===1?'C 行 · 地面':'D 行 · 地面与高台'),`<small>下方均从 ${tags[trip]} 起算</small>`)}
      <div class="sList">${lines||note('这趟空载。到「队伍」选人，或调整可用格、费用和空位。')}</div>
      ${note(`第 ${sec(w.lane.spawn)} 秒出现，航行 ${ft(w.lo.time)}。首人离场后速度减半，后续不再减半。`)}
      ${repair.entryButtons(trip,w)}
      ${missed?warn('未能安排 '+missed+'。请查固定格、费用或可用时间。'):''}
      <div class="sInline">${modeButtons}${btn('resetRow','','重置本趟')}</div>
      ${cfg.locked[trip].length||cfg.shadow[trip].length?note('已禁用 '+(cfg.locked[trip].join('、')||'无')+' · 减速列 '+(cfg.shadow[trip].map(i=>i+1).join('、')||'无')):''}
      ${part('三趟合计',btn('tab','crew','调整队伍'))}
      ${note(`登船花 ${plan.cost} 费。留在正面 ${unitNames(z.left)}。${plan.count?'转场前请确认每位乘客已送达。':''}`)}
      ${(!z.left.length||z.left.every(u=>u.trait.healer))?warn('正面可能没有输出，25% 之后仍需打空第一条生命。'):''}
      ${!z.final.length?warn('没有可用乘客。无忧觉阶段不能沿用留在正面的队伍。'):''}
      ${hint?`<details class="sDetail"><summary>Mon3tr · D7 手动校帧</summary>
        <p>以莲座出现为零点，预计第 ${hint.entry} 帧进格。按社区跳船法，尝试在第 ${hint.press}–${hint.last} 帧开技能。</p>
        <div class="sFields">${number('seconds','出现时再部署读数（秒）',0,200,cfg.seconds,.1)}
          ${select('change','几帧后末位变化',[1,2,3],cfg.change)}</div>
        ${note(next?`计时器跳到 ${next.label.toFixed(1)} 秒后再过 ${next.advance} 帧。`:'读数不足以覆盖整个等待时间。')}
        ${note('仅供无再部署变速、相同船速下人工对帧。未替你释放技能，送人方案按普通装载估计。')}</details>`:''}
      <details class="sDetail"><summary>沿途 ${w.lo.sites.length} 格接触窗口</summary><div class="sList">
      ${w.lo.sites.map(q=>jump(w.start+w.lane.spawn+q.contact,`${q.name}　+${sec(w.lane.spawn+q.contact)} 至 +${sec(w.lane.spawn+q.out)} 秒${q.full?' · 座满':''}`)).join('')}</div></details>`;
  }
  function crew(){
    const {plan}=z,names=cfg.wanted;
    const u=ctx.crew.find(u=>u.name===edit);
    const tiles=['',...[0,1,2].flatMap(i=>cargo(i).filter(p=>(p.type==='high')===!!u?.op.high).map(p=>i+'/'+p.name))];
    const pin=cfg.pins[edit],value=pin?pin.boat+'/'+pin.at:'';
    const details=u?`
      <div class="sFields">${select('edit','乘客 · 按优先顺序',names,edit,n=>names.indexOf(n)+1+'　'+n)}
        ${select('pin','指定船次与格子',tiles,value,s=>s?tags[+s[0]]+' · '+s.slice(2):'自动选择')}
        ${number('prior','之前部署次数',0,2,cfg.prior[edit]||0)}
        ${number('ready','首船触发后可用（秒）',0,300,cfg.ready[edit]||0,.1)}</div>
      <div class="sInline">${btn('up',edit,'提到最前')}${btn('lost',edit,cfg.missing.includes(edit)?'恢复送达':'标记未送达',cfg.missing.includes(edit))}</div>
      ${note(`${esc(edit)} · ${u.op.high?'高台':'地面'} · 精 ${u.c.phase} 等级 ${u.c.level} · 技能 ${u.c.skill} 等级 ${u.c.rank} · 上船 ${plan.cfg.prices[names.indexOf(edit)]} 费。`)}
    `:'';
    const labels=ctx.crew.map(q=>{
      const idx=names.indexOf(q.name);
      const w=plan.sent.find(r=>r.u===q);
      return btn('want',q.name,`<span>${esc(q.name)}</span><small>${idx<0?'留守':!w?'未排':cfg.missing.includes(q.name)?'未达':tags[w.boat]+' '+w.name}</small>`,idx>=0,'sPerson');
    }).join('');
    return `${part('选择乘客',`<small>已选 ${names.length} / 9</small>`)}
      ${labels?`<div class="sPeople">${labels}</div>`:note('本局尚无干员。可先用 N18 示例查看，或在作战台导入编队。')}
      <div class="sInline">${btn('auto','','建议分组')}${btn('none','','全部留守')}</div>
      ${note('点名字在留守与送船间切换。先满足指定格，再比较人数、优先顺序、耗时和余费。')}
      ${details}
      ${part('无忧觉可用 · '+z.final.length+' 人')}
      ${note(unitNames(z.final)+'。默认船安全送达，船或乘客未能抵达时，请逐人标记。')}
      ${plan.missed.length?warn('排不下 '+unitNames(plan.missed.map(q=>q.u))+'。'):''}
      ${note('按本局面板估算费用。优先顺序仅决定可送人数不足时保留谁，不指定哪一船先走。')}`;
  }


  function adds(){
    const group=z.k.batches[row],index=z.k.batches.map((v,i)=>i);
    const sel=group.list.find(a=>a.id===track)||group.list[0];
    const r=sel.r;
    const path=r.visits.map(v=>S.coord(v.pos)).filter((c,i,a)=>i===0||a[i-1]!==c);
    const born=group.list.filter(v=>v.at===sel.at).length;
    const eta=sel.eta<=sel.stop?'预计 '+ft(sel.eta)+' 到达':'至本阶段末未走完';
    return `${part('条件波次',`<small>共 ${z.k.spawns.length} 个出场事件</small>`)}
      <div class="sFields one">${select('batch','触发时刻 · 事件数',index,row,i=>{
        const g=z.k.batches[i];return ft(g.t)+'　'+g.key+' · '+g.list.length;
      })}</div>
      ${check('pause','承三身期间暂停周期增援和召火',cfg.pause)}
      ${part(esc(r.enemy.name),jump(sel.at,ft(sel.at)+' 出生'))}
      ${stats([['生命',num(r.enemy.health)],['防御',num(r.enemy.armor)],['法抗',r.enemy.resistance]])}
      ${note(path.join(' → ')+'。'+eta+'。'+(born>1?'同帧 '+born+' 个出场。':''))}
      ${note('橙线追踪选中路线。时间按无击杀、无阻挡移动估计。未确定的分支与实战可能不同。')}
      <div class="sList sCrowd">${group.list.map((q,i)=>btn('track',q.id,
        `<span>${i+1}　${esc(q.r.enemy.name)}</span><span>${ft(q.at)} · ${S.coord(q.r.start)}</span>`,sel===q,'sLine')).join('')}</div>`;
  }
  function fires(){
    const sheet=z.medics[zone],file=z.files[zone],med=file.medic,l=sheet.trials;
    const name=med?esc(med.u.name)+'　'+coord(med):'不使用专职医疗';
    const a=med?U.hazards(ctx,file,med.pos,med.u):null;
    const choose=['','off',...l.map(t=>t.medic.id)];
    const key=choose.includes(cfg.meds[zone])?cfg.meds[zone]:'';
    const time=zone?'finalAt':'mainAt';
    const grouping=group('zone',areas,zone);
    const trialText=id=>{
      if(!id)return '自动比较 '+l.length+' 个站位';
      if(id==='off')return '不分配医疗';
      const t=l.find(a=>a.medic.id===id);
      return `${t.medic.u.name}　${coord(t.medic)} · 清 ${t.cleared} 团 · 爆 ${t.expired} 团`;
    };
    const h=med?`${fmt(med.amount)} 治疗 / ${ft(med.period)}${med.links?' · 最多 '+med.links+' 目标，跳跃保留 '+pct(med.decay):med.count>1?' · '+med.count+' 目标':''}`:'';
    return `${part('尼卢火',grouping)}
      ${stats([['直接覆盖',file.covered+' / '+file.lights.length],['治满消失',file.cleared+' 团'],['到期爆炸',file.expired+' 团']])}
      ${part(name)}
      ${note((h?h+'。':'')+'不分配医疗会有 '+sheet.off.expired+' 团到期。'+(a?'按当前命中假设，该格同帧最大承伤 '+num(a.largest)+'。':''))}
      ${a?.largest>=med?.placed.v.hp?warn('预计单次伤害超过医疗生命。这里未模拟退场，清火结果可能偏高。'):''}
      <div class="sFields one">${select('med','按到期数与输出窗口排序',choose,key,trialText)}</div>
      ${!sheet.trials.length?note('可用队伍中没有适配的高台医疗，或候选格全被占用。'):''}
      <div class="sFields">${select('uptime','分给火的治疗量',[1,.8,.65,.5,.25,0],cfg.uptime,pct)}
        ${select('every','解禁后常规命中间隔',[0,3,4,5,6,10],cfg.every,v=>v?v+' 秒':'不计额外命中')}
        ${number(time,(zone?'登场':'开局')+'后开治（秒）',0,300,cfg[time],.1)}
        ${check('chain','计跳跃与攻速',cfg.chain)}</div>
      ${note('尼卢火初始 1 / 10,000 生命，每团让奎隆受到的物法伤害乘 0.8。十字内留意怒目与到期爆炸。治疗以普攻为限，跳跃只连接相邻火。')}
      ${part('逐团核对',`<small>点击跳到出现时刻</small>`)}
      <div class="sList">${file.lights.map(q=>btn('fire',q.id,`<span><b>${q.at}</b>　${ft(q.t)}
        <small>${q.heals} 次治疗 · ${q.hits+q.bursts} 次受击</small></span><span>${q.saved?'治满':q.splash?'到期':'截止'} ${ft(q.stop)}
        <small>${q.saved?'安全消失':'末值 '+num(q.hp)}</small></span>`,focus===q.at,'sLine')).join('')}</div>
      ${note('入定期已计固定怒目。额外命中按每个可输出窗口独立推算，决战一击按两段。未计五连、治疗前摇、到期减攻及其他单位转接。')}`;
  }
  function requirements(){
    const {loads}=z;
    const labels=['100 → 75%','75 → 50%','50 → 25%','25 → 0%','无忧觉'];
    return `${part('每秒输出门槛',`<small>满覆盖假设</small>`)}
      <div class="sList">${loads.map(w=>btn('at',w.a,
        `<span><strong>${labels[w.i]}</strong><small>${ft(w.useful)} 可选中 · 最多 ${w.peak} 火</small></span>
        <span><b>${num(w.per)} / 秒</b><small>无火 ${num(w.clean)} / 秒</small></span>`,false,'sLine')).join('')}</div>
      ${note('数值为扣除防御和法抗后、难度减伤与火焰减伤前，仍需的持续物法输出。已扣下方假设的真伤。未含溢出与打杂。')}
      <div class="sFields">${number('pure','假设每秒真伤',0,5000000,cfg.pure)}</div>`;
  }
  function end(){
    const {item,free,pick}=currentFace();
    const {list,medic}=deploy;
    const used=deploy.match.rows.length;
    const choices=free.filter(p=>p.reaches).slice(0,7);
    const losses=cfg.missing.filter(n=>z.plan.sent.some(o=>o.u.name===n));
    return `${part('无忧觉 · 射程联排',`<small>${used+ +!!medic} / ${ctx.view.cap} 部署位</small>`)+btn('tab','fight','核算决战费用与伤害')}
      ${stats([['入场时刻',ft(z.k.debut)],['无阻抵达',ft(z.k.goal)],['可用干员',z.final.length+' 人']])}
      ${losses.length?warn('已排除未送达的 '+losses.map(esc).join('、')):''}
      ${!list.length?warn('没有送达的输出位。请先复核乘客名单。'):''}
      ${medic?note(esc(medic.u.name)+' 留在 '+coord(medic)+' 清火，为其预留一个部署位。'):''}
      ${check('active','按一次技能射程与启动延迟比较',cfg.active)}
      <div class="sList">${list.map(({u,pick:p,offset,pin},j)=>btn('face',u.name,
        `<span>${j+1}　${esc(u.name)}${pin?' · 已限位':''}<small>${esc(cfg.active?u.skill?.name||'普攻':'通常射程')}　+${offset} 秒</small></span>
        <span>${p?`<b>${coord(p)}</b><small>覆盖 ${ft(p.reaches)}</small>`:'未排入'}</span>`,u.name===face,'sLine')).join('')}</div>
      ${item?`${part(esc(face)+' · 选其他格',btn('unland','','恢复自动'))}
        ${pick?note(`${coord(pick)} 可覆盖 ${pick.parts.map(q=>S.coord(q.pos)).join('、')}。折算火焰减伤后约 ${ft(pick.effective)}，涉及 ${pick.unsafe} 团火的十字范围。`):note('当前起始时刻下无可用的射程窗口。')}
        ${pick?.slow?warn('此格在行进路上，可能阻挡奎隆。下方时长未计停步和被击倒。'):''}
        <div class="sFields">${number('offset',cfg.active?'登场后开启（秒）':'登场后就位（秒）',0,300,item.offset,.1)}
        ${pick?jump(pick.parts[0]?.a??z.k.debut,'跳到首次覆盖'):''}</div>
        <div class="sInline">${choices.map(q=>btn('land',q.id,coord(q)+' '+ft(q.reaches),item.pin===q.id)).join('')}</div>`:''}
      ${note('只将已送达队员放在互不重叠的格子里，以物法有效覆盖总时长排序。默认每人都能在奎隆入场时落地。费用、弹药、伤害和存活请另外核对。')}
      ${requirements()}`;
  }


  function calibrate(){
    const {plan,k,need}=z,p=plan.cfg;
    return `${part('按实战调整时间',btn('reset','','还原试算'))}
      <div class="sFields">${number('first','解禁至 75%（秒）',.1,300,cfg.first,.1)}
      ${cfg.gaps.map((v,i)=>number('gap'+i,`${tags[i]} 船走后打${i===2?'空':'到 '+tags[i+1]}（秒）`,.1,180,v,.1)).join('')}
      ${number('extend','决战额外争取（秒）',0,300,cfg.extend,.1)}</div>
      ${need.need?warn('无阻挡只剩 '+ft(need.raw)+' 移动时间。当前估计需要 '+ft(need.moving)+'，还需在终点前留住奎隆至少 '+ft(need.need)+'。'):note('正面行走时间不超出无阻挡路线。')}
      ${need.need?btn('tab','block','比较留守干员的实际阻挡时长'):''}
      ${need.hides.length?warn('第 '+need.hides.map(i=>i+1).join('、')+' 段末恰逢传送，血线时间需调整。'):''}
      <div class="sInline">${need.need?check('hold','在 F10 补足停留，仅作示意',cfg.hold):''}${btn('fast','','缩短至无阻挡时长')}</div>
      ${check('pause','承三身期间暂停周期增援和召火',cfg.pause)}
      ${note('血线时间由你指定。船在途时奎隆无敌，移动暂停。决战加时只用于出怪、清火和伤害门槛，射程联排计算到无阻挡终点。')}
      ${part('从首船血线开始算费')}
      <div class="sFields">${number('funds','可支配费',0,p.wallet.cap,cfg.funds)}
      ${number('rate','净回费 / 秒',0,3,p.wallet.rate,.05)}${number('reserve','最低保留费用',0,p.wallet.cap,cfg.reserve)}
      ${number('flex','可用空位',0,Math.min(ctx.view.cap,3),p.flex)}
      ${number('lead','提前落地（秒）',.5,6,cfg.lead,.1)}${number('spacing','操作间隔（秒）',.5,5,cfg.spacing,.1)}</div>
      ${note('仅扣乘客落地费用。请把其余收支折入可支配费与净回费。已部署过的干员在队伍页调整次数。')}
      ${part('影响面板与船速的条件')}
      <div class="sInline">${filters.map(n=>btn('relic',n,n,source.relics.includes(n))).join('')}</div>
      <div class="sFields">${check('chaos','思维混乱',ctx.chaos)}
      ${source.relics.includes('锈刃-久居')?number('stacks','久居层数',0,8,cfg.stacks):''}</div>
      ${note((sample?'示例为精二满练，强化矛头、历史重构攻防生命各 +30%，金酒之杯、《大静谧》。':'沿用本局难度、收藏品与干员面板。')+'首船空载速度 '+fmt(k.trips[0].lo.times.normal)+' 格 / 秒。')}
      ${note('正面第 '+ft(k.open)+' 解禁。首次击倒后约 7.33 秒转场，再过 3 秒奎隆现身。所有时间按 30 帧 / 秒估算。')}
      ${requirements()}`;
  }
  function section(id){
    const before=tab;
    tab=id;track=null;focus='';mode='look';activeSite='';
    if(id==='ride'||id==='crew')clock=target(trip);
    if(id==='block')clock=blocker.time();
    if(id==='front')clock=pressure.enter();
    if(id==='early')clock=opening.enter();
    if(id==='end')clock=z.k.debut+fr(12);
    if(id==='fight')clock=z.k.debut+fr(20.5);
    if(id==='adds'){
      const g=z.k.batches[row];clock=g.list[0].at;track=g.list[0].id;
    }
    if(id==='fires'){
      zone=+(clock>=z.k.transfer);
      clock=z.files[zone].lights[0]?.t??(zone?z.k.debut:z.k.open);
    }
    paint(before!==id);
  }
  function setAt(n){
    const prev=zone;
    seek(n);
    if(tab==='fires'&&zone!==prev)paint(true);
  }
  function cell(name){
    focus=name;
    if(tab==='block'&&!zone&&blocker.tile(name))return;
    if(tab==='early'){opening.tile(name,clock);return;}
    if(tab==='front'&&pressure.active()){pressure.tile(name,clock);return;}
    if(tab==='ride'||tab==='crew'){
      if(name[0]===String.fromCharCode(65+ctx.boats[trip].y)){
        if(mode==='lock'&&cargo(trip).some(p=>p.name===name)){
          cfg.locked[trip]=switchItem(cfg.locked[trip],name);refresh(true);return;
        }
        if(mode==='shade'){
          cfg.shadow[trip]=switchItem(cfg.shadow[trip],+name.slice(1)-1);refresh(true);return;
        }
      }
    }else if(tab==='fight'&&lab.selection()){
      const bolt=lab.beam();
      if(bolt){
        focus='';
        bolt.select(T.tileKey([Number(name.slice(1))-1,name.charCodeAt(0)-65]));return;
      }
      const p=lab.stage(clock).find(q=>S.coord(q.pos)===name);
      if(p){lab.action('fSelect',p.i);return;}
    }else if(tab==='end'){
      const occupied=deploy.list.find(v=>v.pick&&S.coord(v.pick.pos)===name);
      if(occupied){face=occupied.u.name;activeSite='';paint();return;}
      const p=currentFace().free.find(p=>S.coord(p.pos)===name&&p.reaches);
      if(p){cfg.land[face]=p.id;activeSite='';refresh();return;}
    }
    seek(clock);
  }
  function action(e){
    const button=e.target.closest('[data-sact]');
    if(!button||!ctx)return;
    const {sact:k,sv:v}=button.dataset;
    if(k==='close'){box.close();return;}
    if(tab==='early'&&opening.action(k,v))return;
    if(blocker.action(k,v)||pressure.action(k,v))return;
    if(repair.action(k,v))return;
    if(lab.action(k,v))return;
    if(k==='source'){
      if(tab==='early'){
        const extended=opening.extended();
        if(sample){open(false,60,extended);section('early');}
        else open(extended?'meet':'early');
      }else open(!sample);
      return;
    }
    if(k==='reset'){open(sample);return;}
    if(k==='tab'){section(v);return;}
    if(k==='zone'){
      zone=+v;focus='';
      clock=zone?z.k.debut+fr(12):tab==='fires'?z.files[0].lights[3]?.t??z.k.open:target(trip);
      if(tab==='early'){
        if(zone===1)section('fight');else setAt(0);
        return;
      }
      if(tab==='front'&&pressure.active()?.ending){
        const k=pressure.active().set.z.k;
        clock=zone?k.debut+fr(5):k.open;paint(false);return;
      }
      if(zone===1&&tab==='front'){section('fight');return;}
      if(zone===1&&(tab==='ride'||tab==='crew')){section('end');return;}
      if(zone===0&&(tab==='end'||tab==='fight')){section('ride');return;}
      paint(true);return;
    }
    if(k==='trip'){
      repair.close();trip=+v;mode='look';focus='';clock=target(trip);
      if(tab!=='ride')section('ride');else paint(true);
      return;
    }
    if(k==='mode'){mode=v;clock=target(trip);paint();return;}
    if(k==='nudge'||k==='at'){setAt((k==='at'?0:clock)+Number(v));return;}
    if(k==='track'){
      track=+v;clock=z.k.spawns.find(q=>q.id===track).at;paint();return;
    }
    if(k==='fire'){
      const q=z.k.flames.find(q=>q.id===+v);focus=q.at;clock=q.t;paint();return;
    }
    if(k==='cell'){cell(v);return;}
    if(k==='light'){cfg.light=!cfg.light;seek(clock);return;}
    if(k==='face'){face=v;activeSite='';clock=z.k.debut+fr(12);paint();return;}
    if(k==='land'||k==='unland'){cfg.land[face]=v;activeSite='';}
    if(k==='resetRow'){cfg.locked[trip]=[];cfg.shadow[trip]=[];focus='';}
    if(k==='want'){
      if(cfg.wanted.length>=9&&!cfg.wanted.includes(v)){
        $('sMessage').textContent='三趟至多带 9 人，先点一名乘客让他留守。';return;
      }
      cfg.wanted=switchItem(cfg.wanted,v);
      if(cfg.wanted.includes(v))edit=v;
      else{delete cfg.pins[v];cfg.missing=cfg.missing.filter(q=>q!==v);}
    }
    if(k==='lost')cfg.missing=switchItem(cfg.missing,v);
    if(k==='up')cfg.wanted=[v,...cfg.wanted.filter(q=>q!==v)];
    if(k==='relic')source.relics=switchItem(source.relics,v);
    if(k==='auto'||k==='none'){
      cfg.wanted=k==='auto'?U.formation(ctx):[];cfg.pins={};cfg.missing=[];
    }
    if(k==='fast'){
      const t=Math.floor(z.need.raw/FPS*10/4-1)/10;
      cfg.first=t;cfg.gaps=[t,t,t];cfg.hold=false;
    }
    refresh(tab==='ride'||tab==='crew');
  }
  box.addEventListener('click',action);
  box.addEventListener('keydown',e=>{
    if(e.target.matches('g[data-sact]')&&[' ','Enter'].includes(e.key)){e.preventDefault();action(e);}
  });
  box.addEventListener('input',e=>{if(e.target.id==='sSeek')setAt(+e.target.value);});
  box.addEventListener('change',e=>{
    const target=e.target,k=target.dataset.sparam;
    if(!k)return;
    let v=target.value;
    if(target.type==='checkbox')v=target.checked;
    if(target.type==='number'){
      if(!v||!Number.isFinite(+v)){paint();return;}
      const n=limit(+v,+target.min,+target.max);
      v=+target.step===1?Math.round(n):fmt(n);
    }
    if(tab==='early'&&opening.edit(k,v))return;
    if(blocker.edit(k,v)||pressure.edit(k,v))return;
    if(repair.edit(k,v))return;
    if(lab.edit(k,v))return;
    if(k==='edit'){edit=v;paint();return;}
    if(k==='batch'){row=+v;section('adds');return;}
    if(k==='prior'||k==='ready')cfg[k][edit]=v;
    else if(k==='pin')cfg.pins[edit]=v?{boat:+v[0],at:v.slice(2)}:null;
    else if(k==='chaos')source.confusion=v;
    else if(k==='med')cfg.meds[zone]=v;
    else if(k==='offset')cfg.offsets[face]=v;
    else if(k.startsWith('gap'))cfg.gaps[+k.slice(3)]=v;
    else if(['change','uptime','every'].includes(k))cfg[k]=+v;
    else cfg[k]=v;
    refresh(tab==='ride'||tab==='crew');
  });
  box.addEventListener('close',()=>{
    if(!box.open){repair.clear();blocker.clear();pressure.clear();opening.clear();lab.clear();box.replaceChildren();source=cfg=ctx=z=deploy=null;}
  });
  return {open};
};
