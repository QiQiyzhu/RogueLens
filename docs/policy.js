(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const input=common?require('./policy-input'):root.LensPolicyInput;
function compile(data){
  const {center,std}=data;
  const layers=data.layers.map((l,i)=>{
    const size=l.weights[0].length;
    return {size,weights:new Float64Array(l.weights.flat()),bias:l.bias,
      out:new Float64Array(l.bias.length),relu:i<data.layers.length-1};
  });
  const first=new Float64Array(center.length);
  // A synchronous invocation owns these buffers. A web worker initializes
  // its own copy. No user input is stored or learned on the device.
  function predict(features){
    if(features.length!==first.length)return NaN;
    let x=first;
    for(let i=0;i<x.length;i++)x[i]=Math.min(5,Math.max(-5,(features[i]-center[i])/std[i]));
    for(const {size,weights,bias,out,relu} of layers){
      let p=0;
      for(let i=0;i<out.length;i++){
        let sum=bias[i];
        for(let j=0;j<size;j++)sum+=weights[p++]*x[j];
        out[i]=relu?Math.max(0,sum):sum;
      }
      x=out;
    }
    return x[0];
  }
  function scorer(weight=.2){
    return (m,state,request)=>{
      const prior=m.score/Math.max(.05,request.total);
      const est=predict(input.extract(m,state,request));
      const blended=Number.isFinite(est)?Math.max(.0001,Math.min(1,est))+weight*prior:prior;
      return request.total*blended;
    };
  }
  return {predict,scorer};
}
const api={compile};
if(common)module.exports=api;
else root.LensPolicy=api;
})(globalThis);
