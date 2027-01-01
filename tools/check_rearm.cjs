'use strict';
// Compare the closed-form readiness clock to an independent frame loop.
// No enemies, targeting, manual command delay or skill animation here.
const assert=require('node:assert/strict');
const M=require('../docs/operators');
function verify(){
  let n=0;
  for(const fps of [10,15,30])for(const elapsed of [0,1,3,14,29,57,58,59,60,241]){
    for(const rate of [.4,.8,1,1.15,1.3,2])for(const everySP of [0,2]){
      for(const cost of [1,5,10,15,20,29,30,31,38,42,45,50,80,120])
        for(const bonus of [0,1,4])for(const round of [1,2]){
          const s={type:'manual',source:'time',sp:cost,rate,firstSP:30,everySP};
          const estimate=M.rearm(s,elapsed/fps,round,fps,bonus);
          let v=bonus,f=0;
          const delay=Math.ceil(fps/10);
          while(v+1e-7<cost){
            ++f;
            v+=rate/fps;
            if(everySP&&(f+elapsed)%(everySP*fps)===0)v++;
            if(round===1&&f===delay)v+=30;
          }
          assert.equal(estimate,f/fps,JSON.stringify({fps,elapsed,rate,everySP,cost,bonus,round}));
          n++;
        }
    }
  }
  return n;
}
if(require.main===module)console.log(verify(),'first and later recoveries matched');
module.exports={verify};
