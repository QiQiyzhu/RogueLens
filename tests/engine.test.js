'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

global.window = {};
require('../docs/facts.js');
const db = window.FACTS;
const E = require('../docs/engine.js');
const stages = new Map(db.stages.map(s => [s.name, s]));
const cards = new Map(db.cards.map(c => [c.name, c]));

function advise(name, changes = {}, records = [], stage = stages.get(name)) {
  assert.ok(stage, '找不到关卡 ' + name);
  // N3 是第一个不对普通敌人生命打折的难度。
  const state = {name, d: 3, hard: false, depth: 0, cost: 0, roles: {}, relics: [], ore: 0, ...changes};
  return E.advise(stage, cards.get(name), state, db, records);
}

function enemy(a, name) {
  const target = a.enemies.find(e => e.name === name);
  assert.ok(target, a.s.name + ' 缺少 ' + name);
  return target;
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' ≠ ' + expected);
}

test('重构和分队可以抵消拥挤，混乱费用随难度切换，不影响清晰状态',()=>{
  for(const [d,fee] of [[0,0],[4,0],[5,2],[10,2],[11,3],[18,3]]){
    assert.equal(advise('坏邻居',{d,cost:10,confusion:true}).cost,10+fee);
    assert.equal(advise('坏邻居',{d,cost:10}).cost,10);
  }
  assert.equal(advise('坏邻居',{d:18,age:'拥挤',cluster:true,tech:true}).cap,5);
  assert.equal(advise('坏邻居',{d:18,age:'拥挤'}).cap,2);
  assert.equal(advise('坏邻居',{d:18,cost:10,age:'金融',confusion:true,relics:['巴别塔誓言']}).gap,11);
});
test('年代分期和种族分开处理，天灾显示该模式下总刺数',()=>{
  for(const [d,gain] of [[5,1.2],[6,1.35],[11,1.35],[12,1.5]]){
    const a=advise('坏邻居',{d,age:'魔王'});
    assert.equal(enemy(a,'萨卡兹刀兵').power,Math.round(300*a.g*gain));
    assert.equal(enemy(a,'猎狗').power,Math.round(150*a.g));
  }
  assert.equal(advise('坏邻居',{age:'天灾',hard:true}).fx.thorns,'2');
  assert.equal(enemy(advise('坏邻居',{d:15,age:'奇观'}),'猎狗').health,Math.round(820*1.2*1.5));
  assert.ok(advise('建制',{d:14}).alerts.some(t=>t.includes('印痕')));
});
test('假想对冲紧急切换同名模板，圣城按来源距离减伤',()=>{
  const alt=enemy(advise('假想对冲',{hard:true,d:1}),'圣卫自动机');
  assert.deepEqual([alt.health,alt.power,alt.armor],[10625,750,750]);
  const a=advise('圣城'),e=enemy(a,'博卓卡斯替，圣卫铳骑');
  const hit=(kind,far)=>E.trial(e,a,{kind,far,atk:10000,interval:1,count:1}).hit;
  assert.equal(hit('phys',false),hit('phys',true)*5);
  assert.equal(hit('true',false),hit('true',true));
});
test('戈渎不语逐段削减防御，覆盖击杀和多段取整',()=>{
  const a=advise('坏邻居',{relics:['戈渎不语']});
  assert.equal(enemy(a,'萨卡兹刀兵').armor,3070);
  for(const count of [1,3,8])for(const atk of [150,2600,3400])for(const health of [600,50000,160000]){
    const e={...enemy(a,'萨卡兹刀兵'),health};
    let hp=health,n=0;
    while(hp>0&&n<100000){hp-=Math.max(.05*atk,atk-70-Math.max(0,3000-100*n));n++;}
    const result=E.trial(e,a,{atk,count,kind:'phys',interval:1});
    assert.equal(result.cycles,Math.ceil(n/count));
    assert.equal(result.sec,result.cycles-1);
  }
});
test('数据包中关卡、攻略和藏品名称不重复，攻略指向有效关卡和能力', () => {
  assert.equal(stages.size, db.stages.length);
  assert.equal(cards.size, db.cards.length);
  assert.equal(new Set(db.relics.map(r => r.name)).size, db.relics.length);
  for (const c of db.cards) {
    assert.ok(stages.has(c.name), c.name);
    assert.ok(c.tags.length && c.tags.every(t => E.ROLES.includes(t) && E.GUIDE[t]), c.name);
  }
});

