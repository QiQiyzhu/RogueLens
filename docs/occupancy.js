// A short cyan horizontal segment at the projected foot of a unit is an
// occupancy cue only. Never infer a name or a free tile from a missing bar.
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const clip=n=>Math.min(1,Math.max(0,n));
function detector(photo,geo,dim=false){
  if(!photo||!geo||geo.side||!Number.isFinite(geo.h)||typeof geo.tile!=='function'||geo.h<350||geo.h>2700||geo.width!==photo?.width||
     geo.height!==photo?.height||photo.data?.length!==4*geo.width*geo.height)return null;
  const {width,height,data}=photo,unit=geo.h/1080,gain=dim?2.15:1;
  function blue(x,y){
    const p=(y*width+x)*4;
    if(data[p+3]<170)return 0;
    const r=data[p]*gain,g=data[p+1]*gain,b=data[p+2]*gain,delta=b-r;
    if(b<119||b>310||delta<44||g-r<25||b-g<7||r<.29*b||r>.78*b)return 0;
    const chroma=(g-r)/delta;
    if(chroma<.43||chroma>.89)return 0;
    return clip(1.16-Math.abs(chroma-.68)*1.65-Math.abs(r/b-.488)*.84-Math.abs(b-219)/275);
  }
  function row(mid,y){
    const left=Math.round(mid-62*unit),right=Math.round(mid+62*unit);
    const wiggle=Math.max(2,Math.ceil(7*unit)),end=right+wiggle;
    // Two adjacent gauges can be separated by only a sliver. Seek the
    // nearest rising edge rather than rejecting a nearby unit's blue bar.
    let start=null;
    for(let x=left-wiggle;x<=left+wiggle;x++){
      if(blue(x,y)<.34||blue(x-1,y)>.3&&blue(x-2,y)>.3)continue;
      if(start==null||Math.abs(x-left)<Math.abs(start-left))start=x;
    }
    if(start==null)return null;
    // A JPEG edge can break one row into short blue runs. Fit the longest
    // well-supported prefix anchored to the left foot of the bar instead.
    let sum=0,peak=0,size=0,score=0,lead=0;
    for(let x=start;x<=end;x++){
      const value=blue(x,y),n=x-start+1;
      sum+=value;
      if(n<=22*unit)lead+=value;
      if(sum-n*.31>peak){
        peak=sum-n*.31;size=n;score=sum/n;
      }
    }
    if(size<37*unit||lead<6*unit||score<.40)return null;
    if(size>116*unit){
      let boundary=false;
      for(let x=right-wiggle;x<=right+wiggle;x++){
        if(blue(x,y)<.2){boundary=true;break;}
      }
      if(!boundary)return null;
    }
    return {start,y,size,score};
  }

  // At small scales the color of the thinner lower strip can bleed into
  // the blue one. In that case require a paired, aligned gauge plus a
  // brightness step. Do not rescue a blue border on color alone.
  function paired(space,cx,mid){
    if(geo.h>740)return null;
    const w=124*unit,left=Math.round(cx-w/2),span=Math.round(w*.93);
    const above=Math.round(8*unit),below=Math.round(8*unit);
    const row=4*width;
    let best=null;
    for(let y=Math.floor(mid-6*unit);y<=Math.ceil(mid+6*unit);y++){
      let cyan=0,light=0,fill=0,foot=0,other=0;
      for(let i=0;i<span;i++){
        const x=left+i,p=(width*y+x)*4;
        const r=data[p]*gain,g=data[p+1]*gain,b=data[p+2]*gain;
        if(data[p+3]>=170&&r>=.28*b&&r<=.86*b&&g>108&&g<240&&b>134&&b<282&&
          g-r>=21&&b-r>=37&&b>=g+3&&b-g<.61*(b-r)){
          cyan++;
          if(i<.36*span)foot++;
          if(g-data[p+1-row*above]*gain>27)light++;
        }
        const q=p+row*below,rr=data[q]*gain,gg=data[q+1]*gain,bb=data[q+2]*gain;
        if(gg>85&&bb<98&&(rr>gg+14&&rr-bb>73||gg>rr+6&&gg-bb>48)){
          if(i<span*.33)fill++;
        }
        if(i<span*.16&&(blue(x-Math.round(.19*w),y)>.38||
           blue(x+Math.round(1.07*w),y)>.38))other++;
      }
      if(cyan<span*.61||foot<span*.17||light<span*.39||fill<span*.095||other>span*.04)continue;
      const strength=.68*(cyan/span);
      if(!best||best.strength<strength)best={key:space.key,pos:space.pos,paired:true,
        strength,box:[left,y-2*unit,w,5*unit]};
    }
    return best;
  }

  function bar(space){
    const [cx,cy]=geo.tile(space.pos);
    const mid=cy+53*unit;
    if(!Number.isFinite(cx)||!Number.isFinite(cy)||cx<85*unit+3||cx>=width-85*unit-3||mid<21*unit+3||mid>=height-21*unit-3)return null;
    let best=null,current=[];
    const finish=()=>{
      if(!current.length)return;
      const a=current[0],b=current.at(-1),offset=Math.abs((a.y+b.y)/2-mid)/unit;
      const rows=current;current=[];
      if(rows.length<Math.max(2,2.35*unit)||rows.length>11.5*unit||offset>8)return;
      const median=k=>rows.map(r=>r[k]).sort((a,b)=>a-b)[Math.floor(rows.length/2)];
      const start=median('start'),extent=median('size');
      const quality=rows.reduce((s,r)=>s+r.score,0)/rows.length;
      if(Math.abs(start-(cx-62*unit))>6*unit+1||quality<.49)return;
      const inside=rows.filter(r=>r.size>=extent*.72);
      if(inside.length<Math.max(2,rows.length*.53))return;
      let bleed=0;
      const sample=Math.floor(extent*.9);
      for(let i=0;i<sample;i++){
        const x=Math.round(start)+i;
        bleed+=blue(x,Math.round(mid-12*unit))+blue(x,Math.round(mid+12*unit));
      }
      if(bleed>sample*.33)return;
      const strength=quality*clip(extent/(82*unit))*clip(rows.length/(4*unit));
      const z={key:space.key,pos:space.pos,strength,box:[start,a.y,extent,rows.length]};
      if(!best||z.strength>best.strength)best=z;
    };
    for(let y=Math.floor(mid-13*unit);y<=Math.ceil(mid+13*unit);y++){
      const r=row(cx,y);
      if(r)current.push(r);else finish();
    }
    finish();
    return best||paired(space,cx,mid);
  }
  return bar;
}
function inspect(photo,geo,spaces,dim=false){
  const probe=detector(photo,geo,dim);
  if(!probe)return [];
  return spaces.map(probe).filter(Boolean);
}

