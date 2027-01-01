'use strict';
// Only a local scene, derived roster and explicit settings enter this
// worker. It never sees the source screenshots or a player identifier.
self.window=self;
const revision=/^\?v=[a-f0-9]{12}$/.test(self.location.search)?self.location.search:'';
const scripts=(...names)=>importScripts(...names.map(name=>name+revision));
scripts('schedule.js','operators.js','tempo.js','combat.js','sermon-data.js','ferry.js',
  'detour.js','transit.js','planner.js','shackle.js','pressure.js','lotus-data.js','lotus.js','crown-truth.js',
  'sermon.js','sermon-run.js','sermon-sweep.js');
self.onmessage=event=>{
  try{
    const {ctx,z,options,sweep,guide,changes,bolt,front,chain,flight,early}=event.data;
    const progress=info=>self.postMessage({info});
    if(early){
      scripts('sermon-block.js','sermon-field.js','sermon-cup.js','sermon-street.js','sermon-sky.js',
        'sermon-front.js','sermon-early.js');
      if(early.extended)scripts('sermon-bind.js','sermon-shades.js','sermon-meet.js');
      const engine=early.extended?LensSermonMeet:LensSermonEarly;
      self.postMessage({report:engine.report(early,progress)});
      return;
    }
    if(flight){
      scripts('sermon-guide-data.js','sermon-guide.js','sermon-block.js','sermon-field.js',
        'sermon-cup.js','sermon-sky.js','sermon-front.js','sermon-bind.js','sermon-chain.js','sermon-flight.js');
      self.postMessage({report:LensSermonFlight.report(flight,RLSermonGuideData,progress)});
      return;
    }
    if(chain){
      scripts('sermon-guide-data.js','sermon-guide.js','sermon-block.js','sermon-field.js',
        'sermon-cup.js','sermon-sky.js','sermon-front.js','sermon-bind.js','sermon-chain.js');
      self.postMessage({report:LensSermonChain.report(chain,RLSermonGuideData,progress)});
      return;
    }
    if(front){
      scripts('sermon-block.js','sermon-field.js','sermon-cup.js','sermon-sky.js','sermon-front.js');
      const W=self.LensSermonFront;
      self.postMessage({report:W.report(W.prepare(ctx,z,front.hold,front.options),progress)});
      return;
    }
    const set=LensSermonRun.prepare(ctx,z,options);
    if(bolt?.task==='rear'){
      scripts('sermon-thunder.js','sermon-rear.js');
      const plan=LensSermonThunder.restore(set,bolt.plan);
      self.postMessage({report:LensSermonRear.review(set,plan,bolt.cfg,progress)});return;
    }
    if(bolt){
      if(!self.LensSermonThunder)scripts('sermon-thunder.js');
      const B=self.LensSermonThunder;
      const task=bolt.task==='rescue'?B.rescue:B.survey;
      const report=task(set,B.restore(set,bolt.plan),bolt.cfg,progress);
      self.postMessage({report});return;
    }
    if(guide&&!self.LensSermonGuide)scripts('sermon-guide-data.js','sermon-guide.js');
    const report=guide?LensSermonGuide.recommend(set,RLSermonGuideData,changes,progress):
      sweep?LensSermonSweep.recommend(set,LensSermonSweep.resolve(set,sweep),{},progress):
      LensSermonRun.report(set,{},progress);
    self.postMessage({report});
  }catch(e){self.postMessage({failed:true});}
};