test('OCR 能回读每个具名关卡和藏品，排除空白、标点及二字名称误触', () => {
  for (const {name} of db.stages) {
    assert.deepEqual(E.detect(name, db).stages, name === '「」' ? [] : [name], name);
  }
  for (const {name} of db.relics) {
    assert.deepEqual(E.detect(name, db).relics, [name], name);
  }
  for (const text of ['', '「」  …', '这个故事仍处于混沌之中', '朝\n谒']) {
    assert.deepEqual(E.detect(text, db).stages, [], text);
  }
});

test('OCR 容忍全角与空格，区分同尾关卡和强化藏品，保留多选歧义', () => {
  const found = E.detect('ＩＳＷ－ＤＦ 魂 灵 朝 谒\n地形图－α\n人偶之家', db);
  assert.deepEqual(found.stages, ['魂灵朝谒']);
  assert.deepEqual(found.relics.sort(), ['地形图-α', '人偶之家'].sort());
  const mixed = E.detect('紧急作战 坏邻居\n普通作战 公害', db);
  assert.equal(mixed.hard, true);
  assert.equal(mixed.normal, true);
  assert.deepEqual(mixed.stages.sort(), ['坏邻居', '公害'].sort());
  assert.equal(E.detect('紧急授课', db).hard, false);
  assert.deepEqual(E.detect('一般作战 公害', db).stages, ['公害']);
  assert.equal(E.detect('一般作战 公害', db).normal, true);
  assert.deepEqual(E.detect('紧急战斗 混沌', db).stages, ['混沌']);
  assert.equal(E.detect('紧急战斗 混沌', db).hard, true);
});

test('阵容判断区分未确认、已覆盖、单项短板和多项短板', () => {
  const covered = {阻挡: 1, 清杂: 1, 生存: 1};
  const unlocked = advise('坏邻居');
  assert.equal(unlocked.level, 1);
  assert.deepEqual(unlocked.unknown, unlocked.tags);
  assert.equal(advise('坏邻居', {roles: covered}).level, 0);
  assert.equal(advise('坏邻居', {roles: {...covered, 生存: -1}}).level, 2);
  assert.equal(advise('坏邻居', {roles: {清杂: -1, 生存: -1}}).level, 3);
});

test('缺对空或高阻挡可单独触发绕行，可选分支的飞行敌人不触发硬性阻断', () => {
  for (const role of ['对空', '阻挡']) {
    const a = advise('浮空城接舷战', {roles: {[role]: -1}});
    assert.equal(a.level, 3);
    assert.deepEqual(a.missing, [role]);
    assert.ok(a.blockers.length);
  }
  const state = {roles: {对空: -1}, d: 15, ore: 0, relics: []};
  const manual = advise('继承', state);
  assert.ok(manual.tags.includes('对空'));
  assert.equal(manual.blockers.length, 0);
  const automatic = E.advise(stages.get('继承'), null, state, db, []);
  assert.ok(!automatic.tags.includes('对空'));
  assert.equal(automatic.blockers.length, 0);
  assert.ok(advise('信号灯').alerts.some(s => s.includes('4 阻挡')));
});

test('紧急替换专属敌人并叠加三围，普通版不受污染', () => {
  const normal = advise('坏邻居');
  const hard = advise('坏邻居', {hard: true});
  assert.equal(normal.hard, false);
  assert.equal(hard.hard, true);
  assert.equal(normal.mode.enemyCount, '21');
  assert.equal(hard.mode.enemyCount, '20');
  assert.equal(enemy(normal,'残党萨克斯手').count,'1');
  assert.equal(enemy(hard,'残党萨克斯手').count,'2');
  assert.ok(!hard.enemies.some(e => e.name === '萨卡兹狙击手'));
  const sax = enemy(hard, '残党萨克斯手');
  assert.deepEqual([sax.health, sax.power, sax.armor], [12000, 715, 220]);
  assert.equal(enemy(hard, '猎狗').health, 1230);
  assert.equal(enemy(advise('坏邻居'), '猎狗').health, 820);
  assert.equal(advise('朝谒', {hard: true}).hard, false);
});

