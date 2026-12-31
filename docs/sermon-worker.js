'use strict';
// Only a local scene, derived roster and explicit settings enter this
// worker. It never sees the source screenshots or a player identifier.
self.window=self;
importScripts('schedule.js','operators.js','tempo.js','combat.js','sermon-data.js','ferry.js',
  'transit.js','planner.js','pressure.js','lotus-data.js','lotus.js','crown-truth.js',
  'sermon.js','sermon-run.js');
self.onmessage=event=>{
  try{
    const {ctx,z,options}=event.data;
    const set=LensSermonRun.prepare(ctx,z,options);
    const report=LensSermonRun.report(set,{},info=>self.postMessage({info}));
    self.postMessage({report});
  }catch(e){self.postMessage({failed:true});}
};
