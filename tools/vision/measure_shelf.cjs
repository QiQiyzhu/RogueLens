'use strict';

const fs=require('node:fs'),path=require('node:path'),dir=process.argv[2];
global.window=global;
const V=require(path.join(dir,'vision.js')),B=require(path.join(dir,'belt.js'));
const C=require(path.join(dir,'relic-shape.js'));
require(path.join(dir,'models.js'));
const previous=process.argv[3]==='previous';
if(!previous&&(!global.RLTray||!global.RLDetail||!global.RLClipped))
  throw Error('Incomplete shelf models. For v0.40 specify --previous and --docs.');
const unpack=s=>Buffer.from(s,'base64'),net=s=>V.load(unpack(s));
const main=net(RLWeights),expert=net(RLRelics),noisy=net(RLNoisy),books=net(RLBooks);
const anchor=net(RLAnchor),support=net(RLSupport),corner=net(RLCorner),detail=global.RLDetail?net(RLDetail):null;
const clipped=global.RLClipped?net(RLClipped):null;
const tray=global.RLTray?net(RLTray):null;
const labels=expert.names.slice(1).map(row=>row[1]);
const index=B.decode(unpack(RLPartial),labels);
const map=C.decode(unpack(RLContour),labels.concat(support.names.slice(1).map(row=>row[1])));

function screen(width,height,data){
  const image={width,height,data};
  const bar=B.find(image);
  const items=[];
  if(bar)for(let i=0;i<4;i++){
    const cell=B.readPixels(image,bar,i);
    const raw=i===3?(previous?B.review(B.partial(index,cell.image)):B.identify(index,cell,V,clipped,anchor))
      :V.identifyRelic(main,expert,cell.image,cell.rect,noisy,books,anchor,{support,map,corner,detail});
    const q=previous?raw:B.guard(bar,V.readShelf(raw,cell,{tray,map}));
    const first=q.items[0];
    items.push([first?.score>=.15?first.name:'',q.accepted,q.reason]);
  }
  return items;
}


function read(size){
  const bytes=Buffer.allocUnsafe(size);
  let pos=0;
  while(pos<size){
    const n=fs.readSync(0,bytes,pos,size-pos);
    if(!n){if(!pos)return null;throw Error('Incomplete frame');}
    pos+=n;
  }
  return bytes;
}
for(;;){
  const header=read(8);if(!header)break;
  const width=header.readUInt32LE(),height=header.readUInt32LE(4);
  if(!width||!height||width*height>36000000)throw Error('Invalid frame dimensions');
  const data=read(width*height*4);
  if(!data)throw Error('Missing frame data');
  const items=screen(width,height,data);
  fs.writeSync(1,JSON.stringify(items)+'\n');
}
