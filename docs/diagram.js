(function(root){
'use strict';
const T=root.LensTransit,S=root.LensSchedule;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const glyph={A:'空',S:'入',U:'出',I:'传',G:'守',O:'◎',x:'║',d:'−',i:'♦',v:'▲',b:'➚',t:'∴',T:'∴',z:'×',M:'〰',m:'〰',X:'〰'};
function map(scene,route,{mini=false,layer='path',selected=-1,place=null,moves=[],highlight=[],passed=[],markers=false,imprints=false,snapshot=false,opened=false}={}){
  const {board,region,blocked}=scene;
  const tile=40,pad=24,wide=region.width*tile+pad+5,tall=region.height*tile+pad+5;
  const x=i=>pad+(i-region.min+.5)*tile,y=j=>pad+(j+.5)*tile;
  const label=(a,b,txt,cls)=>`<text class="${cls}" x="${a}" y="${b}" text-anchor="middle" dominant-baseline="central">${esc(txt)}</text>`;
  const fills=[],notes=[],line=[],badges=[],hot=[];
  const sources=new Map((imprints?scene.zone?.list||[]:[]).filter(q=>!q.off).map(q=>[q.key,q.kind==='tear'?'饮泣之刺':'年代之刺']));
  const gates=new Map((scene.board.barriers||[]).flatMap((b,i)=>scene.navigation?.mask&(1<<i)&&!(opened&&b.name==='震撼装置')?[[T.tileKey(b.pos),b.name]]:[]));
  const keys=new Set(highlight),path=new Set(route?.visits.map(v=>v.key)||[]);
  const occupied=new Map(moves.map((m,i)=>[m.key,i]));
  for(let i=region.min;i<region.max;i++)notes.push(label(x(i),11,i+1,'axis'));
  for(let j=0;j<region.height;j++){
    notes.push(label(11,y(j),String.fromCharCode(j+65),'axis'));
    for(let i=region.min;i<region.max;i++){
      const ch=board.grid[j][i],pos=[i,j],key=T.tileKey(pos),type=T.surface(ch);
      if(ch==='#')continue;
      const exposed=!mini&&scene.danger?.has(key);
      const spike=sources.get(key),shade=imprints&&scene.zone?.intervals.has(key);
      const c=x(i),r=y(j),name=S.coord(pos),title=name+' · '+T.legend[ch]+(gates.has(key)?' · '+gates.get(key):blocked.has(key)?' · 已占用':'')+(exposed?' · 莲座经过':'')+(shade?' · 年代印痕':'')+(spike?' · '+spike:'');
      const isRange=layer==='skill'?place?.active.has(key):layer==='idle'?place?.idle.has(key):false;
      const cls=[type||'road',ch==='G'?'dest':'',ch==='S'||ch==='A'?'src':'',ch==='U'||ch==='I'?'gate':'',
        path.has(key)?'cross':'',isRange?'cover':'',keys.has(key)?'chosen':''].join(' ');
      fills.push(`<g class="cell ${cls}" transform="translate(${c} ${r})">
        <rect x="-18.5" y="-18.5" width="37" height="37" rx="4"/>${type==='high'?'<path d="M-11,-11H11M-11,11H11"/>':''}
        ${type==='ground'&&!glyph[ch]?'<circle cy="0" r="1.4" fill="#a3b7c3" opacity=".35"/>':''}</g>`);
      if(shade)fills.push(`<g class="imprintCell" transform="translate(${c} ${r})"><rect x="-16" y="-16" width="32" height="32" rx="4"/><path d="M-15-15h8l-8 8z"/></g>`);
      if(spike)notes.push(`<g class="imprintSrc"><circle r="14" cx="${c}" cy="${r}"/>${label(c,r,spike==='饮泣之刺'?'泣':'刺','stamp')}</g>`);
      else if(gates.has(key)){
        const device=gates.get(key),id=snapshot&&device==='震撼装置'?' id="corrGate"':'';
        notes.push(`<g${id}><rect x="${c-12}" y="${r-12}" width="24" height="24" rx="4" fill="#3d2d20" stroke="#e2ac84"/>`+
          label(c,r,device==='震撼装置'?'震':device==='碎石'?'石':'障','stamp')+'</g>');
      }
      else if(blocked.has(key))notes.push(`<path d="M${c-7},${r-7}l14,14m-14,0l14,-14" stroke="#e2ac84" opacity=".87" stroke-width="2.8"/>`);
      else if(glyph[ch])notes.push(label(c,r,glyph[ch],'stamp '+(ch==='G'?'blue':'SA'.includes(ch)?'coral':'')));
      if(exposed)badges.push(`<path class="seatAlert" d="M${c-15} ${r-15}h10l-10 10Z" fill="#f8a1dc"/>`);
      if(key===selected)badges.push(`<rect x="${c-18}" y="${r-18}" width="36" height="36" rx="4" fill="none" stroke="#fff" stroke-width="2"/>`);
      if(occupied.has(key)){
        const order=occupied.get(key),m=moves[order];
        badges.push(`<g transform="translate(${c} ${r})" class="pin ${m===place?'focused':''}${passed.includes(order)?' lost':''}">
          <circle r="13"/><path d="M12,-6L20,0L12,6Z" transform="rotate(${m.dir*90})"/><text text-anchor="middle" dominant-baseline="central">${order+1}</text></g>`);
      }
      if(!mini)hot.push(`<rect role="button" tabindex="0" x="${c-19}" y="${r-19}" width="38" height="38" rx="5" fill="transparent" data-xy="${key}" aria-label="${title}"><title>${title}</title></rect>`);
    }
  }
  if(route){
    for(const v of route.segments){
      const a=x(v.a[0]),b=y(v.a[1]),u=x(v.b[0]),w=y(v.b[1]),len=Math.hypot(u-a,w-b);
      const deg=Math.atan2(w-b,u-a)*180/Math.PI;
      line.push(`<path d="M${a} ${b}L${u} ${w}" class="trace${route.air?' flight':''}"/>`);
      if(len>=28)line.push(`<path class="arrow" d="M-4-5L2 0L-4 5" transform="translate(${(a+u)/2} ${(b+w)/2}) rotate(${deg})"/>`);
    }
    for(const p of route.waits){
      if(p.hidden)continue;
      line.push(`<circle cx="${x(p.pos[0])}" cy="${y(p.pos[1])}" r="6" fill="#18212a" stroke="#ffd78a" stroke-width="2.9"/>`);
    }
    const start=route.start;
    if(!'AS'.includes(board.grid[Math.round(start[1])]?.[Math.round(start[0])])){
      line.push(`<circle cx="${x(start[0])}" cy="${y(start[1])}" r="5.6" fill="#ffa46e" stroke="#30241c" stroke-width="2"/>`);
    }
  }
  const desc=route?route.enemy.name+' · '+S.coord(route.start)+' 到 '+S.coord(route.end):'未选敌人';
  return `<svg class="laneMap${mini?' smallMap':''}" viewBox="0 0 ${wide} ${tall}" role="${mini?'img':'group'}" aria-label="${esc(desc)}">
    <g>${fills.join('')}</g><g class="traces" opacity="${layer==='path'?'1':'.43'}">${line.join('')}</g>
    <g>${notes.join('')}</g><g>${badges.join('')}</g>${snapshot?'<g id="corrMarkers" aria-hidden="true"></g>':''}${markers?'<g id="seatMarkers" aria-hidden="true"></g>':''}<g class="hitbox">${hot.join('')}</g></svg>`;
}

// Coordinates and HP are numerical predictions at a chosen tick. All
// artwork here consists of chart primitives in the same axes as the grid.
function pointers(scene,record,tick){
  const x=i=>24+(i-scene.region.min+.5)*40,y=j=>24+(j+.5)*40;
  const shot=record.events.find(e=>e.at===tick);
  let drawn='';
  if(shot){
    const a=x(shot.x),b=y(shot.y);
    drawn+=`<circle cx="${a}" cy="${b}" r="${40*shot.outer}" fill="#e8a34a17" stroke="#ffc37d" stroke-width="1.1" stroke-dasharray="3 3"/>
      <circle cx="${a}" cy="${b}" r="${40*shot.inner}" fill="#ffc37d20" stroke="#ffdd9a" stroke-width="1.2"/>`;
  }
  const [a,b]=record.lanes;
  const close=(a.x[tick]-b.x[tick])**2+(a.y[tick]-b.y[tick])**2<.75&&
    !((a.flags[tick]|b.flags[tick])&24);
  for(const [i,row] of record.lanes.entries()){
    const flags=row.flags[tick];
    if(flags&24)continue;
    const xx=x(row.x[tick]),yy=y(row.y[tick]),dx=i?10:-10,dy=i?10:-10;
    const sx=close?dx:0,sy=close?dy:0;
    const ink=i?'#98c8ff':'#ffba80';
    drawn+=`<g transform="translate(${xx} ${yy})">
      ${close?`<path d="M0 0L${sx} ${sy}" stroke="${ink}" stroke-width="2.5"/><circle r="2.2" fill="${ink}"/>`:''}
      <g transform="translate(${sx} ${sy})">
        <circle r="10" fill="#17242c" stroke="${ink}" stroke-width="2"/>
        <text text-anchor="middle" dominant-baseline="central" font-size="12" fill="${ink}">${i?'E':'B'}</text>
      </g></g>`;
  }
  return drawn;
}

root.LensDiagram={map,pointers};
})(globalThis);
