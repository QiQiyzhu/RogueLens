'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
for(const file of ['facts','profiles','unit-effects','models'])require('../docs/'+file+'.js');
require('../docs/digits.js');
const E=require('../docs/engine.js');
const M=require('../docs/operators.js');
const F=require('../docs/field.js');
const V=require('../docs/vision.js');
const Cards=require('../docs/cards.js');
const Digits=require('../docs/digit-reader.js');
const {FACTS:db,RLProfiles:B,RLEffects:R}=window;
const profile=(name,config)=>M.profile(B,name,config);
const preset=name=>db.roster.find(r=>r.name===name);
const tag=(name,c)=>M.tags(profile(name,c),preset(name));
function setup(squad,relics=[],override={}){
  const state={name:'坏邻居',squad,relics,d:18,roles:{},ore:0,...override};
  const st=db.stages.find(s=>s.name===state.name);
  const a=E.advise(st,db.cards.find(s=>s.name===st.name),state,db,[]);
  return {a,state,units:F.roster(M,B,R,state,a)};
}


test('模组单级属性按精英阶段、等级、信赖校验，面板修正优先',()=>{
  let count=0,seen=0;
  for(const [name,op] of Object.entries(B.units)){
    const base=profile(name,{trust:100});
    if(op.modules)seen++;
    for(const gear of op.modules||[]){
      count++;
      for(const [i,values] of gear.ranks.entries()){
        const module=gear.id+'/'+(i+1);
        const out=profile(name,{module,trust:100});
        assert.equal(out.gear.id,module);
        for(const [k,v] of Object.entries(values))assert.equal(out.v[k],base.v[k]+v,name+' '+module+' '+k);
        assert.equal(profile(name,{module,trust:100,level:gear.level-1}).gear,null);
        assert.equal(profile(name,{module,trust:100,phase:1}).gear,null);
        if(gear.trust[i])assert.equal(profile(name,{module,trust:gear.trust[i]-1}).gear,null);
        assert.equal(profile(name,{module,trust:gear.trust[i],level:gear.level}).gear?.id,module);
      }
    }
  }
  assert.deepEqual([count,seen],[513,393]);
  assert.equal(profile('阿米娅',{module:'AFT-X/1'}).gear,null);
  assert.equal(profile('维什戴尔',{module:'BOM-X/3',trust:100}).v.atk,842);
  assert.equal(profile('维什戴尔',{module:'BOM-X/3',trust:100,manual:{atk:888}}).v.atk,888);
  const a=setup(['维什戴尔'],[],{details:{维什戴尔:{trust:100,module:'BOM-X/3'}}});
  assert.equal(a.units[0].v.speed,107);
  assert.equal(a.units[0].v.atk,842);
  for(const val of ['BOM-X/4',[],{},3,'constructor','__proto__']){
    assert.equal(profile('维什戴尔',{module:val,trust:100}).gear,null);
  }
});
test('攻城手与散射手可常态对空，投掷手仅按技能条件',()=>{
  const list=Object.keys(B.units).filter(n=>['siegesniper','reaperrange'].includes(B.units[n].branch));
  assert.equal(list.length,11);
  for(const n of list){
    const u=profile(n,{phase:0,skill:1});
    assert.ok(M.trait(u).aerial,n);
    assert.ok(tag(n,u.c).includes('对空'),n);
  }
  assert.equal(M.trait(profile('迷迭香')).aerial,false);
  assert.equal(M.trait(profile('维什戴尔')).aerial,false);
});

test('所有职业、阶段与技能等级均能解析且无缺失射程',()=>{
  assert.equal(Object.keys(B.units).length,451);
  let count=0;
  for(const [name,op] of Object.entries(B.units)){
    count+=op.skills.length;
    for(let phase=0;phase<op.phases.length;phase++){
      for(let skill=0;skill<=op.skills.length;skill++){
        for(const rank of [1,10]){
          const a=profile(name,{phase,skill,rank,level:1000,potential:6,trust:100});
          assert.ok(Array.isArray(a.active)&&Array.isArray(a.base),name);
          assert.ok(Object.values(a.v).every(Number.isFinite),name);
          assert.ok(a.interval>0&&a.v.hp>0&&a.v.dp>=0,name);
          assert.ok(a.c.level===a.maxLevel&&a.c.rank<=a.cap,name);
          if(a.skill)assert.ok(op.skills[a.c.skill-1].phase<=phase);
        }
      }
    }
  }
  assert.equal(count,979);
});

