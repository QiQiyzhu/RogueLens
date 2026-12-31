/* Locate the collectible bar from its own edges, including dimmed game windows.
 * Coordinates refer to the input capture and are never written to disk. */
(function(root){
'use strict';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];

function find(image){
  const {width:w,height:h,data}=image;
  if(h<248||w<400||w/h<.93||w/h>4.5)return null;
  const nominal=Math.min(h/720,w/1050);
  const x0=Math.floor(w*.024),x1=Math.floor(w*.48);
  const y0=Math.floor(h*.65),y1=h;
  const delta=Math.max(1,Math.round(2*nominal));
  const minLength=Math.max(19,Math.floor(30*nominal));
  const edgeAt=new Int32Array(x1+1).fill(-1);
  const runs=[];
  // Find stable vertical transitions from a dark margin to a grey counter.
  for(let y=y0;y<=y1;y++){
    for(let x=x0,i=(y*w+x0)*4;x<x1;x++,i+=4){
      if(y<y1){
        const a=data[i-4*delta+1],b=data[i+4*delta+1];
        if(a>=2&&a<=36&&b>=7&&b<=84&&b-a>=4&&b>1.55*a&&
           Math.abs(data[i+4*delta]-b)<10&&Math.abs(data[i+4*delta+2]-b)<10){
          if(edgeAt[x]<0)edgeAt[x]=y;
          continue;
        }
      }
      if(edgeAt[x]<0)continue;
      const t=edgeAt[x],len=y-t;
      if(len>=minLength&&len<=nominal*96&&runs.length<1500)runs.push({x,t,len});
      edgeAt[x]=-1;
    }
  }
  const light=(x,y)=>data[4*(clamp(Math.floor(y),0,h-1)*w+clamp(Math.floor(x),0,w-1))+1];
  let best=null;
  for(const {x,t,len} of runs){
    const s0=len/66;
    if(x+308*s0>w||t<y0+2*s0||t+len+2*s0>=h)continue;
    const ys=[6,14,29,39,55,62].map(v=>t+v*s0);
    const bg=median(ys.map(y=>light(x-6*s0,y)));
    const panel=median(ys.map(y=>light(x+6*s0,y)));
    const gap=panel-bg;
    if(gap<4||gap>51||panel<bg*1.62||panel>bg*3.4+3)continue;
    const threshold=bg+gap*.48;
    const boundary=(left)=>{
      const coordinates=ys.map(y=>{
        let c=Math.floor(x+(left?-7:79)*s0);
        const far=x+(left?9:104)*s0;
        while(c<far&&(light(c,y)<threshold)===left)c++;
        return c;
      });
      return median(coordinates);
    };
    const a=boundary(true),b=boundary(false);
    const s=(b-a)/92;
    if(Math.abs(s-s0)>.06*s0+.016||a+345*s>w||s<.32)continue;
    const at=(u,v)=>light(a+u*s,t+v*s0);
    let good=0,all=0,spread=0;
    function close(value,target,amount=.19){
      all++;
      const d=Math.abs(value-target);
      if(d<=Math.max(3,gap*amount))good++;
      spread+=Math.min(1,d/gap);
    }
    for(const v of [5,11,26,36,49,60]){
      close(at(-5,v),bg);close(at(4,v),panel);close(at(87,v),panel);
      close(at(95,v),bg);close(at(334,v),bg);
    }
    for(const u of [5,14,38,67,88,130,192,238,303]){
      close(at(u,-4),bg);close(at(u,70),bg);
    }
    // Specific to the bright count and text over a shaded decorative panel.
    let bright=0,mid=0,emblem=0;
    for(let u=12;u<82;u+=2)for(let v=3;v<61;v+=2){
      const g=at(u,v);
      if(u>=20&&u<72&&v<22&&g>panel+gap*.8)emblem++;
      if(g>panel+3*gap)bright++;
      else if(g>panel+gap*.65)mid++;
    }
    if(good<all*.86||bright<18||mid<165||emblem<82||bright>530)continue;
    const score=good/all-.18*spread/all-.23*Math.abs(s0/s-1);
    if(best&&best.score>=score)continue;
    const scale=(s*3+s0)/4;
    const boxes=Array.from({length:4},(_,i)=>[
      a+(97+62.45*i)*scale,t+3*scale,59.5*scale,59.5*scale
    ]);
    const last=boxes.at(-1);
    if(last[0]+last[2]>w||last[1]+last[3]>h)continue;
    best={boxes,x:a,y:t,scale,bg,gain:clamp(28/gap,.78,7.2),score};
  }
  return best;
}

// Only normalize local inference tensors. Do not brighten the user's preview.
// Restore the known darkening, without attempting to invent the missing pixels.
function readPixels(image,belt,index){
  const [x,y,w,h]=belt.boxes[index];
  const s=belt.scale, side=Math.max(32,Math.round(62*s));
  const data=new Uint8ClampedArray(side*side*4);
  for(let v=0;v<side;v++)for(let u=0;u<side;u++){
    const dx=62*((u+.5)/side-.5),dy=62*((v+.5)/side-.5);
    const px=clamp(Math.floor(x+w*.5+dx*s),0,image.width-1);
    const py=clamp(Math.floor(y+h*.5+dy*s),0,image.height-1);
    const frac=index===3?clamp((323-(px+.5-belt.x)/s)/30,.26,1):1;
    const p=(py*image.width+px)*4,q=(v*side+u)*4;
    for(let c=0;c<3;c++)data[q+c]=21+(image.data[p+c]-belt.bg)*belt.gain/frac;
    data[q+3]=255;
  }
  return {image:{width:side,height:side,data},rect:[0,0,side,side]};
}


// A compact signature for a partially visible icon. Each bit is the sign of
// a sum of feature differences in the visible part, with a fixed random seed.
// No pixel patches or displayable assets are stored in the bundle.
const words=16, pairs=8, side=12,points=side*side*2;
const probes=(()=>{
  let seed=0x5f370da3;
  const next=n=>{
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    return (seed>>>0)%n;
  };
  const choose=()=>{
    let k;
    do{k=next(points);}
    while((k%side-11.5)**2+(Math.floor(k/side)-11.5)**2>11**2);
    return k;
  };
  const result=new Uint16Array(32*words*pairs*2);
  for(let i=0;i<result.length;){
    const channel=next(6);
    result[i++]=choose()*6+channel;
    result[i++]=choose()*6+channel;
  }
  return result;
})();

function digest({width,height,data},dx=0,dy=0,scale=1){
  const features=new Float32Array(points*6);
  for(let k=0,i=0;k<points;k++){
    const x=width*(.5+(dx+(k%side-11.5)*2*scale)/62)-.5;
    const y=height*(.5+(dy+(Math.floor(k/side)-11.5)*2*scale)/62)-.5;
    const x0=Math.floor(x),y0=Math.floor(y),a=x-x0,b=y-y0;
    const offset=(y0*width+x0)*4;
    for(let channel=0;channel<3;channel++){
      const p=offset+channel,q=p+width*4;
      features[i+channel]=(data[p]*(1-a)+data[p+4]*a)*(1-b)+(data[q]*(1-a)+data[q+4]*a)*b;
    }
    const r=features[i],g=features[i+1],z=features[i+2];
    features[i+3]=(r+g+z)/3;
    features[i+4]=1.7*(r-g);features[i+5]=1.7*(z-g);
    i+=6;
  }
  const hash=new Uint32Array(words);
  for(let i=0,p=0;i<words;i++){
    let v=0;
    for(let j=0;j<32;j++){
      let sum=0;
      for(let k=0;k<pairs;k++)sum+=features[probes[p++]]-features[probes[p++]];
      v=(v<<1)|Number(sum>0);
    }
    hash[i]=v;
  }
  return hash;
}

function decode(bytes,names){
  if(!names?.length||names.length>1000||bytes.length!==names.length*words*4)throw new Error('藏品特征长度不正确');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const table=Uint32Array.from({length:names.length*words},(_,i)=>view.getUint32(i*4,true));
  return {names,table};
}
function compare(hash,{table,names},best){
  for(let n=0,t=0;n<names.length;n++){
    let distance=0;
    for(let i=0;i<words;i++){
      let v=hash[i]^table[t++];
      v-=(v>>>1)&0x55555555;
      v=(v&0x33333333)+((v>>>2)&0x33333333);
      distance+=(((v+(v>>>4))&0x0f0f0f0f)*0x01010101)>>>24;
    }
    if(distance<best[n])best[n]=distance;
  }
}

function partial(index,img){
  if(!index||img.width<32||img.height<32)return [];
  const best=new Uint16Array(index.names.length).fill(32*words);
  for(let y=-3;y<=7;y++)for(let x=-4;x<=4;x++){
    compare(digest(img,x,y),index,best);
  }
  return Array.from(best,(d,i)=>({name:index.names[i],score:1-d/(32*words),kind:'relic'}))
    .sort((a,b)=>b.score-a.score).slice(0,3);
}


function review(items){
  const top=items[0]?.score||0;
  const margin=top-(items[1]?.score||0);
  const clear=top>=.82&&margin>=.065;
  // A half icon never qualifies for automatic selection, even with a wide lead.
  return {items:top>=.82?items:[],accepted:false,obscured:true,clear,
    reason:top<.82?'只露出部分图标，建议展开后重截':clear?'右侧遮挡，候选需手选':'露出部分相似，需手选或重截'};
}
const api={find,readPixels,digest,decode,partial,review};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensBelt=api;
})(globalThis);
