'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const b=require('../tools/policy/truth-check.cjs');
const {validate}=require('../tools/policy/end-check.cjs');
const Q=require('../docs/crown'),X=require('../docs/crown-end');
const T=require('../docs/transit'),S=require('../docs/schedule');
const raw=name=>b.context({name,growth:30,tier:2,kit:2});
const h=raw('魂灵朝谒'),n=raw('朝谒'),x=X.scene(h);
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
const move=(a,b,start,end)=>({a,b,start,end});
function fake(segments,waits=[],out=10){
  return {enter:0,out,track:X.track({segments,waits})};
}
test('两个目标的连续相交，检查对向、相切、等速、站定和消失',()=>{
  const a=fake([move([0,0],[10,0],0,10)]);
  const b=fake([move([10,0],[0,0],0,10)]);
  const c=fake([move([0,1],[10,1],0,10)]);
  const at=(x,y,hidden=false)=>fake([],[{pos:[x,y],start:0,end:10,hidden}]);
  const [w]=X.overlap(a,b,1.7);
  near(w.start,4.15);near(w.end,5.85);
  const [tangent]=X.overlap(a,at(5,.25),.25);
  near(tangent.start,5);near(tangent.end,5);
  assert.equal(X.overlap(a,at(5,.25+1e-4),.25).length,0);
  assert.equal(X.overlap(a,c,.98).length,0);
  assert.equal(X.overlap(a,c,1)[0].end,10);
  assert.equal(X.overlap(a,at(5,0,true),1).length,0);
  const warp=fake([move([0,0],[1,0],0,2),move([8,0],[9,0],3,10)]);
  assert.equal(X.where(warp,2.5),null);assert.equal(X.overlap(warp,at(5,0),1).length,0);
});
test('固定波、震荡增援和两种收尾使用各自的队列，混乱替换普通收尾',()=>{
  for(const ctx of [h,n]){
    const soul=ctx===h;
    const c=X.scene(ctx);
    assert.equal(c.batch.when,null);
    assert.equal(c.rows.length,soul?38:4);
    assert.equal(c.rows.filter(q=>q.marked).length,soul?0:4);
    assert.equal(c.batches[1].list.length,soul?15:5);
    const change=X.scene(ctx,null,{key:'fixed'});
    assert.equal(change.rows.length,soul?72:64);
    assert.equal(change.rows.filter(r=>r.marked).length,soul?48:26);
    const mixed=X.scene(Q.prepare(ctx.scene,[],{confusion:true}));
    assert.equal(mixed.rows.length,soul?11:7);
    assert.ok(mixed.rows.every(q=>q.kind==='assassin'));
    assert.equal(mixed.vessel,null);
    assert.ok(mixed.arrivals[0].eta>=15);
    const empty=X.placements(mixed,null,mixed.arrivals[0],X.profiles(ctx)[0]);
    assert.ok(empty.reason.includes('隐匿'));
    assert.ok(X.placements(mixed,null,mixed.arrivals[0],X.profiles(ctx)[0],{reveal:true}).items.length);
  }
});
test('绝对时间只有击破时才生效，已中断或假设的收尾不沿用击破帧',()=>{
  const row={shot:{fall:139+16/30,count:1},set:{opts:{killed:80},ctx:h,
    line:{pulses:[{t:917},{t:3300}]}}};
  const groups=X.groups(h,row);
  assert.equal(groups.length,3);
  near(groups[0].when,230.5);near(groups[1].when,80+329/30+917/30);
  near(groups[2].when,80+Q.blinkFrames/30);
  row.shot.cut=true;
  assert.equal(X.groups(h,row)[0].when,null);
  row.shot.cut=false;row.shot.fall=null;row.set.opts.killed=249;
  const loose=X.clocks(row);
  assert.equal(loose.flip,250);assert.equal(loose.end,null);
});
test('圣杯保护逐帧核对，每个涡流只被收走一次，灵魂持有数不超过三',()=>{
  const v=validate(x);
  assert.equal(v.checks,127300);
  assert.equal(v.total,7254);
  assert.equal(x.covered,11);
  assert.equal(x.at,937/30);
  assert.equal(x.rows.filter(r=>r.zones.length).length,22);
  assert.equal(x.taken.length,24);
  assert.equal(new Set(x.taken.map(t=>t.b)).size,24);
  for(const r of x.rows)assert.ok(r.charges.length<=3);
  assert.equal(x.arrivals.length,14);assert.equal(x.arrivals[0].eta.toFixed(1),'51.8');
  assert.deepEqual(X.damage(2000),{ground:100,redirected:1900});
  const other=X.scene(h,null,{collect:false});
  assert.equal(other.covered,23);assert.equal(other.arrivals.length,38);
  assert.equal(validate(other).total,23920);
});
test('同帧交换保留原事件槽位。重新生成不会污染原始时间表',()=>{
  const raw=x.batch.list.map(q=>q.event.frame).sort((a,b)=>a-b);
  for(const order of ['reverse','script','shuffle']){
    const a=X.scene(h,null,{order});
    const actual=a.rows.map(q=>Math.round(q.spawn*30)).sort((a,b)=>a-b);
    assert.deepEqual(actual,raw);
    assert.ok(a.rows.every(r=>r.spawn>=r.event.lo/30&&r.spawn<=r.event.hi/30));
  }
  const r=X.samples(x,96);
  assert.deepEqual(r.peaks,[11,11]);
  assert.deepEqual(r.got,[24,24]);
  assert.deepEqual(r.time,[31.2,940/30]);
  assert.equal(X.scene(h).vessel.spawn,x.vessel.spawn);
});

