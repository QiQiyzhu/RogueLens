/* Local combat counter. The bottom currency is only a search hint. Require
 * independent geometry above, so another game mode cannot advance a clock. */
(function(root){
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function pixels({width:w,height:h,data}){
  function val(k,mode){
    const r=data[k],g=data[k+1],b=data[k+2];
    if(!mode)return Math.min(r,g,b);
    if(mode===1)return Math.min(r-b,(r-g)*2.3,r-67);
    if(mode===2)return r*.65+g*.25+b*.10;
    if(mode===4)return Math.min(r-g,r-b);
    return r;
  }
  return (x,y,mode=0)=>{
    x-=.5;y-=.5;
    const u=Math.floor(x),v=Math.floor(y),a=x-u,b=y-v;
    if(u<0||u>=w-1||v<0||v>=h-1)return 0;
    const k=4*(w*v+u),l=k+4*w;
    return (1-b)*((1-a)*val(k,mode)+a*val(k+4,mode))+b*((1-a)*val(l,mode)+a*val(l+4,mode));
  };
}
function target(sample,h){
  const {x,y,s}=h;
  const color=(u,v)=>clamp((sample(x+s*u,y+s*v,1)-27)/112,0,1);
  let score=0,cx=0,cy=0;
  const rate=(a,b)=>{
    const c=(u,v)=>color(a+u,b+v);
    let pos=0,neg=0;
    for(const sign of [-1,1]){
      pos+=c(sign*13,0)+c(sign*21,0)+c(sign*30,0)+c(sign*6,-5)+c(sign*7,13)+c(sign*14,15)+
           c(sign*27,-10)+c(sign*28,8)+c(sign*13,-9)+c(sign*8,34);
      neg+=c(sign*21,5)+c(sign*21,-4)+c(sign*11,-16)+c(sign*12,5)+c(sign*40,0)+c(sign*24,32);
    }
    const z=pos/20-neg/12;
    if(z>score){score=z;cx=a;cy=b;}
  };
  // Crosshairs are horizontally displaced by additional progress bars.
  for(let b=-800;b<=-674;b+=2)for(let a=-1350;a<=-697;a+=2){
    if(color(a-13,b)+color(a+13,b)<.45)continue;
    rate(a,b);
  }
  if(score<.21)return null;
  const u=cx,v=cy;
  for(let j=-2;j<=2;j+=.5)for(let i=-2;i<=2;i+=.5)rate(u+i,v+j);
  return {x:x+cx*s,y:y+cy*s,s,score};
}
function tower(sample,p){
  const {x,y,s}=p;
  let score=0,tx=0,ty=0;
  for(let b=1;b<=11;b++)for(let a=270;a<=298;a++){
    const c=(u,v)=>clamp((sample(x+(a+u)*s,y+(b+v)*s,3)-95)/130,0,1);
    let pos=c(0,0)+c(0,-19)+c(0,21),neg=0;
    for(const sign of [-1,1]){
      pos+=c(6*sign,-4)+c(10*sign,-16)+c(11*sign,15)+c(15*sign,21);
      neg+=c(12*sign,-5)+c(17*sign,8)+c(18*sign,-15)+c(23*sign,19);
    }
    const z=pos/11-neg/8;
    if(z>score){score=z;tx=a;ty=b;}
  }
  return {x:x+tx*s,y:y+ty*s,s:tx*s/284,score};
}
function band(at,w,threshold=137){
  const vals=[];
  for(let i=-w;i<=w;i+=1.5)for(let j=-14;j<=14;j+=2)vals.push(at(i,j));
  vals.sort((a,b)=>a-b);
  const low=vals[Math.floor(.43*vals.length)],hi=vals[Math.floor(.983*vals.length)];
  const contrast=hi-low;
  const ink=(x,y)=>clamp((at(x,y)-low)*255/Math.max(1,contrast),0,255);
  const spans=[];
  let start=null,top=99,bottom=-99;
  for(let x=-w;x<=w+.5;x+=.5){
    let n=0;
    if(x<=w)for(let j=-16;j<=16;j+=.5){
      if(ink(x,j)<threshold)continue;
      n++;top=Math.min(j,top);bottom=Math.max(j,bottom);
    }
    if(n){
      if(start==null)start=x;
    }else if(start!=null){
      if(x-start>=2&&bottom-top>8)spans.push({x:(start+x-.5)/2,y:(top+bottom)/2,h:bottom-top+.5,w:x-start});
      start=null;top=99;bottom=-99;
    }
  }
  return {spans,low,hi,ink};
}
function slant(at,p){
  const {x,y,h}=p;
  let hit=0,gap=0;
  for(let i=-9;i<=9;i++){
    const a=x-i*.47*h/25,b=y+i*h/25;
    hit+=at(a,b);gap+=.5*(at(a-3.7,b)+at(a+3.7,b));
  }
  return (hit-gap)/4845;
}

function controls(sample,h,mark){
  const {s}=h;
  const light=(u,v)=>clamp((sample(h.x+u*s,mark.y+v*s)-86)/138,0,1);
  let bars=0,play=0,mult=0,left=0,middle=0;
  // The pause bars and resume triangle mean opposite states. Look for both
  // their solid strokes and their empty spaces, with the UI's rightward skew.
  for(let y=34;y<=48;y+=2)for(let x=2;x<=61;x+=2){
    const f=(u,v)=>light(x+u+.215*v,y+v);
    if(f(-14,1)<.42)continue;
    let run=0,still=0;
    for(const v of [-18,-10,0,10,18]){
      run+=f(-16,v)+f(16,v)+f(-11,v)+f(11,v)-2*f(0,v)-f(-29,v)-f(29,v);
    }
    for(const v of [-16,-10,0,10,16]){
      const w=25-Math.abs(v)*2.13;
      for(let i=0;i<=4;i++)still+=f(-15+(w+8)*i/4,v);
      still-=1.5*f(w+7,v)+1.5*f(-24,v)+2*f(w+17,v);
    }
    bars=Math.max(bars,run/20);play=Math.max(play,still/25);
  }
  // Locate the X at the end of the speed label before reading the arrow
  // count. During skill selection a dim arrow alone is not a speed.
  for(let y=18;y<=30;y+=1)for(let x=-139;x<=-80;x++){
    const f=(u,v)=>light(x+u+.20*v,y+v);
    let score=0;
    for(let v of [-16,-11,-7,0,7,11,16]){
      score+=f(v*.82,v)+f(-v*.82,v)-f(Math.abs(v*.82)+9,v)-f(-Math.abs(v*.82)-9,v);
    }
    for(let v of [-16,-11,11,16])score-=f(0,v)*1.5;
    score=(score+3)/17;
    if(score>mult){mult=score;left=x;middle=y;}
  }
  let single=0,double=0;
  for(let x=left-17;x<=left+5;x++)for(let y=middle+37;y<=middle+44;y++){
    const f=(u,v)=>light(x+u+.2*v,y+v);
    const close=f(0,0)+f(-8,-6)+f(-8,6)+f(6,0)-f(7,7)-f(7,-7)-f(-17,1)-f(18,0);
    const wide=f(-18,0)+f(-18,6)+f(-18,-6)+f(0,0)+f(3,6)+f(3,-6)+f(14,0)-
               2*f(17,-7)-f(17,7)-2*f(-26,0)-f(-3,10)-f(26,0);
    single=Math.max(single,close/4);double=Math.max(double,wide/7);
  }
  return {bars,play,mult,single,double};
}
function digits(r,glyph,red){
  if(r.hi-r.low<(red?40:100))return null;
  const g=r.spans;
  if(g.length<(red?1:3)||g.length>(red?3:7))return null;
  const center=(g[0].x-g[0].w/2+g.at(-1).x+g.at(-1).w/2)/2;
  if(Math.abs(center)>5.5)return null;
  const parts=[''];
  for(let i=0;i<g.length;i++){
    const p=g[i],{x,y,w,h}=p;
    if(h<20||h>29||Math.abs(y)>6||Math.abs(y-g[0].y)>2.7)return null;
    if(i&&x-w/2-(g[i-1].x+g[i-1].w/2)>7)return null;
    if(!red&&w/h>=.47&&w/h<=.67&&slant(r.ink,p)>.57){
      if(parts.length!==1||!parts[0])return null;
      parts.push('');
      continue;
    }
    const d=glyph(r.ink,x,y,h,w);
    if(d.score<.79||d.votes<4)return null;
    const ratio=w/h;
    if(d.digit===1?(ratio<.25||ratio>.53):(ratio<.54||ratio>1.02))return null;
    parts[parts.length-1]+=d.digit;
  }
  if(parts.length!==(red?1:2)||parts.some(s=>!s||s.length>3||s.length>1&&s[0]==='0'))return null;
  const [a,b]=parts.map(Number);
  if(red)return a;
  return b>0&&a<=b?{defeated:a,total:b}:null;
}
function read(image,h,glyph){
  if(!h?.s||h.ambiguous)return null;
  const raw=pixels(image),light=clamp(h.fade||1,.68,1);
  const sample=(x,y,c)=>raw(x,y,c)/light;
  const mark=target(sample,h);
  if(!mark||mark.score<.39)return null;
  const base=tower(sample,mark);
  if(base.score<.59)return null;
  const {x,y,s}=base;
  const white=(a,b)=>sample(mark.x+(107+a)*s,y+b*s);
  // JPEG often subsamples colour. Segment thin strokes by brightness,
  // then check their redness as a separate condition.
  const hp=band((a,b)=>sample(x+(94+a)*s,y+b*s,2),41);
  let progress=null;
  for(const threshold of [137,161,115]){
    progress=digits(band(white,77,threshold),glyph,false);
    if(progress)break;
  }
  let red=0,total=0;
  for(const g of hp.spans){
    for(let a=g.x-g.w/2;a<=g.x+g.w/2;a++)for(let b=g.y-g.h/2;b<=g.y+g.h/2;b++){
      if(hp.ink(a,b)<151)continue;
      red+=sample(x+(94+a)*s,y+b*s,4);total++;
    }
  }
  const life=red>20*total?digits(hp,glyph,true):null;
  if(!progress&&life==null)return null;
  const {bars,play,mult,single,double}=controls(sample,h,mark);
  const paused=bars>.70?false:play>.88&&bars<.51?true:null;
  const speed=mult<.78||Math.abs(double-single)<.12?null:
    double>.78&&double>single?2:single>.82&&single>double?1:null;
  return {defeated:progress?.defeated??null,total:progress?.total??null,life,paused,speed};
}
const api={read};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensCounter=api;
})(globalThis);
