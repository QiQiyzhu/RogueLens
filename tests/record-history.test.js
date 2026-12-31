'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const V=require('../docs/voyage');
const H=require('../docs/record-history');
const R=require('../docs/record-db');
const {execFileSync}=require('node:child_process');
const {join}=require('node:path');
const sample=(sz,n,len=0,profiles=1)=>execFileSync('python',
  [join(__dirname,'history_fixture.py'),...[sz,n,len,profiles].map(String)],{maxBuffer:4*1024*1024});
const make=(id,opts={})=>({id:String(id),modeGrade:18,startTs:1750000000+10000*id,
  endTs:1750003000+10000*id,success:1,score:330,band:{id:'rogue_4_band_7'},...opts});
const read=list=>H.parse(new TextEncoder().encode(JSON.stringify(list)));

test('历史文件 · 对照 Python SQLite，覆盖多级表、长文本、不同页尺寸和多档案',()=>{
  for(const [sz,n,p] of [[512,601,0],[1024,23,13000],[4096,40,1000],[65536,3,40000]]){
    const bytes=sample(sz,n,p,2),copy=bytes.slice().toString('base64');
    const x=H.parse(bytes);
    assert.equal(x.source,'db');
    assert.equal(x.total,n);
    assert.equal(x.sets.length,2);
    const rows=x.sets.flatMap(s=>s.rows);
    assert.equal(rows.length,n);
    assert.equal(rows.filter(r=>r.win).length,Math.ceil(n/3));
    assert.equal(rows.filter(r=>r.low).length,n-Math.ceil(n/3));
    for(const r of rows){
      assert.equal(r.band,'矛头分队');
      assert.deepEqual(r.crew,['维什戴尔']);
      assert.equal(r.ending,r.win?4:0);
    }
    assert.doesNotMatch(JSON.stringify(x),/PRIVATE_|UNRELATED_|fixture-/);
    assert.equal(bytes.toString('base64'),copy);
  }
  const empty=H.parse(sample(4096,0));
  assert.deepEqual(empty.sets,[]);
});
test('历史文件 · 只接收完整的目标表，截断、未合并的 WAL 和循环溢出页有边界',()=>{
  const data=sample(512,1,7800);
  assert.throws(()=>H.parse(data.subarray(0,1008)),/sqlite/);
  const wal=Buffer.from(data);wal[18]=wal[19]=2;
  assert.throws(()=>H.parse(wal),/wal/);
  const other=Buffer.from(data);
  for(let i=other.indexOf('rogue_runs');i>=0;i=other.indexOf('rogue_runs'))other[i]=88;
  assert.throws(()=>H.parse(other),/schema/);
  const loop=Buffer.from(data);
  const last=data.length/512;
  loop.writeUInt32BE(last,(last-1)*512);
  assert.throws(()=>H.parse(loop),/sqlite/);
  assert.throws(()=>H.parse(new Uint8Array()),/size/);
  assert.throws(()=>H.parse(Buffer.from('plain text')),/format/);
  assert.throws(()=>H.parseJson({rogueLensTrips:1,trips:[]}),/format/);
  assert.throws(()=>H.parseJson(Array.from({length:R.maxRows+1},()=>null)),/limit/);
});
test('历史指标 · 只算本主题 N18，保留零分和待核，拒绝把生涯、藏品和末关混为一谈',()=>{
  const x=read({data:{topics:[{id:'rogue_4',isSelected:true}],
    career:{clearInfo:{endings:['ro4_ending_5']}},
    history:{modeGrade:18,records:[
      make(0,{modeGrade:17}),make(1,{modeGrade:null}),make(2,{band:{id:'rogue_3_band_2'}}),
      make(3,{success:0,score:0,lastStage:'授法'}),make(4,{success:null}),
      make(5,{lastStage:'魂灵朝谒'}),make(6,{lastStage:'朝谒',gainRelicList:['rogue_4_relic_final_6']}),
      make(7,{lastStage:'ISW-DF 授法',gainRelicList:['rogue_4_relic_final_1']}),
      make(8,{endingId:'ro4_ending_2',lastStage:'授法'}),
      make(9,{lastStage:'',gainRelicList:['rogue_4_relic_final_1']}),
      make(10,{endingText:'用时 53 分钟 · 「遁入阇那」'}),make(11,{lastStage:'ro4_b_8'})
    ]}}});
  assert.deepEqual(x.omitted,{lower:1,outside:1,ungraded:1,invalid:0});
  const rows=x.sets[0].rows,s=H.metrics(rows);
  assert.deepEqual([s.n,s.wins,s.known,s.lowLoss,s.unknown,s.failed],[9,7,8,1,1,1]);
  assert.deepEqual(s.byEnd,[3,0,1,0,2,1]);
  assert.equal(s.hints,1);
  assert.equal(s.conflicts,2);
  assert.equal(s.rate,7/9);assert.equal(s.upper,8/9);
  assert.equal(H.losses(rows)[0].stage,'授法');
});

