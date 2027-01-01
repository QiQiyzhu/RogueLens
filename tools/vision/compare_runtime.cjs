'use strict'
// Run only with a trusted previous checkout. Both implementations receive
// the SAME currently shipped tensors, including any new heads.
const path=require('node:path')
const assert=require('node:assert/strict')
const before=process.argv[2]
if(!before)throw Error('Pass the path to the previous checkout’s docs/vision.js')
const old=require(path.resolve(before))
const current=require('../../docs/vision')
global.window=global
require('../../docs/models')

const keys=['Weights','Relics','Portrait','Books','Anchor','Support','Corner',
  'Redeploy','Deploy','Noisy','Detail','Clipped','Tray']
let seed=5811391
const random=()=>{
  seed=(Math.imul(1664525,seed)+1013904223)>>>0
  return seed/4294967296
}
let baseline=0,now=0
const results={}
for(const key of keys){
  const bytes=Buffer.from(global['RL'+key],'base64'),reader=old.load(bytes)
  const cosine=['Anchor','Detail','Clipped','Tray'].includes(key)
  const batch=Array.from({length:50},(_,i)=>Float32Array.from({length:reader.side*reader.side*3},
    ()=>i===0?0:i===1?-1:i===2?1:random()*2-1))
  const expected=batch.map(px=>reader.infer(px,cosine))
  const timings=[]
  for(const version of [old,current,current,old]){
    const net=version.load(bytes)
    for(const [i,pixels] of batch.entries()){
      assert.deepEqual(net.infer(pixels,cosine),expected[i],key+' input '+i)
    }
    const start=performance.now()
    for(let i=0;i<60;i++)net.infer(batch[i%50],cosine)
    timings.push((performance.now()-start)/60)
  }
  const [a,b,c,d]=timings
  baseline+=a+d
  now+=b+c
  results[key]={previousMs:((a+d)/2).toFixed(3),currentMs:((b+c)/2).toFixed(3)}
}
console.table(results)
console.log(keys.length*50,'identical outputs. Total inference time ratio (old/current)',(baseline/now).toFixed(2))
