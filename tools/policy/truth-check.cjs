/* Paired Crown stress test on two seven-person rosters. This is a
 * deployment calculation, not a recruiting simulator or game result.
 * The "timed" and "immediate" policies use the exact same roster. */
'use strict';
const assert=require('node:assert/strict');
global.window=global.window||{};
for(const f of ['facts','profiles','unit-effects'])require('../../docs/'+f);
const F=require('../../docs/field'),M=require('../../docs/operators'),E=require('../../docs/engine');
const T=require('../../docs/transit'),S=require('../../docs/schedule');
const Q=require('../../docs/crown'),J=require('../../docs/crown-fire'),Y=require('../../docs/crown-relay');

const opening=[['歌蕾蒂娅',2,'HOK-Y'],['安洁莉娜',3]];
const common=[['玛恩纳',3,'LIB-X'],['逻各斯',3,'CCR-D']];
const seats=[['维什戴尔',3,'BOM-X'],['蕾缪安',3,'DEA-Y'],['提丰',3,'SIE-X']];
const direct=[['Mon3tr',3,'XAH-X'],['维娜·维多利亚',3,'AFT-X'],['阿米娅',3,'CCR-Y']];
const kits=[[],['金酒之杯'],['金酒之杯','《大静谧》'],['远程协议-遥击','“复仇者”','金酒之杯']];
function cases(){
  const rows=[];
  for(const name of ['朝谒','魂灵朝谒'])for(const growth of [12,30]){
    for(const tier of [0,1,2])for(const kit of [0,1,2,3])for(const dp of [12,45]){
      rows.push({name,growth,tier,kit,dp});
    }
  }
  return rows;
}
function context({name,growth,tier,kit},original=false,karma=true){
  const selected=original?[...opening,...seats,...common]:[...direct,...opening,...common];
  const details=Object.fromEntries(selected.map(([name,skill,module])=>[name,{
    phase:2,trust:100,level:tier===0?60:90,skill,potential:tier===2?6:1,
    rank:tier===0?7:10,module:tier&&module?module+'/3':'',known:true
  }]));
  const state={squad:selected.map(r=>r[0]),details,d:18,depth:5,roles:{},tech:true,ore:40,
    field:{band:'spear20',growth:{atk:growth,hp:growth,def:growth}},
    relics:[...(karma?['阿纳萨羯磨']:[]),...kits[kit]]};
  const stage=window.FACTS.stages.find(s=>s.name===name);
  const view=E.advise(stage,null,state,window.FACTS,[]);
  const ctx=Q.prepare(T.assemble(view),F.roster(M,window.RLProfiles,window.RLEffects,state,view));
  assert.ok(!!ctx.board.karma===karma&&ctx.crew.length===7);
  return ctx;
}

