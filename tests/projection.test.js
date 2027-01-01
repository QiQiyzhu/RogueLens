'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('../docs/projection.js'),T=require('../docs/transit.js');
const Atlas=require('../docs/atlas.js'),cameras=require('../docs/cameras.js');
const W=require('../docs/watch.js'),S=require('../docs/schedule.js');
const map=Atlas.ro4_n_2_2,leap=Atlas.ro4_n_1_4;
const at=id=>[Number(id.slice(1))-1,id.charCodeAt(0)-65];
function compare(camera,ids,points){
  for(const [i,id] of ids.split(' ').entries()){
    const p=camera.tile(at(id));
    assert.deepEqual(p.map(Math.round),points[i],id);
    assert.ok(Math.hypot(...p.map((v,j)=>v-points[i][j]))<.61,id);
  }
}
test('同形变体有明确来源，每张地图的可部署格都能投影，禁用不确定的多镜头自动对齐',()=>{
  assert.deepEqual(Object.keys(cameras.ids).sort(),Object.keys(Atlas).sort());
  assert.equal(Object.keys(cameras.derived).length,4);
  for(const [key,source]of Object.entries(cameras.derived)){
    assert.ok(Atlas[key].karma);
    assert.deepEqual(Atlas[source].grid,Atlas[key].grid);
  }
  for(const b of Object.values(Atlas))for(const side of [true,false]){
    const cam=G.lens(b,1280,720,{side});
    for(const [y,row]of b.grid.entries())for(const [x,t]of [...row].entries()){
      if(!T.surface(t))continue;
      const p=[x,y];
      assert.ok(cam.tile(p).every(Number.isFinite));
      assert.equal(cam.raised(p),T.surface(t)==='high'?.4:0);
    }
  }
  assert.equal(G.lens({id:'absent'},800,600),null);
  assert.equal(G.lens(map,1000,0),null);
  assert.equal(G.lens(map,1000,500,{rect:[0,0,0,0]}),null);
  const blank={width:640,height:360,data:new Uint8ClampedArray(640*360*4)};
  for(const b of [Atlas.ro4_duel_1,Atlas.ro4_b_8])assert.equal(G.fit(blank,b),null);
  assert.equal(G.fit({...blank,data:new Uint8Array(3)},map),null);
  assert.equal(G.fit({...blank,width:360,height:640},map),null);
});
test('1280 × 720 公开对照点，正视 16 格和侧视 9 次记录，均包含高台',()=>{
  // MAA #11894 (debug markers) and #9901 (anonymized coordinates).
  compare(G.lens(leap,1280,720),'B6 C2 C4 C5 C7 D2 D3 D4 D6 D7 D8 E3 E5 E6 E8 F4',
    [[719,191],[393,255],[558,255],[640,235],[810,235],[382,325],[468,325],[554,325],
      [726,325],[812,325],[898,325],[454,384],[640,384],[730,402],[910,402],[546,485]]);
  compare(G.lens(map,1280,720,{side:true}),'B5 F5 B5 D4 B5 D8 C3 C6 D5',
    [[707,203],[719,474],[707,203],[629,318],[707,203],[958,305],[554,261],[785,237],[712,328]]);
});

