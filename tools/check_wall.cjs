'use strict';
// No save data, accounts or assets. Check every grid coordinate against
// distances measured from the set of blue objectives and every final
// elite skill against the static panel before and after moving a tile.
const assert=require('node:assert/strict');
global.window=global.window||{};
for(const name of ['facts','profiles','unit-effects'])require('../docs/'+name);
const E=require('../docs/engine'),F=require('../docs/field'),M=require('../docs/operators');
const C=require('../docs/combat'),T=require('../docs/transit'),P=require('../docs/planner');
const atlas=require('../docs/atlas');
const {FACTS:db,RLProfiles:book,RLEffects:rules}=window;
function check(){
  let cells=0,supported=0,rings=0,overlap=0;
  for(const b of Object.values(atlas)){
    const goals=b.grid.flatMap((l,y)=>[...l].flatMap((s,x)=>s==='G'?[[x,y]]:[]));
    for(const [y,line] of b.grid.entries())for(let x=0;x<line.length;x++){
      const near=goals.filter(([a,j])=>Math.max(Math.abs(x-a),Math.abs(y-j))===1).length;
      const affected=near>0&&line[x]!=='G';
      cells++;rings+=+affected;
      assert.equal(C.nearGoal(b,[x,y]),affected);
      if(T.surface(line[x])&&affected){supported++;if(near>1)overlap++;}
    }
  }
  const state={d:18,depth:6,tech:true,roles:{},ore:65,relics:['城墙之子','金酒之杯']};
  const view=E.advise(db.stages.find(o=>o.name==='授法'),null,state,db,[]);
  const scene=T.assemble(view);
  const config=F.config({band:'spear20',growth:{hp:30,def:30,atk:30}},rules);
  let skills=0,ground=0;
  for(const [name,op] of Object.entries(book.units)){
    const phase=op.phases.length-1,level=op.phases[phase][0];
    for(let j=0;j<Math.max(1,op.skills.length);j++){
      const raw=M.profile(book,name,{phase,level,skill:j+1,rank:10,trust:100,potential:6,known:true});
      const u=F.effective(M,rules,raw,[raw],config,state,view);
      const away=F.effective(M,rules,raw,[raw],config,{...state,relics:['金酒之杯']},view);
      const spec=C.descriptor(u);
      assert.deepEqual(u.v,away.v);
      const first=u.op.high?[7,4]:[7,5],second=u.op.high?[8,3]:[8,5];
      function at(where,base){
        const p=scene.spaces.find(x=>x.key===T.tileKey(where));
        assert.ok(p&&p.type===(op.high?'high':'ground'));
        return P.shape(scene,base,p,0).spec;
      }
      const s=at(first,spec);
      assert.equal(s.u,u);
      assert.equal(s.placed.v.hp,2*raw.v.hp);
      assert.equal(s.placed.start,s.placed.v.hp);
      assert.equal(s.placed.v.dp,away.v.dp);
      assert.equal(at(second,s),spec);
      assert.equal(C.atTile(s.placed,scene.board,second),u);
      assert.deepEqual(at(first,s).placed.v,s.placed.v);
      const freed=op.branch==='librator',flag=op.branch==='bearer';
      assert.equal(s.idle.block,spec.idle.block+(op.high||freed?0:2));
      assert.equal(s.active.block,spec.active.block+(op.high||flag||freed&&spec.mode!=='liberator'?0:2));
      if(!op.high)ground++;
      skills++;
    }
  }
  return {boards:Object.keys(atlas).length,cells,rings,supported,overlap,operators:Object.keys(book.units).length,skills,ground};
}
module.exports={check};
if(require.main===module)console.log(check());
