/* Offline crop classifier. No network, icon files or player images. */
(function (root) {
'use strict';

const Contour=typeof module==='object'&&module.exports?require('./relic-shape'):root.LensContour;
const SIZE=32;
const shapes=[[16,3,3,3],[32,3,3,16],[64,3,3,32],[96,3,3,64],[192,384]];
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
function load(bytes) {
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  if(v.getUint32(0)!==0x524c5631)throw new Error('不支持的视觉模型');
  const n=v.getUint32(4,true);
  const meta=JSON.parse(new TextDecoder().decode(bytes.subarray(8,8+n)));
  if(meta.version!==1||![32,48].includes(meta.side)||meta.names.length>2000||meta.layers.length!==6)throw new Error('视觉模型版本不匹配');
  const inputSide=meta.side,block=16;
  let at=8+n;
  const layers=meta.layers.map((layer,i)=>{
    const dims=i===4?[192,96*(inputSide/16)**2]:shapes[i]||[meta.names.length,192];
    if(JSON.stringify(layer.dims)!==JSON.stringify(dims))throw new Error('视觉模型维度不匹配');
    const out=dims[0],len=dims.slice(1).reduce((x,y)=>x*y,1);
    const w=new Float32Array(len*out),b=new Float32Array(out);
    for(let k=0;k<out;k++){
      b[k]=v.getFloat32(at+4*out+4*k,true);
      const scale=v.getFloat32(at+4*k,true);
      const stride=i===5?1:block;
      const base=(k-k%stride)*len+k%stride;
      for(let j=0;j<len;j++)w[base+j*stride]=v.getInt8(at+8*out+k*len+j)*scale;
    }
    at+=out*(8+len);
    return {w,b,len,out};
  });
  if(at!==bytes.length)throw new Error('视觉模型数据不完整');
  const buffers=layers.map(({out},i)=>new Float32Array(out*(i<4?(inputSide>>(i+1))**2:1)));
  // Conv and hidden layers have 16, 32, 64, 96 and 192 outputs. Group
  // adjacent channels so one nonzero activation feeds a whole block.
  const offsets=new Uint16Array(Math.max(576,layers[4].len));
  const values=new Float32Array(offsets.length);
  function activate(layer,count,y,dest){
    const {w,b,len,out}=layer;
    for(let m=0,base=0;m<out;m+=block,base+=len*block){
      let a0=b[m],a1=b[m+1],a2=b[m+2],a3=b[m+3];
      let a4=b[m+4],a5=b[m+5],a6=b[m+6],a7=b[m+7];
      let a8=b[m+8],a9=b[m+9],a10=b[m+10],a11=b[m+11];
      let a12=b[m+12],a13=b[m+13],a14=b[m+14],a15=b[m+15];
      // Local number accumulators preserve the scalar sum order. Storing
      // partial sums in a Float32Array would round once per multiply.
      for(let i=0;i<count;i++){
        const t=base+offsets[i],v=values[i];
        a0+=v*w[t];a1+=v*w[t+1];a2+=v*w[t+2];a3+=v*w[t+3];
        a4+=v*w[t+4];a5+=v*w[t+5];a6+=v*w[t+6];a7+=v*w[t+7];
        a8+=v*w[t+8];a9+=v*w[t+9];a10+=v*w[t+10];a11+=v*w[t+11];
        a12+=v*w[t+12];a13+=v*w[t+13];a14+=v*w[t+14];a15+=v*w[t+15];
      }
      y[dest++]=Math.max(0,a0);y[dest++]=Math.max(0,a1);y[dest++]=Math.max(0,a2);y[dest++]=Math.max(0,a3);
      y[dest++]=Math.max(0,a4);y[dest++]=Math.max(0,a5);y[dest++]=Math.max(0,a6);y[dest++]=Math.max(0,a7);
      y[dest++]=Math.max(0,a8);y[dest++]=Math.max(0,a9);y[dest++]=Math.max(0,a10);y[dest++]=Math.max(0,a11);
      y[dest++]=Math.max(0,a12);y[dest++]=Math.max(0,a13);y[dest++]=Math.max(0,a14);y[dest++]=Math.max(0,a15);
    }
  }
  function infer(input,cosine=false) {
    if(input.length!==inputSide*inputSide*3)throw new Error('模型需要相应尺寸的 RGB 裁剪');
    let x=input,side=inputSide,channels=3;
    for(let k=0;k<4;k++){
      const layer=layers[k],y=buffers[k];
      let dest=0;
      for(let r=0;r<side;r+=2)for(let c=0;c<side;c+=2){
        let offset=0,count=0;
        for(let i=r-1;i<=r+1;i++)for(let j=c-1;j<=c+1;j++){
          if(i<0||j<0||i>=side||j>=side){offset+=channels;continue;}
          let pos=(i*side+j)*channels;
          for(let f=0;f<channels;f++,offset++){
            const v=x[pos++];
            if(v!==0){offsets[count]=offset*block;values[count++]=v;}
          }
        }
        activate(layer,count,y,dest);dest+=layer.out;
      }
      x=y;channels=layer.out;side>>=1;
    }
    let count=0;
    for(let i=0;i<x.length;i++){
      if(x[i]!==0){offsets[count]=i*block;values[count++]=x[i];}
    }
    activate(layers[4],count,buffers[4],0);
    // The last layer can have any number of labels. Keep it row-major.
    const {w,b,len,out}=layers[5],features=buffers[4];
    x=buffers[5];
    for(let m=0,base=0;m<out;m++,base+=len){
      let z=b[m];
      for(let i=0;i<len;i++)z+=features[i]*w[base+i];
      x[m]=z;
    }
    if(cosine){
      const norm=Math.sqrt(buffers[4].reduce((s,z)=>s+z*z,0));
      if(!norm)return new Float32Array(x.length);
      return x.map(z=>z/norm);
    }
    return x.slice();
  }
  return {names:meta.names,infer,side:inputSide};
}

// Small input grids are explicit. Do not silently guess a grid from the whole screen.
function grid(rect,rows,cols,gap=0){
  if(![...rect,rows,cols,gap].every(Number.isFinite)||!Number.isInteger(rows)||!Number.isInteger(cols)||
    rows<1||cols<1||rows*cols>96||gap<0||gap>.35||rect[2]<=0||rect[3]<=0)throw new Error('检查行列数和选框尺寸，一次最多识别 96 格');
  const [x,y,w,h]=rect,dx=w/cols,dy=h/rows;
  return Array.from({length:rows*cols},(_,i)=>[x+dx*(i%cols+gap/2),y+dy*(Math.floor(i/cols)+gap/2),dx*(1-gap),dy*(1-gap)]);
}

function sample(image,rect,zoom=1,shiftX=0,shiftY=0,side=SIZE,bounded=false){
  if(![32,48].includes(side))throw new Error('未知采样尺寸');
  const {width,height,data}=image,[x,y,w,h]=rect;
  const out=new Float32Array(side*side*3);
  const scale=clamp(Math.floor(Math.max(w,h)/side),1,4);
  const k=1/(scale*scale*127.5);
  const xmin=bounded?clamp(Math.floor(x),0,width-1):0,xmax=bounded?clamp(Math.ceil(x+w)-1,xmin,width-1):width-1;
  const ymin=bounded?clamp(Math.floor(y),0,height-1):0,ymax=bounded?clamp(Math.ceil(y+h)-1,ymin,height-1):height-1;
  let sum=0,sq=0;
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    let rr=0,gg=0,bb=0;
    for(let sy=0;sy<scale;sy++)for(let sx=0;sx<scale;sx++){
      const u=x+w*(.5+shiftX+((i+(sx+.5)/scale)/side-.5)*zoom);
      const v=y+h*(.5+shiftY+((j+(sy+.5)/scale)/side-.5)*zoom);
      const o=(clamp(Math.floor(v),ymin,ymax)*width+clamp(Math.floor(u),xmin,xmax))*4;
      const a=data[o+3]/255,back=(1-a)*52;
      rr+=data[o]*a+back;gg+=data[o+1]*a+back;bb+=data[o+2]*a+back;
    }
    const p=(j*side+i)*3;
    out[p]=rr*k-1;out[p+1]=gg*k-1;out[p+2]=bb*k-1;
    const grey=.3*out[p]+.55*out[p+1]+.15*out[p+2];
    sum+=grey;sq+=grey*grey;
  }
  return {input:out,contrast:Math.sqrt(Math.max(0,sq/(side*side)-(sum/(side*side))**2))};
}

function rank(model,logits,kind,limit=3){
  const best=Math.max(...logits);
  let total=0;
  const order=[];
  for(let i=0;i<logits.length;i++){
    const value=Math.exp(logits[i]-best);total+=value;
    if(i===0||(kind&&model.names[i][0]!==kind))continue;
    let j=order.length;
    while(j>0&&order[j-1].value<value)j--;
    if(j<limit){order.splice(j,0,{i,value});if(order.length>limit)order.pop();}
  }
  return order.map(({i,value})=>({kind:model.names[i][0],name:model.names[i][1],score:value/total,index:i}));
}
function identify(model,img,rect,kind,exhaustive=false){
  if(Math.min(rect[2],rect[3])<14)return {items:[],accepted:false,reason:'区域过小'};
  const side=model.side||SIZE;
  const {input,contrast}=sample(img,rect,1,0,0,side);
  if(contrast<.032)return {items:[],accepted:false,reason:'空白或对比度过低'};
  const base=model.infer(input),items=rank(model,base,kind);
  const lead=items[0];
  if(!lead||lead.score<.002&&!exhaustive)return {items:[],accepted:false,reason:'未匹配'};
  if(lead.score>=(kind==='relic'?.978:.95)&&!exhaustive)return {items,accepted:true,reason:'单格高分'};
  const logits=[base];
  for(const z of [.84,1.12])logits.push(model.infer(sample(img,rect,z,0,0,side).input));
  const combined=base.slice();
  for(let i=0;i<combined.length;i++)combined[i]=(combined[i]+logits[1][i]+logits[2][i])/3;
  const ranked=rank(model,combined,kind),pick=ranked[0];
  if(!pick||pick.score<.01)return {items:[],accepted:false,reason:'未匹配'};
  const support=logits.filter(l=>l[pick.index]===Math.max(...l)).length;
  const threshold=kind==='relic'?.96:.89;
  const accepted=pick.score>=threshold&&support>=2;
  return {items:ranked,accepted,reason:accepted?'多尺度一致':'需要核对'};
}

function combineRelic(first,second,noisy){
  const [a,b,c]=[first,second,noisy].map(t=>t.items[0]);
  const backed=a?.name===b?.name&&a?.score>.30&&b?.score>.50;
  const pair=a?.name===b?.name&&Math.max(a?.score||0,b?.score||0)>.52&&(c?.score||0)<.80;
  const weights=pair?[.32,.43,.25]:backed?[.24,.39,.37]:[.13,.21,.66];
  const votes=new Map();
  [first,second,noisy].forEach(({items},i)=>{
    for(const it of items)votes.set(it.name,(votes.get(it.name)||0)+weights[i]*it.score);
  });
  const items=Array.from(votes,([name,score])=>({kind:'relic',name,score}))
    .sort((x,y)=>y.score-x.score).slice(0,3);
  if(!items.length)return {items,accepted:false,reason:'未匹配'};
  const pick=items[0];
  const [pa,pb,pc]=[a,b,c].map(x=>x?.name===pick.name?x.score:0);
  const normal=pa>.60&&pb>.86&&pc>.82&&pick.score>.88;
  // A compressed input may be clear to only two readers. Require the third
  // one to corroborate the label, with a stricter score on the noise model.
  const rescued=pc>.974&&Math.max(pa,pb)>.75&&Math.min(pa,pb)>.10&&pick.score>.76;
  const accepted=normal||rescued;
  return {items,accepted,weakExpert:rescued&&!normal&&pb<.75,
    reason:accepted?'三个模型一致':pa*pb*pc?'图像偏弱，待核对':'模型判断不同'};
}

function mergeScores(a,b,weight,kind){
  const scores=new Map();
  for(const [r,w] of [[a,1-weight],[b,weight]])for(const t of r.items)
    scores.set(t.name,(scores.get(t.name)||0)+t.score*w);
  return [...scores].map(([name,score])=>({kind,name,score}))
    .sort((p,q)=>q.score-p.score).slice(0,3);
}



// Tiny cells can flip identity with a one- or two-pixel alignment error.
// Require the two readers to stay on the same candidate under small shifts.
function stable(model,extra,img,rect,kind,name){
  if(Math.min(rect[2],rect[3])>=28)return true;
  for(const [dx,dy] of [[-.08,0],[.08,0],[0,-.08],[0,.08]])for(const net of [model,extra]){
    const logits=net.infer(sample(img,rect,1,dx,dy,net.side).input);
    const [type,top]=net.names[logits.indexOf(Math.max(...logits))];
    if(type!==kind||top!==name)return false;
  }
  return true;
}
function identifyPortrait(model,specialist,img,rect){
  const first=identify(model,img,rect,'operator');
  if(!specialist||first.reason==='空白或对比度过低'||first.reason==='区域过小')return first;
  const second=identify(specialist,img,rect,'operator');
  const items=mergeScores(first,second,.54,'operator');
  if(!items.length)return {items,accepted:false,reason:'未匹配'};
  const a=first.items[0],b=second.items[0];
  const agree=!!a&&!!b&&a.name===b.name;
  const accepted=agree&&((items[0].score>.875&&a.score>.59&&b.score>.67)||(a.score>.98&&b.score>.41));
  if(accepted&&!stable(model,specialist,img,rect,'operator',items[0].name))
    return {items,accepted:false,reason:'小图位置敏感，待核对'};
  return {items,accepted,reason:accepted?'两路头像一致':agree?'图像偏弱，待核对':'头像判断不同'};
}

function bookCheck(general,detail,large=false){
  // On large crops, keep more of the full-image evidence.
  const items=mergeScores(general,detail,large?.42:.54,'relic');
  const vote=detail.items[0];
  const accepted=general.accepted&&vote?.name===general.items[0]?.name&&vote?.score>.80;
  return {items,accepted:!!accepted,reason:accepted?'封面标记复核一致':'封面相似，请核对职业和图案'};
}
function readBooks(general,books,img,rect){
  const first=general.items[0];
  if(!books||!first||!books.names.some(([k,n])=>n===first.name))return general;
  return bookCheck(general,identify(books,img,rect,'relic'),Math.min(rect[2],rect[3])>=48);
}
function relicVote(model,expert,img,rect,noisy,books){
  const first=identify(model,img,rect,'relic');
  if(!expert||Math.min(rect[2],rect[3])<14||first.reason==='空白或对比度过低')return first;
  const second=identify(expert,img,rect,'relic');
  if(noisy){
    const vote=readBooks(combineRelic(first,second,identify(noisy,img,rect,'relic')),books,img,rect);
    if(vote.accepted&&!stable(expert,noisy,img,rect,'relic',vote.items[0].name))
      return {...vote,accepted:false,reason:'小图位置敏感，待核对'};
    return vote;
  }
  const votes=new Map();
  for(const [sample,weight] of [[first,.36],[second,.64]]){
    for(const it of sample.items){
      const score=(votes.get(it.name)?.score||0)+weight*it.score;
      votes.set(it.name,{kind:'relic',name:it.name,score});
    }
  }
  const items=[...votes.values()].sort((a,b)=>b.score-a.score).slice(0,3);
  if(!items.length)return {items,accepted:false,reason:'未匹配'};
  const agreed=first.items[0]?.name===second.items[0]?.name;
  const accepted=agreed&&items[0].score>=.9&&first.items[0].score>=.60&&second.items[0].score>=.86;
  return {items,accepted,reason:accepted?'两次核对一致':agreed?'图像偏弱，待核对':'两个模型判断不同'};
}
// Match 192-dimensional features to normalized collectible class centers.
// Different crop scales are sensitivity checks, not independent observations.
function evidence(anchor,img,rect){
  const mean=new Float32Array(anchor.names.length);
  const wins=[];
  for(const z of [1,.845,1.14]){
    const h=anchor.infer(sample(img,rect,z,0,0,anchor.side,true).input,true);
    wins.push(h.indexOf(Math.max(...h)));
    for(let j=1;j<h.length;j++)mean[j]+=h[j]/3;
  }
  const best=mean.indexOf(Math.max(...mean));
  let next=0;
  for(let j=1;j<mean.length;j++)if(j!==best&&mean[j]>next)next=mean[j];
  return {name:anchor.names[best][1],similarity:mean[best],margin:mean[best]-next,
    votes:wins.filter(k=>k===best).length};
}

function verifyRelic(general,check,books,pixels=Infinity){
  const a=general.items[0];
  if(!a||general.obscured)return general;
  const {name,similarity:s,margin:d,votes}=check;
  const agree=a.name===name;
  const special=n=>books?.names.some(pair=>pair[1]===n)||n.includes('-')||n.startsWith('论断：');
  if(general.accepted){
    const sufficient=s>=.60&&d>=.15;
    const strong=a.score>=.95&&s>=.50&&d>=.05;
    if(agree&&votes>=2&&(sufficient||strong))return general;
    return {...general,accepted:false,reason:'图形特征不足，请核对'};
  }
  // Related covers need the specialist vote. A change of winner on a small
  // shift or a mismatch with the original reader always needs human review.
  if(pixels<48&&agree&&!special(name)&&a.score>.60&&s>.65&&d>.20&&votes===3&&
     general.reason!=='小图位置敏感，待核对'){
    return {...general,accepted:true,reason:'三种裁剪与原候选一致'};
  }
  if(!agree&&votes>=2&&s>.575&&d>.12&&a.score<.50&&!special(name)&&!special(a.name)){
    const item=general.items.find(t=>t.name===name);
    if(item){
      const front={...item,score:Math.max(a.score,(s+item.score)/2)};
      return {...general,items:[front,...general.items.filter(t=>t.name!==name)],
        accepted:false,reason:'裁剪复核存在分歧，请手选'};
    }
  }
  if(agree&&a.score>=.055&&a.score<.15&&s>.55&&d>.10&&votes>=2)
    return {...general,items:[{...a,score:(s+a.score)/2},...general.items.slice(1)],
      accepted:false,reason:'分类偏弱，请核对图形'};
  return general;
}

// The profession mark lives in the upper right of the cover. Inspect
// only that area at three scales, independently of the lower pictogram.
function readCorner(net,img,rect){
  const crop=new Float32Array(32*32*3);
  const outputs=[];
  for(const zoom of [1,.89,1.13]){
    const src=sample(img,rect,zoom,0,0,32).input;
    for(let y=0,k=0;y<32;y++)for(let x=0;x<32;x++){
      const u=11+Math.floor((x+.5)*21/32),v=Math.floor((y+.5)*18/32);
      const at=(v*32+u)*3;
      crop[k++]=src[at];crop[k++]=src[at+1];crop[k++]=src[at+2];
    }
    outputs.push(net.infer(crop));
  }
  const mean=outputs[0].map((a,i)=>(a+outputs[1][i]+outputs[2][i])/3);
  const pick=rank(net,mean,'role',1)[0];
  if(!pick)return null;
  const votes=outputs.filter(q=>q[pick.index]===Math.max(...q)).length;
  return {role:pick.name,score:pick.score,votes};
}
function checkCorner(current,mark){
  if(!mark||current.obscured||!current.items.length)return current;
  const a=current.items[0];
  const [role,subtitle]=a.name.split('-');
  if(!subtitle)return current;
  const agree=role===mark.role;
  if(agree&&mark.votes>=2&&mark.score>=.55)return current;
  const alternative=current.items.find(it=>it.name===mark.role+'-'+subtitle);
  const needs=!agree&&mark.votes===3&&mark.score>=.97&&a.score<.80&&alternative?.score>.03;
  const items=needs?[{...alternative,score:Math.max(a.score,(alternative.score+mark.score)/2)},
    ...current.items.filter(it=>it!==alternative)]:current.items;
  return {...current,items,accepted:false,
    reason:!agree&&mark.votes>=2?'职业标志与封面不一致，请手选':'职业标志不清，请看右上角'};
}
function inspectCover(net,current,img,rect){
  const first=current.items[0]?.name;
  if(!net||!first?.includes('-')||!net.names.some(r=>r[1]&&first.startsWith(r[1]+'-')))return current;
  return checkCorner(current,readCorner(net,img,rect));
}
// If the item is cut by a large selection box, check a wider view without
// reading outside the selected rectangle. Out-of-bounds points clamp to its
// own edge so a neighboring item cannot corroborate this one.
function recheckLarge(anchor,img,rect,original,review,check,books){
  const first=original.items[0];
  if(review.accepted||Math.min(rect[2],rect[3])<48||!first||first.score<.80||
     check.name!==first.name||check.votes<2||check.similarity<.46||check.margin<.045||
     original.reason==='小图位置敏感，待核对'||original.obscured)return review;
  if(!original.accepted){
    const special=books?.names.some(pair=>pair[1]===first.name)||first.name.includes('-')||first.name.startsWith('论断：');
    if(special||check.votes!==3||check.similarity<.55||check.margin<.15||first.score<.85)return review;
  }
  const at=anchor.names.findIndex(q=>q[1]===first.name);
  if(at<=0)return review;
  let high=0;
  const needed=original.accepted?2:3;
  for(const [x,y] of [[0,0],[0,.105],[0,-.105],[-.105,0],[.105,0]]){
    const logits=anchor.infer(sample(img,rect,1.27,x,y,anchor.side,true).input,true);
    const hit=logits[at];
    logits[at]=0;
    if(hit>.57&&hit-Math.max(...logits)>.12)high++;
    if(high>=needed)return {...original,accepted:true,reason:'扩大取样后图形一致'};
  }
  return review;
}
function identifyDevice(net,img,rect){
  if(!net||Math.min(rect[2],rect[3])<14)return null;
  const start=sample(img,rect,1,0,0,net.side);
  if(start.contrast<.032)return null;
  const first=net.infer(start.input);
  if((rank(net,first,'relic',1)[0]?.score||0)<.045)return null;
  const values=[first,...[.855,1.12].map(z=>net.infer(sample(img,rect,z,0,0,net.side).input))];
  const joint=first.map((x,i)=>(x+values[1][i]+values[2][i])/3);
  const items=rank(net,joint,'relic');
  const pick=items[0];
  if(!pick||pick.score<.22)return null;
  const votes=values.filter(q=>q[pick.index]===Math.max(...q)).length;
  const side=Math.min(rect[2],rect[3]);
  const accepted=pick.score>(side<48?.98:.94)&&votes===3&&side>=28;
  return {items,accepted,reason:accepted?'支援道具图案一致':'核对支援道具上方图案'};
}

// Use the compact verifier to challenge uncertain votes and to rescue tiny
// crops. A missing, clipped or unstable crop must never become a selection.
function detailReview(current,anchor,detail,pixels,books,metrics,canPromote=false,widened=false){
  const a=current.items[0];
  if(!a||current.obscured||!anchor||pixels<14)return current;
  if(!detail?.name)return current.accepted?{...current,accepted:false,reason:'复核图形不明，请手选'}:current;
  const same=detail.name===a.name;
  const supported=detail.votes>=2&&((detail.similarity>=.625&&detail.margin>=.11)||
    (detail.margin>=.265&&detail.similarity>=.54));
  if(current.accepted){
    const weak=a.score<.85&&(detail.similarity<.675||detail.votes<3);
    const uncertain=a.score<.95&&(!same||detail.similarity<.50||detail.margin<.07||detail.votes<2);
    if(weak||uncertain||(a.score<.90||widened||current.weakExpert)&&(!same||!supported))
      return {...current,accepted:false,reason:'压缩图复核不足，请手选'};
    // A confident noise reader can hide a weak 48px vote. Compare a
    // close, aligned contour before accepting those two-reader rescues.
    if(current.weakExpert){
      const shape=metrics?.();
      if(!shape||shape.distance>44)
        return {...current,accepted:false,reason:'细节模型与轮廓支持不足，请手选'};
    }
    return current;
  }
  if(pixels>=48||current.reason==='小图位置敏感，待核对')return current;
  const special=n=>books?.names.some(pair=>pair[1]===n)||n.includes('-')||n.startsWith('论断：');
  const agree=detail.name===anchor.name;
  if(canPromote&&same&&agree&&!special(a.name)&&a.score>=.25&&detail.votes===3&&
     detail.similarity>=.715&&detail.margin>=.20&&anchor.votes===3&&
     anchor.similarity>=.52&&anchor.margin>=.12&&metrics){
    return Contour.review({...current,accepted:true,reason:'小图两组特征与轮廓一致'},metrics(),pixels,true);
  }
  if(a.score>=.50||detail.votes<2||detail.similarity<.46||detail.margin<.06)return current;
  const candidate=current.items.find(t=>t.name===detail.name);
  if(!candidate&&!agree&&(detail.similarity<.53||detail.margin<.125||a.score>=.23))return current;
  if(!same&&a.score>=.25&&(!agree||detail.margin<.10))return current;
  if(same&&a.score>=.15)return current;
  if(!same&&anchor.name===a.name&&anchor.margin>=.085&&anchor.votes>=2)return current;
  if(a.score<.15&&!agree&&detail.margin<.13)return current;
  if(a.score<.15&&pixels>=28&&(!agree||anchor.similarity<.50||detail.similarity<.56))return current;
  const front={kind:'relic',name:detail.name,score:Math.max(a.score,(detail.similarity+(candidate?.score||0))/2)};
  const items=[front,...current.items.filter(t=>t!==candidate)].slice(0,3);
  return {...current,items,accepted:false,reason:same?'图标过小，需核对名称':'小图候选不一致，请手选'};
}

function suppressUnrelated(current,anchor,detail){
  const a=current.items[0];
  if(!a||current.accepted||current.obscured||a.score>=.35||!anchor||!detail)return current;
  if(a.name===detail.name||a.name===anchor.name||a.name.includes('-')||a.name.startsWith('论断：'))return current;
  return {...current,items:[],reason:'图形与候选都不符，建议重新框选'};
}


// Only reorder manual candidates on the complete shelf slots. This model
// expects a dark circular frame and is not a generic screenshot classifier.
function shelfCandidate(result,evidence,metrics,pixels){
  if(!evidence?.name||result.accepted||result.obscured)return result;
  const first=result.items[0],{votes,similarity,margin,name}=evidence;
  if(first?.name===name&&first.score>=.15||name.startsWith('支援')||first?.name.startsWith('支援'))return result;
  if(votes!==3||similarity<.60||margin<.18||!metrics||metrics.distance>78)return result;
  if((!first||first.score<.15)&&(metrics.collision||metrics.similar||similarity<.65))return result;
  if(first?.score>=.70||first?.name.includes('-')||name.includes('-')||name.startsWith('论断：'))return result;
  const entry={kind:'relic',name,score:similarity};
  if(!Contour.review({accepted:true,items:[entry]},metrics,pixels).accepted)return result;
  return {...result,items:[entry,...result.items.filter(t=>t.name!==name)].slice(0,3),
    accepted:false,reason:'暗色底栏补认，请手选确认'};
}

function readShelf(result,cell,checks){
  const first=result.items[0];
  if(!checks?.tray||!checks.map||result.accepted||result.obscured||
     first?.score>=.70||first?.name.startsWith('支援')||result.reason==='空白或对比度过低')return result;
  const {image,rect}=cell;
  const vote=evidence(checks.tray,image,rect);
  if(!vote.name||vote.votes!==3||vote.similarity<.60||vote.margin<.18)return result;
  const shape=Contour.compare(checks.map,vote.name,image,rect);
  return shelfCandidate(result,vote,shape,Math.min(rect[2],rect[3]));
}

function identifyRelic(model,expert,img,rect,noisy,books,anchor,checks){
  const proof=(r,extra=false)=>{
    if(!checks?.map||!r.accepted||r.obscured)return r;
    return Contour.review(r,Contour.compare(checks.map,r.items[0].name,img,rect),
      Math.min(rect[2],rect[3]),extra);
  };
  const device=identifyDevice(checks?.support,img,rect);
  if(device?.accepted){
    const verified=proof(device);
    if(verified.accepted)return verified;
  }
  const general=relicVote(model,expert,img,rect,noisy,books);
  if(device&&(!general.items.length||device.items[0].score>general.items[0].score)){
    return {...device,accepted:false,reason:'需手选支援道具类型'};
  }
  if(!expert||!noisy||!anchor||!general.items.length||Math.min(rect[2],rect[3])<14)return general;
  const stats=evidence(anchor,img,rect);
  const checked=verifyRelic(general,stats,books,Math.min(rect[2],rect[3]));
  const current=recheckLarge(anchor,img,rect,general,checked,stats,books);
  const pixels=Math.min(rect[2],rect[3]);
  const verdict=proof(inspectCover(checks?.corner,current,img,rect),!general.accepted&&pixels<48);
  const a=verdict.items[0];
  const widened=pixels>=48&&verdict.accepted&&!general.accepted;
  if(!checks?.detail||!a||verdict.obscured||verdict.accepted&&a.score>=.95&&!widened&&!verdict.weakExpert||
     !verdict.accepted&&pixels>=48&&a.score>=.35)return verdict;
  const detail=evidence(checks.detail,img,rect);
  const measure=checks?.map?()=>Contour.compare(checks.map,a.name,img,rect):null;
  // Never reverse a previous color, position, collision or cover veto.
  const canPromote=!current.accepted&&a.name===general.items[0]?.name&&
    general.reason!=='小图位置敏感，待核对'&&current.reason===verdict.reason;
  const revised=detailReview(verdict,stats,detail,pixels,books,measure,canPromote,widened);
  return suppressUnrelated(revised,stats,detail);
}
const api={load,sample,readShelf,shelfCandidate,grid,rank,identify,combineRelic,bookCheck,identifyRelic,verifyRelic,detailReview,suppressUnrelated,evidence,identifyDevice,checkCorner,recheckLarge,readCorner,identifyPortrait};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensVision=api;
})(globalThis);
