'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../tools/policy/sermon-run-check.cjs');
const J=require('../tools/policy/sermon-sweep-check.cjs');
const M=require('../tools/policy/sermon-mine.cjs');
const L=require('../tools/policy/sermon-learn.cjs');
const A=require('../tools/policy/sermon-guide-check.cjs');
const G=require('../docs/sermon-guide');
const N=require('../docs/sermon-run');
const Y=require('../docs/sermon-sweep');
const W=require('../docs/sermon-guide-data');
const {fr}=require('../docs/ferry');
const p='统帅肖像',c='投币玩具';
const strong=H.charge.concat(p,c);
const s=H.scene(95,{},{confusion:true,relics:strong});
const deck=G.menu(s);
const oscillation='玛恩纳:E20→@6 Mon3tr:D18→/D20 伊内丝:E22↑ 维娜·维多利亚:C22← 阿米娅:E18→ 维什戴尔:D24←';
const cashLine='玛恩纳:E20→ 维娜·维多利亚:C22← Mon3tr:E18→/D20 伊内丝:E22↑ 蕾缪安:D18→ 维什戴尔:D24←@19';
const first=G.decode(s,deck,oscillation);
const fast=G.decode(s,deck,cashLine);
function withOptions(opts){return N.prepare(s.ctx,s.z,opts);}

test('混乱排阵 · 有效乘客、岗位、技能、部署上限和占位全部重验',()=>{
  assert.equal(s.crew.length,7);assert.equal(first.length,6);
  assert.equal(M.encode(first),oscillation);
  const invalid=[{skip:['阿米娅']},{reserve:1},{busy:[first[0].key]},{busy:[first[1].core.key]}];
  for(const opts of invalid){
    const t=withOptions(opts);
    assert.equal(G.decode(t,G.menu(t),oscillation),null);
  }
  assert.equal(G.decode(s,deck,'伊内丝:E22↑ 伊内丝:E22↑'),null);
  assert.equal(G.decode(s,deck,'阿米娅:D18→ Mon3tr:D18→/D20'),null);
  const pair={...s,specs:s.specs.map(k=>k.u.name==='伊内丝'?{...k,u:{...k.u,c:{...k.u.c,skill:3}}}:k)};
  assert.equal(G.menu(pair).has('伊内丝'),false);
  const empty=G.recommend(withOptions({reserve:5}),W);
  assert.equal(empty.rows.length,0);assert.ok(empty.min>1);
  const wrong=G.recommend(withOptions({skip:['玛恩纳','维娜·维多利亚','Mon3tr']}),W);
  assert.equal(wrong.rows.length,0);assert.ok(wrong.need.length);
});

test('转场头像 · 实填整费逐人覆盖，异常值退回估算，超过上限不推荐',()=>{
  const card={'玛恩纳':0,'维娜·维多利亚':31,'伊内丝':-1,'阿米娅':null,'Mon3tr':2.5,'维什戴尔':100};
  const t=withOptions({card});
  for(const u of s.crew)assert.equal(t.estimated.get(u.name),s.prices.get(u.name));
  for(const name of ['伊内丝','阿米娅','Mon3tr'])assert.equal(t.prices.get(name),s.prices.get(name));
  assert.equal(t.prices.get('玛恩纳'),0);
  assert.equal(t.prices.get('维娜·维多利亚'),31);
  assert.equal(t.prices.get('维什戴尔'),100);
  assert.equal(G.nominal(t,[cashLine]).length,0);
  assert.equal(withOptions({card,fresh:true}).prices.get('维娜·维多利亚'),31);
  const u=withOptions({card:{'Mon3tr':27,'维娜·维多利亚':31}});
  const w=Y.opening(u,first);
  J.verify(u,w);
  assert.equal(w.deploy.moves.find(m=>m.name==='Mon3tr').price,27);
  assert.equal(s.prices.get('Mon3tr'),28);
});

test('回费 · 94 费开技与落地交替抢帧，只采用本次真实命中之后能付款的排法',()=>{
  const t=withOptions({dp:94});
  const draft=Y.opening(withOptions({dp:94,fastDraft:true}),first);
  assert.ok(draft.conservative);
  assert.equal(draft.deploy.moves.length,5);
  const w=Y.opening(t,first);
  J.verify(t,w);
  assert.ok(w.settled);
  assert.deepEqual(w.deploy.moves.map(m=>fr(m.at)),[-90,-66,-18,100,268,480]);
  assert.equal(w.commands.find(q=>q.name==='伊内丝').t,86);
  assert.equal(fr(w.fall),792);
  assert.ok(G.pass(Y.result(w)));
  assert.equal(N.lockPayments(t,w.deploy,[]),null);
  const unpaid=N.book(t,first,w.income);
  const check=N.battle(t,unpaid,{sweep:true});
  assert.equal(N.validPayments(t,unpaid,check.income),false);
  assert.equal(N.lockPayments(t,unpaid,check.income),null);
  assert.ok(N.show(t,null,w).settled);
  const ranges=G.funding(t,first);
  assert.ok(ranges.groups.some(q=>q.from<=93&&q.to>=95));
});

