'use strict';
// Local-only CPU work. The message holds numerical unit and stage facts,
// no images, history or account data. The parent terminates abandoned jobs.
self.window=self;
importScripts('schedule.js','detour.js','transit.js','operators.js','tempo.js','combat.js','planner.js','shackle.js','pressure.js',
  'policy-input.js','policy.js','policy-weights.js','lotus-data.js','lotus.js','decision.js');
const model=LensDecision.compile(RLPolicyWeights);
self.onmessage=function(event){
  const {scene,crew,opts}=event.data;
  try{
    self.postMessage(LensDecision.solve(scene,crew,opts,model));
  }catch{
    self.postMessage({error:true});
  }
};
