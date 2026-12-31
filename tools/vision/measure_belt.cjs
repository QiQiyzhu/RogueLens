'use strict'
const fs=require('node:fs')
const [runtime,file,signature,log]=process.argv.slice(2)
const B=require(runtime), weights=fs.readFileSync(file)
const labels=JSON.parse(weights.toString('utf8',8,8+weights.readUInt32LE(4))).names.slice(1)
const idx=B.decode(fs.readFileSync(signature),labels.map(x=>x[1]))
const out=fs.createWriteStream(log),stats={}
let buf=Buffer.alloc(0)
process.stdin.on('data',chunk=>{
  buf=Buffer.concat([buf,chunk])
  while(buf.length>=4){
    const n=buf.readUInt32LE()
    if(buf.length<4+n)return
    const [mode,name,size,dim]=JSON.parse(buf.toString('utf8',4,4+n))
    const end=4+n+size*size*4
    if(buf.length<end)return
    const data=buf.subarray(4+n,end)
    const mock={x:(.5*62+8.8-323)*size/62,scale:size/62,boxes:[null,null,null,[0,0,size,size]],
      bg:Math.round(21*dim),gain:1/dim}
    const photo={width:size,height:size,data}
    const mark=performance.now()
    const {image}=B.readPixels(photo,mock,3)
    const items=B.partial(idx,image)
    const ms=performance.now()-mark
    const s=stats[mode]??={n:0,top:0,three:0,listed:0,clear:0,error:0,ms:0}
    s.n++;s.ms+=ms
    const top=items[0],correct=top?.name===name
    if(correct)s.top++
    if(items.some(x=>x.name===name))s.three++
    const review=B.review(items)
    if(review.items.length)s.listed++
    if(review.clear){s.clear++;if(!correct)s.error++}
    out.write(JSON.stringify({mode,name,size,items,ms})+'\n')
    buf=buf.subarray(end)
  }
})
process.stdin.on('end',()=>{
  out.end()
  if(buf.length)throw Error('incomplete input')
  for(const s of Object.values(stats))s.ms=+(s.ms/s.n).toFixed(2)
  console.table(stats)
})