test('回费 · 少三点再延迟半秒，费用与实际落地帧按第二份账本核对',()=>{
  const w=Y.opening(s,fast),t=withOptions({withhold:3,bankLag:.5});
  const alt=Y.opening(t,fast);
  J.verify(s,w);J.verify(t,alt);
  assert.equal(w.income.length,58);assert.equal(alt.income.length,55);
  assert.equal(w.income[3].hit,alt.income[0].hit);
  assert.ok(alt.income.every(v=>fr(v.at)-t.prelude===v.hit+16));
  assert.equal(fr(w.deploy.moves.at(-1).at),450);
  assert.equal(fr(alt.deploy.moves.at(-1).at),510);
  assert.equal(w.ledger['伊内丝'].hits,58);
  assert.equal(alt.ledger['伊内丝'].hits,58);
  assert.ok(G.pass(Y.result(alt)));
  const empty=G.variant(t,fast,{credit:false});
  assert.equal(empty.ok,false);
  assert.ok(!empty.paid||!empty.r.down);
});


test('混乱排阵 · 同一转场分别核对藏品，只比较属性而不更改阵容',()=>{
  const alt=H.scene(95,{},{confusion:true,relics:H.charge});
  const rows=G.compare(s,cashLine,[{title:'双件',crew:s.ctx.crew},{title:'无',crew:alt.ctx.crew}]);
  assert.equal(rows.length,2);
  assert.ok(rows.every(q=>q.valid));
  const actual=Y.result(Y.opening(s,fast));
  const compare=Y.result(Y.opening(alt,G.decode(alt,G.menu(alt),cashLine)));
  assert.deepEqual(rows[0].r,actual);
  assert.deepEqual(rows[1].r,compare);
  assert.ok(rows[0].ok&&!rows[1].ok);
  assert.equal(rows[1].check.passed,0);
  const a=G.substitute(s,alt.ctx.crew);
  assert.deepEqual(a.z.final.map(u=>u.name),s.z.final.map(u=>u.name));
  assert.equal(a.dp,s.dp);assert.equal(a.prelude,s.prelude);
  assert.notEqual(a.z.final[0].v.speed,s.z.final[0].v.speed);
  assert.equal(G.probes().length,24);
  assert.equal(new Set(G.probes().map(q=>q.seed)).size,24);
  const wait=G.variant(s,fast,{wait:true});
  assert.deepEqual(wait.r,Y.result(Y.opening(s,fast,{wait:true})));
});

test('混乱排阵 · 未到首批、第二批已触发、迟到三种边界分别计数',()=>{
  const early=Y.opening(s,first,{output:10});
  const a=Y.result(early);
  assert.ok(!a.arrived&&a.down&&!a.clean);
  assert.ok(G.pass(a));assert.equal(G.planned(early,6),false);
  assert.equal(G.variant(s,first,{output:10}).ok,false);
  assert.equal(G.pass({down:true,pending:true,arrived:true,clean:true}),false);
  assert.equal(G.pass({down:true,pending:false,arrived:true,clean:false}),false);
  assert.equal(G.pass({down:false,pending:false,arrived:false}),false);
});

test('混乱排阵 · 相同组输入可复算，训练、调参与留出攻速档互斥',()=>{
  assert.deepEqual(L.sample('valid',21),L.sample('valid',21));
  const ores=Object.values(L.groups).flatMap(g=>g.ore);
  assert.equal(new Set(ores).size,ores.length);
  const seeds=new Set();
  for(const [kind,g] of Object.entries(L.groups)){
    for(let i=0;i<g.size;i++){
      const {o,shifts}=L.sample(kind,i);
      assert.ok(g.ore.includes(o.ore-o.ore%5));
      for(const q of shifts){
        assert.ok(!seeds.has(q.seed));seeds.add(q.seed);
      }
    }
  }
  assert.equal(W.lines.length,111);assert.equal(new Set(W.lines).size,W.lines.length);
  const entries=G.nominal(s,[oscillation,cashLine]);
  assert.equal(entries.length,2);
  for(const row of entries){
    assert.equal(row.x.length,133);
    assert.ok(Number.isFinite(G.score(row.x,W)));
    assert.ok(row.x.every(Number.isFinite));
  }
  assert.throws(()=>G.score([1],W),/ranker/);
  const first=G.rank(entries,W);
  assert.deepEqual(first.map(q=>q.i),G.rank(structuredClone(entries),W).map(q=>q.i));
  const aggregate=A.aggregate([{row:{lines:[],k:12},d:{ids:[]}}]);
  assert.equal(aggregate.k,12);assert.equal(aggregate.picked.passed,0);
  assert.equal(aggregate.eligible,0);
});