test('精英、潜能、信赖上限和校准数值相互独立',()=>{
  const a=profile('维什戴尔',{phase:1,level:1,skill:3,rank:10});
  assert.equal(a.c.skill,2);assert.equal(a.c.rank,7);
  assert.equal(a.v.atk,460);assert.equal(a.v.hp,1132);assert.equal(a.v.def,167);
  const b=profile('维什戴尔',{phase:2,trust:100,rank:10});
  assert.equal(b.v.atk,777);assert.equal(b.v.dp,25);assert.equal(b.skill.delay,10);
  assert.equal(profile('维什戴尔',{trust:200,potential:2}).v.dp,24);
  assert.equal(profile('维什戴尔',{trust:180}).v.atk,777);
  assert.equal(profile('维什戴尔',{manual:{atk:912}}).v.atk,912);
  assert.equal(profile('维什戴尔',{phase:0,rank:9,skill:2}).c.rank,4);
  assert.equal(profile('预备干员-术师').skill,null);
  assert.equal(profile('玛恩纳',{skill:3}).block,0);
  assert.equal(profile('芬').block,2);
});

test('条件标签不会用锁住的技能补齐对空和法伤',()=>{
  for(const name of ['玛恩纳','维什戴尔','锏']){
    assert.equal(tag(name,{phase:1}).includes('对空'),false,name);
    assert.equal(tag(name,{phase:2,skill:1}).includes('对空'),false,name);
    assert.ok(tag(name,{phase:2,skill:3}).includes('对空'));
  }
  assert.ok(!tag('拉普兰德',{phase:0}).includes('法伤'));
  assert.ok(tag('拉普兰德',{phase:1,skill:2}).includes('法伤'));
  assert.equal(profile('玛恩纳',{skill:3}).active.length,14);
  const cells=[[1,0],[2,1]];
  assert.deepEqual(M.rotate(cells,1).map(a=>a.map(x=>x||0)),[[0,1],[-1,2]]);
});

test('导入时丢弃伪造干员、非数值和无效技能，并保留队伍顺序',()=>{
  const r=M.clean(B,['安赛尔','__proto__','芬','安赛尔','旧干员'],{芬:{phase:10,level:-7,skill:18,known:'true',manual:{dp:0,hp:NaN,speed:1000,extra:18}}});
  assert.deepEqual(r.squad,['安赛尔','芬']);
  assert.deepEqual(r.details.芬.manual,{dp:0,speed:600});
  assert.equal(r.details.芬.level,1);assert.equal(r.details.芬.known,false);
  assert.equal(M.profile(B,'constructor',{}),null);
});


test('历史重构数值和分队与收藏品百分比相加，再应用战中技能',()=>{
  const C=require('../docs/combat');
  const field={growth:{atk:30,hp:18,def:12},band:'spear20'};
  const details={逻各斯:{skill:3,rank:10,level:90,trust:100}};
  const u=setup(['逻各斯'],['损坏的左轮弹巢'],{field,details}).units[0];
  assert.equal(u.v.atk,Math.round(u.baseValues.atk*1.85));
  assert.equal(u.v.hp,Math.round(u.baseValues.hp*1.38));
  assert.equal(u.v.def,Math.round(u.baseValues.def*1.12));
  assert.equal(C.descriptor(u).active.atk,u.v.atk*4);
  assert.equal(F.squadMode(field,8,false),'spear15');
  assert.equal(F.squadMode(field,18,true),'');
  assert.deepEqual(F.growth({atk:40,hp:-5,def:14.8}),{atk:30,hp:0,def:14});
  assert.equal(F.persistent(field,R).band,'');
  assert.deepEqual(F.persistent(field,R).growth,field.growth);
});
test('魂灵护送 II 在使用灵感后生效，同行换关清空触发条件',()=>{
  const field={band:'escort',inspiration:'yes'};
  const unit=setup(['逻各斯'],[],{field}).units[0];
  assert.equal(unit.v.redeploy,unit.baseValues.redeploy-12);
  assert.equal(F.battle(field,R,[]).inspiration,'yes');
  const reset=F.battle(field,R,[],true);
  assert.equal(reset.inspiration,'');
  assert.equal(reset.band,'escort');
  const after=setup(['逻各斯'],[],{field:reset}).units[0];
  assert.equal(after.v.redeploy,after.baseValues.redeploy);
});

test('职业和位置选择器、协议人数、技能消耗与源石锭不会重复计算',()=>{
  const {units:[fang,guard,sniper],a}=setup(['芬','玛恩纳','维什戴尔'],
    ['突击协议-利刃','老近卫军之锋','残弩-突破','钝爪-熟稔','巴别塔誓言','金酒之杯'],{ore:12});
  assert.equal(fang.v.atk,Math.round(fang.baseValues.atk*1.51));
  assert.equal(guard.v.atk,Math.round(guard.baseValues.atk*1.51));
  assert.equal(sniper.v.atk,sniper.baseValues.atk);
  assert.equal(sniper.v.dp,sniper.baseValues.dp+1);
  assert.equal(guard.v.dp,guard.baseValues.dp+3);
  assert.equal(fang.skill.sp,Math.round(25*.65));
  assert.equal(a.m.speed,14);assert.equal(fang.v.speed,114);
});

