/* Offline crop classifier. No network, icon files or player images. */
(function (root) {
'use strict';

const SIZE=32;
const shapes=[[16,3,3,3],[32,3,3,16],[64,3,3,32],[96,3,3,64],[192,384]];
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
function load(bytes) {
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  if(v.getUint32(0)!==0x524c5631)throw new Error('不支持的视觉模型');
  const n=v.getUint32(4,true);
  const meta=JSON.parse(new TextDecoder().decode(bytes.subarray(8,8+n)));
  if(meta.version!==1||![32,48].includes(meta.side)||meta.names.length>2000||meta.layers.length!==6)throw new Error('视觉模型版本不匹配');
  const inputSide=meta.side;
  let at=8+n;
  const layers=meta.layers.map((layer,i)=>{
    const dims=i===4?[192,96*(inputSide/16)**2]:shapes[i]||[meta.names.length,192];
    if(JSON.stringify(layer.dims)!==JSON.stringify(dims))throw new Error('视觉模型维度不匹配');
    const out=dims[0],len=dims.slice(1).reduce((x,y)=>x*y,1);
    const w=new Float32Array(len*out),b=new Float32Array(out);
    for(let k=0;k<out;k++){
      b[k]=v.getFloat32(at+4*out+4*k,true);
      const scale=v.getFloat32(at+4*k,true);
      for(let j=0;j<len;j++)w[k*len+j]=v.getInt8(at+8*out+k*len+j)*scale;
    }
    at+=out*(8+len);
    return {w,b,len,out};
  });
  if(at!==bytes.length)throw new Error('视觉模型数据不完整');
  const buffers=layers.map(({out},i)=>new Float32Array(out*(i<4?(inputSide>>(i+1))**2:1)));
  const patch=new Float32Array(3*3*64);
  function infer(input) {
    if(input.length!==inputSide*inputSide*3)throw new Error('模型需要相应尺寸的 RGB 裁剪');
    let x=input,side=inputSide,channels=3;
    for(let k=0;k<4;k++){
      const {w,b,len,out}=layers[k],y=buffers[k];
      let dest=0;
      for(let r=0;r<side;r+=2)for(let c=0;c<side;c+=2){
        let l=0;
        for(let i=r-1;i<=r+1;i++)for(let j=c-1;j<=c+1;j++){
          if(i<0||j<0||i>=side||j>=side){patch.fill(0,l,l+channels);l+=channels;continue;}
          let s=(i*side+j)*channels;
          for(let f=0;f<channels;f++)patch[l++]=x[s++];
        }
        for(let m=0,base=0;m<out;m++,base+=len){
          let z=b[m];
          for(let a=0;a<len;a++)z+=w[base+a]*patch[a];
          y[dest++]=Math.max(z,0);
        }
      }
      x=y;channels=out;side>>=1;
    }
    for(let k=4;k<6;k++){
      const {w,b,len,out}=layers[k],y=buffers[k];
      for(let m=0,base=0;m<out;m++,base+=len){
        let z=b[m];
        for(let j=0;j<len;j++)z+=x[j]*w[base+j];
        y[m]=k===4?Math.max(z,0):z;
      }
      x=y;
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

function sample(image,rect,zoom=1,shiftX=0,shiftY=0,side=SIZE){
  if(![32,48].includes(side))throw new Error('未知采样尺寸');
  const {width,height,data}=image,[x,y,w,h]=rect;
  const out=new Float32Array(side*side*3);
  const scale=clamp(Math.floor(Math.max(w,h)/side),1,4);
  const k=1/(scale*scale*127.5);
  let sum=0,sq=0;
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    let rr=0,gg=0,bb=0;
    for(let sy=0;sy<scale;sy++)for(let sx=0;sx<scale;sx++){
      const u=x+w*(.5+shiftX+((i+(sx+.5)/scale)/side-.5)*zoom);
      const v=y+h*(.5+shiftY+((j+(sy+.5)/scale)/side-.5)*zoom);
      const o=(clamp(Math.floor(v),0,height-1)*width+clamp(Math.floor(u),0,width-1))*4;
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
  return {items,accepted,reason:accepted?'三个模型一致':pa*pb*pc?'图像偏弱，待核对':'模型判断不同'};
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
function identifyRelic(model,expert,img,rect,noisy,books){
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
const api={load,sample,grid,rank,identify,combineRelic,bookCheck,identifyRelic,identifyPortrait};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensVision=api;
})(globalThis);