// Pure geometric fixtures. Only contours, never screen captures or game art.
function fixture(b,{width=1280,height=720,dim=false,redOnly=false,shift=0,rect=null,side=false,adjust,region}={}){
  const data=new Uint8ClampedArray(width*height*4);
  const geo=G.lens(b,width,height,{side,rect,shift,adjust});
  for(const g of G.gates(b,geo,region)){
    if(redOnly&&g.goal)continue;
    const rgb=(g.goal?[57,168,255]:[255,77,63]).map(x=>Math.round(dim?x*.4:x));
    for(const [a,c] of G.edges(geo,g)){
      for(let j=0;j<=150;j++){
        const t=j/150;
        const [u,v]=a.map((x,k)=>Math.round(x+(c[k]-x)*t));
        for(let y=v-1;y<=v+1;y++)for(let x=u-1;x<=u+1;x++){
          if(x>=0&&y>=0&&x<width&&y<height)data.set([...rgb,255],4*(y*width+x));
        }
      }
    }
  }
  return {width,height,data};
}
test('同一投影支持常规、选中侧视、暂停、模拟器标题栏、上下和左右黑边',()=>{
  for(const cfg of [{},{side:true},{dim:true},{width:1592,height:932,rect:[0,36.5,1592,895.5]},
    {width:1280,height:800,rect:[0,40,1280,720]},{width:1760,height:720,rect:[240,0,1280,720]},
    {width:1024,height:768},{width:1024,height:768,adjust:'depth'},
    {width:1024,height:768,adjust:'flat'},{width:720,height:405}]){
    const r=G.fit(fixture(map,cfg),map,{dim:cfg.dim});
    assert.equal(r?.quality,true,JSON.stringify(cfg));
    assert.equal(r.geo.side,!!cfg.side);
    assert.equal(r.geo.oy,cfg.rect?.[1]||0);
    // A centered pillarbox and an expanded camera of the same height can
    // have exactly the same screen-space projection.
    const expected=G.lens(map,r.geo.width,r.geo.height,cfg);
    for(const id of ['B2','C3','E6','F5']){
      const a=expected.tile(at(id)),b=r.geo.tile(at(id));
      assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<.01,id);
    }
    const visible=G.gates(map,expected).map(g=>g.name);
    assert.ok(visible.length>=3);
    assert.deepEqual(r.good.map(g=>g.name),visible);
  }
  const paused=fixture(map,{dim:true});
  assert.ok(!G.fit(paused,map).quality);
});
test('授法主场与无忧觉隔离，不能把另一边的门用于校准',()=>{
  const b=Atlas.ro4_b_7;
  for(const part of ['main','final']){
    const region=T.bounds(b,part),shift=part==='final'?14:0;
    const frame=fixture(b,{region,shift});
    const p=G.fit(frame,b,{part,region});
    assert.equal(p.geo.shift,shift);
    assert.equal(p.quality,true);
    assert.ok(p.tags.every(g=>g.pos[0]>=region.min&&g.pos[0]<region.max));
    if(shift)assert.deepEqual(p.tags.map(g=>g.name),['B20','B22','G21']);
    const other=part==='main'?'final':'main';
    assert.equal(G.fit(frame,b,{part:other,region:T.bounds(b,other)}).quality,false);
  }
});
test('没有蓝门、场景不符、纯色块或彩色噪声不能标注。同形同数保留歧义',()=>{
  assert.equal(G.fit(fixture(leap,{redOnly:true}),leap).quality,false);
  assert.equal(G.fit(fixture(map),leap).quality,false);
  const f=fixture(leap);
  let seed=37;
  for(const noise of [false,true]){
    for(let j=0;j<f.data.length;j+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const rgb=noise?[seed>>>24,(seed>>>16)&255,(seed>>>8)&255]:
        (j/4)%1280<640?[255,60,66]:[45,168,255];
      f.data.set(rgb,j);
    }
    assert.equal(G.fit(f,leap).quality,false);
  }
  const a=Atlas.ro4_b_3,b=Atlas.ro4_b_3_b;
  assert.equal(G.fit(fixture(a),a).score,G.fit(fixture(a),b).score);
});
test('本帧空编队试排需要职业一致、费用有效、相邻帧一致且名称不重复',()=>{
  const book={units:{山:{job:'近卫'},维什戴尔:{job:'狙击'}}};
  const card={job:'近卫',hit:{accepted:true,items:[{name:'山'}]},steady:true,fee:11};
  const ready=(...cards)=>W.temporary({cards},book);
  assert.deepEqual(ready(card),['山']);
  assert.deepEqual(ready(card,card),[]);
  for(const extra of [{job:'狙击'},{job:null},{fee:null},{fee:1000},{steady:false},
    {cooldown:true},{cooldown:true,coolTicks:-1},{hit:{accepted:false,items:[{name:'山'}]}}]){
    assert.deepEqual(ready({...card,...extra}),[]);
  }
  assert.deepEqual(ready({...card,cooldown:true,coolTicks:50}),['山']);
  assert.deepEqual(W.temporary({cards:[card],ambiguous:true},book),[]);
  assert.deepEqual(W.temporary(null,book),[]);
});
test('出场下限只排除冲突，不自动校时，条件换波与触发分支不硬套主场秒数',()=>{
  const scene={clock:S.follow(map)};
  const m={total:28,defeated:7};
  assert.equal(W.earliest(scene,m),1061/30);
  assert.equal(W.earliest({clock:S.follow(leap)},{total:18,defeated:11}),1904/30);
  assert.equal(W.earliest({clock:S.follow(Atlas.ro4_b_3)},{total:25,defeated:3}),754/30);
  assert.equal(W.earliest({clock:S.follow(map,{trigger:0})},m),null);
  assert.equal(W.earliest(scene,{...m,total:100}),null);
  assert.equal(W.earliest(scene,{...m,defeated:0}),null);
  assert.equal(W.conflict(scene,null,m),false);
  assert.equal(W.conflict(scene,{part:0,at:20,margin:0},m),true);
  assert.equal(W.conflict(scene,{part:1,at:20,margin:0},m),false);
  assert.equal(W.conflict(scene,{part:0,at:34,margin:1},m),false);
});

