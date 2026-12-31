/* Paired sensitivity checks. These are synthetic party and resource
 * combinations, not clears. No connection to a game or saved state. */
'use strict';
global.window={};
for(const f of ['facts','profiles','unit-effects'])require('../../docs/'+f);
const F=require('../../docs/field'),M=require('../../docs/operators'),E=require('../../docs/engine');
const T=require('../../docs/transit'),S=require('../../docs/schedule');
const Q=require('../../docs/crown'),J=require('../../docs/crown-fire');
const assert=require('node:assert/strict');

const teams=[
  [['歌蕾蒂娅',2,'HOK-Y/3'],['安洁莉娜',3]],
  [['歌蕾蒂娅',2,'HOK-Y/3']],
  [['暗索',2],['安洁莉娜',3]],
  [['歌蕾蒂娅',2,'HOK-Y/3'],['安洁莉娜',3,'ISW-A/1']]
];
const damage=[['维什戴尔',3,'BOM-X/3'],['逻各斯',3,'CCR-D/3'],['蕾缪安',3,'DEA-Y/3'],
  ['玛恩纳',3,'LIB-X/3'],['提丰',3,'SIE-X/3']];
const kits=[[],['金酒之杯','《大静谧》'],['远程协议-遥击','“复仇者”','金酒之杯']];
function context({name,karma,mode,kit}){
  const people=[...teams[mode],...damage];
  const details=Object.fromEntries(people.map(([n,skill,module])=>[n,{
    phase:2,level:90,trust:100,potential:6,rank:10,skill,module,known:true
  }]));
  const state={d:18,depth:5,tech:true,ore:40,roles:{},details,squad:people.map(([n])=>n),
    relics:[...kits[kit],...(karma?['阿纳萨羯磨']:[])],
    field:{growth:{atk:30,hp:30,def:30},band:'spear20'}};
  const view=E.advise(window.FACTS.stages.find(s=>s.name===name),null,state,window.FACTS,[]);
  return Q.prepare(T.assemble(view),F.roster(M,window.RLProfiles,window.RLEffects,state,view));
}
function cases(){
  const items=[];
  for(const name of ['朝谒','魂灵朝谒'])for(const karma of [false,true]){
    for(const mode of [0,1,2,3])for(const kit of [0,1,2])for(const dp of [10,40,75]){
      items.push({name,karma,mode,kit,dp});
    }
  }
  return items;
}
function result(q,cfg){
  return {left:Math.round(q.remaining),at:q.fall,cut:q.cut,success:!q.cut&&q.fall!==null,
    taken:q.party.filter(p=>p.carrier!=null).length,shock:q.count,
    fraction:q.cut?1:q.remaining/cfg.enemy.health};
}
function run(cfg,i,draws,salt){
  const ctx=context(cfg),u=ctx.crew[0];
  const options={charged:false,dp:cfg.dp,until:160,clear:6,reserve:1,killed:80};
  const out=J.solve(ctx,options),pick=out[out.prefer];
  const fixed=Q.hooks(ctx,u).find(m=>S.coord(m.pos)==='G8'&&m.dir===3);
  assert.ok(fixed);
  const ref=J.search(ctx,Q.displacement(ctx,fixed,options),options);
  const strategy={};
  for(const [name,item] of Object.entries({idle:out.base,fixed:ref,selected:pick})){
    const loc=item.set.path.loc;
    const rows=[];
    for(let j=0;j<draws;j++){
      const seed=(salt+Math.imul(i+1,2654435761)+Math.imul(j+1,1013904223))>>>0;
      const opts={...options,hit:item.set.path.order.hit+(j%3)*.4,missFirst:!!(j&1),margin:.05*((j>>1)%3)};
      // Replay exactly the chosen roster, tiles and orientations. Never
      // re-run the search using these seeds or the resulting damage.
      const set=J.setup(ctx,Q.displacement(ctx,loc,opts),opts);
      const x=J.scoreShot(set,item.moves,{seed,delay:((j>>1)%3)*.45,output:1-(j%3)*.025});
      rows.push(result(x,ctx));
    }
    strategy[name]={tile:loc?S.coord(loc.pos):null,crew:item.moves.map(m=>m.spec.u.name+S.coord(m.pos)),
      main:result(item.shot,ctx),draws:rows};
  }
  return {i,...cfg,strategy};
}
if(require.main===module){
  const [count='12',seed='840173',start='0',limit='144']=process.argv.slice(2);
  const tasks=cases();
  assert.ok(+count>=0&&+count<=512&&Number.isInteger(+count));
  for(const [i,cfg] of tasks.entries()){
    if(i>=+start&&i<+start+ +limit)console.log(JSON.stringify(run(cfg,i,+count,+seed)));
  }
}
module.exports={cases,context,run};
