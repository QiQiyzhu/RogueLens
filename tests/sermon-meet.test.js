'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../docs/sermon-early');
const M=require('../docs/sermon-meet');
const R=require('../docs/sermon-shades');
const A=require('../tools/policy/sermon-early-check.cjs');
const H=require('../tools/policy/sermon-meet-check.cjs');
const high=H.scene(),low=H.scene(60);
const simulate=(i,opts={},m=high)=>E.simulate(m,Array.isArray(i)?i:M.select(m,i).rows,opts);
const same=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
const p=simulate(1);
test('授法首船 · 从零连续结算到 75%，末击溢出不会重复计入',()=>{
  assert.equal(p.end,3855);
  assert.equal(p.e.down,28);assert.equal(p.left,0);
  assert.equal(p.cost,0);assert.equal(p.deaths.length,0);
  assert.equal(M.summary(p).clear,true);
  assert.equal(M.summary(p).cups,5);
  const v=p.r.rows[0];
  assert.equal(v.met,3854);assert.equal(v.target,363231);assert.equal(v.left,0);
  assert.ok(v.over>0);
  assert.ok(M.progress(p,v.met-1).need>0);
  const last=M.progress(p,v.met);
  assert.equal(last.need,0);same(last.hit.credit,3936.183027);
  assert.equal(last.hit.t,v.met);
  assert.equal(M.progress(p,v.a).paid,0);
  assert.deepEqual(H.verify(high,p),{cards:5,frames:24208,hits:1211,cover:660,direct:182,
    spells:30,updates:89,exposed:973,bossHits:167,shadows:0});
  assert.deepEqual(p.build.issued.map(q=>q.bank),[0,5,1,4,22]);
  same(p.build.finish,64.5);
});
test('授法首船 · 95 秒截面保留在场敌人、法弹、圣杯和生命，后续四只按原表进场',()=>{
  const opening=A.scene(90,E.light.concat(E.plus)),t=opening.end;
  const before=E.simulate(opening,p.plan);
  const stamp=M.snapshot(p,t-1);
  assert.equal(stamp.ground,24);assert.equal(stamp.down,16);
  assert.equal(stamp.active.length,8);
  const attacks=(a)=>a.e.hits.filter(h=>h.t<t);
  const harms=(a)=>E.agenda(a).filter(h=>h.t<t);
  const splits=(a)=>a.r.shield.events.filter(q=>q.t<t);
  assert.deepEqual(attacks(p),attacks(before));
  assert.deepEqual(harms(p),harms(before));
  assert.deepEqual(splits(p),splits(before));
  assert.deepEqual(E.actions(p).filter(h=>h.t<t).map(q=>[q.name,q.t,q.type]),
    E.actions(before).map(q=>[q.name,q.t,q.type]));
  assert.deepEqual(stamp.active.map(q=>q.order),[14,17,19,20,21,22,23,24]);
  for(const a of stamp.active)assert.ok(a.death>=t);
  assert.equal(p.e.group.filter(q=>q.slot.at>=t).length,4);
  assert.deepEqual(p.e.group.slice(-4).map(q=>q.slot.at),[2951,2951,3043,3104]);
  assert.ok(p.r.fires.harm.length>0);
  assert.ok(p.r.shield.group.find(q=>q.slot.at<t&&q.death>t));
});
test('授法首船 · 到场表按实际首击血线校时，未压到时不预告上船',()=>{
  const x=M.boarding(high,p);
  assert.equal(x.gate,p.end);assert.equal(x.spawn,3947);
  assert.deepEqual(x.rows.map(q=>[q.label,q.name,q.t,q.depart]),
    [['D7','夜莺',4676,4679],['D9','逻各斯',4973,4976]]);
  assert.equal(x.count,2);
  const y=simulate(4,{},low);
  assert.equal(y.e.down,28);assert.equal(y.cost,0);
  assert.equal(y.deaths.length,0);
  assert.equal(M.summary(y).ok,false);
  assert.equal(y.path.failed,'观察期结束');
  same(y.r.rows[0].left,24133.340744);
  assert.equal(M.boarding(low,y),null);
  assert.equal(H.verify(low,y).frames,30578);
});
test('授法首船 · 旧开局首次漏怪及首领进门时刻分别保留',()=>{
  const y=simulate(0,{},low);
  assert.equal(y.path.leak,3722);assert.equal(y.end,y.path.leak);
  assert.equal(y.deaths[0].name,'逻各斯');assert.equal(y.deaths[0].t,2930);
  assert.equal(y.e.down,22);assert.equal(y.e.arrivals,6);
  assert.equal(M.summary(y).ok,false);
  assert.equal(M.boarding(low,y),null);
  H.verify(low,y);
});
test('授法首船 · 转向改变接敌，挡位被三只占满时首领可穿过',()=>{
  const run=at=>simulate([{name:'煌',label:'F10←',at}],{street:{threat:false}},low);
  const busy=run(92);
  assert.equal(busy.duel.hits.length,0);assert.equal(busy.duel.stopped,0);
  assert.equal(busy.path.leak,3722);
  assert.equal(busy.e.log.filter(h=>h.kind==='阻挡'&&h.name==='煌'&&h.t<3278).length,3);
  const v=run(105);
  assert.deepEqual(v.duel.hits.map(x=>x.n),[1,2,3,4,5,0,0]);
  assert.equal(v.duel.flashes,7);
  assert.equal(v.duel.stopped,315);
  assert.equal(v.duel.hits.at(-1).died,true);
  assert.equal(v.duel.hits[0].damage,7294);
  assert.equal(v.r.vitals['煌'].at(-1).hp,0);
  assert.equal(v.path.leak,null);
  H.verify(low,v);
});
test('授法首船 · 阻挡者离场立即取消未打出的惩五戒，旧站位不继续拖延',()=>{
  const rows=[{name:'玛恩纳',label:'F8↑',at:92,press:94}];
  const v=simulate(rows,{street:{threat:false}},low),d=v.duel;
  assert.equal(d.hits.length,2);assert.equal(d.cancelled,3);assert.equal(d.stopped,25);
  assert.equal(d.catches[0].end,v.deaths[0].t);
  assert.equal(v.path.leak,3722+25);
  assert.ok(d.hits[0].returned>0);
  assert.ok(E.agenda(v).some(x=>x.source==='惩五戒 2'));
  for(const index of [0,1,2]){
    const q=simulate(rows,{pattern:index,street:{threat:false}},low);
    assert.equal(q.duel.hits[0].t-q.duel.first,index*15);
    H.verify(low,q);
  }
});