test('重复和冲突去重，明文字段仅保留白名单，首发与终局名单分开',()=>{
  const anon='unpublished-label@example.test';
  const r=make(1,{lastStage:anon,score:0,initChars:[{id:'char_4087_ines'},{id:anon}],
    lastChars:[{charId:'char_1035_wisdel',evolvePhase:2,level:60},{id:anon}],
    uid:anon,tagList:[anon],gameUserInfo:{name:anon}});
  const x=read([r,r,make(2,{uid:anon}),make(2,{uid:anon,success:0}),make(3,{uid:'other'})]);
  assert.doesNotMatch(JSON.stringify(x),/unpublished|@|other/);
  const p=x.sets[0];
  assert.deepEqual([x.sets.length,p.rows.length,p.conflicts,p.duplicates],[2,2,1,1]);
  assert.equal(p.rows[0].win,null);
  assert.deepEqual(p.rows[1].team,[{name:'维什戴尔',phase:2,level:60}]);
  assert.deepEqual(p.rows[1].crew,['伊内丝']);
  assert.equal(p.rows[1].complete,false);
  assert.equal(H.metrics(p.rows).unknown,1);
  const joined=read([make(1),make(2),{...make(2),id:'1'}]);
  assert.equal(joined.sets[0].rows.length,1);
  assert.equal(joined.sets[0].rows[0].win,null);
});
test('时间核对 · 实战唯一匹配，二转四要求双王和授法，演练不参与',()=>{
  const row=H.normalize(make(7,{lastStage:'授法',gainRelicList:['rogue_4_relic_final_1']})).data;
  let run=V.begin('1'.repeat(32),row.start,'24','live');
  const event=(name,off)=>({when:row.start+off,name,win:true,d:18,relics:['阿纳萨羯磨']});
  const fifth=V.append(run,event('朝谒',2));
  run={...V.append(fifth,event('授法',4)),end:row.end,result:'four'};
  const practice={...run,mode:'practice'},alt={...run,result:'loss'};
  const x=H.align([row],[run,practice]);
  assert.deepEqual([x.agree,x.double,x.disagree],[1,1,0]);
  assert.equal(H.align([row],[alt]).disagree,1);
  assert.equal(H.align([row],[{...run,events:run.events.slice(1)}]).double,0);
  assert.equal(H.align([row],[practice]).matched,0);
  assert.equal(H.align([row],[run,alt]).unclear,1);
  assert.equal(H.align([row,{...row,start:row.start+60}],[run]).unclear,2);
  assert.equal(H.align([{...row,end:row.end+601000}],[run]).matched,0);
  assert.equal(H.align([{...row,win:null}],[run]).agree,0);
  assert.equal(H.align([row],[{...run,end:undefined}]).matched,0);
});
test('开局对照 · 只学习先前已结束的记录，忽略分数、最后阵容、关卡、收藏品和未来结果',()=>{
  const rows=H.demo().sets[0].rows;
  const o=H.openings(rows);
  assert.equal(o.trials.length,28);assert.equal(o.list.length,3);
  assert.equal(o.trials[0].prior,20);
  const remixed=rows.slice().reverse().map(r=>({...r,low:!r.win,team:[],items:r.win?['十戒']:[],
    ending:5,stage:r.win?'授法':'公害'}));
  assert.deepEqual(o,H.openings(remixed));
  const changed=rows.map((r,i)=>i<5?{...r,win:!r.win}:r);
  assert.deepEqual(o.trials.slice(0,23),H.openings(changed).trials.slice(0,23));
  const overlap=rows.map((r,i)=>i===47?{...r,end:rows[22].end}:r);
  assert.equal(H.openings(overlap).trials[0].start,rows[26].start);
  assert.equal(H.openings(rows.slice(0,21)).usable,false);
  assert.equal(H.openings(rows.map(r=>({...r,complete:false}))).list.length,0);
  const drift=H.openings(rows.map((r,i)=>({...r,win:(Math.floor(i/3)+i%3)%2===0})));
  assert.ok(drift.brier>=drift.ref);assert.equal(drift.usable,false);
});
test('尾页的八种按钮文本按滚动先祖、阿纳萨羯磨和目标分支区分',()=>{
  const pairs=['报出魔王的名讳','哎呀！','你被捂住了嘴','死魂灵从口中涌出','报出名讳','哎......啊！','一片寂静','莲花瓣从口中飘落'];
  for(let i=0;i<8;i++){
    const rolling=!!(i&2),karma=!!(i&4),dual=!(i&1);
    const step=V.tailChoice(rolling,karma,dual);
    assert.equal(step.title,pairs[i]);
    assert.equal(step.stage,(dual?['朝谒','魂灵朝谒']:['紧急授课','思维矫正'])[+rolling]);
    if(!karma&&!dual)continue;
    const trip=V.begin('d'.repeat(32),1,!karma?'2':dual?'24':'4','live');
    const g=V.guide(trip,[...(rolling?['滚动先祖']:[]),...(karma?['阿纳萨羯磨']:[])]);
    assert.ok(g.steps.find(q=>q.tag.includes('尾页')).text.includes('「'+pairs[i]+'」'));
  }
});
