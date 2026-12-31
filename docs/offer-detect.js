/* Offline event panel location. All measurements are relative to UI units
 * calibrated by the collectible counter, never to a particular device. */
(function(root){
'use strict';
function pixels(image){
  const {width:w,height:h,data:p}=image;
  const at=(x,y)=>4*(Math.floor(x)+Math.floor(y)*w);
  return {
    light:(x,y)=>p[at(x,y)+1]??0,
    gold:(x,y)=>{
      const a=at(x,y),r=p[a],g=p[a+1],b=p[a+2];
      return r>78&&g>.55*r&&g<.92*r&&b<.82*g&&g-b>15;
    },
    white:(x,y)=>{
      const a=at(x,y);
      return Math.min(p[a],p[a+1],p[a+2])>184;
    }
  };
}
function dual(image,b){
  if(!b)return null;
  const y=b.y-118*b.scale,w=image.width,s=b.scale;
  if(y<414*s||w<853*s)return null;
  const {gold,white,light}=pixels(image);
  let best=0,hit=null;
  for(let j=-12;j<=12;j+=3)for(let i=-24;i<=24;i+=4){
    const cx=w/2+(17.5+i)*s,cy=y+j*s;
    let low=1;
    for(const d of [-171.5,171.5]){
      const x=cx+d*s;
      if(x-127*s<=0||x+127*s>=w){low=0;break;}
      let inside=0,surround=0,letters=0;
      for(const v of [-17,-11,-4,4,11,17]){
        for(const u of [-97,-78,-60,-42,42,60,78,97])inside+=+gold(x+u*s,cy+v*s);
        for(const u of [-123,123])surround+=+gold(x+u*s,cy+v*s);
      }
      if(inside<33||surround>5){low=0;break;}
      for(const u of [-84,-54,-24,24,54,84]){
        for(const v of [-30,30])surround+=+gold(x+u*s,cy+v*s);
      }
      for(let u=-27;u<=27;u+=2)for(let v=-11;v<=11;v+=2)letters+=+white(x+u*s,cy+v*s);
      if(letters<12||letters>190||surround>7){low=0;break;}
      let name=0;
      for(let u=-63;u<=63;u+=3)for(let v=-177;v<=-145;v+=3)name+=+(light(x+u*s,cy+v*s)>135);
      if(name<14){low=0;break;}
      low=Math.min(low,(inside-surround)/48);
    }
    const score=low-.0015*(Math.abs(i)+Math.abs(j));
    if(score>best){
      best=score;
      const r=82*s;
      hit={kind:'choice',score,boxes:[-171.5,171.5].map(d=>[cx+d*s-r,cy-269*s-r,2*r,2*r])};
    }
  }
  return best>.61?hit:null;
}
// The exchange pane has a 5-column grid. Require an interior grey border,
// darker gutters and artwork. Stop at the first partial row so an unrelated
// control in the bottom right cannot become a candidate.
function exchange(image,b){
  if(!b)return null;
  const {light}=pixels(image),w=image.width;
  const quality=(x,y,s,fast)=>{
    if(y<=4*s||x<=4*s||x+104*s>=w||y+104*s>=image.height)return 0;
    let n=0,ok=0,avg=0;
    function edge(u,v,du,dv){
      const a=light(x+u*s,y+v*s),outside=light(x+(u+du)*s,y+(v+dv)*s);
      n++;
      if(outside>=4&&outside<34&&a>=16&&a<55&&a-outside>=7&&a>outside*1.31){
        ok++;avg+=a;
      }
    }
    for(const d of [5,14,23,77,86,95]){
      edge(d,3,0,-7);edge(3,d,-7,0);
      if(!fast){edge(d,97,0,7);edge(97,d,7,0);}
    }
    if(ok<n*.58)return 0;
    if(fast)return ok/n;
    let contrast=0;
    for(let u=10;u<94;u+=5)for(let v=10;v<94;v+=5)
      contrast+=+(Math.abs(light(x+u*s,y+v*s)-avg/ok)>13);
    if(contrast<18)return 0;
    return ok/n;
  };
  let best=0,hit=null;
  const shifts=[0,-2,2,-4,4,-6,6,-8,8];
  const {scale}=b;
  const origins=[w-581*scale,w/2+59*scale];
  if(Math.abs(origins[0]-origins[1])<=scale*2)origins.pop();
  for(const base of origins)for(const j of shifts)for(const i of shifts){
    const x=base+i*scale,y=b.y+(-472+j)*scale;
    if(!quality(x,y,scale,true)||!quality(x+108.5*scale,y,scale,true))continue;
    for(const magnify of [1,.995,1.005,.99,1.01]){
      const s=scale*magnify,boxes=[];
      let sum=0;
      for(let k=0;k<15;k++){
        const a=x+(k%5)*108.5*s,c=y+Math.floor(k/5)*108.5*s;
        const q=quality(a,c,s,false);
        if(!q)break;
        boxes.push([a,c,100*s,100*s]);sum+=q;
      }
      if(boxes.length<2)continue;
      const score=sum/boxes.length-.003*(Math.abs(i)+Math.abs(j))-.4*Math.abs(1-magnify);
      const rank=score+.42*boxes.length;
      if(rank>best&&score>.63){
        best=rank;
        hit={kind:'exchange',score,boxes};
      }
    }
  }
  return hit;
}
function find(image,b){return dual(image,b)||exchange(image,b)}
const api={find,dual,exchange};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensOffer=api;
})(globalThis);
