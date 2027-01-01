/* Masked portrait classifier and short-lived card matching for cooldowns. */
(function(root){
'use strict';

const valid=[];
for(let y=9;y<=28;y++)for(let x=2;x<=29;x++){
  if((x-15.5)**2+(y-17.1)**2<10.45**2||x<8&&y>23)continue;
  valid.push(y*32+x);
}
// Sample only peripheral areas that survive the overlay. The per-channel
// means remove the tint. The shared scale keeps relative edge contrast.
function signal(input,fade=1){
  const channels=[0,0,0],present=[];
  const values=new Float32Array(3072);
  const gain=127.5/Math.max(.45,fade);
  for(const i of valid){
    const j=i*3;
    const r=(1+input[j])*gain,g=(1+input[j+1])*gain,b=(1+input[j+2])*gain;
    if(r<46||r>117||g>50||b>50||r-g<41||r-b<41||r-g>78||r-b>81)continue;
    channels[0]+=r;channels[1]+=g;channels[2]+=b;
    values[j]=r;values[j+1]=g;values[j+2]=b;
    present.push(i);
  }
  const count=present.length;
  if(count<valid.length*.57)return null;
  let variance=0;
  for(const i of present)for(let k=0;k<3;k++){
    const t=i*3+k;
    values[t]-=channels[k]/count;
    variance+=values[t]**2;
  }
  const scale=Math.sqrt(variance/(3*count));
  if(scale<2||scale>20)return null;
  for(const i of present)for(let k=0;k<3;k++){
    const t=i*3+k;
    values[t]=Math.max(-1,Math.min(1,values[t]*(.35/scale)));
  }
  return {values};
}

const offsets=[[1,0,0],[.97,0,0],[1.03,0,0],[1,.017,0],[1,-.017,0],[1,0,.017],[1,0,-.017]];
function identify(V,image,card,fade,net,book){
  const scores=new Map();
  if(card.job&&net&&V&&card.job!=='装置或召唤物'){
    for(const [z,x,y] of offsets){
      const q=signal(V.sample(image,card.box,z,x,y).input,fade);
      if(!q)continue;
      const list=V.rank(net,net.infer(q.values),'operator',5);
      for(const {name,score} of list){
        const p=scores.get(name)||{name,score:0,votes:0};
        if(list[0].name===name&&score>.55)p.votes++;
        p.score+=score/offsets.length;
        scores.set(name,p);
      }
    }
  }
  const pick=[...scores.values()].sort((a,b)=>b.score-a.score)[0];
  const accepted=!!pick&&pick.score>=.86&&pick.votes>=6&&book?.units?.[pick.name]?.job===card.job;
  return {items:accepted?[pick]:[],accepted,veto:pick?.score>=.65?pick.name:'',
    reason:accepted?'冷却头像与职业相符':'冷却头像待核'};
}

// BRIEF-like tests, away from the job, fee, timer, ring and the bottom corner.
// Only the ordering and validity bits are kept between frames.
const points=[],pairs=new Uint16Array(2048);
for(let y=17;y<52;y++)for(let x=6;x<57;x++){
  const d=Math.hypot(x-31.5,y-35);
  if((d>=20.3||d<13.5)&&!(Math.abs(y-36)<7&&Math.abs(x-32)<15)&&!(x<16&&y>=48))points.push([x,y]);
}
let state=35257;
for(let i=0;i<pairs.length;i++){
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  const j=Math.floor(state/4294967296*points.length);
  if(i%2&&Math.hypot(points[pairs[i-1]][1]-points[j][1],points[pairs[i-1]][0]-points[j][0])>14){i--;continue;}
  pairs[i]=j;
}
function signature({width:w,height:h,data},card,fade=1,dx=0,dy=0){
  const [x,y,bw,bh]=card.box,cold=card.cooldown;
  if(!(fade>0&&fade<=1.5))return null;
  const gray=new Float32Array(points.length).fill(-1);
  for(let i=0;i<points.length;i++){
    const [u,v]=points[i],fx=x+(u+dx+.5)*bw/64-.5,fy=y+(v+dy+.5)*bh/64-.5;
    if(fx<0||fy<0||fx>=w-1||fy>=h-1)continue;
    const a=fx%1,b=fy%1,l=(w*Math.floor(fy)+Math.floor(fx))*4;
    const pixel=j=>((1-b)*((1-a)*data[j]+a*data[j+4])+b*((1-a)*data[j+w*4]+a*data[j+w*4+4]))/fade;
    const r=pixel(l),g=pixel(l+1),t=pixel(l+2);
    if(cold&&(r-g<40||r-g>78||g>50||t>53||r>118||r-t<40||r-t>84))continue;
    gray[i]=(r*.299+g*.587+t*.114);
  }
  // Three bit planes hold non-ties, signs and visibility. A low-contrast
  // tie is evidence, whereas a digit or an occluded endpoint is missing.
  const bits=new Uint32Array(96);
  let useful=0;
  for(let i=0;i<1024;i++){
    const a=gray[pairs[i*2]],b=gray[pairs[i*2+1]];
    if(a<0||b<0)continue;
    bits[64+(i>>5)]|=1<<(i&31);
    if(Math.abs(a-b)<(cold?2.2:card.dim?5:10))continue;
    useful++;
    bits[i>>5]|=1<<(i&31);
    if(a>b)bits[32+(i>>5)]|=1<<(i&31);
  }
  return useful<180?null:bits;
}
function countBits(n){
  n=n-((n>>>1)&0x55555555);
  n=(n&0x33333333)+((n>>>2)&0x33333333);
  return (((n+(n>>>4))&0x0f0f0f0f)*0x01010101)>>>24;
}
function similarity(a,b){
  if(!a||!b)return 0;
  let n=0,diff=0,an=0,bn=0;
  for(let i=0;i<32;i++){
    const mask=a[i]&b[i];
    n+=countBits(mask);an+=countBits(a[i]&b[64+i]);bn+=countBits(b[i]&a[64+i]);
    diff+=countBits(mask&(a[i+32]^b[i+32]));
  }
  // Cosine of {-1,0,1} comparisons on the jointly visible pairs.
  // Counting only the strongest agreements rewards low-contrast impostors.
  return n>=155 ? .5+.5*(n-2*diff)/Math.sqrt(an*bn) : 0;
}
function queries(image,card,fade){
  const out=[];
  for(const dx of [-1.2,-.6,0,.6,1.2])for(const dy of [-1.2,-.6,0,.6,1.2]){
    const q=signature(image,card,fade,dx,dy);
    if(q)out.push(q);
  }
  return out;
}

// A brief interruption can span a change of stage. Only retain reference
// signatures inside one continuous capture of a readable battle.
function session(){
  const refs=new Map();
  let last=null;
  function clear(){
    refs.clear();last=null;
  }
  function apply(image,panel,now){
    const meter=panel?.meter;
    if(!panel||panel.ambiguous||!Number.isSafeInteger(meter?.total)||meter.total<1||
       !Number.isSafeInteger(meter.defeated)||meter.defeated<0||meter.defeated>meter.total||
       !Number.isFinite(now)){
      clear();
      return false;
    }
    const {total,defeated}=meter;
    if(last&&(last.total!==total||last.defeated>defeated||last.width!==image.width||
       last.height!==image.height||now<=last.now||now-last.now>3000))clear();
    const continuous=!!last;
    last={now,total,defeated,width:image.width,height:image.height};
    for(const [name,ref] of refs)if(now-ref.at>300000)refs.delete(name);
    if(refs.size)for(const c of panel.cards){
      if(c.cooldown&&c.job&&c.job!=='装置或召唤物'&&Number.isInteger(c.fee)){
        const hint=compare(image,c,panel.fade,refs);
        if(hint)c.hit=hint;
      }
    }
    return continuous;
  }
  function learn(image,panel){
    if(!last||!panel?.cards)return;
    const names=panel.cards.map(c=>c.hit?.items?.[0]?.name);
    for(const [index,c] of panel.cards.entries()){
      const name=names[index];
      if(!name||!c.steady||!c.hit.accepted||c.cooldown||!c.job||!Number.isInteger(c.fee)||
         names.indexOf(name)!==names.lastIndexOf(name))continue;
      const bits=signature(image,c,panel.fade);
      if(!bits)continue;
      refs.delete(name);
      if(refs.size>=24)refs.delete(refs.keys().next().value);
      refs.set(name,{name,job:c.job,fee:c.fee,bits,at:last.now});
    }
  }
  return {apply,learn,clear};
}

function compare(image,card,fade,refs){
  const qs=queries(image,card,fade);
  if(!qs.length)return null;
  const scores=[...refs.values()].map(ref=>({
    ...ref,score:Math.max(...qs.map(q=>similarity(q,ref.bits)))
  })).sort((a,b)=>b.score-a.score);
  const top=scores[0];
  // Verify the global winner first. A compatible job or fee never
  // promotes an otherwise weaker match.
  if(!top||top.score<.835||top.score-(scores[1]?.score||0)<.05||
     top.job!==card.job||card.fee<top.fee)return null;
  const prior=card.hit?.veto||card.hit?.items?.[0]?.name;
  if(prior&&prior!==top.name){
    return {accepted:false,items:[],reason:'两种头像判断不一致'};
  }
  return {accepted:true,items:[{name:top.name,score:top.score}],reason:'匹配本场头像',remembered:true};
}

const api={identify,session};
if(typeof module==='object'&&module.exports)module.exports={...api,signature,compare};
else root.LensRedeploy=api;
})(globalThis);