test('预备位先看对空和开火时刻，估算秒伤包含保护圈内的分摊',()=>{
  const forms=X.profiles(h),v=x.vessel;
  const best=X.placements(x,null,v,forms[0],{ready:8}).items[0];
  assert.equal(S.coord(best.pos),'G6');assert.equal(best.dir,3);
  near(best.active,84);near(best.effective,84);
  assert.equal(best.need,7240);
  assert.equal(X.requirement(best,v,best.need).left,0);
  assert.ok(X.requirement(best,v,best.need-1).left>0);
  assert.equal(X.placements(x,null,v,forms[2]).items.length,0);
  assert.equal(X.placements(x,null,v,forms[0],{ready:112}).items.length,0);
  const r={enemy:{health:4000}},item={inside:[
    {start:2,end:4,taken:.05},{start:9,end:11,taken:1}]};
  const projected=X.requirement(item,r,2000);
  near(projected.time,10.9);near(projected.redirected,3800);
});
test('一次技能的最优时间和逐帧穷举一致，不能凭空延长覆盖',()=>{
  for(const r of x.rows.filter(r=>r.kind==='caster'||r.kind==='laser'||r.kind==='vessel')){
    const keys=new Set(r.visits.filter((_,i)=>i%3!==0).map(v=>v.key));
    const spans=X.intervals(r,keys,8);
    if(!spans.length)continue;
    for(const seconds of [7,22,30]){
      const check=X.windowOf(spans,seconds);
      const prefix=[0];
      for(let f=0;f<Math.ceil(30*r.out);f++){
        const t=f/30,part=spans.find(w=>w.start<=t&&t<w.end);
        prefix.push(prefix.at(-1)+(part?.taken||0)/30);
      }
      let best=0;
      for(let i=0;i<prefix.length;i++)
        best=Math.max(best,prefix[Math.min(i+seconds*30,prefix.length-1)]-prefix[i]);
      near(check.effective,best);assert.ok(check.active<=seconds+1e-6);
    }
  }
});
test('带标记的吸纳者按假设击倒位置估算延迟溅射，普通敌人不混入',()=>{
  const scene=X.scene(n),r=scene.rows[0];
  const pos=T.center(X.where(r,12));
  assert.equal(S.coord(pos),'C6');
  const w=X.blast(scene,r,12,{pos:[4,3]});
  assert.equal(w.exposed,true);
  near(w.spawn,12.95);near(w.at,13.05);near(w.until,43.05);
  assert.equal(X.blast(scene,r,12,{pos:[3,3]}).exposed,false);
  assert.equal(X.blast(scene,r,100),null);
  assert.equal(X.blast(x,x.vessel,30),null);
});
test('收尾费用截至实际击破帧，再部署要等退场冷却、费用和必要暖机',()=>{
  const form=X.profiles(h).find(q=>q.id==='逻各斯/skill'),u=form.u;
  const row={shot:{fall:100,deploy:{rate:1,list:[{u,at:-1},{u,at:110}]},
    party:[{u,at:-30,end:90,dead:true}],support:[]},
    set:{changes:[],ctx:h,opts:{dp:20,charged:false}},final:[]};
  const bank=X.balance(row);
  assert.equal(bank.actions.length,1);near(bank.dp,99);
  const slow=X.timing(row,form,null,8);
  assert.equal(slow.price,28);near(slow.deploy,60);near(slow.ready,75);
  near(X.timing(row,form,null,2,true).ready,60+10/30);
  row.shot.deploy.rate=0;
  assert.equal(X.timing(row,form,null,2,true).ready,Infinity);
  row.set.opts.charged=true;assert.equal(X.balance(row),null);
  row.shot.party[0].carrier=5;
  assert.ok(X.slots({...x,batch:{...x.batch,when:250}},row).unavailable.has(u.name));
});