// A render tick must not count as a new capture. Hold numbers and opaque
// tokens, never a reference to an old frame. A new board starts over.
function session(read=inspect){
  const ids=new WeakMap(),released=new Set();
  let previous=null;
  function reset(){previous=null;released.clear();return [];}
  function update(report,scene,frame){
    const photo=report?.image?.photo,geo=report?.geo;
    if(!photo||!geo||geo.side||!scene||frame?.stale)return reset();
    if(!ids.has(photo))ids.set(photo,{});
    const token=ids.get(photo);
    const stamp=[scene.board.id,scene.part,scene.view?.hard,scene.gateOpened,
      scene.clock.branch?.[0],frame?.meter?.total].join('/');
    if(previous?.stamp!==stamp)reset();
    if(previous?.token===token)return previous.bars;
    const live=!!frame?.live,at=frame?.at;
    const consecutive=live&&previous?.live&&Number.isFinite(at)&&
      at>previous.at&&at-previous.at<=3000;
    if(live&&!consecutive)released.clear();
    const signs=read(photo,geo,scene.spaces,frame?.meter?.paused);
    const bars=signs.map(r=>{
      const same=consecutive&&previous.bars.some(v=>v.key===r.key&&v.strength>=.42);
      const reliable=live?r.strength>=.42&&!!same:r.strength>=.55;
      return {...r,reliable};
    });
    for(const key of released)if(!bars.some(v=>v.key===key))released.delete(key);
    previous={token,stamp,bars,live,at};
    return bars;
  }
  function occupied(){
    return (previous?.bars||[]).filter(r=>r.reliable&&!released.has(r.key)).map(r=>r.key);
  }
  function exclude(manual){return new Set([...manual,...occupied()]);}
  function open(key){
    if(previous?.bars.some(b=>b.key===key))released.add(key);
  }
  function toggle(manual,key){
    if(manual.has(key)||occupied().includes(key)){
      manual.delete(key);open(key);
    }else{
      released.delete(key);manual.add(key);
    }
  }
  function undo(manual){
    manual.clear();
    for(const b of previous?.bars||[])released.add(b.key);
  }
  return {update,exclude,occupied,open,toggle,undo,reset};
}

const api={detector,inspect,session};
if(common)module.exports=api;
else root.LensOccupancy=api;
})(globalThis);
