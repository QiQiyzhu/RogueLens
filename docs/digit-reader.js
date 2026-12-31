/* Two digit level estimates from the local card. Never infer a phase from level. */
(function(root){
'use strict';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function load(blob){
  const bytes=Uint8Array.from(atob(blob),c=>c.charCodeAt(0));
  const view=new DataView(bytes.buffer);
  let p=0;
  const f=()=>{p+=4;return view.getFloat32(p-4,true);};
  const layers=[[192,96],[96,48],[48,10]].map(([n,m])=>{
    const scale=f(),b=Float32Array.from({length:m},f);
    const weight=Float32Array.from({length:n*m},()=>view.getInt8(p++)*scale);
    return {n,m,b,weight};
  });
  if(p!==bytes.length)throw new Error('数字模型损坏');
  return function(sample){
    let input=sample;
    for(const {n,m,b,weight} of layers){
      const out=new Float32Array(m);
      for(let i=0;i<m;i++){
        let v=b[i];
        for(let j=0;j<n;j++)v+=weight[n*i+j]*input[j];
        out[i]=m===10?v:Math.max(0,v);
      }
      input=out;
    }
    return input;
  };
}

let predict;
function level(image,hit,selected){
  if(!root.RLDigitWeights)return null;
  if(!predict)predict=load(root.RLDigitWeights);
  const {width,data}=image,{x,y,s}=hit;
  function at(u,v){
    const k=(v*width+u)*4;
    const r=data[k],g=data[k+1],b=data[k+2];
    if(r-b>52&&g-b>31)return 0;
    const z=selected?(r-16)/116:(Math.min(r,g,b)-36)/187;
    return clamp(z,0,1);
  }
  function value(a,b){
    const u=x+a*s-.5,v=y+b*s-.5,u0=Math.floor(u),v0=Math.floor(v);
    const p=u-u0,q=v-v0;
    return (1-q)*((1-p)*at(u0,v0)+p*at(u0+1,v0))+q*((1-p)*at(u0,v0+1)+p*at(u0+1,v0+1));
  }
  let sides=0,middle=0;
  for(let v=-5;v<=5;v++)for(let u=5;u<=7;u++){
    sides+=value(u,v)+value(-u,v);middle+=value((u-6)*1.1,v);
  }
  const two=sides>7;
  if(sides+middle<6)return {level:0,certain:false};
  const readings=[];
  for(const center of two?[-4.34,4.34]:[0]){
    const logits=new Float32Array(10),sample=new Float32Array(192);
    let count=0,consensus=0;
    const votes=[];
    for(const [dx,dy] of [[0,0],[.42,0],[-.42,0],[0,.45],[0,-.45]]){
      for(let j=0,k=0;j<16;j++)for(let i=0;i<12;i++,k++){
        sample[k]=value(center+(i-5.5)*.92+dx,(j-7.5)*1.01+dy-.18);
      }
      const y=predict(sample);
      for(let i=0;i<10;i++)logits[i]+=y[i];
      votes.push(y.indexOf(Math.max(...y)));count++;
    }
    const best=Math.max(...logits),digit=logits.indexOf(best);
    consensus=votes.filter(t=>t===digit).length;
    const confidence=1/logits.reduce((z,v)=>z+Math.exp((v-best)/count),0);
    readings.push({digit,confidence,consensus});
  }
  const n=readings.reduce((z,d)=>10*z+d.digit,0);
  const score=Math.min(...readings.map(d=>d.confidence));
  if(n>90||!readings[0].digit||score<.46)return {level:0,certain:false};
  return {level:n,certain:score>=.88&&readings.every(d=>d.consensus===5),digitScore:score};
}

function anchor(image,hit,selected,slot){
  if(!slot||hit.s<.67)return null;

  const {width,height,data}=image;
  const nominal=hit.s;
  // Anchor on the underline of the chosen skill itself. Extrapolating a
  // radius at the Lv ring drifts several pixels by the second/third icon.
  const column=Math.floor(hit.x+(149+57*(slot-1))*nominal);
  const top=Math.floor(hit.y-18*nominal),bottom=Math.ceil(hit.y-5*nominal);
  if(top<0||column<0||column>=width||bottom>=height)return null;
  const lightPixel=(u,v)=>{
    const k=(v*width+u)*4;
    return selected?Math.min(data[k]*2.04,data[k+1]*1.46,data[k+2]*1.30):
      Math.min(data[k],data[k+1],data[k+2]);
  };
  let edge=null;
  for(let v=top;v<bottom;v++){
    if(lightPixel(column,v)<203)continue;
    let lo=column,hi=column+1;
    while(lo>0&&column-lo<40*nominal&&lightPixel(lo-1,v)>=203)lo--;
    while(hi<width&&hi-column<40*nominal&&lightPixel(hi,v)>=203)hi++;
    const length=hi-lo;
    if(length<48*nominal||length>58*nominal)continue;
    if(!edge||length>edge.length)edge={lo,length,v};
  }
  if(!edge)return null;
  const s=.8*edge.length/53.3+.2*nominal;
  const x=edge.lo+2.85*s,y=edge.v-49.6*s;
  if(x-10*s<0||x+10*s>=width||y-10*s<0||y+10*s>=height)return null;
  const spacing=(edge.lo-hit.x)/(123.15+57.2*(slot-1));
  if(!Number.isFinite(spacing)||Math.abs(spacing/nominal-1)>.08)return null;
  return {x,y,s,spacing,lightPixel};
}

function rank(image,hit,selected,slot,mark=anchor(image,hit,selected,slot)){
  if(!root.RLDigitWeights||!mark)return null;
  if(!predict)predict=load(root.RLDigitWeights);
  const {x,y,s,lightPixel}=mark;
  const bg=[];
  for(let j=-6;j<=6;j++)for(let i=-5;i<=5;i++)
    bg.push(lightPixel(Math.floor(x+i*s),Math.floor(y+j*s)));
  bg.sort((a,b)=>a-b);
  const floor=bg[32];
  if(floor>89||bg[133]-floor<85)return null;
  function at(px,py){return clamp((lightPixel(px,py)-floor-9)/(222-floor),0,1);}
  function sample(a,b){
    const u=x+a*s-.5,v=y+b*s-.5;
    const i=Math.floor(u),j=Math.floor(v),p=u-i,q=v-j;
    return (1-q)*((1-p)*at(i,j)+p*at(i+1,j))+q*((1-p)*at(i,j+1)+p*at(i+1,j+1));
  }
  function light(u,v){
    let z=0;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)z+=sample(u+a,v+b);
    return z/9;
  }
  const dots=[light(0,-3.5),light(-3.65,3.1),light(3.65,3.1)];
  let ink=0;
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++)ink+=sample(i,j);
  // A triangular three-pip badge means mastery 3. Do not treat a partial
  // mastery badge as a number or infer a missing rank from the operator.
  if(ink>57&&ink<99&&Math.min(...dots)>.72&&light(0,.1)<.65)return {rank:10};
  if(ink>47||ink<12||dots.filter(z=>z>.58).length>1)return null;
  const logits=new Float32Array(10),input=new Float32Array(192),picks=[];
  for(const [dx,dy] of [[0,0],[.38,0],[-.38,0],[0,.43],[0,-.43]]){
    for(let j=0,k=0;j<16;j++)for(let i=0;i<12;i++,k++){
      input[k]=sample((i-5.5)*.83+dx,(j-7.5)*.83+dy);
    }
    const z=predict(input);
    picks.push(z.indexOf(Math.max(...z)));
    for(let k=0;k<10;k++)logits[k]+=z[k];
  }
  const best=Math.max(...logits),digit=logits.indexOf(best);
  const conf=1/logits.reduce((z,v)=>z+Math.exp((v-best)/5),0);
  const count=picks.filter(x=>x===digit).length;
  return digit>=1&&digit<=7&&conf>=.875&&count>=4?{rank:digit}:null;
}
const api={level,load,rank,anchor};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensDigits=api;
})(globalThis);
