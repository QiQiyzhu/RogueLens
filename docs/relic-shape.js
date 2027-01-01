/* Independent visual checks for crops the classifiers want to preselect.
 * Store a hue distribution and 3 binary signatures per class. The reference
 * PNGs and the current frame are not part of the signature bundle. */
(function(root){
'use strict';
const side=40, cells=14, bins=24, words=8, taps=5;
const size=bins+4+3*words*4;
const clamp=(x,hi)=>Math.max(0,Math.min(x,hi));
const offsets=(()=>{
  let seed=0x4c145b71;
  const next=()=>{
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    return (seed>>>0)%(cells*cells);
  };
  const inside=()=>{
    let k;
    do{k=next();}while((k%cells-6.5)**2+(Math.floor(k/cells)-6.5)**2>45);
    return k;
  };
  return Uint8Array.from({length:32*words*taps*2},inside);
})();

// Crop one 40x40 patch and accumulate hue evidence. Low-saturation pixels
// carry little weight. The circular bins wrap at red.
function read(image,rect,bg=35){
  const {width,height,data}=image,[x,y,w,h]=rect;
  const n=side*side,gray=new Float32Array(n),hist=new Float64Array(bins);
  const samples=Math.max(1,Math.min(4,Math.round(Math.max(w,h)/side)));
  const inv=1/(samples*samples);
  let mass=0,area=0;
  for(let j=0,p=0;j<side;j++)for(let i=0;i<side;i++,p++){
    let a=0,b=0,c=0;
    for(let v=0;v<samples;v++)for(let u=0;u<samples;u++){
      const px=clamp(Math.floor(x+w*(i+(u+.5)/samples)/side),width-1);
      const py=clamp(Math.floor(y+h*(j+(v+.5)/samples)/side),height-1);
      const k=(py*width+px)*4,m=data[k+3]/255,base=(1-m)*bg;
      a+=data[k]*m+base;b+=data[k+1]*m+base;c+=data[k+2]*m+base;
    }
    a*=inv;b*=inv;c*=inv;
    gray[p]=.28*a+.57*b+.15*c;
    if((i-19.5)**2+(j-19.5)**2>18.8**2)continue;
    const hi=Math.max(a,b,c),s=hi-Math.min(a,b,c);
    area++;
    if(s<=9)continue;
    const amount=(s-9)**1.28;
    const hue=hi===a?(b-c)/s:hi===b?2+(c-a)/s:4+(a-b)/s;
    const key=((hue+6)%6)*(bins/6);
    const ix=Math.floor(key),v=key-ix;
    hist[ix%bins]+=amount*(1-v);hist[(ix+1)%bins]+=amount*v;
    mass+=amount;
  }
  const tone=new Uint8Array(bins+4);
  tone[bins]=clamp(Math.round((mass/area)**(1/1.28)*2),255);
  if(mass>0)for(let i=0;i<bins;i++){
    const q=hist[i]*.6+.2*(hist[(i+1)%bins]+hist[(i+bins-1)%bins]);
    tone[i]=Math.round(255*q/mass);
  }
  const smooth=new Float32Array(n);
  for(let i=0;i<n;i++){
    const x=i%side,l=x?i-1:i,r=x<side-1?i+1:i,t=i<side?i:i-side,u=i>=n-side?i:i+side;
    smooth[i]=(2*gray[i]+gray[l]+gray[r]+gray[t]+gray[u])/6;
  }
  return {tone,gray:smooth};
}
function hash(a,z,dx,dy,s,flags){
  for(let j=0,k=0;j<cells;j++)for(let i=0;i<cells;i++){
    const x=clamp((i-6.5)*side*z/cells+19.5+dx,38.9999);
    const y=clamp((j-6.5)*side*z/cells+19.5+dy,38.9999);
    const u=x|0,v=y|0,t=x-u,h=y-v,p=u+side*v;
    s[k++]=(a[p]*(1-t)+a[p+1]*t)*(1-h)+(a[p+side]*(1-t)+a[p+side+1]*t)*h;
  }
  for(let w=0,i=0;w<words;w++){
    let out=0;
    for(let b=0;b<32;b++){
      let delta=0;
      for(let j=0;j<taps;j++)delta+=s[offsets[i++]]-s[offsets[i++]];
      out=(out<<1)|Number(delta>0);
    }
    flags[w]=out;
  }
}
function train(image){
  const buf=new Uint8Array(size),out=new DataView(buf.buffer);
  const s=new Float32Array(cells*cells),flags=new Uint32Array(words);
  let at=bins+4;
  for(const bg of [22,102,205]){
    const {tone,gray}=read(image,[0,0,image.width,image.height],bg);
    if(bg===22)buf.set(tone);
    hash(gray,1,0,0,s,flags);
    for(const f of flags){out.setUint32(at,f,true);at+=4;}
  }
  return buf;
}
function decode(bytes,names){
  if(!names?.length||names.length>1000||new Set(names).size!==names.length||
     bytes.length!==names.length*size)throw Error('藏品对照表不完整');
  const map=new Map(),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let i=0;i<names.length;i++){
    const t=i*size;
    const bits=Uint32Array.from({length:3*words},(_,j)=>view.getUint32(t+bins+4+j*4,true));
    map.set(names[i],{tone:bytes.slice(t,t+bins+4),bits});
  }
  return map;
}
function popcount(v){
  v-=v>>>1&0x55555555;
  v=(v&0x33333333)+(v>>>2&0x33333333);
  return ((v+(v>>>4)&0x0f0f0f0f)*0x01010101)>>>24;
}
function color(a,b){
  let x=0,y=0,u=0,v=0,common=0;
  for(let i=0;i<bins;i++){
    const angle=i*2*Math.PI/bins,cs=Math.cos(angle),sn=Math.sin(angle);
    x+=cs*a[i];y+=sn*a[i];u+=cs*b[i];v+=sn*b[i];
    common+=Math.sqrt(a[i]*b[i]);
  }
  const m=Math.hypot(x,y),n=Math.hypot(u,v);
  const degrees=m*n?Math.acos(Math.max(-1,Math.min(1,(x*u+y*v)/(m*n))))*180/Math.PI:0;
  return {strength:a[bins],expected:b[bins],focus:Math.min(m,n)/255,degrees,overlap:common/255};
}
function compare(map,name,image,rect){
  const ref=map.get(name);
  if(!ref)return null;
  const {tone,gray}=read(image,rect);
  const s=new Float32Array(cells*cells),flags=new Uint32Array(words);
  let best=256;
  for(const z of [.62,.74,.87,1,1.15,1.33])for(const dx of [-3.2,0,3.2])for(const dy of [-3.2,0,3.2]){
    hash(gray,z,dx,dy,s,flags);
    for(let i=0;i<3;i++){
      let d=0;
      for(let j=0;j<words;j++)d+=popcount(ref.bits[i*words+j]^flags[j]);
      if(d<best)best=d;
    }
  }
  return {distance:best,collision:!!ref.tone[bins+1],similar:!!ref.tone[bins+2],...color(tone,ref.tone)};
}
// A strong disagreement is grounds for review. Near-gray crops have no
// meaningful average hue, so compare direction only when both are chromatic.
function review(candidate,metrics,pixels,extra=false){
  if(!candidate.accepted||candidate.obscured)return candidate;
  if(!metrics)return {...candidate,accepted:false,reason:'缺少对应图形，请核对'};
  if(metrics.collision)return {...candidate,accepted:false,reason:'与其他主题图标近似，请看名称手选'};
  const {distance,strength,expected,focus,degrees,overlap}=metrics;
  // The silhouette alone also describes at least one other theme.
  // Do not let the low-score rescue path settle those identities.
  if(metrics.similar&&((candidate.items[0]?.score??0)<.90||distance>72))
    return {...candidate,accepted:false,reason:'其他主题有相似图形，请核对名称'};
  const tone=Math.min(strength,expected)>=12;
  const mismatch=tone&&(overlap<.825||focus>.55&&degrees>18);
  const limited=expected>38&&strength<7;
  // Large crops should already be legible without a second chance from
  // the small-icon reader. Demand tighter alignment for this path.
  const limit=extra?(pixels>=48?44:78):96;
  if(mismatch||limited||distance>limit)
    return {...candidate,accepted:false,reason:mismatch||limited?'颜色不符，请手选':'轮廓不稳定，请手选'};
  return candidate;
}
const api={train,decode,compare,review,size};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensContour=api;
})(globalThis);