// An independent cash and capacity ledger. Record every token purchase
// as an expense, including the one planned before the rest of the group.
function audit(set,shot){
  const {deploy,party}=shot;
  const span=p=>p.key;
  const slots=party.map(p=>p.m.key).concat(shot.support.map(span));
  assert.equal(new Set(slots).size,slots.length);
  const spend=deploy.list.map(p=>[p.at,1,p.u.v.dp,p.bank,p.u.name]);
  for(const ch of set.changes)spend.push([ch.at,-1,-ch.refund,null,ch.name]);
  if(deploy.core)spend.push([deploy.core.at,0,3,deploy.core.bank,'重构体']);
  for(const p of party){
    assert.ok(p.real==null||p.real>=0&&p.real<=p.damage+1e-6);
    if(p.m.leave!=null)spend.push([p.m.leave,-1,0,null,p.u.name]);
    if(p.kind==='chimera')assert.ok(p.casts.length<=1);
    if(p.kind!=='melt')continue;
    for(const [j,t] of p.tokens.entries()){
      assert.ok(!slots.includes(t.key)&&p.m.idle.has(t.key));
      const pos=set.places.find(q=>q.key===t.key);
      assert.ok(pos?.type==='ground');
      if(j){
        spend.push([t.at,0,3,t.bank,'重构体']);
        assert.ok(t.at>=p.tokens[j-1].end+15-1e-6);
      }else assert.ok(Math.abs(t.at-deploy.core.at)<1e-6);
    }
    for(const c of p.casts){
      assert.ok(p.tokens.some(r=>r.key===c.key&&r.why==='熔毁'&&r.end===c.at));
      if(c.end!=null)assert.ok(c.end-c.at<=25+1e-6);
    }
  }
  const live=new Set();
  let at=-Q.targetFrames/30,last=-Infinity,wallet=set.opts.dp;
  for(const [t,n,cost,bank,name] of spend.sort((a,b)=>a[0]-b[0])){
    if(!shot.cut)assert.ok(t>=last+.8-1e-6,JSON.stringify(spend));
    if(n>0){assert.ok(!live.has(name));live.add(name);}
    if(n<0){assert.ok(live.has(name));live.delete(name);}
    assert.ok(live.size+set.reserve<=set.ctx.scene.view.cap);
    wallet=Math.min(99,Math.min(99,wallet+(t-at)*deploy.rate)-cost);
    assert.ok(wallet>=-1e-6);
    if(bank!=null)assert.ok(Math.abs(wallet-bank)<1e-6);
    last=at=t;
  }
  const total=party.reduce((sum,p)=>sum+p.damage,0);
  assert.ok(Math.abs(total+shot.remaining-set.ctx.enemy.health)<1e-5);
}
function outcome(set,shot){
  audit(set,shot);
  return {left:Math.round(shot.remaining),at:shot.fall,cut:shot.cut,clear:!shot.cut&&shot.fall!=null,
    fraction:shot.cut?1:shot.remaining/set.ctx.enemy.health,
    carried:shot.party.filter(p=>p.carrier!=null).length,
    damage:Math.round(shot.party.reduce((n,p)=>n+(p.real||0),0))};
}
function trial(cfg,i,count=12,seed=318421){
  const rows={};
  for(const k of ['original','immediate','timed']){
    const ctx=context(cfg,k==='original');
    const opt={charged:false,tactics:true,protect:2,dp:cfg.dp,clear:6,until:160,reserve:1,killed:80,
      evade:k==='timed'};
    const r=J.solve(ctx,opt),q=r[r.prefer],draws=[];
    const main=outcome(q.set,q.shot);
    for(let j=0;j<count;j++){
      const salt=(seed+Math.imul(i+1,2654435761)+Math.imul(j+1,1013904223))>>>0;
      const opts=Y.settings(ctx,{...q.set.opts,killed:80+((j*7)%19)-9,
        clear:[2,6,10][j%3],hit:q.set.path.order.hit+(j%3)*.4,
        missFirst:j%4===0,margin:.05*(Math.floor(j/2)%3)});
      const path=Q.displacement(ctx,q.set.path.loc,opts);
      const set=J.setup(ctx,path,opts);
      const shot=J.scoreShot(set,q.moves,{seed:salt,delay:(j%4)*.35,output:1-(j%3)*.035});
      draws.push(outcome(set,shot));
    }
    const m=q.moves.find(m=>m.spec.kind==='melt');
    rows[k]={main,draws,shifted:!!m?.gates?.length,
      hook:q.set.path.loc?S.coord(q.set.path.loc.pos):null,
      team:q.moves.map(m=>m.spec.u.name+S.coord(m.pos))};
  }
  return {i,...cfg,rows};
}
if(require.main===module){
  const [count='12',seed='318421',start='0',limit='96']=process.argv.slice(2);
  assert.ok(+count>=0&&+count<=512&&Number.isInteger(+count));
  for(const [i,cfg] of cases().entries()){
    if(i>=+start&&i<+start+ +limit)console.log(JSON.stringify(trial(cfg,i,+count,+seed)));
  }
}
module.exports={cases,context,trial,audit};