test('混乱排阵 · 每次只推迟一个操作，前序按帧一致，未对中间时刻做插值',()=>{
  const text='维什戴尔:D24↑ 玛恩纳:E20→@7 伊内丝:D22← 维娜·维多利亚:C22←@1.5 Mon3tr:E18→/D20';
  const a=G.decode(s,deck,text);
  const w=Y.opening(s,a),v=N.show(s,null,w);
  assert.ok(G.pass(Y.result(w)));
  assert.equal(v.actions[5].t,86);
  const keys=x=>x.map(z=>[z.t,z.name,!!z.manual]);
  const trials=v.actions.map((q,i)=>[9,18,30].map(n=>{
    const sample=G.postpone(s,a,v.actions,i,n,true);
    assert.ok(sample.earlier);assert.equal(sample.t,q.t+n);
    J.verify(s,sample.w);
    const changed=N.show(s,null,sample.w);
    assert.deepEqual(keys(changed.actions.slice(0,i)),keys(v.actions.slice(0,i)));
    return sample;
  }));
  assert.deepEqual(trials[5].map(x=>Math.round(x.hp)),[14329,22933,31538]);
  assert.deepEqual(trials[3].map(x=>x.ok),[false,true,true]);
  assert.deepEqual(trials[8].map(x=>x.ok),[false,true,false]);
  const core=v.actions.findIndex(q=>q.name==='重构体');
  assert.ok(core>=0);
  assert.equal(fr(trials[core][1].w.deploy.core.at),v.actions[core].t+18);
});

test('本机排序网络 · 发布权重与训练规模、拓扑和数值回放一致',()=>{
  assert.equal(W.version,1);
  assert.deepEqual(W.layers.map(k=>k.w.length),[64,32,3]);
  assert.equal(W.train.scenarios,640);
  assert.equal(W.train.nominal,43822);
  assert.equal(W.train.stressed,219110);
  assert.equal(W.valid.scenarios,96);
  assert.equal(W.valid.nominal,6546);
  for(const [part,spec]of [['train',W.train],['valid',W.valid]]){
    assert.deepEqual(L.groups[part].ore,spec.tiers);
    assert.equal(spec.stressed,spec.nominal*L.groups[part].k);
    assert.equal(spec.tiers.some(n=>L.groups.test.ore.includes(n)),false);
  }
  const rows=G.nominal(s,[cashLine,oscillation]);
  const predict=x=>{
    const use=(vals,layer)=>{
      const out=new Float32Array(layer.w.length);
      for(let i=0;i<out.length;i++)out[i]=layer.b[i]+vals.reduce((n,v,j)=>n+v*layer.w[i][j],0);
      return out;
    };
    const normal=x.map((v,i)=>Math.min(5,Math.max(-5,(v-W.mu[i])/W.sigma[i])));
    const one=use(normal,W.layers[0]).map(v=>Math.max(0,v));
    const two=use(one,W.layers[1]).map(v=>Math.max(0,v));
    const y=use(two,W.layers[2]).map(v=>1/(1+Math.exp(-v)));
    return y[0]+.17*y[1]-.24*y[2];
  };
  for(const q of rows)assert.ok(Math.abs(G.score(q.x,W)-predict(q.x))<.00001);
});

test('排阵 · 击倒后第二次开技的延迟独立，第一次和其他手令保持原时刻',()=>{
  const q=G.decode(s,deck,W.lines[16]);
  const w=Y.opening(s,q),v=N.show(s,null,w);
  assert.equal(fr(w.fall),880);
  assert.equal(w.ended,1418);
  assert.equal(w.deploy.cost,171);
  const i=v.actions.findLastIndex(e=>e.manual&&e.name==='伊内丝');
  assert.equal(v.actions[i].t,1110);
  for(const frames of [9,18,30]){
    const test=G.postpone(s,q,v.actions,i,frames,true);
    J.verify(s,test.w);
    assert.ok(test.earlier&&test.ok);
    const times=test.w.commands.filter(e=>e.name==='伊内丝').map(e=>e.t);
    assert.deepEqual(times,[0,1110+frames]);
  }
  assert.equal(G.check(s,q).passed,24);
  const empty=G.variant(s,q,{credit:false});
  assert.ok(!empty.ok&&!empty.paid&&empty.r.hp>370000);
});
