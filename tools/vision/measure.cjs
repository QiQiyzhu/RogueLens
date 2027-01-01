'use strict'
const fs=require('node:fs')
const [runtime,file,log,expertFile,noisyFile,portraitFile,booksFile,anchorFile,supportFile,contourFile,cornerFile,detailFile]=process.argv.slice(2)
const V=require(runtime)
const model=V.load(fs.readFileSync(file))
const expert=expertFile?V.load(fs.readFileSync(expertFile)):null
const noisy=noisyFile?V.load(fs.readFileSync(noisyFile)):null
const portrait=portraitFile?V.load(fs.readFileSync(portraitFile)):null
const books=booksFile?V.load(fs.readFileSync(booksFile)):null
const anchor=anchorFile?V.load(fs.readFileSync(anchorFile)):null
const support=supportFile?V.load(fs.readFileSync(supportFile)):null
let checks
if(contourFile){
  const names=[...expert.names.slice(1),...support.names.slice(1)].map(x=>x[1])
  const map=require('../../docs/relic-shape').decode(fs.readFileSync(contourFile),names)
  const corner=cornerFile?V.load(fs.readFileSync(cornerFile)):null
  const detail=detailFile?V.load(fs.readFileSync(detailFile)):null
  checks={support,map,corner,detail}
}
const out=fs.createWriteStream(log)
const stats={}
let buf=Buffer.alloc(0)
process.stdin.on('data',chunk=>{
  buf=Buffer.concat([buf,chunk])
  while(buf.length>=4){
    const n=buf.readUInt32LE()
    if(buf.length<4+n)return
    const [mode,kind,label,width,height]=JSON.parse(buf.toString('utf8',4,4+n))
    const end=4+n+width*height*4
    if(buf.length<end)return
    const data=buf.subarray(4+n,end)
    const mark=performance.now()
    const {items,accepted,reason}=kind==='relic'&&expert?V.identifyRelic(model,expert,{width,height,data},[0,0,width,height],noisy,books,anchor,checks):portrait&&kind==='operator'?V.identifyPortrait(model,portrait,{width,height,data},[0,0,width,height]):V.identify(model,{width,height,data},[0,0,width,height],kind)
    const ms=performance.now()-mark
    const top=items[0]
    const s=stats[mode+'-'+kind]??={n:0,top:0,three:0,accept:0,errors:0,ms:0}
    s.n++;s.ms+=ms
    if(top?.name===label)s.top++
    if(items.some(v=>v.name===label))s.three++
    if(accepted){s.accept++;if(label!==top?.name)s.errors++}
    out.write(JSON.stringify({mode,kind,label,accepted,reason,items,ms})+'\n')
    buf=buf.subarray(end)
  }
})
process.stdin.on('end',()=>{
  out.end()
  if(buf.length)throw Error('incomplete stream')
  for(const s of Object.values(stats)){s.ms=+(s.ms/s.n).toFixed(2)}
  console.table(stats)
})