test('灵感缺失不猜测，已使用和未使用结论相反',()=>{
  const call=field=>setup(['芬'],['私人巫术终端','原始痕迹'],{field}).units[0];
  const a=call();assert.equal(a.ignored.length,2);
  assert.equal(call({inspiration:'yes'}).v.speed,135);
  assert.equal(call({inspiration:'no'}).v.dp,a.baseValues.dp-6);
  assert.equal(call({inspiration:'no'}).v.speed,100);
});

test('N18 混乱和初始技力的暖机，攻击回复不按秒填数',()=>{
  const config={details:{维什戴尔:{skill:3,rank:10},克洛丝:{skill:1}},confusion:true};
  const {units:[w,k]}=setup(['维什戴尔','克洛丝'],['迷梦香精','古高卢银币'],config);
  assert.equal(w.v.atk,Math.round(w.baseValues.atk*.8));
  assert.equal(w.v.dp,w.baseValues.dp+3);assert.equal(w.skill.initial,46);assert.equal(w.skill.rate,1.2);
  assert.equal(w.skill.delay,100/30);assert.equal(w.ready,w.entry+w.skill.delay);
  assert.equal(k.skill.rate,profile('克洛丝').skill.rate);
  assert.ok(k.skill.delay==null||k.skill.delay===0);
});

test('诡谲断章限定项、职业论断和王关条件分开生效',()=>{
  const base=setup(['玛恩纳'],['统帅肖像','惧傲之谜','血税之谜','论断：近卫']);
  const z=setup(['玛恩纳'],['统帅肖像','惧傲之谜','血税之谜','论断：近卫'],{field:{episode:true}});
  assert.equal(base.units[0].field.atkPct,.5);
  assert.ok(Math.abs(z.units[0].field.hpPct+.25)<.0001);
  assert.equal(z.a.dp,base.a.dp+50);
  assert.equal(z.a.m.hp,.65);assert.equal(z.units[0].dpRate,.5);
  const boss=setup(['玛恩纳'],['统帅肖像'],{name:'授法'});
  assert.equal(boss.units[0].v.atk,Math.round(boss.units[0].baseValues.atk*1.3));
});

test('所有修正都对应已有藏品，叠层受实际限制',()=>{
  assert.equal(Object.keys(R).length,155);
  assert.equal(Object.values(R).flat().length,188);
  assert.ok(Object.keys(R).every(n=>db.relics.some(v=>v.name===n)));
  for(const rule of Object.values(R).flat())assert.ok(F.label(rule));
  const f=F.config({counts:{'圆石祭坛':999,'乱填':8},thought:-1},R);
  assert.deepEqual(f.counts,{'圆石祭坛':10});
  assert.equal(f.thought,0);
});

test('离线模型词表、本体分组和干员库一致，未知输入留空',()=>{
  const main=V.load(Buffer.from(window.RLWeights,'base64')),second=V.load(Buffer.from(window.RLRelics,'base64'));
  assert.equal(main.side,32);assert.equal(second.side,48);
  assert.deepEqual(new Set(main.names.filter(x=>x[0]==='operator').map(x=>x[1])),new Set(Object.keys(B.units)));
  const families=new Set(db.relics.map(x=>x.name.replace(/-[αβγ]$/,'')));
  for(const model of [main,second]){
    assert.deepEqual(new Set(model.names.filter(x=>x[0]==='relic').map(x=>x[1])),families);
    for(const v of model.infer(new Float32Array(model.side**2*3)))assert.ok(Number.isFinite(v));
    assert.throws(()=>model.infer(new Float32Array(0)));
  }
  const blank={width:60,height:80,data:new Uint8ClampedArray(60*80*4)};
  assert.equal(V.identifyRelic(main,second,blank,[0,0,48,48]).accepted,false);
  assert.deepEqual(Cards.findCards(blank),[]);
  assert.equal(Digits.load(global.RLDigitWeights)(new Float32Array(192)).length,10);
  assert.throws(()=>V.load(Buffer.alloc(8)));
  assert.throws(()=>V.load(Buffer.from(window.RLWeights,'base64').subarray(0,31410)));
});

test('框选拒绝越界、零尺寸与过多行列',()=>{
  assert.deepEqual(V.grid([2,10,200,100],1,2),[[2,10,100,100],[102,10,100,100]]);
  for(const args of [[0,1],[1,0],[8,13],[2.3,2],[1,2,.36]])assert.throws(()=>V.grid([0,0,3,6],...args));
  assert.ok(!Cards.validRect({width:55,height:45},[0,0,56,44]));
  assert.ok(!Cards.validRect({width:55,height:45},[-1,0,44,44]));
  assert.ok(!Cards.validRect({width:55,height:45},[0,0,NaN,NaN]));
});

test('首次结束后返技和周期相位与 30,240 组独立逐帧时钟一致',()=>{
  assert.equal(require('../tools/check_rearm.cjs').verify(),30240);
  assert.deepEqual(R['绿叶菜罐头'],[{startAtkPct:.6}]);
  assert.deepEqual(R['叙拉古人的愤怒'],[{startAtkPct:1}]);
  assert.deepEqual(R['衣卡兹'],[{firstSP:30}]);
});
