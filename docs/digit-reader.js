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
const api={level,load};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensDigits=api;
})(globalThis);