test('N0 至 N2 分别减 20%、15%、10% 生命，N3 恢复基础值', () => {
  const e = enemy(advise('坏邻居', {d: 0}), '萨卡兹刀兵');
  assert.deepEqual([e.health, e.power, e.armor], [2240, 300, 70]);
  assert.equal(enemy(advise('坏邻居', {d: 1}), '萨卡兹刀兵').health, 2380);
  assert.equal(enemy(advise('坏邻居', {d: 2}), '萨卡兹刀兵').health, 2520);
  assert.equal(enemy(advise('坏邻居', {d: 3}), '萨卡兹刀兵').health, 2800);
});

test('N4 和 N7 分别提升精英生命和攻击，普通敌人仅叠加逐层难度', () => {
  for (const [d, growth, hp, atk] of [[3, 1, 1, 1], [4, 1, 1.2, 1], [6, 1.02, 1.2, 1], [7, 1.03, 1.2, 1.1]]) {
    const a = advise('坏邻居', {d});
    const elite = enemy(a, '萨卡兹狙击手');
    assert.equal(elite.health, Math.round(5000 * growth * hp));
    assert.equal(elite.power, Math.round(350 * growth * atk));
    assert.equal(enemy(a, '猎狗').health, Math.round(820 * growth));
    assert.equal(elite.armor, 100);
  }
});

test('N10 开始减少初始部署位，物法减伤只作用于精英和领袖', () => {
  for (const d of [9, 10]) {
    const a = advise('坏邻居', {d});
    const boss = advise('卫士不语功', {d});
    assert.equal(a.cap, d === 9 ? 6 : 5);
    assert.equal(boss.cap, d === 9 ? 3 : 2);
    assert.equal(enemy(a, '猎狗').mitigation, 1);
    assert.equal(enemy(a, '萨卡兹狙击手').mitigation, d === 9 ? 1 : 0.9);
    assert.equal(enemy(boss, '歌利亚').mitigation, d === 9 ? 1 : 0.9);
  }
});

test('N14 起仅黑冠尊主额外加血，印痕减伤不作用于真伤', () => {
  for (const [d, growth, extra] of [[13, 1.13, 1], [14, 1.16, 1.5]]) {
    const boss = enemy(advise('朝谒', {d}), '特雷西斯，黑冠尊主');
    assert.equal(boss.health, Math.round(120000 * growth ** 5 * 1.2 * extra));
    const a = advise('坏邻居', {d});
    assert.equal(a.alerts.some(t => t.includes('印痕')), d === 14);
    const e = enemy(a, '萨卡兹狙击手');
    for (const kind of ['phys', 'arts', 'true']) {
      const input = {kind, atk: 1000, count: 1, interval: 1};
      const normal = E.trial(e, a, input);
      const branded = E.trial(e, a, {...input, brand: true});
      near(branded.dps, normal.dps * (d === 14 && kind !== 'true' ? 0.5 : 1));
      if (kind === 'true') assert.equal(normal.hit, 1000);
    }
  }
});

test('N15 黑棺生命翻倍，黑棺为召唤物，无须计入常规出敌总数', () => {
  for (const name of ['紧急授课', '思维矫正']) {
    for (const [d, growth, extra] of [[14, 1.16, 1], [15, 1.2, 2]]) {
      const a = advise(name, {d});
      const targets = a.enemies.filter(e => e.name.includes('放逐的黑棺'));
      assert.equal(targets.length, 1);
      const [e] = targets;
      assert.equal(e.health, Math.round(8000 * growth ** 5 * extra));
      assert.equal(e.minor, true);
      assert.equal(e.power, 0);
      assert.equal(e.armor, 500);
    }
  }
});

