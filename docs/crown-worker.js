'use strict';
// Local arithmetic only. The page sends the Crown geometry, current
// character profiles and explicit drill settings. No screenshots.
self.window=self;
importScripts('schedule.js','operators.js','tempo.js','combat.js','detour.js','transit.js',
  'planner.js','shackle.js','pressure.js','lotus-data.js','lotus.js','crown-data.js',
  'crown.js','crown-truth.js','crown-relay.js','crown-fire.js');
self.onmessage=event=>{
  try{
    const {ctx,options}=event.data;
    self.postMessage(LensCrownFire.solve(ctx,options));
  }catch{
    self.postMessage({error:true});
  }
};
