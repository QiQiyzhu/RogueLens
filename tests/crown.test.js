'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
global.window={};
for(const f of ['facts','profiles','unit-effects'])require('../docs/'+f);
const M=require('../docs/operators'),E=require('../docs/engine'),F=require('../docs/field');
const S=require('../docs/schedule'),T=require('../docs/transit');
const Q=require('../docs/crown'),J=require('../docs/crown-fire'),L=require('../docs/lotus');
const book=window.FACTS;
const set={'歌蕾蒂娅':[2,'HOK-Y/3'],'安洁莉娜':[3],'维什戴尔':[3,'BOM-X/3'],
  '逻各斯':[3,'CCR-D/3'],'蕾缪安':[3,'DEA-Y/3'],'玛恩纳':[3,'LIB-X/3'],'提丰':[3,'SIE-X/3']};
const defaults={until:160,charged:false,dp:40,clear:6,reserve:1};
function setup(name='朝谒',state={},units=set){
  const squad=Object.keys(units);
  const details=Object.fromEntries(squad.map(n=>{
    const [skill,module,rank]=units[n];
    return [n,{phase:2,level:90,trust:100,potential:6,skill,module,rank:rank||10,known:true}];
  }));
  const s={d:18,depth:5,roles:{},ore:0,relics:[],squad,details,...state};
  const v=E.advise(book.stages.find(t=>t.name===name),null,s,book,[]);
  const crew=F.roster(M,window.RLProfiles,window.RLEffects,s,v);
  return Q.prepare(T.assemble(v),crew,{confusion:s.confusion});
}
const demo=(name,karma=false)=>setup(name,{tech:true,ore:40,
  relics:['金酒之杯','《大静谧》',...(karma?['阿纳萨羯磨']:[])],
  field:{growth:{atk:30,def:30,hp:30},band:'spear20'}});
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b}`);
const kit=setup();
const hook=(ctx,tile='G8',dir=3)=>Q.hooks(ctx,ctx.crew[0])
  .find(q=>S.coord(q.pos)===tile&&q.dir===dir);

test('公开地图四种变体分别取圣贤、闪现点、战术点、混乱及通常的增援',()=>{
  for(const soul of [false,true])for(const karma of [false,true]){
    const s=soul?'魂灵朝谒':'朝谒';
    const ctx=setup(s,{relics:karma?['阿纳萨羯磨']:[]});
    assert.equal(S.coord(ctx.map.sage),soul?'E7':'D7');
    assert.equal(S.coord(ctx.map.blink),soul?'E8':'D8');
    assert.deepEqual(ctx.map.sage,ctx.board.modes[0].occupied[0]);
    assert.equal(ctx.map.ghosts.filter(a=>!a[3]).length,soul?14:10);
    assert.equal(ctx.normal.count,(soul?14:4)+Number(karma));
    assert.equal(ctx.normal.returns.length,soul?14:4);
    assert.equal(ctx.end.count,soul?38:4);
    assert.equal(ctx.end.count,ctx.map.adds.final);
    assert.equal(Q.prepare(ctx.scene,[],{confusion:true}).end.count,soul?11:7);
    assert.equal(hook(ctx).terrain,soul?0:1);
    assert.equal(ctx.enemy.health,karma?1094597:583785);
    assert.equal(ctx.change.reduce((z,t)=>z+t.count,0),soul?72:64);
    assert.equal(ctx.change[0].first,soul?5:14);
  }
  assert.throws(()=>setup('公害'));
});
test('查表与双生距离边界一致，恰在阈值上仍属较近一档',()=>{
  for(const d of [0,1,1.0001,1.5,1.501,2.49,2.5,2.51,3.5,3.51,5]){
    const p=[6+d,3],z=Q.bucket(p,kit.map.sage),before=T.sisters(kit.board,p);
    assert.equal(z.taken,before.taken);
    assert.equal(z.outgoing,before.dealt);
    assert.equal(z.rate,d<=1?5:d<=1.5?3.5:d<=2.5?3:d<=3.5?2:1);
  }
});
test('30 帧拖拽复核 2 格、3 格四条参考值，战术点不延长弹道牵引',()=>{
  for(const [d,two,ten] of [[2,.032,.5699],[3,.0325,.924]]){
    for(let i=0;i<4;i++){
      const v=[[1,0],[0,1],[-1,0],[0,-1]][i];
      const fire=(n,b)=>Q.pull(v.map(k=>k*d),[0,0],i,n,b,5);
      near(fire(3,0).delta,two,.00005);
      near(fire(4,0).delta,ten,.00005);
      assert.equal(fire(2,0).delta,0);
      assert.equal(fire(3,1).tether,15);
      assert.ok(fire(3,1).delta<fire(4,0).delta);
      assert.equal(fire(5,0).stop,'near');
    }
  }
  assert.equal(Q.pull([3,0],[0,0],0,5,0,5,['..^.']).stop,'wall');
});
test('Y 模组只对超过 2.5 格的钩次生效，0.1 格误差不能当作稳跨档',()=>{
  const g=hook(kit),normal=Q.displacement(kit,g,{angel:false});
  assert.equal(normal.hooks[0].mod,true);
  assert.equal(normal.hooks[1].mod,false);
  assert.equal(normal.hooks[0].tether,15);
  assert.equal(normal.hooks[0].terrain,1);
  const full=Q.displacement(kit,g);
  near(full.hooks[0].delta,2.45818754);
  assert.equal(full.landed.taken,.5);
  const rope=setup('朝谒',{}, {'暗索':[2]});
  const weak=Q.displacement(rope,hook(rope));
  assert.equal(weak.landed.taken,.25);
  assert.equal(Q.scaled(weak.pos,rope.map.sage,.10).taken,.1);
  assert.equal(Q.rank(rope,rope.crew[0]).suggested,null);
  const small=setup('朝谒',{}, {'暗索':[2,null,7]});
  assert.equal(Q.displacement(small,hook(small)).hooks[0].force,0);
  const angel=setup('魂灵朝谒',{}, {'歌蕾蒂娅':[2,'HOK-Y/1'],'安洁莉娜':[3,'ISW-A/1']});
  assert.equal(Q.displacement(angel,hook(angel)).hooks[0].weight,3);
});

test('闪现、可选中和圣贤复苏不同步，回技可跨过档位和触发增援',()=>{
  assert.deepEqual([Q.blinkFrames,Q.targetFrames,Q.awake],[119,329,40]);
  const idle=Q.displacement(kit,null);
  const line=o=>Q.timeline(kit,idle,{until:120,...o});
  assert.equal(line().pulses[0].t,640);
  assert.equal(line().pulses[1].t,1240);
  assert.equal(line({sp:50}).pulses[0].t,340);
  assert.equal(line({returns:[[10,5]]}).pulses[0].t,550);
  assert.equal(line({clear:6}).pulses[1].t,1168);
  assert.equal(line({previous:30}).pulses[0].damage,5000);
  assert.equal(line({until:500}).cap,-99);
  const team=Q.timeline(kit,Q.displacement(kit,hook(kit)),{until:100,clear:6});
  assert.equal(team.pulses[0].t,1537);
  assert.equal(team.pulses[1].t,2857);
  assert.equal(team.required,13105);
  const pure=line({pure:kit.enemy.health/10});
  assert.equal(pure.fall,300);
  assert.equal(pure.incoming,4);
});
test('同一费用池限制辅助、拉人、输出，暖机与首钩顺序可复核',()=>{
  const ctx=demo(),g=hook(ctx);
  for(const [dp,t] of [[40,151],[10,361]]){
    const order=Q.support(ctx,g,{...defaults,dp});
    const [a,b]=order.call.list;
    assert.equal(a.u.name,'安洁莉娜');
    assert.ok(b.at-a.at>=.79999);
    near(order.hit*30,t);
    assert.ok(order.hit>=Math.max(a.ready,b.ready)+1-1e-7);
  }
  assert.ok(Q.displacement(ctx,g,{...defaults,dp:0,rate:0}).invalid);
  assert.ok(Q.displacement(ctx,g,{...defaults,reserve:5}).invalid);
});
test('领袖的凋亡门槛为 2000，未入场者不会先吃到震荡',()=>{
  const ctx=demo(),set=J.setup(ctx,Q.displacement(ctx,null),{until:3,charged:false});
  const u=ctx.crew.find(t=>t.name==='逻各斯');
  const loc=J.choices(set,u).find(q=>q.idle.has(T.tileKey(ctx.map.blink)));
  const hit=(ep,at,events=[])=>{
    const spec=structuredClone(loc.spec);
    spec.kit.gear.ep_damage_ratio=ep;
    spec.kit.one.prob=0;
    spec.idle.interval=10;
    const q={...loc,spec,at,start:at,cast:null};
    return L.focus([q],ctx.enemy,set.positions,events,{steps:100,mod:ctx.scene.view.m});
  };
  const one=hit(0,0);
  assert.ok(one.damage>0);
  assert.equal(hit(1500/one.damage,0).bursts,0);
  assert.equal(hit(2100/one.damage,0).bursts,1);
  assert.equal(hit(0,0,[{t:1,damage:50000}]).party[0].dead,true);
  assert.equal(hit(0,1,[{t:1,damage:50000}]).party[0].dead,false);
});
test('两种朝谒的推荐与击破压力独立，追踪终场法伤与最后一波',()=>{
  for(const [name,tile] of [['朝谒','G8'],['魂灵朝谒','E11']]){
    const ctx=demo(name);
    const out=J.solve(ctx,defaults),result=out[out.prefer];
    assert.equal(S.coord(result.set.path.loc.pos),tile);
    assert.equal(result.shot.deploy.list.length,5);
    assert.equal(result.shot.party.length,3);
    assert.equal(out.base.shot.party.length,5);
    assert.equal(new Set(result.moves.map(m=>m.key)).size,3);
    assert.ok(result.shot.remaining<out.base.shot.remaining);
    near(result.shot.party.reduce((z,p)=>z+p.damage,0)+result.shot.remaining,ctx.enemy.health);
    assert.ok(result.shot.party.every(p=>p.first==null||p.first>=p.m.start-1e-6));
    assert.equal(result.shot.count,result.set.line.pulses.filter(p=>result.shot.fall==null||p.t<=30*result.shot.fall+1e-6).length);
    if(name==='朝谒'){
      near(result.shot.fall,106.1);
      assert.deepEqual(result.final.filter(p=>p.live).map(p=>p.name),['玛恩纳']);
      assert.equal(result.final.length,5);
    }else{
      assert.equal(result.shot.fall,null);
      assert.equal(result.final.length,0);
      assert.ok(result.shot.party.find(p=>p.fallsTo==='意志震荡'));
    }
  }
});
test('二转四会装载干员，位置不变时关闭装载恢复后续输出，不把莲座计作萨卡兹',()=>{
  const ctx=demo('朝谒',true);
  const p=Q.displacement(ctx,hook(ctx),defaults),a=J.search(ctx,p,defaults);
  assert.ok(a.set.rides.length>0);
  assert.ok(a.shot.party.some(p=>p.carrier!=null));
  const safe=J.setup(ctx,p,{...defaults,carriers:false});
  const b=J.scoreShot(safe,a.moves);
  assert.ok(b.damage>a.shot.damage);
  assert.equal(b.party.filter(m=>m.carrier!=null).length,0);
  assert.equal(ctx.normal.count,5);
  assert.equal(ctx.normal.returns.length,4);
});