test('关卡修正只对相应目标生效，年代之刺数量为范围时仍提示印痕', () => {
  const hard = advise('争议频发', {hard: true});
  assert.equal(enemy(hard, '爆破攻坚手组长').power, 4290);
  assert.equal(enemy(hard, '深池飞行大队队长').power, 715);
  assert.equal(enemy(advise('争议频发'), '爆破攻坚手组长').power, 2200);
  assert.ok(advise('争议频发', {d: 14}).alerts.some(t => t.includes('印痕')));
  const boss = enemy(advise('不容拒绝', {depth: 6}), '“阿米娅”，炉芯终曲');
  assert.deepEqual([boss.health, boss.power, boss.armor], [240000, 720, 9600]);
});

test('器伥本体不叠加层数增幅，仍保留紧急作战倍率', () => {
  const base = stages.get('洞天福地');
  // 计数为零的召唤物可能不在数据包内，构造同名单位以单独检验这条例外。
  const enemies = ['诗画卷轴', '红木瑞印', '红木镇纸', '黄铜镜', '铁矛头', '铁灯盘']
    .map(name => ({name, rank: '普通', hp: 100, attack: 100, defense: 0, lifeCost: 0}));
  const a = advise(base.name, {d: 18, hard: true}, [], {...base, enemies});
  assert.ok(a.g > 1);
  for (const {name} of enemies) {
    const e = enemy(a, name);
    assert.deepEqual([e.health, e.power], [200, 120], e.name);
  }
  assert.ok(a.enemies.length > enemies.length, '排程中还有实际出场单位');
});

test('层数从一层起叠乘，N15、N18 影响攻击和生命，不影响防御', () => {
  for (const [d, growth] of [[15, 1.20], [18, 1.22]]) {
    near(advise('坏邻居', {d}).g, growth);
    const a = advise('坏邻居', {d, depth: 6, hard: true});
    near(a.g, growth ** 6);
    const sax = enemy(a, '残党萨克斯手');
    assert.equal(sax.health, Math.round(8000 * growth ** 6 * 1.5 * 1.2));
    assert.equal(sax.power, Math.round(650 * growth ** 6 * 1.1 * 1.1));
    assert.equal(sax.armor, 220);
  }
});

test('不固定层数待选择时不擅加增幅，实际层数会重新计算', () => {
  const unknown = advise('继承', {d: 18});
  assert.equal(unknown.depth, 0);
  assert.equal(unknown.g, 1);
  assert.ok(unknown.alerts.some(t => t.includes('层数')));
  near(advise('继承', {d: 18, depth: 4}).g, 1.22 ** 4);
  near(advise('不容拒绝', {d: 15, depth: 7}).g, 1.2 ** 7);
});

test('零初始费、未填起手费和未知初始费分别处理，正好够用时无缺口', () => {
  const a = advise('年代断层', {cost: 12, roles: {回费: -1}});
  assert.equal(a.dp, 0);
  assert.equal(a.gap, 12);
  assert.equal(a.level, 3);
  assert.equal(advise('坏邻居', {cost: 0}).gap, null);
  assert.equal(advise('坏邻居', {cost: 10}).gap, 0);
  assert.equal(advise('坏邻居', {cost: 11}).level, 2);
  const missing = {...stages.get('坏邻居'), initialDP: null, deployLimit: null};
  const unknown = advise(missing.name, {cost: 10}, [], missing);
  assert.equal(unknown.dp, null);
  assert.equal(unknown.gap, null);
  assert.equal(unknown.cap, null);
});

test('藏品调整部署位、初始费和起手费用，重复项仅计算一次，未知项忽略', () => {
  const relics = ['人偶之家', '人偶之家', '地形图-α', '终结的骨架', '未收录藏品'];
  const a = advise('坏邻居', {d: 10, cost: 19, relics});
  assert.equal(a.relics.length, 3);
  assert.deepEqual([a.cap, a.dp, a.cost, a.gap], [6, 20, 21, 1]);
  near(enemy(a, '猎狗').mitigation, 0.8);
  near(enemy(a, '萨卡兹狙击手').mitigation, 0.72);
  assert.equal(advise('年代断层', {relics: ['人偶之家'], cost: 10}).gap, 0);
  assert.equal(advise('年代断层', {relics: ['微缩舞台模型', '缠梦古堡模型']}).dp, 30);
});

