/* Read the deployment HUD in a single frame. Geometry uses 1080p reference
 * units around the currency badge. No game artwork or capture is stored. */
(function(root){
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const redeployReader=typeof module==='object'&&module.exports?require('./redeploy.js'):root.LensRedeploy;
const counter=typeof module==='object'&&module.exports?require('./counter.js'):root.LensCounter;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const nat=(v,n)=>Number.isSafeInteger(v)&&v>=0&&v<=n;


function pixels({data,width:w,height:h}){
  const value=(x,y)=>{
    if(x<0||y<0||x>=w||y>=h)return 0;
    const i=(y*w+x)*4;
    return Math.min(data[i],data[i+1],data[i+2]);
  };
  function sample(x,y){
    x-=.5;y-=.5;
    const u=Math.floor(x),v=Math.floor(y),a=x-u,b=y-v;
    return (1-b)*((1-a)*value(u,v)+a*value(u+1,v))+b*((1-a)*value(u,v+1)+a*value(u+1,v+1));
  }
  return {w,h,value,sample};
}

// Raster scan with two rows of connected runs. This keeps the scratch
// space bounded even on a mostly white browser or a large desktop.
function components(px,t,letters){
  const {w,h,value}=px,start=Math.floor(.23*w),end=Math.floor(.9*h),out=[];
  let last=[];
  const get=r=>{
    while(r.link){if(r.link.link)r.link=r.link.link;r=r.link}
    return r;
  };
  function emit(r){
    const width=r.b-r.a,height=r.y-r.v+1,fill=r.count/(width*height);
    if(letters&&letters.length<900&&height>=10&&height<=95&&r.a>w*.61&&
       width/height>.78&&width/height<1.29&&fill>.14&&fill<.82){
      letters.push({x:(r.a+r.b)/2,y:(r.v+r.y+1)/2,h:height});
    }
    if(width<14||width>Math.min(w*.061,h*.104)||Math.abs(width-height)>width*.1+1||fill<.23||fill>.54)return;
    if(out.length<100)out.push({x:(r.a+r.b)/2,y:(r.v+r.y+1)/2,d:(width+height)*.5});
  }
  for(let y=Math.floor(.31*h);y<end;y++){
    const row=[];let j=0;
    for(let x=start;x<w;){
      while(x<w&&value(x,y)<t)x++;
      if(x===w)break;
      const a=x;
      while(x<w&&value(x,y)>=t)x++;
      let r={a,b:x,v:y,y,count:x-a};
      while(j<last.length&&last[j].b<a)j++;
      for(let i=j;i<last.length&&last[i].a<=x;i++){
        const q=get(last[i].r);
        if(r===q)continue;
        // Keep the oldest representative.
        q.v=Math.min(q.v,r.v);q.a=Math.min(q.a,r.a);q.b=Math.max(q.b,r.b);q.y=y;
        q.count+=r.count;r.link=q;r=q;
      }
      row.push({a,b:x,r});
    }
    for(const p of last){
      const r=get(p.r);
      if(r.y===y-1&&!r.done){emit(r);r.done=true;}
    }
    last=row;
  }
  return out;
}

const white=[[0,0],[3,1],[-2,1],[11,0],[0,-16],[0,16],[-16,0],[16,0],[-9,-8],[-9,8]];
const dark=[[-8,0],[-7,-4],[-7,4],[-3,-8],[-3,8],[2,-9],[2,9],[7,-7],[7,7]];
function badge(at){
  const hi=mean(white.map(p=>at(...p))),lo=mean(dark.map(p=>at(...p)));
  return {hi,lo,contrast:hi-lo};
}
function locate(px,textBoxes){
  const ref=Math.min(px.w/1920,px.h/1080);
  const list=[];
  for(const t of [173,104]){
    for(const p of components(px,t,t===173?textBoxes:null)){
      const {x,y,d}=p;
      let s=d/(t===173?44.6:46.1);
      if(s<.321||x+112*s>px.w||y+155*s>px.h)continue;
      const raw=(a,b)=>px.sample(x+a*s,y+b*s);
      const z=badge(raw);
      if(z.contrast<75||z.hi<112||z.lo>.48*z.hi)continue;
      const fade=clamp(z.hi/250,.39,1);
      if(t===104&&fade<.85)s=d/44.6;
      // Prefer enclosing viewport dimensions if they actually agree.
      const edge=(px.w-x)/148;
      if(Math.abs(ref/s-1)<.042)s=ref;
      if(Math.abs(edge/s-1)<.039)s=edge*.6+s*.4;
      const at=(u,v)=>Math.min(255,raw(u,v)/fade);
      // Estimate scale from the status line. A small game window inside a
      // screen capture may share neither dimension with the screenshot.
      let ink=0,moment=0;
      for(let j=48;j<=88;j++){
        for(let i=-145;i<61;i+=2){
          const w=clamp((at(i,j)-144)/96,0,1);
          ink+=w;moment+=j*w;
        }
      }
      const ratio=moment/ink/67.7;
      if(ratio>.915&&ratio<1.094&&Math.abs(ratio-1)>.022)s*=ratio;
      let letters=0;
      for(let i=-142;i<64;i+=2)for(let j=54;j<81;j+=2){
        if(at(i,j)>154)letters++;
      }
      if(letters<118||letters>980)continue;
      const quality=(z.hi-z.lo)/fade-Math.abs(letters-500)*.024;
      if(!list.some(a=>Math.hypot(a.x-x,a.y-y)<12*s))list.push({x,y,s,at,fade,quality});
    }
  }
  return list.sort((a,b)=>b.quality-a.quality);
}


let classify;
function glyph(at,x,y,h,w){
  if(!classify)classify=root.LensDigits.load(root.RLDigitWeights);
  const scores=new Float32Array(10),sample=new Float32Array(192),votes=[];
  const f=(u,v)=>{
    if(Math.abs(u)>w/2+.055*h||Math.abs(v)>h*.55)return 0;
    const d=h*.019,dx=u+x,dy=v+y;
    return clamp(((at(dx-d,dy-d)+at(dx+d,dy-d)+at(dx-d,dy+d)+at(dx+d,dy+d))*.25-64)/147,0,1);
  };
  for(const [du,dv,r] of [[0,0,1],[-.4,0,1],[.4,0,1],[0,.36,.92],[0,-.36,.92]]){
    for(let j=0,k=0;j<16;j++)for(let i=0;i<12;i++,k++){
      sample[k]=f((i-5.5+du)*h*.091,(j-7.5+dv)*h*.088*r);
    }
    const z=classify(sample);
    for(let i=0;i<10;i++)scores[i]+=z[i]/5;
    votes.push(z.indexOf(Math.max(...z)));
  }
  const best=Math.max(...scores),digit=scores.indexOf(best);
  const score=1/scores.reduce((z,v)=>z+Math.exp(v-best),0);
  return {digit,score,votes:votes.filter(v=>v===digit).length,w:w/h};
}

function number(at,a,b,y,h,limit,threshold=153){
  const spans=[],step=.5;
  let left=null,top=15,bottom=-15;
  for(let x=a;x<=b+step;x+=step){
    let sum=0;
    if(x<=b){
      for(let j=-14;j<=14;j++){
        const v=at(x,y+j*h/29);
        if(v>=threshold){sum++;top=Math.min(top,j);bottom=Math.max(bottom,j);}
      }
    }
    if(sum){
      if(left===null)left=x;
    }else if(left!==null){
      const prev=spans.at(-1);
      if(prev&&left-prev.b<h*.032){
        prev.b=x;prev.top=Math.min(prev.top,top);prev.bottom=Math.max(prev.bottom,bottom);
      }else spans.push({a:left,b:x,top,bottom});
      left=null;top=15;bottom=-15;
    }
  }
  // Ignore short key hints (e.g. a PC control glyph) beside currency.
  const groups=spans.filter(g=>g.b-g.a>=h*.135&&(h!==50||g.bottom-g.top>=16));
  if(!groups.length||groups.length>limit)return null;
  const center=(groups[0].a+groups.at(-1).b-step)*.5;
  if(h===50&&Math.abs(center-81)>10)return null;
  const readings=groups.map(g=>glyph(at,(g.a+g.b-step)*.5,y,h,g.b-g.a));
  const n=readings.reduce((s,d)=>s*10+d.digit,0);
  const quality=Math.min(...readings.map(d=>d.score));
  const trust=!readings.some(d=>d.votes<4||d.w>.99||d.w<.23)&&quality>.73&&(readings.length===1||readings[0].digit>0);
  return {n,quality,trust,readings};
}


function marker(at,x,y){
  const hi=(2*at(x+.3,y)+at(x+2,y)+at(x-7,y)+at(x+7,y)+at(x,y-7)+at(x,y+7))/7;
  const low=(at(x-4.1,y)+at(x-3.7,y-1)+at(x-3.7,y+1)+at(x,y-4.1)+at(x,y+4.1)+at(x+2.9,y-3.3)+at(x+2.9,y+3.3))/7;
  return {x,y,hi,low,response:hi-low};
}
function peaks({at,x:base,s}){
  const list=[],left=Math.max(-2950,35-base/s);
  for(const v of [96.5,98,99.5,101,102.5,104,105.5,107,108.5,110,111.5,113,114.5,115.5,117,118.5,120,121.5,123,124.5,126,127.5])for(let u=108;u>=left;u-=1.5){
    const level=at(u,v);
    if(level<56||level-(at(u-4,v)+at(u,v+4))*.5<(v>=115?18:29))continue;
    const r=marker(at,u,v);
    if(r.response>23)list.push(r);
  }
  const out=[];
  list.sort((a,b)=>b.response-a.response);
  for(const q of list){
    if(out.some(z=>Math.abs(z.x-q.x)<22&&Math.abs(z.y-q.y)<6))continue;
    let best=q;
    for(let dy=-1;dy<=1;dy+=.5)for(let dx=-1;dx<=1;dx+=.5){
      const t=marker(at,q.x+dx,q.y+dy);
      if(t.response>best.response)best=t;
    }
    if(best.response>30&&best.hi>64&&best.response>best.hi*.23)out.push(best);
  }
  return out.sort((a,b)=>b.x-a.x);
}


function cardDetail(mark,p){
  const ratio=clamp(p.y/(p.y<105?100:p.y<114?110:120),.94,1.07);
  // A lifted card can overlap the lighter status line. Check the
  // actual numerals before choosing an exposure for that portrait.
  let bright=0;
  if(p.hi>=168&&p.hi<210){
    for(let x=-17;x<=17;x++)for(let y=11;y<=34;y++)if(mark.at(p.x+x,p.y+y)>160)bright++;
  }
  const dim=p.hi<168||(p.hi<210&&bright<9);
  const brightness=dim?2:1;
  function at(u,v){
    return Math.min(255,brightness*mark.at(p.x+u*ratio,p.y+v*ratio));
  }
  let reading=number(at,-20.5,20.5,22.5,25,2,151);
  if(!reading?.trust){
    // Very small or blurred digits can lose a column. Require the
    // same confident reading at two independent stroke thresholds.
    const valid=[];
    for(const cutoff of [132,169,109,188]){
      const alt=number(at,-20.5,20.5,22.5,25,2,cutoff);
      if(alt?.trust&&alt.readings.every(d=>d.votes===5&&d.score>.94))valid.push(alt);
    }
    if(valid.length>=2&&valid.every(r=>r.n===valid[0].n))reading=valid[0];
  }
  return {reading,dim,ratio,fee:reading?.trust?reading.n:null};
}


// Cooldown is an independent hint. Dark portraits alone have multiple causes.
function cooldown(image,x,y,s){
  let tint=0,edge=0,rim=0;
  const {sample}=pixels(image);
  const red=(u,v)=>{
    const i=Math.floor(x+u*s),j=Math.floor(y+v*s);
    if(i<0||j<0||i>=image.width||j>=image.height)return false;
    const k=4*(i+image.width*j),d=image.data;
    const bg=Math.max(d[k+1],d[k+2]);
    return d[k]>42&&d[k]-bg>36&&d[k]>bg*1.57;
  };
  for(let j=0;j<12;j++)for(let i=0;i<12;i++)if(red(-98+13*i,46+10*j))tint++;
  if(tint<49)return false;
  for(let j=0;j<24;j++){
    const a=j*Math.PI/12,dx=Math.cos(a),dy=Math.sin(a);
    const bright=r=>!red(-24+dx*r,99+dy*r);
    if([43,46,49].some(bright))edge++;
    const ink=r=>sample(x+(-24+dx*r)*s,y+(99+dy*r)*s);
    if(Math.max(ink(44),ink(47),ink(49))>Math.max(ink(36),ink(56))+20)rim++;
  }
  return tint>=83&&edge>=11||edge>=14&&rim>=14;
}

// Time is in tenths. A visible red veil does not imply a readable clock.
// The displayed decimal is a separate, low component. Mask the ring,
// then require the expected number of tall glyphs on either side.
// Reject missing dots, leading zeroes, and conflicting segmentations.
function countdown(image,x,y,s){
  if(s<.30)return null;
  const {sample}=pixels(image);
  const val=(u,v)=>sample(x+(u-24)*s,y+(v+99)*s);
  const x0=-37,x1=39,y0=-18,y1=23;
  const data=[];
  let peak=0;
  for(let u=x0;u<=x1;u++){
    const column=new Uint8Array(y1-y0+1);
    for(let v=y0;v<=y1;v++){
      const a=u*u+v*v<=40*40?val(u,v):0;
      column[v-y0]=a;
      if(a>peak&&Math.abs(u)<33)peak=a;
    }
    data.push(column);
  }
  if(peak<112)return null;
  const at=(u,v)=>Math.min(255,val(u,v)*246/peak);
  const find=threshold=>{
    const groups=[];
    let span;
    for(let u=x0;u<=x1;u++){
      const column=data[u-x0];
      let a=y1+1,b=y0-1;
      for(let j=0;j<column.length;j++)if(column[j]>=threshold){
        a=Math.min(a,y0+j);b=Math.max(b,y0+j);
      }
      if(a>b){span=null;continue;}
      if(!span)groups.push(span={l:u,r:u,a,b});
      span.r=u;span.a=Math.min(a,span.a);span.b=Math.max(b,span.b);
    }
    return groups.map(({l,r,a,b})=>({x:(l+r)/2,y:(a+b)/2,w:r-l+1,h:b-a+1}))
      .filter(q=>q.h>=2&&q.w>=2);
  };
  function read(threshold){
    const list=find(threshold*peak);
    if(list.length<3||list.length>4)return null;
    const tens=list.length===4,mid=list.length-2;
    const dot=list[mid];
    if(dot.h>9||dot.w>9||dot.w<2||dot.h<2||dot.y<6||dot.y>19||Math.abs(dot.x-(tens?12:2))>5)return null;
    const expected=tens?[-23,-3,27]:[-13,17];
    list.splice(mid,1);
    const y=list.reduce((a,b)=>a+b.y,0)/list.length;
    if(y< -4||y>8)return null;
    const digits=[];
    for(let i=0;i<list.length;i++){
      const q=list[i];
      if(Math.abs(q.x-expected[i])>5||Math.abs(q.y-y)>3||q.h<19||q.h>32||q.w<5||q.w>22)return null;
      const d=glyph(at,q.x,y,26,Math.min(17.8,q.w+1));
      if(d.votes<5||d.score<.89)return null;
      digits.push(d.digit);
    }
    if(tens&&digits[0]===0)return null;
    return digits.reduce((v,n)=>10*v+n,0);
  }
  const votes=[.5,.61,.43,.68].map(read).filter(v=>v!=null);
  if(votes.length<2||votes.some(n=>n!==votes[0]))return null;
  return votes[0];
}


// Separate a row of fee markers from the class icons beside them.
// The hand can compress, shift for auxiliary controls or lift one card.
function cardsOnBar(image,mark,options){
  // Only read digits for peaks near the rightmost card or one slot
  // beyond the assembled row. A dim badge needs independent evidence.
  const candidates=peaks(mark);
  function rate(p){
    const up=p.y<114,offset=Math.abs(p.y-(up?(p.y<105?100:110):120));
    if(offset>7.5||p.x<-2800)return null;
    const {reading,dim,ratio,fee}=cardDetail(mark,p);
    const s=mark.s*ratio;
    const x=mark.x+p.x*mark.s,y=mark.y+p.y*mark.s;
    if(x-65*s<0||x+24*s>=image.width||y+65*s>image.height)return null;
    let dark=0,red=0;
    for(const u of [-17,-9,0,9,17])for(const v of [14,18,25,31,36,40]){
      if(mark.at(p.x+u,p.y+v)<98)dark++;
    }
    for(let i=-19;i<=19;i+=2)for(let j=10;j<36;j+=2){
      const k=(Math.floor(y+j*s)*image.width+Math.floor(x+i*s))*4;
      if(image.data[k]>160&&image.data[k]-Math.max(image.data[k+1],image.data[k+2])>100)red++;
    }
    const rel=p.response/p.hi;
    if(dark<9||rel<.23)return null;
    const raw=rel*95+p.response*.34-offset*4+(reading?.trust?38:0)+dark;
    const weak=rel<.36||(!reading?.trust&&rel<.58)||p.response<56||p.hi<92||
      (!up&&p.response<68)||(up&&p.y>=105&&rel<.61)||raw<108;
    let badge=false;
    if(weak||up){
      if(up&&weak&&(!reading?.trust||p.response<46))return null;
      badge=!!readRole(roleFeatures(mark.at,p.x,p.y,ratio));
      if(!badge&&(up||p.response<38))return null;
      if(!badge&&!reading?.trust&&(!red&&rel<.4||red&&rel<.38))return null;
    }
    const score=raw+(weak&&badge?25:0);
    const box=[x-113*s,y,178*s,180*s];
    const info={x,y,dim,up,fee:red>=3?null:fee,box,...(options.debug?{p,reading,red,score}:{})};
    return {info,score,p,weak,badge,s};
  }
  function best(filter,approve){
    let found=null;
    for(const p of candidates){
      if(!filter(p.x))continue;
      const row=rate(p);
      if(row&&(!found||row.score>found.score)&&approve(row))found=row;
    }
    return found;
  }
  const right=best(x=>x>=-51&&x<95,({p,score,weak,badge,info})=>{
    if(!weak)return true;
    const offset=Math.min(Math.abs(p.x-82),Math.abs(p.x+19),Math.abs(p.x+39));
    return offset<=7&&(badge||score>68&&info.fee!=null);
  });
  if(!right)return {cards:[]};
  const row=[right];
  while(row.length<23){
    const last=row.at(-1).p.x;
    const pitch=row.length>1?(right.p.x-last)/(row.length-1):0;
    const next=best(x=>pitch?Math.abs(last-x-pitch)<10:last-x>=101&&last-x<=193,
      ({p,score,weak,badge,info})=>{
        const base=row.find(q=>!q.info.up);
        if(base&&!info.up&&Math.abs(p.y-base.p.y)>4)return false;
        if(!weak)return true;
        const d=last-p.x;
        if(!pitch)return Math.min(Math.abs(d-178),Math.abs(d-142))<10&&
          (badge||score>=68&&info.fee!=null);
        if(Math.abs(d-pitch)>7)return false;
        if(badge||info.fee!=null)return true;
        return Math.abs(d-pitch)<4&&Math.abs(p.y-row.at(-1).p.y)<3&&score>=52;
      });
    if(!next)break;
    row.push(next);
  }
  const cards=row.reverse().map(({info:c,s})=>({...c,cooldown:cooldown(image,c.x,c.y,s)}));
  for(const c of cards)c.coolTicks=c.cooldown?countdown(image,c.x,c.y,c.box[2]/178):null;
  attachFaces(image,mark,cards,options);
  return {cards};
}


// A compact gradient descriptor of the job badge. The profile is kept
// independent of the face network, including the non-operator class.
function roleFeatures(at,x,y,scale=1){
  const votes=new Float32Array(20),spokes=new Float32Array(8);
  let center=0,outside=0;
  const sample=(u,v)=>at(x+(u-44.5)*scale,y+(v+22.5)*scale);
  for(let j=0;j<16;j++)for(let i=0;i<16;i++){
    const a=(i-7.5)*2.35,b=(j-7.5)*2.35;
    const gx=sample(a+1.45,b)-sample(a-1.45,b);
    const gy=sample(a,b+1.45)-sample(a,b-1.45);
    const v=Math.hypot(gx,gy),k=(j>>3)*2+(i>>3);
    const theta=Math.atan2(gy,gx)*4/Math.PI+4;
    const n=Math.floor(theta),ratio=theta-n;
    const record=block=>{
      votes[block*4+(n%4)]+=v*(1-ratio);
      votes[block*4+((n+1)%4)]+=v*ratio;
    };
    record(k);
    if(a*a+b*b<=130)record(4);
    const lum=sample(a,b);
    if(a*a+b*b<=66)center+=lum;else outside+=lum;
    spokes[(Math.floor(Math.atan2(b,a)*4/Math.PI+8))%8]+=lum;
  }
  const features=[];
  for(let i=0;i<5;i++){
    const segment=votes.slice(i*4,i*4+4),sum=segment.reduce((s,x)=>s+x,1);
    for(const v of segment)features.push(v/sum);
  }
  const avg=mean(Array.from(spokes))+.1;
  for(const v of spokes)features.push(v/avg*.48);
  features.push(2*center/(outside+center+1));
  return features;
}

// Each row is the rounded mean of 29 normalized gradient and intensity
// statistics. Captures and icon templates do not form part of the model.
const roles={"装置或召唤物":[60,43,50,102,65,100,50,39,50,96,66,43,60,34,68,93,65,62,68,60,116,147,112,129,112,125,103,134,46],
  "术师":[60,74,57,64,14,28,108,105,10,27,129,88,16,3,13,223,17,24,81,133,114,106,129,148,56,127,131,169,51],
  "先锋":[15,180,56,4,34,156,55,11,28,137,68,21,11,183,57,4,8,193,52,2,109,152,125,110,105,138,131,109,58],
  "医疗":[101,34,49,70,102,71,48,34,80,71,54,50,86,53,47,70,153,38,27,37,115,131,95,134,96,156,121,131,43],
  "重装":[45,135,60,15,45,15,63,132,58,15,41,141,57,175,18,5,41,83,90,39,124,127,88,140,101,151,120,130,29],
  "狙击":[34,26,82,113,50,17,64,124,40,160,41,14,83,34,29,109,31,97,32,95,106,156,93,116,127,123,115,144,49],
  "近卫":[42,32,47,134,19,29,112,95,17,18,96,123,24,10,39,182,19,10,18,208,111,106,115,153,96,122,120,157,48],
  "特种":[76,152,20,6,76,3,19,157,53,97,88,17,45,12,114,85,73,74,31,77,89,127,87,113,137,146,111,168,61],
  "辅助":[144,13,30,69,187,12,45,11,208,17,8,21,163,13,11,67,167,7,7,74,94,168,80,127,110,174,105,121,64]};

function readRole(features){
  const ranking=Object.entries(roles).map(([name,center])=>{
    const err=Math.sqrt(features.reduce((z,v,i)=>z+(v-center[i]/255)**2,0));
    return {name,err};
  }).sort((a,b)=>a.err-b.err);
  const [a,b]=ranking;
  return a.err<=.65&&b.err-a.err>=.12?a.name:'';
}


function faceSample(V,image,mark,card){
  const sample=V.sample(image,card.box);
  const gain=clamp((card.dim?2:1)/mark.fade,.92,3.8);
  if(gain!==1)for(let i=0;i<sample.input.length;i++){
    sample.input[i]=clamp((1+sample.input[i])*gain-1,-1,1);
  }
  return sample.input;
}

function faceVotes(V,input,model,expert,deployment){
  const ranking=(net,x)=>V.rank(net,net.infer(x),'operator',4);
  const first=ranking(model,input),second=ranking(expert,input);
  for(let j=0;j<9;j++)input.fill(-.42,(j*32+7)*3,(j*32+25)*3);
  const last=ranking(deployment,input);
  return [first,second,last];
}

function consensus(votes,job,book){
  const scores=new Map();
  for(const [index,list] of votes.entries()){
    for(const {name,score} of list){
      const value=scores.get(name)||{name,score:0,support:0};
      if(name===list[0].name&&score>.26)value.support++;
      value.score+=score*[.19,.22,.59][index];
      scores.set(name,value);
    }
  }
  const all=[...scores.values()].sort((a,b)=>b.score-a.score);
  const list=all.filter(t=>t.score>=.1).slice(0,3);
  const top=list[0],trained=votes[2][0];
  const compatible=!!job&&job===book?.units?.[top?.name]?.job;
  const accepted=!!top&&compatible&&top.support>=2&&top.score>.68&&top.name===trained?.name&&trained.score>.83;
  // Discard inconsistent names even for manual suggestions. A runner-up
  // can be shown for review but is never promoted to a preselection.
  const items=job&&book?list.filter(t=>book.units[t.name]?.job===job):list;
  return {items,accepted,reason:!top?'头像不清':!compatible?'需核对职业':accepted?'职业与头像相符':'需核对头像'};
}

function attachFaces(image,mark,cards,{V,model,expert,deployment,redeploy,book,debug}){
  for(const c of cards){
    const features=roleFeatures(mark.at,(c.x-mark.x)/mark.s,(c.y-mark.y)/mark.s,c.box[2]/(178*mark.s));
    c.job=readRole(features);
    if(debug)c.features=features;
    if(c.job==='装置或召唤物')continue;
    if(c.cooldown){
      if(redeploy)c.hit=redeployReader.identify(V,image,c,mark.fade,redeploy,book);
      continue;
    }
    if(!V||!model||!expert||!deployment)continue;
    const votes=faceVotes(V,faceSample(V,image,mark,c),model,expert,deployment);
    c.hit=consensus(votes,c.job,book);
    if(debug)c.votes=votes.map(t=>t[0]);
  }
}


function nameOf(c){
  return c?.hit?.items?.[0]?.name||'';
}
// During live preview, compare two adjacent frames at the same position.
// A card that moved or changed price stays available for manual review.
function verify(current,previous){
  if(!current)return null;
  const cards=current.cards.map((c,i)=>{
    const old=previous?.cards[i];
    const steady=!!old&&previous.cards.length===current.cards.length&&
      old.hit?.accepted&&c.hit?.accepted&&nameOf(c)===nameOf(old)&&c.fee===old.fee&&c.job===old.job&&!!c.cooldown===!!old.cooldown;
    return {...c,steady:!!steady};
  });
  return {...current,cards};
}
function proposed(hand,plan){
  const crew=new Set(plan?.crew||[]),counts=new Map();
  for(const c of hand.cards){
    const n=nameOf(c);
    if(n)counts.set(n,(counts.get(n)||0)+1);
  }
  return hand.cards.map(c=>{
    const name=nameOf(c),duplicate=counts.get(name)>1;
    const ready=!!c.hit?.accepted&&!duplicate&&c.steady!==false&&nat(c.fee,999)&&!c.cooldown;
    return {name,duplicate,ready,choice:ready&&crew.has(name)?name:''};
  });
}
function checked(value,bound,label){
  if(typeof value==='string'&&!/^(?:0|[1-9]\d{0,2})$/.test(value.trim()))throw Error('请核对'+label);
  if((typeof value!=='string'&&typeof value!=='number')||!nat(Number(value),bound))throw Error(label+'须在 0–'+bound+' 之间');
  return Number(value);
}
// Only explicitly selected fields can change a ferry plan. A deployment
// count observed mid-battle is never taken as the total deployment cap.
function transfer(plan,{start,dp,slots,rows=[]}){
  if(!plan||!Array.isArray(plan.crew)||!nat(plan.cap,999)||!nat(plan.max,999))throw Error('请先打开决战条件');
  const delta={card:{}},names=new Set(plan.crew);
  if(start){
    delta.dp=checked(dp,plan.max,plan.kind==='ferry'?'当前费用':'起手费用');
    delta.reserve=plan.cap-checked(slots,plan.cap,'空位数');
    if(plan.kind==='ferry'&&delta.reserve<plan.pending)throw Error('空位与待登船的已部署人数冲突，请核对时间和空位');
  }
  for(const {name,fee} of rows){
    if(!name)continue;
    if(!names.has(name)||Object.hasOwn(Object.prototype,name)||name==='prototype')throw Error(plan.kind==='ferry'?'请选择待上船的干员':'请选择本次已送达的干员');
    if(Object.hasOwn(delta.card,name))throw Error('重复选择了'+name);
    delta.card[name]=checked(fee,999,name+'的费用');
  }
  if(!start&&!Object.keys(delta.card).length)throw Error(plan.kind==='ferry'?'请选待上船的干员或勾选当前读数':'请选择要带入的干员或勾选起手读数');
  return delta;
}


// An overlapping app window can clip the large diamond. Locate a regular
// strip of six glyphs on the deployment line instead. Require both digits
// and a surviving portion of the badge to agree. No text OCR or dictionary.
function alternative(px,textBoxes){
  const boxes=textBoxes.sort((a,b)=>b.x-a.x);
  const found=[];
  for(const last of boxes){
    const step=last.h*1.13;
    const peers=boxes.filter(b=>Math.abs(b.y-last.y)<=last.h*.14&&Math.abs(b.h/last.h-1)<.21&&
      b.x<=last.x&&b.x>last.x-6*step);
    if(peers.length<6)continue;
    for(const first of peers){
      const pitch=(last.x-first.x)/5;
      if(Math.abs(pitch/step-1)>.14)continue;
      const rows=[first,last];
      for(let index=1;index<5;index++){
        const peer=peers.find(q=>Math.abs(q.x-(first.x+pitch*index))<.12*pitch);
        if(peer)rows.push(peer);
      }
      if(rows.length<6)continue;
      const s=pitch/29.85;
      const x=last.x-46*s,y=mean(rows.map(r=>r.y))-67.65*s;
      if(x+116*s>px.w||y+148*s>px.h)continue;
      const at=(a,b)=>px.sample(x+a*s,y+b*s);
      const mark=badge(at);
      if(mark.hi<145||mark.contrast<40)continue;
      if(!found.some(h=>Math.abs(x-h.x)<14*s&&Math.abs(y-h.y)<14*s))
        found.push({x,y,s,at,fade:1,recovered:true});
    }
  }
  return found;
}


function read(image,options={}){
  if(!image||!nat(image.width,12000)||!nat(image.height,12000)||
     image.width<400||image.height<240||image.width*image.height>30000000||
     image.data?.length!==4*image.width*image.height||!root.RLDigitWeights||!root.LensDigits)return null;
  const px=pixels(image);
  // Fee markers repeat the same motif at about 42% scale. Exclude
  // these only inside the card row of a larger, readable panel.

  const measure=m=>{
    m.cost=number(m.at,25,141,-3,50,3,158);
    m.places=number(m.at,80,134,68,22,2,144);
    m.full=!!(m.cost?.trust&&m.places?.trust);
    return m;
  };
  const letters=[];
  const all=locate(px,letters).map(measure);
  const marks=all.filter(p=>!all.some(a=>a.s>1.75*p.s&&a.s<3*p.s&&
    p.x<=a.x+111*a.s&&p.x>=a.x-2830*a.s&&p.y>=a.y+86*a.s&&p.y<=a.y+139*a.s&&
    (a.cost?.trust||a.places?.trust)));
  if(!marks.some(m=>m.full)){
    for(const m of alternative(px,letters)){
      const candidate=measure(m);
      if(candidate.full)marks.unshift(candidate);
    }
  }
  const complete=marks.filter(m=>m.full);
  if(complete.length>1)return {ambiguous:true,cards:[],dp:null,slots:null};
  for(const mark of complete.length?complete:marks){
    const {x,y,s,fade,cost,places}=mark;
    if(!cost?.trust&&!places?.trust)continue;
    // At thumbnail scale a second, smaller window can lose its badge.
    // Refuse an entire unused viewport beyond the first panel's right edge.
    if(x+148*s<px.w/2&&px.w-x>1890*s)
      return {ambiguous:true,cards:[],dp:null,slots:null};
    const v=cardsOnBar(image,mark,options);
    // A pre-battle job bar can have badges but no active status area.
    // With a missing field, require a separate, readable card below it.
    if(!mark.full&&!v.cards.some(c=>c.job&&c.fee!=null))continue;
    return {x,y,s,fade,recovered:!!mark.recovered,meter:counter?.read(image,mark,glyph)??null,
      dp:cost?.trust?cost.n:null,slots:places?.trust?places.n:null,...v,
      ...(options.debug?{cost,places}:{})};
  }
  return null;
}
const api={read,proposed,verify,transfer,roleFeatures,readRole,cooldown,countdown};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensHUD=api;
})(globalThis);
