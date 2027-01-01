'use strict';
// A preview of the current, locally decoded frame. No game input, storage,
// recognition worker or network messages originate in this view.
window.LensSight=function({$,esc,choose,change}){
  const W=window.LensWatch,S=window.LensSchedule,T=window.LensTransit;
  const G=window.LensProjection,P=window.LensPlanner;
  const poses=new WeakMap(),frames=new WeakMap();
  const n=x=>Math.round(x*10)/10,point=p=>p.map(n).join(',');
  const poly=(path,attrs)=>`<polygon points="${path.map(point).join(' ')}" ${attrs}/>`;
  const paint=(el,html)=>{
    if(el._painted===html)return;
    const key=el.contains(document.activeElement)&&document.activeElement?.dataset?.space;
    el.innerHTML=html;
    el._painted=html;
    if(key)el.querySelector(`[data-space="${key}"]`)?.focus({preventScroll:true});
  };
  let range=false,trace=null,warning=null;
  function drop(){
    if(!$('watchSight'))return;
    $('watchSight').hidden=true;
    $('sightRange').onclick=null;
    $('sightTrace').onclick=null;
    $('sightDanger').onclick=null;
    const raw=$('sightFrame');
    if(raw.width>1)raw.width=raw.height=1;
    frames.delete(raw);
    paint($('sightMarks'),'');
  }
  function clear(){range=false;trace=null;warning=null;drop();}

  function search(photo,scene,source,m){
    let cache=poses.get(photo);
    if(!cache)poses.set(photo,cache=new Map());
    const list=source.choices||[{id:'plan',name:scene.view.s.name,hard:scene.view.hard,
      boardId:scene.board.id,ref:W.field(scene)}];
    const hits=[];
    for(const choice of list){
      if(W.matches(choice.ref,m.total)!==true)continue;
      const b=window.RLAtlas[choice.boardId];
      if(!b)continue;
      const part=b.id===scene.board.id?scene.part:b.id==='ro4_b_7'?'main':'field';
      const key=[b.id,part,!!m.paused].join('/');
      if(!cache.has(key)){
        const region=T.bounds(b,part);
        cache.set(key,G.fit(photo,b,{part,region,dim:m.paused}));
      }
      const fit=cache.get(key);
      if(fit?.quality)hits.push({...choice,fit});
    }
    return hits.sort((a,b)=>b.fit.score-a.fit.score);
  }
  function inspect({scene,source,m,demo,ready,image}){
    const bar=$('watchSightCandidates');
    if(!ready)drop();
    bar.hidden=true;
    bar.onclick=null;
    if(demo){
      if(!ready||demo!=='拆东补西'){drop();return null;}
      const geo=G.lens(scene.board,1280,720);
      return {geo,demo:true,marks:G.gates(scene.board,geo,scene.region)};
    }
    if(!image||!m?.total||m.life===0){drop();paint(bar,'');return null;}
    const hits=search(image.photo,scene,source,m);
    bar.hidden=false;
    const mine=hits.find(c=>c.id===(source.code??'plan')&&c.boardId===scene.board.id);
    if(!hits.length){
      paint(bar,'<small>未对齐出入口，已关闭画面标注。可核对关名后看下方路线图。</small>');
    }else{
      const label=hits.length>1?'多种关卡相符，核对模式':'出入口与总数相符';
      const actions=hits.map(c=>{
        const text=esc((c.hard?'紧急 · ':'')+c.name);
        return `<button data-match="${esc(c.id)}" aria-pressed="${c===mine}" class="${c===mine?'selected':'bare'}" ${c===mine?'disabled':''}>${text}</button>`;
      });
      paint(bar,`<small>${label}</small>${actions.join('')}`);
      bar.onclick=e=>{
        const b=e.target.closest('[data-match]');
        if(b&&!b.disabled&&source.choices)choose(b.dataset.match);
      };
    }
    if(!mine||!ready){drop();return !mine&&hits.length?{other:true}:null;}
    return {geo:mine.fit.geo,marks:mine.fit.good,image};
  }

  function glyph(geo,move){
    const [x,y]=move.pos,z=geo.raised(move.pos);
    const [dx,dy]=[[1,0],[0,1],[-1,0],[0,-1]][move.dir];
    const at=(u,v)=>geo.project(x+u*dx-v*dy,y+u*dy+v*dx,z);
    const shaft=[[-.31,-.085],[.07,-.085],[.07,-.245],[.41,0],[.07,.245],[.07,.085],[-.31,.085]];
    const [u,v]=geo.tile(move.pos);
    const scale=geo.h/720;
    const tag=S.coord(move.pos);
    const ty=v+(v<geo.oy+75*scale?57:-57)*scale;
    const w=tag.length===2?60:78;
    return `<g class="scopePin" data-tile="${tag}" data-dir="${move.dir}">
      ${poly(geo.corners(move.pos,z,.49),'class="scopeSquare"')}
      ${poly(shaft.map(p=>at(...p)),'class="scopeArrow"')}
      <g transform="translate(${n(u)} ${n(ty)}) scale(${scale})">
        <rect x="${-w/2}" y="-18" width="${w}" height="36" rx="8"/>
        <text y="10">${tag}</text>
      </g>
    </g>`;
  }

  function traceLayer(lines){
    const d=lines.map(points=>'M'+points.map(point).join('L')).join('');
    return `<g class="scopeTrace" aria-hidden="true"><path class="scopeBack" d="${d}"/>
      <path class="scopePath" d="${d}"/><circle id="sightDot" visibility="hidden" r="1"/></g>`;
  }


  function bindLayer(geo,view,scene){
    const marks=[];
    const tag=(pos,words,y=0)=>{
      const [a,b]=geo.tile(pos);
      return `<text transform="translate(${n(a)} ${n(b)}) scale(${geo.h/720})" y="${y}">${words}</text>`;
    };
    for(const {key,pos} of scene.spaces){
      const risk=view.tiles.get(key);
      if(!risk)continue;
      const text=risk.now||view.countdown?'':tag(pos,'+'+Math.ceil(risk.delay),9);
      marks.push(`<g class="scopeBind" data-risk="${S.coord(pos)}" data-caster="${risk.order}" data-now="${risk.now}">
        ${poly(geo.corners(pos,geo.raised(pos),.421),'')}${text}</g>`);
    }
    if(view.device){
      const {pos,name}=view.device;
      marks.push(`<g class="scopeDevice" role="img" aria-label="${S.coord(pos)} ${esc(name)}">
        ${poly(geo.corners(pos,0,.396),'')}${tag(pos,S.coord(pos),8)}
      </g>`);
    }
    return marks.join('');
  }
  function bindNote(view,t){
    if(view.until<=t.at)return '已到预计进门时间，核对敌人位置后再校时。';
    const all=[...view.tiles.values()],soon=all.filter(r=>!r.now);
    const prefix='推算至 '+n(view.until)+' 秒 · ';
    const active=all.length>soon.length?'紫色 '+(all.length-soon.length)+' 格已入圈':'';
    const clock=view.countdown?' 格约 '+view.countdown+' 秒后入圈':' 格将入圈，数字为约剩秒数';
    const later=soon.length?'虚线 '+soon.length+clock:'';
    if(!all.length)return prefix+'未发现待确认的枷锁接触。仍要核对现场。';
    return prefix+[active,later].filter(Boolean).join(' · ')+'。按术师未受阻推算，入圈不代表被选中。';
  }

  function stage(geo,scene,demo,marks,move,tiles,path,signs,view){
    const {board,region}=scene;
    const layers=[],hits=[];
    const grid=(p,r)=>geo.corners(p,geo.raised(p),r);
    for(const [y,row] of board.grid.entries())for(let x=region.min;x<region.max;x++){
      const t=row[x],pos=[x,y];
      if(t==='#')continue;
      if(demo||range&&move?.idle?.has(T.tileKey(pos))){
        if(demo)layers.push(poly(grid(pos,.478),`class="scopeBase ${geo.raised(pos)?'high':''}"`));
        if(range&&move?.idle?.has(T.tileKey(pos)))layers.push(poly(grid(pos,.469),'class="scopeReach"'));
      }
    }
    if(view)layers.push(bindLayer(geo,view,scene));
    if(path)layers.push(traceLayer(path.lines));
    for(const g of marks){
      if(demo){
        const [x,y]=g.origin;
        layers.push(poly(geo.corners(g.pos,0,.46),`class="scopeGoal ${g.goal?'end':''}"`));
        layers.push(`<text class="scopeGate" x="${n(x)}" y="${n(y)+9}">${g.goal?'终':'出'}</text>`);
      }
    }
    for(const space of scene.spaces){
      const {pos,key,terrain}=space;
      const point=geo.tile(pos);
      if(point[0]<0||point[0]>geo.width||point[1]<0||point[1]>geo.height)continue;
      const off=tiles.has(key),name=S.coord(pos);
      const sign=signs.find(b=>b.key===key);
      const risk=view?.tiles.get(key);
      const bind=risk?' · 术师 '+risk.order+(risk.now?' 枷锁范围内':' 约 '+n(risk.delay)+' 秒后进入枷锁范围'):'';
      const words=esc(name+' · '+T.legend[terrain]+bind+(sign?' · 疑似已占':'')+(off?'，恢复此格':'，排除此格'));
      const path=grid(pos,.46);
      hits.push(`<g class="scopeTouch" ${sign?'data-cue-present="yes"':''} data-space="${key}" data-name="${name}" role="button"
        tabindex="0" aria-label="${words}" aria-pressed="${off}"><title>${words}</title>${poly(path,'')}</g>`);
      if(sign){
        const [x,y,w,h]=sign.box.map(n);
        layers.push(`<g class="scopeBar" data-cue="${name}" data-auto="${sign.reliable&&off}">
          ${poly(path,'')}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/>
        </g>`);
      }
      if(off&&!sign){
        const [a,b,c,d]=grid(pos,.28);
        layers.push(`<path class="scopeCross" d="M${a}L${c}M${b}L${d}"/>`);
      }
    }
    if(move)layers.push(glyph(geo,move));
    return layers.join('')+hits.join('');
  }

  function draw(report,scene,pick,tiles,focus,t){
    if(!report)return;
    const {image,demo,geo,marks,signs=[]}=report,move=pick?.move;
    const raw=$('sightFrame'),svg=$('sightMarks'),button=$('sightRange');
    const {width:w,height:h}=geo;
    $('watchSight').hidden=false;
    raw.hidden=!!demo;
    if(image&&image.photo!==frames.get(raw)){
      const k=Math.min(1,1280/w,900/h);
      raw.width=Math.round(w*k);raw.height=Math.round(h*k);
      raw.getContext('2d').drawImage(image.frame,0,0,raw.width,raw.height);
      frames.set(raw,image.photo);
    }
    svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
    const kind=geo.side?'侧视':'正视';
    const title=demo?'演练 · 透视示意':kind+' · 对齐 '+marks.length+' 处出入口';
    $('sightLabel').textContent=title+(geo.derived?' · 借用同图镜头':'');
    $('sightHelp').textContent=(move?pick.card.name+' · '+S.coord(move.pos)+' 朝'+P.DIR[move.dir]+'。':'')+
      '点格排除，再点恢复。仅标注预览。';
    button.hidden=!move;
    button.setAttribute('aria-pressed',String(range));
    const redraw=()=>draw(report,scene,pick,tiles,focus,t);
    button.onclick=()=>{range=!range;redraw();};
    const toggleTrace=$('sightTrace'),trail=$('sightTrail');
    const show=trace??!!demo;
    toggleTrace.hidden=!focus?.segments.length||focus.incomplete;
    toggleTrace.setAttribute('aria-pressed',String(show));
    toggleTrace.onclick=()=>{trace=!show;redraw();};
    const path=show&&!toggleTrace.hidden?G.track(geo,focus,t.at):null;
    const note=$('sightBars');
    note.hidden=!signs.length;
    const groups=[[],[]];
    for(const s of signs)groups[tiles.has(s.key)?0:1].push(S.coord(s.pos));
    const names=groups.map((items,i)=>items.length?(i?'请核对 ':'已避开 ')+items.join('、'):'');
    note.textContent=signs.length?'蓝条 · '+names.filter(Boolean).join(' · ')+'。点格可改，未标也可能有人。':'';
    const L=window.LensShackle,danger=$('sightDanger'),label=$('sightRisk');
    danger.hidden=!L.enabled(scene)||t.part!==0;
    const view=!danger.hidden&&(warning??!!demo)?L.field(scene,t):null;
    danger.setAttribute('aria-pressed',String(!!view));
    danger.onclick=()=>{warning=!view;redraw();};
    label.hidden=!view;
    label.textContent=view?bindNote(view,t):'';
    paint(svg,stage(geo,scene,demo,marks,move,tiles,path,signs,view));
    trail.hidden=!path;
    if(path){
      const spot=$('sightDot');
      if(path.dot){
        spot.setAttribute('cx',n(path.dot[0]));
        spot.setAttribute('cy',n(path.dot[1]));
        spot.setAttribute('r',n(geo.h/62));
      }
      spot.setAttribute('visibility',path.dot?'visible':'hidden');
      const eta=focus.eta==null?'':t.at<focus.enter?' · 约 '+n(focus.enter-t.at)+' 秒后进入路线':
        t.at<focus.eta?' · 约 '+n(focus.eta-t.at)+' 秒后到门':' · 请核对是否已进门';
      trail.textContent='无阻挡推算 · '+focus.enemy.name+(focus.air?' 地面投影':'')+' · '+
        S.coord(focus.start)+' → '+S.coord(focus.end)+eta;
    }
    const toggle=e=>{
      const el=e.target.closest('[data-space]');
      if(el)change(+el.dataset.space);
    };
    svg.onclick=toggle;
    svg.onkeydown=e=>{
      if(!e.repeat&&(e.key===' '||e.key==='Enter')){e.preventDefault();toggle(e);}
    };
  }
  return {inspect,draw,clear,drop};
};
