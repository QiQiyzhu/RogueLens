'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const O=require('../docs/occupancy');
const G=require('../docs/projection');
const T=require('../docs/transit');
const S=require('../docs/schedule');
const A=require('../docs/atlas');

function fixture(board=A.ro4_n_1_3,h=720,dim=false){
  const height=h,width=Math.round(h*16/9);
  const geo=G.lens(board,width,height);
  const photo={width,height,data:new Uint8ClampedArray(width*height*4)};
  const spaces=[];
  for(const [y,row] of board.grid.entries())for(const [x,t] of [...row].entries()){
    if(T.surface(t))spaces.push({pos:[x,y],key:T.tileKey([x,y])});
  }
  function mark(label,{fraction=1,color=[110,190,227],dx=0,dy=0,thickness=7,breaks=0}={}){
    const pos=[+label.slice(1)-1,label.charCodeAt(0)-65];
    const [u,v]=geo.tile(pos),scale=h/1080;
    const rgb=color.map(x=>dim?Math.round(x*.45):x);
    const left=Math.round(u+(-62+dx)*scale),top=Math.round(v+(49+dy)*scale);
    const wide=Math.round(124*fraction*scale),tall=Math.max(1,Math.round(thickness*scale));
    for(let j=0;j<tall;j++)for(let i=0;i<wide;i++){
      if(breaks&&i%breaks===breaks-1)continue;
      const x=left+i,y=top+j;
      if(y>=0&&y<height&&x>=0&&x<width)photo.data.set([...rgb,255],4*(y*width+x));
    }
  }
  const read=()=>O.inspect(photo,geo,spaces,dim).map(r=>S.coord(r.pos));
  return {photo,geo,spaces,mark,read};
}
test('正视蓝条适配高台和地面，退出像素范围和不可部署的点均不选',()=>{
  for(const h of [432,540,720,900,1080,1440])for(const dim of [false,true]){
    const f=fixture(A.ro4_n_1_3,h,dim);
    f.mark('C8');f.mark('E9');f.mark('D6');
    assert.deepEqual(f.read(),['C8','E9'],h+' '+dim);
    const side=G.lens(A.ro4_n_1_3,f.photo.width,h,{side:true});
    assert.deepEqual(O.inspect(f.photo,side,f.spaces,dim),[]);
    assert.deepEqual(O.inspect({...f.photo,data:[]},f.geo,f.spaces,dim),[]);
  }
  const small=fixture(A.ro4_n_1_3,270);
  small.mark('C8');
  assert.deepEqual(small.read(),[]);
});
test('相邻干员、局部断色、部分蓝条，与粗色块、异色和错位区分',()=>{
  const f=fixture(A.ro4_n_2_2,1080);
  f.mark('E5',{fraction:.73,breaks:8});f.mark('E6',{breaks:15});
  f.mark('B2',{color:[255,120,55]});f.mark('B4',{dy:-24});
  f.mark('D8',{color:[80,214,100]});f.mark('C4',{fraction:.16});
  f.mark('B8',{thickness:24});
  assert.deepEqual(f.read(),['E5','E6']);
});
test('相邻帧才生效，UI 刷新不冒充第二帧，暂停定格保留原判断',()=>{
  const f=fixture(A.ro4_n_1_3);
  f.mark('E9');
  const scene={board:A.ro4_n_1_3,part:'field',clock:{},spaces:f.spaces};
  const frame={at:800,live:true,meter:{paused:false,total:19}};
  const key=T.tileKey([8,4]),manual=new Set();
  const report={image:{photo:f.photo},geo:f.geo};
  const session=O.session();
  const read=(p,add=0)=>session.update(p,scene,{...frame,at:frame.at+add});
  const next=()=>({...report,image:{photo:{...f.photo}}});
  const first=read(report);
  assert.equal(first.length,1);assert.equal(first[0].reliable,false);
  for(let i=0;i<10;i++)assert.equal(read(report,100+i),first);
  assert.deepEqual(session.occupied(),[]);
  const second=next();
  assert.equal(read(second,515)[0].reliable,true);
  assert.deepEqual(session.occupied(),[key]);
  session.toggle(manual,key);
  assert.deepEqual(session.exclude(manual),new Set());
  read(next(),1050);
  assert.deepEqual(session.occupied(),[]);
  session.toggle(manual,key);
  assert.deepEqual(session.exclude(manual),new Set([key]));
  session.undo(manual);
  assert.deepEqual(session.exclude(manual),new Set());
  read({image:{photo:fixture().photo},geo:f.geo},1530);
  assert.equal(read(next(),2010)[0].reliable,false);
  assert.equal(read(next(),2540)[0].reliable,true);
  read(next(),5900);
  assert.deepEqual(session.occupied(),[]);
  read(next(),6420);
  assert.deepEqual(session.occupied(),[key]);
  session.update(next(),scene,{...frame,stale:true});
  assert.deepEqual(session.occupied(),[]);
  read(next(),7000);assert.deepEqual(session.occupied(),[]);
  read(next(),7500);assert.deepEqual(session.occupied(),[key]);
  session.update(next(),{...scene,part:'final'},{...frame,at:8840});
  assert.deepEqual(session.occupied(),[]);
  const still=next();
  session.update(still,scene,{live:false,meter:frame.meter});
  assert.deepEqual(session.occupied(),[key]);
  session.update(null,scene,frame);
  assert.deepEqual(session.occupied(),[]);
});
test('疑似短条只提示。跨关卡、分支、读数回退及遮蔽不会沿用自动排除',()=>{
  const f=fixture(),obs={key:6,pos:[6,0],strength:.48};
  const s=O.session(()=>[obs]),scene={clock:{},board:{id:'a'},spaces:[]};
  const run=(live,at=0,c=scene,total=18)=>s.update({image:{photo:{}},geo:f.geo},c,{live,at,meter:{total}});
  assert.equal(run(false)[0].reliable,false);
  assert.equal(run(true,500)[0].reliable,false);
  assert.equal(run(true,1000)[0].reliable,true);
  assert.equal(run(true,900)[0].reliable,false);
  assert.equal(run(true,1600)[0].reliable,true);
  assert.equal(run(true,2100,scene,19)[0].reliable,false);
  assert.equal(run(true,2510,{...scene,board:{id:'b'}},19)[0].reliable,false);
  s.reset();
  assert.deepEqual(s.occupied(),[]);
});