test('源石锭按每五锭一档，羯磨触发变体提醒', () => {
  for (const [ore, speed] of [[0, 0], [4, 0], [5, 7], [9, 7], [10, 14]]) {
    assert.equal(advise('朝谒', {ore, relics: ['金酒之杯']}).m.speed, speed);
  }
  const a = advise('朝谒', {relics: ['阿纳萨羯磨']});
  assert.ok(a.alerts.some(t => t.includes('羯磨')));
  assert.equal(enemy(a, '特雷西斯，黑冠尊主').health, 225000);
});

test('伤害试算包含物法保底、首击时刻、多段攻击和缺失属性', () => {
  const a = advise('坏邻居');
  const target = {health: 1000, armor: 5000, resistance: 100, mitigation: 1};
  const input = {atk: 1000, count: 2, interval: 1.5};
  for (const kind of ['phys', 'arts']) {
    const t = E.trial(target, a, {...input, kind});
    assert.deepEqual([t.hit, t.cycles, t.sec], [50, 10, 13.5]);
    near(t.dps, 100 / 1.5);
  }
  const partial = {health: 1000};
  assert.equal(E.trial(partial, a, {...input, kind: 'phys'}), null);
  assert.equal(E.trial(partial, a, {...input, kind: 'arts'}), null);
  assert.equal(E.trial(partial, a, {...input, kind: 'true'}).sec, 0);
  assert.equal(E.trial(null, a, {...input, kind: 'true'}), null);
});

test('空样本不显示胜率区间，单场全胜或全败仍保留 Wilson 区间', () => {
  assert.deepEqual(E.history([]), {n: 0, win: 0, ci: null, failures: []});
  const oneWin = E.history([{win: true}]);
  const oneLoss = E.history([{win: false}]);
  near(oneWin.ci[0], 0.20654329147);
  near(oneWin.ci[1], 1);
  near(oneLoss.ci[0], 0);
  near(oneLoss.ci[1], 0.79345670853);
  const mixed = E.history([{win: true}, {win: true}, {win: false}, {win: false}]);
  near(mixed.ci[0], 0.15003570882);
  near(mixed.ci[1], 0.84996429118);
});

test('历史按关卡、难度、普通紧急、层数隔离，败因只统计失败样本', () => {
  const row = {name: '坏邻居', d: 15, depth: 1, hard: true, win: false, reason: '早期漏怪'};
  const records = [row, {...row}, {...row, reason: '费用不够'}, {...row, win: true},
    {...row, d: 14}, {...row, depth: 2}, {...row, hard: false}, {...row, name: '公害'}];
  const h = advise('坏邻居', {d: 15, hard: true}, records).history;
  assert.deepEqual([h.n, h.win], [4, 1]);
  assert.deepEqual(h.failures, [['早期漏怪', 2], ['费用不够', 1]]);
});

test('所有关卡在 N0 至 N18 的普通与可用紧急版本均给出有效结果', () => {
  assert.ok(stages.size >= 74);
  let runs = 0;
  for (const s of db.stages) {
    for (let d = 0; d <= 18; d++) {
      for (const hard of s.hasEmergency ? [false, true] : [false]) {
        const label = s.name + ' N' + d + (hard ? ' 紧急' : ' 普通');
        const a = advise(s.name, {d, hard});
        assert.equal(a.hard, hard, label);
        assert.equal(a.d, d, label);
        assert.ok(Number.isFinite(a.g) && a.g >= 1, label);
        assert.ok([0, 1, 2, 3].includes(a.level) && a.label, label);
        assert.ok(a.tags.length && a.tags.every(t => E.ROLES.includes(t)), label);
        assert.equal(new Set(a.tags).size, a.tags.length, label);
        assert.ok(a.enemies.length, label);
        for (const e of a.enemies) {
          const id = label + ' ' + e.name;
          assert.notEqual(e.variant, hard ? 'normal' : 'emergency', id);
          for (const v of [e.health, e.power, e.armor, e.mitigation]) {
            assert.ok(v === null || (Number.isFinite(v) && v >= 0), id);
          }
        }
        runs++;
      }
    }
  }
  assert.equal(runs, 19 * (db.stages.length + db.stages.filter(s => s.hasEmergency).length));
});
