'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../tools/policy/sermon-run-check.cjs');
const N=require('../docs/sermon-run');
const T=require('../docs/transit');
const G=require('../docs/sermon-guide');
const B=require('../docs/sermon-thunder');
const {fr}=require('../docs/ferry');
const s=H.scene(95,{},{confusion:true,relics:H.charge.concat('统帅肖像','投币玩具')});
const line='伊内丝:E20↑ 阿米娅:D18→ 维娜·维多利亚:C22← Mon3tr:E24←/D22@9.5 玛恩纳:E22←@14 维什戴尔:D24←';
const route=G.decode(s,G.menu(s),line);
const a=B.restore(s,B.outline(route));
const tile=n=>T.tileKey([Number(n.slice(1))-1,n.charCodeAt(0)-65]);
const cells=names=>names.split(' ').map(tile);
const cfg={t:fr(15.8),cells:cells('D24 E24 D23')};
const name=p=>p.u.name;

test('转场前后的落雷使用全场时钟。边缘可选、预警可早于转场、十字不含对角',()=>{
  assert.deepEqual(B.clocks(s),[474,1374,2274]);
  assert.equal(B.range.length,72);
  assert.equal(new Set(B.range).size,72);
  for(const k of B.range)assert.equal(tile(B.name(k)),k);
  const e=B.event(s,{t:-90,cells:cells('A17 H25')});
  assert.deepEqual([e.warning,e.lock],[-240,-90]);
  assert.ok(N.covers(tile('E24'),tile('D24')));
  assert.ok(!N.covers(tile('E24'),tile('D23')));
  for(const bad of [{t:-91},{t:12.5},{cells:[5000]},{cells:[215,215]},
    {cells:cells('D24 E24 D23 A17')},{cells:cells('A16')},{t:fr(95)+1}])
    assert.throws(()=>B.event(s,bad),RangeError);
  assert.throws(()=>N.thunder([cfg,cfg]),RangeError);
  assert.throws(()=>B.restore(s,B.outline([route[0],route[0]])));
  assert.equal(N.tag(a),N.tag(route));
  const before=B.play(s,a,{t:-67,cells:cells('C18 D18 E18')});
  const after=B.play(s,a,{t:-66,cells:cells('C18 D18 E18')});
  assert.ok(!before.threat.bolts[0].snapshot.some(q=>q.name==='阿米娅'));
  assert.equal(after.party.find(p=>name(p)==='阿米娅').end,-2.2);
});
test('单帧阵雷跳过孤立、装置、离场单位，同时处理敌我、召唤物与提前返回',()=>{
  const make=n=>({u:{name:n},up:true,hp:3000,lost:0,onTile:215});
  const actor={...make('医生'),kind:'melt',special:true,using:true};
  const party=[actor,{...make('孤立'),isolated:true},{...make('装置'),isDevice:true},
    {...make('已撤'),withdrew:true},{...make('火'),isFire:true},{...make('空位'),up:false}];
  const token={...make('重构体'),hp:2700},crowns=[{up:true,key:215,hp:3000,lost:0}];
  const direct={summons:()=>({token,crowns}),hitThreshold:p=>{
    p.onTile=279;p.hp=1;p.using=false;
  },hitSummon:p=>{p.up=false;},stop(){}};
  const foe={pos:{key:215},life:10000,index:0};
  const screen=N.thunder([cfg],true);
  screen.tick(cfg.t,party,direct,[foe],(src,f,n)=>{f.life-=n;});
  assert.equal(foe.life,5500);
  const targets=screen.records[0].snapshot;
  assert.deepEqual(targets.map(q=>q.name),['医生','重构体','黄金盟誓','奎隆']);
  assert.equal(targets[0].returned,true);
  assert.equal(targets[0].key,215);
  assert.equal(actor.lost,4500);
  assert.equal(actor.hp,1);
  assert.equal(token.up,false);
  assert.equal(crowns[0].up,false);
  assert.ok(party.slice(1).every(p=>p.lost===0));
});
test('同格叠加口径直接改变首批结局。无雷和未命中的部署、伤害和时钟一致',()=>{
  const {e,row,hit,other,valid}=B.instant(s,a,cfg);
  assert.deepEqual([e.warning,e.lock],[324,339]);
  const plain=B.play(s,a,null);
  assert.equal(plain.damage,row.damage);
  assert.equal(plain.ended,row.until);
  assert.equal(valid,true);
  assert.ok(row.ok&&other.ok&&!hit.ok);
  assert.equal(hit.stats.transport,1);
  assert.equal(hit.stats.lost,1);
  assert.equal(hit.rows.find(p=>p.name==='维什戴尔').falls,'阵雷');
  const harm=(r,n)=>r.seen.find(q=>q.name===n);
  assert.deepEqual([harm(hit,'维什戴尔').n,harm(hit,'维什戴尔').after],[3,0]);
  assert.equal(harm(other,'维什戴尔').after,1898);
  assert.equal(harm(hit,'Mon3tr').key,tile('D22'));
  assert.equal(harm(hit,'Mon3tr').lost,1500);
  assert.ok(!hit.seen.some(v=>v.type==='token'&&v.name==='重构体'));
  assert.deepEqual(B.actions(plain),B.actions(B.play(s,a,{t:474,cells:[tile('A17')]})));
  assert.doesNotThrow(()=>structuredClone(hit));
});

