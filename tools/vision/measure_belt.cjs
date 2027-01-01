'use strict'
const fs=require('node:fs')
const [runtime,file,signature,log,clippedFile,anchorFile,full]=process.argv.slice(2)
const V=require('../../docs/vision')
const clipped=V.load(fs.readFileSync(clippedFile)),anchor=V.load(fs.readFileSync(anchorFile))
const B=require(runtime), weights=fs.readFileSync(file)
const labels=JSON.parse(weights.toString('utf8',8,8+weights.readUInt32LE(4))).names.slice(1)
const idx=B.decode(fs.readFileSync(signature),labels.map(x=>x[1]))
function verifier(){
  const dir=require('node:path').dirname(file)
  const bytes=f=>fs.readFileSync(require('node:path').join(dir,f))
  const net=f=>V.load(bytes(f+'.rlv'))
  const expert=V.load(weights),main=net('v3'),noisy=net('noise32'),books=net('book48')
  const support=net('support32'),corner=net('corner32'),detail=net('detail32'),tray=net('tray32')
  const names=labels.concat(support.names.slice(1)).map(x=>x[1])
  const map=require('../../docs/relic-shape').decode(bytes('contour.bin'),names)
  const checks={support,corner,detail,tray,map}
  return cell=>{
    const old=V.identifyRelic(main,expert,cell.image,cell.rect,noisy,books,anchor,checks)
    const review=V.readShelf(old,cell,checks)
    if(old.accepted!==review.accepted)throw Error('Tray changed an automatic decision')
    return {old,review}
  }
}
const tray=full==='full'?verifier():null
const out=fs.createWriteStream(log),stats={}
let buf=Buffer.alloc(0)
process.stdin.on('data',chunk=>{
  buf=Buffer.concat([buf,chunk])
  while(buf.length>=4){
    const n=buf.readUInt32LE()
    if(buf.length<4+n)return
    const [mode,name,size,dim,seed]=JSON.parse(buf.toString('utf8',4,4+n))
    const end=4+n+size*size*4
    if(buf.length<end)return
    const data=buf.subarray(4+n,end)
    const mock={x:(.5*62+8.8-323)*size/62,scale:size/62,boxes:[[0,0,size,size],null,null,[0,0,size,size]],
      bg:Math.round(21*dim),gain:1/dim}
    const photo={width:size,height:size,data}
    const mark=performance.now()
    const cell=B.readPixels(photo,mock,tray?0:3)
    let old,review
    if(tray){
      ;({old,review}=tray(cell))
    }else{
      const items=B.partial(idx,cell.image)
      old=B.review(items)
      review=B.identify(idx,cell,V,clipped,anchor,items)
      if(review.accepted||!review.obscured)throw Error('Clipped cells require manual review')
    }
    const ms=performance.now()-mark
    const s=stats[mode]??={n:0,oldRight:0,oldWrong:0,right:0,wrong:0,manual:0,unsafe:0,ms:0}
    s.n++;s.ms+=ms
    if(old.items[0]?.score>=.15)s[old.items[0].name===name?'oldRight':'oldWrong']++
    if(review.items[0]?.score>=.15)s[review.items[0].name===name?'right':'wrong']++
    if(!review.accepted)s.manual++
    if(review.accepted&&review.items[0]?.name!==name)s.unsafe++
    out.write(JSON.stringify({mode,name,size,seed,items:review.items,old:old.items,accepted:review.accepted,ms})+'\n')
    buf=buf.subarray(end)
  }
})
process.stdin.on('end',()=>{
  out.end()
  if(buf.length)throw Error('incomplete input')
  for(const s of Object.values(stats))s.ms=+(s.ms/s.n).toFixed(2)
  console.table(stats)
})
