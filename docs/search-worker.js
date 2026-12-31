'use strict';
// Local-only CPU work. The message holds numerical unit and stage facts,
// no images, history or account data. The parent terminates abandoned jobs.
self.window=self;
importScripts('schedule.js','transit.js','operators.js','tempo.js','combat.js','planner.js','pressure.js');
self.onmessage=function(event){
  const {scene,crew,opts}=event.data;
  try{
    const ranked=LensPlanner.rank(scene,crew,opts);
    const decision=LensPressure.improve(ranked,opts);
    self.postMessage({answer:decision.best,probes:decision.probes,accepted:decision.accepted,
      checks:ranked.tests,conflict:ranked.conflict});
  }catch{
    self.postMessage({error:true});
  }
};