test('授法首船 · 第四轮阵雷在首领脚下单独记账，不显示内部血量上限',()=>{
  const key=4*64+9;
  const make=(m,overlap,once)=>simulate(1,{bolts:E.bolts(m,[[],[],[],overlap?[key,key+1]:[key]],once)},m);
  assert.equal(E.times(high).length,4);
  assert.deepEqual(E.times(high).map(w=>w.hit),[1050,1950,2850,3750]);
  for(const [overlap,merge,amount] of [[false,false,1500],[true,false,3000],[true,true,1500]]){
    const h=make(high,overlap,merge);
    assert.ok(h.ok);assert.equal(h.r.lightning,amount);
    const entry=h.e.bolts.at(-1).snapshot.find(x=>x.type==='boss');
    assert.equal(entry.key,key);
    assert.ok(entry.hp>0&&entry.hp<high.set.ctx.enemy.health);
    same(entry.hp-entry.after,amount);
    assert.equal(h.r.strikes.filter(x=>x.name==='阵雷').length,amount/1500);
    H.verify(high,h);
  }
  const q=simulate(2,{bolts:E.bolts(high,[[],[],[],[key]])});
  assert.ok(q.end<3750);assert.equal(q.e.bolts.length,3);
  assert.equal(q.r.lightning,0);
});
test('授法首船 · 部署后的影子按距离、行、列落位，失去相邻影子才可被妒选中',()=>{
  const row={name:'维什戴尔',label:'E6→',at:20,press:75};
  const q=simulate([row]);
  const s=q.shades.deploy[0];
  assert.equal(H.coord(s.key),'F6');
  assert.equal(s.t,610);
  assert.deepEqual(q.shades.cloaks,[{t:610,end:1310}]);
  assert.equal(s.end,1310);assert.equal(s.why,'复杂的“妒”');
  const first=q.e.spells.find(x=>x.name===row.name);
  assert.ok(first.t>=s.end);
  assert.ok(q.e.spells.some(x=>x.name===s.name));
  assert.deepEqual(R.values(1),{hp:3500,res:50,block:0,atk:660,def:585});
  assert.deepEqual(R.values(90),{hp:3500,res:50,block:0,atk:777,def:650});
  assert.deepEqual(q.shades.sites.map(H.coord),['F6','D7','E8','C6','F8','C8','F9','D9']);
  const clash=simulate([row,{name:'伊桑',label:'F6→',at:26}]);
  assert.equal(clash.ok,false);assert.match(clash.reason,/已被魂灵之影/);
  assert.equal(clash.busy.t,900);
  const rev=simulate([{name:'伊桑',label:'F6→',at:8},row]);
  assert.equal(H.coord(rev.shades.deploy[0].key),'D7');
  assert.equal(rev.shades.deploy[0].grants,false);
  assert.ok(!rev.shades.cloaks.length);
});
test('授法首船 · 三技能只发六发，魂灵独立技力、法伤、停顿与退场',()=>{
  const q=simulate(2),s=q.shades;
  assert.equal(s.cloaked,0);
  assert.deepEqual(s.deploy.map(x=>[H.coord(x.key),x.initial,x.shots]),[['F9',0,5],['F9',3,1],['D11',0,2]]);
  assert.ok(s.deploy[0].end<s.deploy[1].t);
  assert.equal(s.deploy[2].ready-s.deploy[1].ready,90);
  assert.equal(s.deploy[1].end-s.deploy[2].ready,4);
  assert.equal(s.count,8);assert.ok(s.credit>0);
  assert.ok(s.stuns>0);assert.ok(q.path.windows[0].slowed>0);
  assert.deepEqual(s.blast.filter(x=>x.active).map(x=>x.ammo),[5,4,3,2,1,0]);
  assert.ok(s.shots.every(x=>!x.code.includes('入定')&&!x.code.includes('开局')));
  assert.ok(s.blast.filter(x=>!x.active).every(x=>x.triggers===0));
  assert.ok(!q.r.fires.cures.some(x=>x.who.startsWith('魂灵之影')));
  assert.equal(H.verify(high,q).shadows,8);
  assert.equal(M.summary(q).cups,5);
  assert.ok(q.r.shield.events.some(x=>!x.mob&&x.paid>0));
});
test('授法首船 · 技能二次开技可延后，不能绕过冷却或顺延先前操作',()=>{
  const choices=M.select(high,1).rows;
  const casts=p=>E.actions(p).filter(x=>x.name==='玛恩纳'&&x.type==='cast').map(x=>x.t);
  choices[0].again=45;
  assert.deepEqual(casts(simulate(choices)),[960,3060]);
  choices[0].again=103.5;
  const late=simulate(choices);
  assert.deepEqual(casts(late),[960,3105]);
  assert.deepEqual(p.e.hits.filter(e=>e.t<3060),late.e.hits.filter(e=>e.t<3060));
  assert.deepEqual(casts(p),[960,3060]);
});
test('授法首船 · 实际击倒前最后一次血量记录与地图一致，停止后没有幽灵部署',()=>{
  const before=simulate(0,{},low);
  const bar=before.r.vitals['逻各斯'];
  assert.equal(bar[0].hp,2750);assert.equal(bar.at(-1).hp,0);
  assert.equal(bar.at(-1).t,2930);assert.ok(bar.at(-2).hp>0);
  const delayed=simulate(M.select(high,1).rows.concat({name:'煌',label:'C6→',at:132}));
  assert.equal(delayed.build.rows.length,6);
  assert.equal(delayed.build.issued.length,5);
  assert.ok(!E.actions(delayed).some(x=>x.name==='煌'));
  assert.deepEqual(M.summary(delayed),M.summary(p));
  assert.equal(H.verify(high,delayed).cards,5);
});
test('授法首船 · 没有匹配技能时如实缺卡，空队没有压血收益',()=>{
  const bad=H.scene(90,undefined,{}, {'能天使':[1,''],'伊桑':null});
  const q=M.select(bad,1);
  assert.deepEqual(q.missing,['能天使','伊桑']);
  const empty=simulate([],{},low);
  assert.equal(empty.e.arrivals,28);
  assert.equal(empty.r.paid,0);assert.equal(empty.duel.count,0);
  assert.equal(M.summary(empty).lapse,3722);
});
test('授法首船 · 复测与逐帧重放一致，第四轮已手选的雷不随机覆盖',()=>{
  const seeds=E.samples(8);
  const options={weather:true,cells:[[],[],[],[265,266]],merge:true};
  const data={...high.set,seeds,options,plan:M.select(high,2).rows};
  const marks=[];
  const rows=M.report(data,v=>marks.push(v.at)).rows;
  assert.deepEqual(marks,[4,8]);
  for(const [i,row] of rows.entries()){
    const opt=E.draw(high,seeds[i],options);
    assert.equal(opt.bolts.length,4);
    assert.deepEqual(opt.bolts[3].cells,[265,266]);
    assert.ok(opt.bolts[3].merge);
    assert.ok(opt.late['维什戴尔']>=0);
    const q=simulate(2,opt);
    assert.deepEqual(row,{seed:seeds[i],...M.summary(q)});
    assert.equal(M.progress(q,q.e.until).paid,q.r.paid);
  }
});

test('首船维什戴尔 · 追加伤害引用干员开技首秒的攻击力，召唤物面板保持独立',()=>{
  const u={v:{atk:800},field:{startAtkPct:1.6},c:{phase:2,skill:3,level:90}};
  const kit={ability:{prob:1},gear:{append_atk_scale:.5},one:{main_atk_scale:1,bomb_atk_scale:2,range_radius:1}};
  const move={spec:{u,kit},idle:new Set(),pos:[1,1]};
  const roster=R.setup({sites:new Map()},move,{});
  const actor={u,using:true,form:{scale:2,atk:1600},casts:[{at:10}]};
  function attack(t){
    const values=[],target={life:1e6,pos:{x:1,y:2}};
    roster.shot(actor,target,[target],t,{fps:30},(_p,_f,x)=>values.push(x));
    return values;
  }
  assert.deepEqual(attack(329),[5760,2880,5760]);
  assert.deepEqual(attack(330),[3200,1600,3200]);
  assert.equal(roster.data.values.atk,777);
});