test('在场重构体、移动敌人与铁矛头按落雷帧结算，增援账本只记实际损血',()=>{
  const tick=(when,centres)=>B.play(s,a,{t:fr(when),cells:cells(centres)});
  const early=tick(8.3,'D22 D21 D23');
  const get=(w,id)=>w.threat.bolts[0].snapshot.find(q=>q.id===id);
  assert.equal(get(early,'core').lost,4500);
  assert.equal(early.ledger['阵雷'].true,1500);
  const mid=tick(25,'D20 C20 C21');
  assert.equal(get(mid,'e0').key,tile('D21'));
  assert.equal(get(mid,'e0').lost,3000);
  assert.equal(get(mid,'e1').key,tile('C20'));
  assert.equal(get(mid,'e1').lost,4500);
  assert.ok(get(mid,'e4').down&&get(mid,'e4').lost<100);
  for(const unit of mid.threat.units){
    const sum=unit.ledger.reduce((n,v)=>n+v.n,0);
    assert.ok(Math.abs(sum+unit.remaining-unit.initial)<1e-6);
  }
  const late=tick(45.8,'E20 E19 D20');
  const counter=get(late,'e10');
  assert.equal(counter.name,'铁矛头');assert.equal(counter.lost,3);
  assert.equal(late.threat.units[9].ledger.filter(q=>q.by==='阵雷').length,3);
  assert.equal(late.ledger['阵雷'],undefined);
});
test('每一格与每种命中签名和按坐标暴力枚举的结果一致，重复中心不会混入',()=>{
  const set=B.play(s,a,cfg).threat.bolts[0].snapshot;
  for(const merge of [false,true]){
    const groups=B.signatures(set,merge);
    const tallies=new Map(groups.map(x=>[x.sig,[0,0,0]]));
    const keyed=B.range.map(k=>({k,m:set.map(v=>{
      const [x,y]=T.cell(v.key),[a,b]=T.cell(k);
      return Number(Math.abs(x-a)+Math.abs(y-b)<=1);
    })}));
    function count(rows){
      const key=set.map((_,i)=>{
        const n=rows.reduce((n,x)=>n+x.m[i],0);return merge?Math.min(n,1):n;
      }).join('');
      tallies.get(key)[rows.length-1]++;
    }
    for(const [i,u] of keyed.entries()){
      count([u]);
      for(let j=i+1;j<keyed.length;j++){
        count([u,keyed[j]]);
        for(let k=j+1;k<keyed.length;k++)count([u,keyed[j],keyed[k]]);
      }
    }
    for(const g of groups){
      assert.deepEqual(g.counts,tallies.get(g.sig));
      assert.equal(new Set(g.cells).size,g.cells.length);
      const sum=[0,0,0];
      for(const row of g.per.values())for(let i=0;i<3;i++)sum[i]+=row[i];
      assert.deepEqual(sum,g.counts.map((n,i)=>n*(i+1)));
    }
  }
});
test('预警后补救保留既有指令。反应推迟后不能改已落地的维什戴尔',()=>{
  const x=B.rescue(s,a,cfg);
  assert.deepEqual([x.reason,x.kind,x.focus,x.at,x.locked],['change','wait','维什戴尔',355,9]);
  assert.deepEqual(x.diffs.map(d=>[d.now.name,d.prev.t,d.now.t]),[['维什戴尔',355,510],['维什戴尔',365,520]]);
  assert.deepEqual([x.test.before,x.test.after,x.test.invalid,x.test.total],[8,12,0,12]);
  assert.equal(x.row.cost,171);assert.ok(x.row.ok&&!x.row.stats.lost);
  const slower=B.rescue(s,a,{...cfg,lag:1.25});
  assert.equal(slower.kind,'cast');assert.equal(slower.focus,'玛恩纳');
  assert.equal(slower.locked,11);assert.equal(slower.at,fr(14));
  assert.ok(slower.diffs.every(q=>q.now.manual&&q.now.t>=fr(12.05)&&q.prev.t>=fr(12.05)));
  assert.equal(B.rescue(s,a,{...cfg,lag:5}).reason,'none');
  assert.equal(B.rescue(s,a,{...cfg,merge:true}).reason,'keep');
});
test('全区域 72 个落点、2556 对和 59640 个三点组合，单点和叠加风险分列',()=>{
  const x=B.survey(s,a,cfg);
  assert.deepEqual(x.rows.map(q=>q.count),[72,2556,59640]);
  assert.deepEqual(x.rows.map(q=>q.invalid),[0,0,0]);
  assert.deepEqual(x.rows.map(q=>q.fail),[0,0,20]);
  assert.deepEqual(x.rows.map(q=>q.newLoss),[0,0,30]);
  assert.ok(x.heat.every(v=>Number.isInteger(v.fail[2])));
  assert.equal(x.heat.reduce((n,q)=>n+q.fail[2],0),60);
  for(const v of x.examples){
    const r=B.instant(s,a,{...cfg,cells:v.cells});
    assert.equal(r.hit.ok,v.ok);
  }
  assert.equal(B.survey(s,a,{t:fr(95)}).absent,true);
});