test('主序列计数下限交叉检查，独立枚举原始随机组并覆盖不同激活条件',()=>{
  let n=0,nSample=0,nClock=0,full=0,unknown=0;
  let seed=73637209,prng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(const b of Object.values(Atlas))for(const hard of [false,true])for(const extra of [[],['calamity','cargo','shadow']]){
   const q=S.follow(b,{hard,extra}),totals=W.support(q);
   if(!totals||W.earliest({clock:q},{total:totals[0],defeated:1})==null){unknown++;continue;}
   const min=new Map(totals.map(total=>[total,Array.from({length:total},(_,i)=>W.earliest({clock:q},{total,defeated:i+1}))]));
   const product=q.groups.reduce((n,g)=>n*g.options.length,1),exhaustive=product<=1000,cycles=exhaustive?product:512;
   const sample=new Map();
   for(let idx=0;idx<cycles;idx++){
     let x=idx,pins={};
     for(let g of q.groups){let l=g.options.length;pins[g.key]=g.options[exhaustive?x%l:Math.floor(prng()*l)].i;x=Math.floor(x/l);}
     let clock=S.follow(b,{hard,extra,pins}),events=clock.events.filter(e=>!e.friendly&&!e.pen&&!e.unit.hiddenCount),total=events.length;
     assert.ok(min.has(total),b.title+' '+total);
     if(!sample.has(total))sample.set(total,Array(total).fill(Infinity));
     const m=sample.get(total),a=min.get(total);
     for(let k=0;k<total;k++){
       assert(Number.isFinite(a[k])&&a[k]<=events[k].sec,b.title+' '+k+' '+a[k]+' '+events[k].sec);
       m[k]=Math.min(m[k],events[k].sec);n++;
     }
     nSample++;
   }
   if(exhaustive){assert.deepEqual(sample,min,b.title);full++;}
   nClock++;
  }
  assert.ok(n>=1600000&&nSample>=36000&&nClock>=284&&full>=264);
  assert.equal(nClock+unknown,4*Object.keys(Atlas).length);
});

test('传送地道不跨线，隐身时不留旧位置，按地面连续坐标显示路线',()=>{
  const q=S.follow(leap),e=q.events.find(u=>u.unit.name==='猎狗pro');
  const r=T.travel(leap,e,{...e.unit,move:.95});
  const geo=G.lens(leap,1280,720);
  const wait=r.waits.find(s=>s.hidden);
  assert.equal(G.track(geo,r,0).dot,null);
  assert.equal(G.track(geo,r,wait.start+1).dot,null);
  const emerged=G.track(geo,r,wait.end);
  assert.equal(emerged.lines.length,2);
  assert.deepEqual(emerged.dot,geo.tile(at('F6'),0));
  assert.deepEqual(emerged.lines[0].at(-1),geo.tile(at('B4'),0));
  assert.equal(G.track(geo,r,r.eta+.5).dot,null);
  const later=G.track(geo,r,wait.end+1);
  assert.ok(later.dot[1]<emerged.dot[1]);
  assert.deepEqual(G.track(geo,{...r,incomplete:true},wait.end),{lines:[],dot:null});
});
