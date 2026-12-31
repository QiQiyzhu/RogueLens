'use strict';
const assert=require('node:assert/strict'), test=require('node:test');
const V=require('../docs/voyage');
global.window={};require('../docs/facts.js');
const stages=new Map(window.FACTS.stages.map(x=>[x.name,x]));
const start=(target='24',n=1,mode='live')=>V.begin(String(n).padStart(32,'0'),n*10000,target,mode);
const note=(r,name,win=true,relics=[])=>V.append(r,{name,depth:0,d:18,when:r.started+10+r.events.length,hard:false,win,relics,squad:['山']});
const end=(r,result)=>V.validate({...r,result,end:r.started+9000},stages);
const k='阿纳萨羯磨', dual=r=>note(r,'朝谒',true,[k,'巴别塔誓言']);
const clear=r=>end(note(dual(r),'授法',true,[k]),'four');

test('进行中的登记可恢复，旧备份不能重复开启已结算的局',()=>{
  const active=dual(start());
  const data={rogueLensTrips:1,trips:[],active};
  assert.deepEqual(V.restore([],data,stages).active,active);
  const completed=clear(start());
  assert.deepEqual(V.restore([completed],data,stages),{active:null,trips:[completed]});
  assert.throws(()=>V.restore([],data,stages,start('4',3)),/conflict/);
  assert.throws(()=>V.restore([],{...data,active:{...active,build:'0'}},stages));
  assert.throws(()=>V.restore([],{...data,trips:[end(start('24',5),'loss')]},stages),/conflict/);
});

test('N18 目标固定，只有先过双王再结算遁入阇那才能达成双王转四',()=>{
  for(const target of ['2','4','24']){
    const live=start(target),one=note(live,'紧急授课'),two=note(live,'魂灵朝谒');
    assert.equal(V.assess(end(two,'two')).hit,target==='2');
    assert.equal(V.assess(clear(live)).hit,target!=='2');
    assert.equal(V.assess(end(note(one,'授法'),'four')).hit,target==='4');
    assert.equal(V.assess(end(note(one,'授法',true,['无终之钥']),'four')).unknown,true);
    assert.equal(V.assess(end(dual(live),'two')).hit,false);
    assert.equal(V.assess(end(one,'two')).hit,false);
    assert.equal(V.assess(end(two,'other')).hit,false);
    assert.equal(V.assess(end(two,'four')).unknown,true);
    assert.equal(V.assess(end(note(live,'授法'),'four')).hit,false);
    assert.equal(V.assess(end(note(note(one,'授法'),'授法'),'four')).unknown,true);
    assert.equal(V.assess(end(dual(note(live,'授法')),'four')).unknown,true);
    assert.equal(V.assess(end(note(two,'授法',false),'two')).unknown,true);
  }
});
test('未完成局计分母，练习和不同版本隔离',()=>{
  const rows=[clear(start()),end(start('24',2),'loss'),end(start('24',3),'quit'),
    end(start('24',4),'other'),end(start('24',5),'unknown'),clear(start('24',6,'practice')),
    clear(start('4',7)),{...clear(start('24',8)),build:'0.4.0'}];
  const s=V.stats(rows,'24',V.BUILD,start('24',9));
  assert.deepEqual([s.wins,s.all,s.open,s.losses,s.quits,s.other,s.unknown],[1,6,1,1,1,1,1]);
  assert.equal(s.rate,1/6);
  assert.equal(s.upper,0.5);
  assert.equal(V.stats(rows,'24','0.4.0').all,1);
  assert.equal(V.stats(rows,'4').all,1);
  assert.equal(V.stats(rows,'2').rate,null);
  assert.equal(V.stats(rows,'2').ci,null);
  assert.equal(s.complete,false);
  assert.ok(Math.abs(V.interval(1,1)[0]-0.2065493)<1e-6);
  assert.ok(V.interval(50,100)[0]<.5);
  assert.ok(V.interval(60,100)[0]>.5);
});
test('已审核藏品改变路线。构想不足和误选方盒均可追溯',()=>{
  const a=start('24');
  assert.match(V.guide(a).next.title,/冠冕/);
  assert.equal(V.guide(a,['滚动先祖']).via,'魂灵朝谒');
  assert.equal(V.guide(start('4'),['滚动先祖']).via,'思维矫正');
  assert.equal(V.guide(start('4')).via,'紧急授课');
  assert.match(V.guide({...a,floor:3}).next.title,/片瓣/);
  assert.match(V.guide({...a,floor:3,box:true}).warnings.join(''),/方盒/);
  assert.match(V.guide({...a,floor:5,thought:0},['片瓣']).warnings.join(''),/还差 2 缕/);
  assert.match(V.guide({...a,floor:4,thought:1},['片瓣']).next.title,/构想/);
  assert.equal(V.guide({...a,floor:5,thought:2},['片瓣','巴别塔誓言',k]).next.title,'朝谒');
  assert.equal(V.guide(dual(a),[k]).next.title,'授法');
  assert.match(V.guide(start('2'),[k]).warnings.join(''),/第六层/);
  assert.match(V.guide(start('2'),['无终之钥']).warnings.join(''),/无终之钥/);
  for(const stage of V.guide(a).stages)assert.ok(stages.has(stage));
});
test('整局档案幂等导入。拒绝冲突时间、重叠实战、篡改字段和错误关卡',()=>{
  const r=clear(start());
  const merge=(...trips)=>V.merge([],{rogueLensTrips:1,trips},stages);
  assert.deepEqual(merge(r,JSON.parse(JSON.stringify(r))),[r]);
  assert.deepEqual(merge({...r,otherField:'discard',events:r.events.map(e=>({...e,note:'discard'}))}),[r]);
  for(const extra of [{d:17},{result:'"><img>'},{target:'__proto__'},{mode:'sim'},{events:'x'},
    {end:r.started-1},{box:5},{id:'Z'.repeat(32)},{floor:7},{build:'-1'},{thought:1.5}])
    assert.throws(()=>merge({...r,...extra}));
  for(const patch of [{at:r.end+1},{at:0},{items:[k,k]},{items:['山']},{crew:-1},{hard:true},{win:1},{name:'unknown'}])
    assert.throws(()=>merge({...r,events:[{...r.events[0],...patch}]}));
  assert.throws(()=>merge(r,{...r,result:'quit'}),/conflict/);
  assert.throws(()=>merge(r,{...r,id:start('4',3).id}),/conflict/);
  assert.throws(()=>merge(r,{...r,id:start('4',3).id,started:r.started-1}),/conflict/);
  assert.throws(()=>V.merge([r],{rogueLensTrips:1,trips:[]},stages,start()),/conflict/);
  assert.throws(()=>V.append(r,{d:18,when:r.end+100}),/mismatch/);
  assert.throws(()=>V.append(start(),{d:17,when:r.end}),/mismatch/);
  assert.throws(()=>V.begin(r.id,r.started,'constructor','practice'));
});
