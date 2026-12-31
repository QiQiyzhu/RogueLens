/* Locate Arknights horizontal squad cards via the gold level arc.
 * Input is local RGBA. Returned rectangles always use original pixel units.
 * All readings are candidates; the player confirms them before they take effect.
 */
(function(root){
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const yellow=(r,g,b)=>r>107&&g>90&&b<125&&r-b>68&&g-b>49&&r>=g-8&&r-g<84;

function goldMap(image,rect){
  const {width,data}=image,[x,y,w,h]=rect;
  const scale=h/720,W=Math.round(w/scale),mask=new Uint8Array(W*720);
  for(let j=0;j<720;j++){
    const start=Math.floor(y+(j+.5)*scale)*width;
    for(let i=0;i<W;i++){
      const o=(start+Math.floor(x+(i+.5)*scale))*4;
      mask[j*W+i]=yellow(data[o],data[o+1],data[o+2])?1:0;
    }
  }
  return {mask,scale,W};
}

function validRect(image,box){
  return box.length===4&&box.every(Number.isFinite)&&box[0]>=0&&box[1]>=0&&
    box[2]>=14&&box[3]>=14&&box[0]+box[2]<=image.width+.01&&box[1]+box[3]<=image.height+.01;
}

function findCards(image,rect=[0,0,image.width,image.height]){
  if(!validRect(image,rect)||rect[2]/rect[3]>3.4||rect[2]/rect[3]<.5||rect[3]<270)return [];
  const {mask,scale,W}=goldMap(image,rect);
  const hits=[];
  // Several scales tolerate letterboxing, thin window borders and shorter tablets.
  for(const factor of [1,.94,.87,.81,1.06]){
    const circle=rad=>Array.from({length:32},(_,k)=>{
      const theta=k*Math.PI/16;
      return Math.round(rad*factor*Math.cos(theta))+W*Math.round(rad*factor*Math.sin(theta));
    });
    const outer=circle(14.2),ring=circle(11.3),inside=circle(8.4);
    for(let r=65;r<708;r++)for(let c=18;c<W-114;c++){
      const i=r*W+c;
      if(!mask[i+ring[0]]&&!mask[i+ring[2]]&&!mask[i+ring[5]])continue;
      if(mask[i]||mask[i+inside[0]]&&mask[i+outer[0]])continue;
      let score=0;
      for(let j=0;j<32;j++){
        // The small Lv label interrupts the left of the arc.
        if(j>=14&&j<=18)continue;
        score+=mask[i+ring[j]]-.75*mask[i+inside[j]]-.75*mask[i+outer[j]];
      }
      if(score<13)continue;
      const x=rect[0]+(c+.5)*scale,y=rect[1]+(r+.5)*scale,s=scale*factor;
      const box=[x+28*s,y-92*s,108*s,108*s];
      if(validRect(image,box))hits.push({box,x,y,s,score:score-.7*Math.abs(1-factor)});
      if(hits.length>14000)return [];
    }
  }
  hits.sort((a,b)=>b.score-a.score);
  const out=[];
  for(const hit of hits){
    if(out.some(a=>Math.abs(hit.x-a.x)<60*hit.s&&Math.abs(hit.y-a.y)<50*hit.s))continue;
    refineRing(image,hit,scale);
    if(!validRect(image,hit.box))continue;
    const meta=readCard(image,hit);
    if(!meta)continue;
    out.push({...hit,...meta});
    if(out.length>=24)break;
  }
  out.sort((a,b)=>Math.abs(a.x-b.x)<50*scale?a.y-b.y:a.x-b.x);
  return out;
}

function refineRing(image,hit,nominal){
  const {data,width,height}=image;
  let best=-1,which;
  const scale=Math.abs(hit.s/nominal-1)<.071?nominal:hit.s;
  const marks=Array.from({length:40},(_,i)=>[Math.cos(i*Math.PI/20),Math.sin(i*Math.PI/20)]);
  for(const k of [1,.985,1.015,.97,1.03])for(const dx of [0,-.45,.45,-.9,.9])for(const dy of [0,-.45,.45,-.9,.9]){
    const x=hit.x+dx*scale,y=hit.y+dy*scale,s=scale*k;
    let fit=0;
    for(let j=0;j<40;j++){
      if(j>16&&j<24)continue;
      const [u,v]=marks[j];
      for(const rad of [11.3,9.3,13.4]){
        const at=4*(Math.floor(y+v*rad*s)*width+Math.floor(x+u*rad*s));
        const color=clamp((Math.min(data[at],data[at+1])-data[at+2]-12)/150,0,1);
        fit+=(rad===11.3?1:-.72)*color;
      }
    }
    fit-=Math.abs(k-1)*30+(Math.abs(dx)+Math.abs(dy))*.14;
    if(fit>best){best=fit;which={x,y,s,box:[x+28*s,y-92*s,108*s,108*s]};}
  }
  if(which)Object.assign(hit,which);
}

function readCard(image,{x,y,s}){
  const {data,width,height}=image;
  function rgb(a,b){
    const k=4*(clamp(Math.floor(y+b*s),0,height-1)*width+clamp(Math.floor(x+a*s),0,width-1));
    return [data[k],data[k+1],data[k+2]];
  }
  function light(a,b){
    const [r,g,b1]=rgb(a,b);
    return clamp((Math.min(r,g,b1)-71)/115,0,1);
  }
  let darkness=0,lit=0;
  for(let a=-9;a<=9;a++)for(let b=-7;b<=7;b++){
    const z=light(a,b);
    if(z>.35)lit++;
    if(z<.18&&rgb(a,b).reduce((x,y)=>x+y,0)<282)darkness++;
  }
  if(lit<12||darkness<100||lit>172)return null;
  let selected=0;
  for(let a=130;a<170;a+=5)for(let b=-10;b<10;b+=4){
    const [u,v,w]=rgb(a,b);
    if(v>u+24&&w>u+41&&w>v+7)selected++;
  }
  let digits=root.LensDigits?.level(image,{x,y,s},selected>=18)??{level:0,certain:false};

  // A selected skill has a wide bright underline, several pixels thick.
  // Account for the blue overlay, and reject a competing thin white border.
  const skills=[];
  for(let j=0;j<3;j++){
    if(x+(173+57*j)*s>width)break;
    const lines=new Map();
    for(let v=-17;v<=-6;v+=.5){
      const py=Math.floor(y+v*s);
      if(lines.has(py))continue;
      const row=[];
      for(let u=128;u<=171;u+=2){
        const [r,g,b]=rgb(u+57*j,v);
        const z=selected>=18?Math.min(r*2.04,g*1.46,b*1.30):Math.min(r,g,b);
        row.push(z);
      }
      row.sort((a,b)=>a-b);
      lines.set(py,row[3]);
    }
    let best=0;
    for(const [py,line] of lines){
      const neighbor=Math.max(lines.get(py-1)||0,lines.get(py+1)||0);
      best=Math.max(best,.62*line+.38*neighbor);
    }
    skills.push({slot:j+1,score:best});
  }
  skills.sort((a,b)=>b.score-a.score);
  const chosen=skills[0]?.score>212&&skills[0].score-(skills[1]?.score||0)>19?skills[0].slot:0;
  // Long-baseline measurement from the Lv ring to the selected skill.
  // This avoids magnifying a half-pixel radius error on windowed captures.
  const mark=root.LensDigits?.anchor?.(image,{x,y,s},selected>=18,chosen);
  if(mark){
    s=mark.spacing;
    if(!digits.certain){
      const adjusted=root.LensDigits.level(image,{x,y,s},selected>=18);
      if(adjusted?.certain&&(!digits.level||digits.level===adjusted.level))digits=adjusted;
    }
  }
  // Recruitment lists can dim portraits when hope is insufficient.
  // A price panel must accompany the dim class icon to trigger compensation.

  let badge=0,wide=0,red=0,plate=0;
  for(let u=-37;u<-11;u++)for(let v=-88;v<-62;v++){
    const [r,g,b]=rgb(u,v);
    badge=Math.max(badge,Math.min(r,g,b));
    if((r+g+b)/3<100)plate++;
  }
  // The job icon sits on a dark diamond. A round yellow motif on a portrait
  // or skill without that backing is not a horizontal squad card.
  if(plate<225)return null;
  for(let v=-31;v<-17;v++){
    let amber=0;
    for(let u=153;u<213;u++){
      const [r,g,b]=rgb(u,v);
      if(r>92&&g>56&&r>g+14&&g>b+39&&b<83)amber++;
      if(u>190&&r>114&&r>g+66&&r>b+45)red++;
    }
    if(amber>=25)wide++;
  }
  // A yellow skill is not a price tag. Require a wide, persistent price band.
  const recruit=wide>=8&&!chosen,dim=recruit&&badge<178&&red>=3;
  // Count parallel strokes in the left arm of the elite mark, clear of the face.
  let on=0,twice=0;
  for(let a=10;a<=18;a++){
    let start=0,z=0;
    for(let b=-58;b<=-30;b++){
      const bright=light(a,b)>.38;
      if(bright&&!start)z++;
      start=bright;
    }
    if(z>=1)on++;
    if(z>=2)twice++;
  }
  // Elite 0 has a hollow outline, elite 1 has a filled X, elite 2 has
  // parallel strokes including a second bar above the center.
  const strength=(x0,y0)=>{
    let v=0;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)v+=Math.min(...rgb(x0+a,y0+b));
    return v/9;
  };
  const white=selected>=18?170:dim?130:245;
  const top=Math.max(...[-44,-43,-42,-41].map(b=>strength(23,b)));
  const center=Math.max(...[-40,-39,-38,-37,-36].map(b=>strength(23,b)));
  const phase=(twice>=4||dim)&&top>.71*white?2:(on>=4||dim)&&center>.7*white?1:0;
  const skill=recruit?0:chosen;
  const grade=skill?root.LensDigits?.rank?.(image,{x,y,s},selected>=18,skill,mark):null;
  const rank=grade&&grade.rank<=[4,7,10][phase]?grade.rank:0;
  return {...digits,phase,selected:selected>=18,dim,recruit,skill,rank};
}

function faceInput(image,hit){
  if(!hit.selected&&!hit.dim)return {image,rect:hit.box};
  const [x,y,w,h]=hit.box;
  const width=Math.round(w),height=Math.round(h),data=new Uint8ClampedArray(width*height*4);
  for(let j=0,k=0;j<height;j++)for(let i=0;i<width;i++,k+=4){
    const p=(clamp(Math.floor(y+j),0,image.height-1)*image.width+clamp(Math.floor(x+i),0,image.width-1))*4;
    if(hit.dim){
      for(let c=0;c<3;c++)data[k+c]=image.data[p+c]*2;
      data[k+3]=255;
      continue;
    }
    // Approximate inverse of the blue selection tint. An opaque selection
    // number cannot be recovered; the model is trained with occlusions.
    data[k]=(image.data[p]-3)*2.04;
    data[k+1]=(image.data[p+1]-48)*1.94;
    data[k+2]=(image.data[p+2]-66)*1.9;
    data[k+3]=255;
  }
  return {image:{width,height,data},rect:[0,0,width,height]};
}

const api={findCards,readCard,faceInput,validRect};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensCards=api;
})(globalThis);
