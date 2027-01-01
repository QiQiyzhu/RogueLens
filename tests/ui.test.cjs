// node --test tests/ui.test.cjs  (requires playwright-core and Microsoft Edge)
'use strict';
const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

const url = pathToFileURL(resolve(__dirname, '../docs/index.html')).href;
let browser;
before(async () => {
  browser = await chromium.launch({ channel: 'msedge', headless: true });
});
after(async () => browser?.close());

function scenario(name, check) {
  test(name, async () => {
    const context = await browser.newContext({
      offline: true, serviceWorkers: 'block', locale: 'zh-CN',
      viewport: { width: 1366, height: 900 }, acceptDownloads: true
    });
    const errors = [];
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(4000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', r => {
        if (/^https?:/.test(r.url())) errors.push('Unexpected network request ' + r.url());
      });
      await page.goto(url);
      await page.locator('body[data-ready="yes"]').waitFor();
      const $ = css => page.locator(css);
      const action = (key, value, parent = '') =>
        $(parent + ' [data-action="' + key + '"]' + (value == null ? '' : '[data-v="' + value + '"]'));
      const click = (...args) => action(...args).click();
      const text = selector => $(selector).innerText();
      const metrics = () => $('#brief .metrics b').allTextContents();
      const change = async (id, value) => {
        await $(id).fill(value);
        await $(id).press('Tab');
      };
      await check({page, $, action, click, text, metrics, change});
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}


scenario('干员模组选项受等级和信赖约束，刷新后仍能还原',async({page,$,click,text,change})=>{
  await click('roster');await $('#qop').fill('维什戴尔');
  await click('editOperator','维什戴尔','#opList');
  assert.equal(await $('#unit_module option:disabled').count(),2);
  await change('#unit_trust','100');
  await $('#unit_module').selectOption('BOM-X/3');
  assert.match(await text('#gearLine small'),/攻击 \+65/);
  assert.match(await text('#unitStats'),/842/);
  await click('confirmOperator');await click('applyRoster');
  await page.reload();await click('quickOperator','维什戴尔');
  assert.equal(await $('#unit_module').inputValue(),'BOM-X/3');
  await page.setViewportSize({width:320,height:760});
  assert.ok(await $('#crewEdit').evaluate(x=>x.scrollWidth<=x.clientWidth+1));
  await $('#unit_trust').fill('');
  await $('#unit_trust').pressSequentially('150');
  await $('#unit_trust').press('Tab');
  assert.equal(await $('#unit_module').inputValue(),'BOM-X/3');
  await $('#unit_level').fill('');
  await $('#unit_level').pressSequentially('85');
  await $('#unit_level').press('Tab');
  assert.equal(await $('#unit_module').inputValue(),'BOM-X/3');
  await change('#unit_level','59');
  assert.equal(await $('#unit_module').inputValue(),'');
  assert.equal(await $('#unit_module option:disabled').count(),3);
  await $('#unit_phase').selectOption('1');
  assert.equal(await $('#unit_module option:disabled').count(),3);
});

scenario('战术图可切换波次和校时，清空筛选后恢复完整列表',async({page,$,text})=>{
  await $('#routes [data-map="open"]').first().click();
  assert.match(await text('#atlasTitle'),/坏邻居/);
  const rows=$('#eventList .eventRow');
  assert.equal(await rows.count(),21);
  await $('#enemyFilter').fill('萨克斯');
  assert.equal(await $('#eventList .eventRow:visible').count(),1);
  await $('#eventList .eventRow:visible').click();
  assert.match(await text('#routeView'),/停 50 秒/);
  await $('#atlasTools [data-map="config"]').click();
  await $('#atlasOptions select').last().selectOption({label:await $('#atlasOptions select').last().locator('option').filter({hasText:'鸭爵'}).innerText()});
  await $('#enemyFilter').fill('');
  assert.equal(await $('#eventList .eventRow:visible').count(),22);
  const gate=$('#atlasOptions [data-gate="1"]');
  await gate.fill('190');await gate.press('Tab');
  assert.match(await rows.last().innerText(),/鸭爵/);
  assert.doesNotMatch(await rows.last().innerText(),/待清场/);
  await $('#enemyFilter').fill('猎狗');
  await $('#planResult [data-map="wave"][data-key="0"]').click();
  await $('#enemyFilter').fill('');
  assert.equal(await $('#eventList .eventRow:visible').count(),21);
  await page.keyboard.press('Escape');
  await $('#atlasDialog').waitFor({state:'hidden'});
});
scenario('离线示例队、手动占格、指定落点不覆盖个人队伍',async({$,page,text})=>{
  const key='rl2:state',value=()=>page.evaluate(k=>localStorage.getItem(k),key);
  const before=await value();
  await $('#routes [data-map="plan"]').click();
  await $('#planResult [data-map="sample"]').first().click();
  await $('#planAnswer .planMove').first().waitFor({timeout:12000});
  assert.ok(await $('#routeView .pin').count()>0);
  await $('#planAnswer .policyCard summary').click();
  assert.match(await text('.stressTable'),/选定 · 加速/);
  assert.match(await text('.stressTable'),/选定 · 延后/);
  await $('#mapQuick').check();
  await $('#planAnswer .planMove').first().waitFor({timeout:12000});
  assert.equal(await $('.policyCard').count(),0);
  await $('#mapQuick').uncheck();
  await $('#planAnswer .policyCard').waitFor({timeout:12000});
  await $('#routeView [data-xy="130"]').click();
  await $('#routeView [data-map="lock"]').click();
  await $('#planAnswer .planMove').first().waitFor({timeout:12000});
  await $('#routeView [data-xy="130"]').click();
  assert.match(await text('.tileLine'),/设为可用/);
  await $('#routeView [data-xy="131"]').click();
  await $('#routeView [data-map="choose"]').click();
  await $('#pinUnit').selectOption('3');
  await $('#pinDir').selectOption('2');
  await $('#pinAt').fill('4');
  await $('#routeView [data-map="commit"]').click();
  await $('#planAnswer .planMove').first().waitFor({timeout:12000});
  assert.match(await $('#planAnswer .planMove').first().innerText(),/伊内丝/);
  assert.match(await $('#planAnswer .planMove').first().innerText(),/C4 ←/);
  assert.match(await $('#planAnswer .planMove').first().innerText(),/00:04.0/);
  assert.equal(await value(),before);
  await page.keyboard.press('Escape');
  assert.equal(await value(),before);
});



scenario('隔离推演链接保留原作战台和战绩，重构可对照，关闭后仍能用原战术图',async({page,$,click,text,change})=>{
  await change('#cost','18');await click('environment');
  await change('#dev_atk','17');await click('applyRun');
  const before=()=>page.evaluate(()=>[localStorage.getItem('rl2:state'),localStorage.getItem('rl2:log')]);
  const snapshot=await before();
  await page.goto(url+'#demo=lotus');
  await $('.drawReport').waitFor({timeout:15000});
  assert.match(await text('#atlasTitle'),/轻舟共渡.*N18/);
  assert.match(await text('.labConditions'),/仅带片瓣/);
  assert.match(await text('.capacity'),/两座均已击破/);
  await $('[data-map=techLab][data-key="0"]').click();
  await $('.drawReport').waitFor({timeout:15000});
  assert.match(await text('.capacity'),/判负风险/);
  await $('[data-map=close]').first().click();
  assert.deepEqual(await before(),snapshot);
  assert.equal(await text('#stageName'),'坏邻居');
  await $('#routes [data-map=plan]').click();
  assert.match(await text('#atlasTitle'),/坏邻居/);
  assert.equal(await $('.labConditions').count(),0);
});

scenario('双莲座示例可逐轮调整，重放相同的百分秒时刻结果一致，切组清空',async({page,$,text})=>{
  await page.goto(url+'#stage='+encodeURIComponent('轻舟共渡')+'&n=18');
  await page.waitForFunction(()=>document.getElementById('stageName').textContent==='轻舟共渡');
  await $('#routes [data-map="plan"]').click();
  await $('[data-map=salute]').click();
  const wait=()=>$('.lotusPanel').waitFor({timeout:12000});
  const casts=$('.lotusCast');
  await wait();
  assert.equal(await casts.count(),3);
  assert.match(await text('.drawReport summary'),/64 次双破/);
  await $('.drawReport summary').click();
  assert.match(await text('.drawReport'),/90 分位/);
  assert.match(await casts.first().innerText(),/7\/7 锁/);
  assert.match(await text('.duelReport'),/停顿/);
  const base=await text('.duelReport');
  assert.equal(await $('#seatMarkers text').count(),2);
  for(let k=0;k<3&&!/礼炮落点/.test(await text('#seatReadout'));k++)await $('[data-map=later]').click();
  assert.match(await text('#seatReadout'),/礼炮落点/);
  await $('#seatTick').press('End');
  assert.match(await text('#seatReadout'),/已抵达/);
  await $('#seatTick').press('Home');
  assert.equal(await text('#seatSecond'),'0 秒');
  assert.equal(await $('#seatMarkers text').count(),2);
  await casts.nth(1).click();
  assert.match(await text('.planMove.focus'),/逻各斯/);
  await $('.timeEditor summary').click();
  await $('[data-map=retime]').click();
  await wait();
  assert.match(await text('.timeDiff'),/不变/);
  assert.equal(await text('.duelReport'),base);
  await $('.timeEditor input').first().fill('14.9');
  await $('[data-map=retime]').click();
  await wait();
  assert.match(await casts.first().innerText(),/5\/5 锁/);
  assert.notEqual(await text('.duelReport'),base);
  await $('.timeEditor input').nth(1).fill('15');
  await $('[data-map=retime]').click();
  await wait();
  assert.match(await text('.timeEditor'),/实际/);
  await page.setViewportSize({width:320,height:780});
  assert.ok(await $('#atlasDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await $('.timeEditor [data-map=unpin]').click();
  await wait();
  assert.equal(await $('.timeDiff').count(),0);
  await $('#mapQuick').check();
  await $('#planAnswer .duelFoe').first().waitFor({timeout:10000});
  assert.equal(await $('.lotusPanel').count(),0);
  await $('#mapQuick').uncheck();
  await wait();
  await $('#duelPair').selectOption('8,8');
  assert.equal(await $('.lotusPanel').count(),0);
});

scenario('对决按组选择，手动宣告只排所选人，切组后清空宣告',async({page,$,text})=>{
  await page.goto(url+'#stage='+encodeURIComponent('轻舟共渡')+'&n=18');
  await page.waitForFunction(()=>document.getElementById('stageName').textContent==='轻舟共渡');
  await $('#routes [data-map="plan"]').click();
  assert.equal(await $('#duelPair option').count(),8);
  assert.equal(await $('#duelPair').inputValue(),'9,9');
  assert.match(await text('#atlasMode'),/180 秒/);
  await $('#planResult [data-map="sample"]').first().click();
  const declare=$('[data-map="declare"]');
  await declare.filter({hasText:'逻各斯'}).click();
  await $('#planAnswer .planMove').first().waitFor({timeout:10000});
  assert.equal(await $('.planMove').count(),1);
  assert.match(await text('.planMove'),/逻各斯/);
  assert.equal(await $('.duelFoe').count(),2);
  assert.equal(await $('.dropRow .drop').count(),1);
  assert.match(await text('.duelReport'),/B18[\s\S]*E18/);
  assert.doesNotMatch(await text('.capacity'),/尝试提前拦截/);
  await declare.filter({hasText:'维什戴尔'}).click();
  assert.equal(await $('[data-map=declare]:disabled').count(),6);
  await $('#duelPair').selectOption('8,8');
  assert.equal(await $('[data-map="declare"][aria-pressed=true]').count(),0);
  assert.match(await text('#routeView'),/威龙/);
  await $('#duelPair').selectOption('');
  assert.match(await text('#planAnswer'),/先选定/);
  await page.setViewportSize({width:320,height:780});
  assert.ok(await $('#atlasDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
});

scenario('授法转场按送达名单，莲座和多个常见屏宽不超出视口',async({page,$,text})=>{
  await page.goto(url+'#stage='+encodeURIComponent('授法')+'&n=18');
  await page.waitForFunction(()=>document.getElementById('stageName').textContent==='授法');
  await $('#routes [data-map="open"]').first().click();
  await $('#triggerSelect').selectOption('19');
  const seats=$('#routeView [data-map="seat"]');
  assert.equal(await seats.count(),4);
  for(let i=0;i<4;i++)await seats.nth(i).click();
  assert.equal(await $('#routeView .manifest .selected').count(),3);
  assert.match(await seats.nth(1).innerText(),/00:34.8/);
  await $('#triggerSelect').selectOption('0');
  await $('#atlasTabs [data-key="plan"]').click();
  await $('#planResult [data-map="sample"]').first().click();
  assert.match(await text('#planAnswer'),/勾选实际/);
  await $('#planResult [data-map="sent"][data-key="2"]').click();
  await $('#planAnswer .planMove').first().waitFor({timeout:10000});
  assert.equal(await $('.planMove').count(),1);
  assert.match(await text('.planMove'),/逻各斯/);
  assert.equal(await $('.duelFoe').count(),0);
  assert.equal(await $('.dropRow .drop').count(),1);
  for(const width of [1366,1024,961,800,760,480,390,360,320]){
    await page.setViewportSize({width,height:780});
    const fails=await page.evaluate(()=>['#atlasDialog','#routeView','#planResult'].filter(sel=>{
      const a=document.querySelector(sel);return a.scrollWidth>a.clientWidth+1;
    }));
    assert.deepEqual(fails,[],'宽 '+width);
  }
});

scenario('历史重构三项由玩家确认，跨局保留，分队和节点条件单独重置',async({page,$,click,text,change})=>{
  await $('#difficulty').selectOption('18');
  await click('environment');
  assert.equal(await $('#dev_atk').inputValue(),'0');
  await $('#devFull').click();
  await change('#dev_def','17');
  await $('#squadBonus').selectOption('spear20');
  assert.match(await text('#runPreview'),/攻击和生命 \+20/);
  await $('#run_cluster').check();
  assert.equal(await $('#squadBonus').inputValue(),'');
  assert.equal(await $('#squadBonus option[value=spear20]').evaluate(el=>el.disabled&&el.matches(':disabled')),true);
  await $('#squadBonus').selectOption('escort');
  await $('#inspired').selectOption('yes');
  await page.setViewportSize({width:320,height:740});
  assert.ok(await $('#modalBody').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await click('applyRun');
  await page.reload();await click('environment');
  assert.equal(await $('#dev_atk').inputValue(),'30');
  assert.equal(await $('#dev_def').inputValue(),'17');
  assert.match(await text('#runPreview'),/魂灵护送 II/);
  await click('applyRun');await click('reset');await click('confirmReset');
  await click('environment');
  assert.equal(await $('#dev_hp').inputValue(),'30');
  assert.equal(await $('#dev_def').inputValue(),'17');
  assert.equal(await $('#squadBonus').inputValue(),'');
  assert.equal(await $('#inspired').inputValue(),'');
  await $('#devEmpty').click();
  assert.equal(await $('#dev_hp').inputValue(),'0');
});

scenario('局内年代影响费用，复盘可还原，新局只保留重构常驻加成',async ({page,$,click,text,metrics,change})=>{
  await $('#difficulty').selectOption('18');await change('#cost','10');await click('environment');
  await $('#run_age').selectOption('金融');await $('#run_confusion').check();
  await $('#run_tech').check();await $('#run_cluster').check();
  assert.match(await text('#runPreview'),/单人费用 \+8/);
  await click('applyRun');assert.equal((await metrics())[1],'8');
  assert.match(await text('#tactics'),/首选需 18 费/);
  await click('outcome','pass');await click('submitRun','pass');
  await click('reset');await click('confirmReset');
  assert.equal((await metrics())[1],'6');
  await page.reload();await click('history');await click('replay','0','#entries');
  assert.equal((await metrics())[1],'8');assert.match(await text('#tactics'),/首选需 18 费/);
});
scenario('开局计时能校准、倍速和暂停，结束后可从起点再看',async ({page,$,click,text})=>{
  await click('clock');assert.equal(await $('#clockBins button').count(),18);
  await click('seek','30','#clockBins');
  assert.equal(await text('#clockTime'),'00:30');assert.match(await text('#clockRows'),/猎狗 ×2/);
  await click('speed');assert.equal(await text('#tickSpeed'),'2×');
  await click('tick');await page.waitForFunction(()=>document.getElementById('clockTime').innerText!=='00:30');
  await click('tick');assert.equal(await text('#tickToggle'),'继续');
  await $('#clockRange').fill('90');assert.match(await text('#clockRows'),/参考结束/);
  await click('tick');assert.equal(await text('#tickToggle'),'暂停');
  await page.keyboard.press('Escape');await click('clock');assert.equal(await text('#clockTime'),'00:00');
  await page.setViewportSize({width:320,height:630});
  assert.ok(await $('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
});
scenario('终结系列可同时持有且叠加起手费用',async ({click,$,text,change})=>{
  await change('#cost','8');await click('relics');await $('#qrel').fill('终结');
  await click('toggleRelic','终结的骨架');await click('toggleRelic','终结的躯体');
  await $('#doneRel').click();
  assert.equal(await $('#relics .item').count(),2);
  assert.match(await text('#tactics'),/还差 2 费/);
});
scenario('预设只填未知标签，撤下干员会清除推断并保留用户手动指定的缺口',async ({$,action,click,text,page})=>{
  for(let i=0;i<2;i++)await click('cycle','对空','#team');
  await click('roster');await $('#qop').fill('玛恩纳');
  assert.equal(await $('#opList .item').count(),1);
  await click('operator','玛恩纳');assert.match(await text('#opSummary'),/保留缺项/);
  await click('applyRoster');
  const role=t=>action('cycle',t,'#team').getAttribute('class');
  assert.match(await role('对空'),/no/);assert.match(await role('爆发'),/yes/);
  await page.reload();await click('roster');await click('operator','玛恩纳');await click('applyRoster');
  assert.match(await role('对空'),/no/);assert.equal(await role('爆发'),'');
  await click('clearRoles');assert.equal(await role('对空'),'');
});
scenario('开局滑块能处理就绪过晚、无技能增量和有效完整窗口',async({$,click,text})=>{
  await click('sandbox');assert.equal(await $('#pResult .spark i').count(),36);
  await $('#pready').fill('60');await $('#pduration').fill('40');
  assert.match(await text('#pResult'),/放不下/);
  await $('#pready').fill('0');await $('#pextra').fill('0');
  assert.match(await text('#pResult'),/无需提前/);
  await $('#prate').fill('0');await $('#pextra').fill('3');
  assert.match(await text('#pResult'),/建议试算/);
});
scenario('选关分享只传公开关卡信息，能还原两条路线',async ({$,page,click,text})=>{
  await $('#difficulty').selectOption('16');await click('mode','hard','#brief');
  await click('cycle','对空','#team');
  await click('compare');await click('chooseOther','公害');
  await click('share');const link=new URL(await $('#shareUrl').inputValue());
  assert.deepEqual([...new URLSearchParams(link.hash.slice(1)).keys()],['stage','n','hard','vs']);
  await $('#modal [aria-label="关闭"]').click();
  await click('clearOther');await click('mode','normal','#brief');
  await page.goto(url+link.hash);await $('#comparison').waitFor();
  assert.match(await text('#comparison'),/公害/);
  assert.equal(await $('#brief.hard').count(),1);
  assert.equal(await $('#difficulty').inputValue(),'16');
});
scenario('搜索关名与敌人、楼层筛选、普通和紧急的敌人及时间表', async ({page, $, click, text, metrics}) => {
  await page.keyboard.press('/');
  assert.equal(await $('#query:focus').count(), 1);
  await $('#query').fill('没有这样的关卡');
  assert.ok(await $('#list .empty').isVisible());
  await $('#query').fill('萨卡兹狙击手');
  await click('stage', '坏邻居', '#list');
  assert.deepEqual((await metrics()).slice(0, 3), ['10', '5', '21']);
  assert.equal(await $('#timing .bar').count(), 18);
  await click('mode', 'hard', '#brief');
  assert.equal((await metrics())[2], '20');
  assert.match(await text('#intel'), /残党萨克斯手/);
  assert.match(await text('#tactics'), /紧急变化/);
  assert.ok(await $('#timing').isVisible());
  assert.match(await text('#timing'), /紧急/);
  await click('mode', 'normal', '#brief');
  assert.ok(await $('#timing').isVisible());
  await $('#query').fill('');
  await click('floor', '首领');
  assert.equal(await $('#list [data-v="坏邻居"]').count(), 0);
  await click('stage', '守望的河水', '#list');
  assert.equal(await $('#brief [data-action="mode"]').count(), 0);
  await $('#query').fill('不容 拒绝');
  await click('stage', '不容拒绝', '#list');
  const before = (await metrics())[3];
  await $('#depth').selectOption('7');
  assert.notEqual((await metrics())[3], before);
});

scenario('仅含标点的特殊关名也可精确查找', async ({$, click, text}) => {
  await $('#query').fill('「」');
  assert.equal(await $('#list .stage').count(), 1);
  await click('stage', '「」', '#list');
  assert.equal(await text('#stageName'), '「」');
});

scenario('修改费用后，无须先移出焦点即可单击阵容标签', async ({$, click, action}) => {
  await $('#cost').fill('19');
  await click('cycle', '阻挡', '#team');
  assert.match(await action('cycle', '阻挡', '#team').innerText(), /✓/);
  assert.equal(await $('#cost').inputValue(), '19');
});

scenario('切换难度、阵容三态、起手费用与配置持久化', async ({page, $, click, action, metrics, text, change}) => {
  await $('#difficulty').selectOption('9');
  assert.equal((await metrics())[1], '6');
  for (const symbol of ['✓', '−', '?']) {
    await click('cycle', '阻挡', '#team');
    assert.ok((await action('cycle', '阻挡', '#tactics').innerText()).startsWith(symbol));
  }
  await change('#cost', '19');
  await click('cycle', '回费', '#tactics');
  await click('cycle', '回费', '#team');
  assert.match(await text('#tactics'), /起手费用有缺口/);
  await page.reload();
  assert.equal(await $('#difficulty').inputValue(), '9');
  assert.equal(await $('#cost').inputValue(), '19');
  assert.match(await text('#tactics'), /优先考虑绕行/);
  await click('clearRoles');
  assert.equal(await $('#team .roles .no').count(), 0);
});

scenario('收藏品增删、强化版互斥、源石锭加成', async ({$, click, metrics, text, change}) => {
  await click('relics');
  await $('#qrel').fill('人偶之家');
  await click('toggleRelic', '人偶之家');
  await $('#qrel').fill('精选兽肉罐头');
  assert.equal(await $('#relicPick [data-action="toggleRelic"]').count(),1);
  await $('#allTiers').check();
  assert.equal(await $('#relicPick [data-action="toggleRelic"]').count(),4);
  await click('toggleRelic', '精选兽肉罐头-α');
  await click('toggleRelic', '精选兽肉罐头-β');
  await $('#qrel').fill('金酒之杯');
  await click('toggleRelic', '金酒之杯');
  assert.match(await text('#doneRel'), /已选 3 件/);
  await $('#doneRel').click();
  assert.equal((await metrics())[0], '20');
  assert.doesNotMatch(await text('#relics'), /罐头-α/);
  await click('removeRelic', '人偶之家');
  assert.equal((await metrics())[0], '10');
  await change('#ore', '14');
  await $('#intel .bare').click();
  assert.match(await text('#result'), /攻速 \+14/);
  await $('#modal [aria-label="关闭"]').click();
  await $('#ore').fill('15');
  await click('removeRelic', '金酒之杯');
  assert.equal(await $('#ore').count(), 0);
});

scenario('分别选择两关的模式、交换路线与收起', async ({$, click, text}) => {
  await $('#query').fill('坏邻居');
  await click('stage', '坏邻居', '#list');
  await click('compare');
  assert.equal(await $('#stagePick [data-v="坏邻居"]').count(), 0);
  await $('#qstage').fill('公害');
  await click('chooseOther', '公害');
  await click('otherMode', 'hard');
  assert.ok(await $('#timing').isVisible());
  await click('swap');
  assert.equal(await text('#stageName'), '公害');
  assert.ok(await $('#brief.hard').isVisible());
  assert.ok(await $('#timing').isVisible());
  assert.match(await text('#timing'), /紧急/);
  assert.deepEqual(await $('#comparison .item > b').allTextContents(), ['公害', '坏邻居']);
  await click('clearOther');
  assert.ok(await $('#comparison').isHidden());
  assert.equal(await $('#list .stage.on').getAttribute('data-v', {timeout: 500}), '公害');
});

scenario('交换再返回保留自选层数和倍率', async ({$, click, metrics, text}) => {
  await $('#query').fill('时光凯旋');
  await click('stage', '时光凯旋', '#list');
  await $('#depth').selectOption('7');
  const multiplier = (await metrics())[3];
  await click('compare');
  await click('chooseOther', '坏邻居');
  await click('swap');
  assert.equal(await text('#stageName'), '坏邻居');
  await click('swap');
  assert.equal(await $('#depth').inputValue(), '7');
  assert.equal((await metrics())[3], multiplier);
});

scenario('单体试算按首击为零秒计算，校验输入并切换目标', async ({page, $, click, text}) => {
  await $('#difficulty').selectOption('1');
  await $('#intel').getByRole('button', {name: '猎狗', exact: true}).click();
  assert.match(await text('#modalBody'), /血量 697/);
  await $('#kind').selectOption('true');
  await $('#atk').fill('100');
  await $('#interval').fill('0.5');
  await $('#count').fill('2');
  assert.match(await text('#result'), /4 次攻击\s+约 1\.50 秒/);
  await $('#atk').fill('1000');
  assert.match(await text('#result'), /1 次攻击\s+约 0\.00 秒/);
  await $('#count').fill('1.5');
  assert.match(await text('#result'), /有效数值/);
  await $('#count').fill('2');
  const target = await $('#unit').inputValue();
  await click('simNext');
  assert.notEqual(await $('#unit').inputValue(), target);
  await click('simPrev');
  assert.equal(await $('#unit').inputValue(), target);
  await page.keyboard.press('Escape');
  assert.ok(await $('#modal').isHidden());
});


function trips($){
  return (key,value)=>$('[data-trip="'+key+'"]'+(value?'[data-value="'+value+'"]':'')).first().click();
}
scenario('双王转四从开局到结算，关卡复盘和整局档案相互独立，备份幂等',async({page,$,click,text})=>{
  const trip=trips($);
  const stats=()=>text('.tripStat[data-target="24"]');
  await page.evaluate(()=>{location.hash='goal=24';});
  await $('#voyage').waitFor();
  assert.equal(await $('#voyage [data-trip=choice].selected').getAttribute('data-value'),'24');
  assert.match(await stats(),/暂无登记/);
  await trip('start','live');await trip('begin');
  await page.evaluate(()=>{location.hash='goal=2';});
  await page.waitForFunction(()=>location.hash==='');
  assert.equal(await $('#voyage [data-trip=choice].selected').getAttribute('data-value'),'24');
  await $('#trip-floor').selectOption('5');
  await trip('item','片瓣');await trip('item','巴别塔誓言');
  await $('#trip-thought').fill('1');await $('#trip-thought').press('Tab');
  assert.match(await text('.tripSteps'),/还差 1 缕/);
  assert.match(await stats(),/1 进行中/);
  assert.equal(await $('[data-trip=choice][data-value="2"]').isDisabled(),true);
  await trip('item','阿纳萨羯磨');await trip('stage','朝谒');
  assert.equal(await $('#difficulty').inputValue(),'18');
  assert.match(await text('#intel'),/托生莲座/);
  await $('#routes').getByRole('button',{name:'查看路线'}).click();
  assert.equal(await $('#routeView .seatAlert').count(),10);
  await $('#routeView [data-xy="390"]').click();
  assert.match(await text('#routeView .tileInfo'),/莲座接触/);
  await $('#atlasDialog [data-map=close]').click();
  await click('outcome','pass');await $('#tookPlan').check();
  await $('#note').fill('private note');await click('submitRun');
  await page.reload();await trip('go');
  assert.match(await text('.tripNext'),/授法/);
  await trip('stage','授法');await click('outcome','pass');await click('submitRun');await trip('go');
  await trip('finish');await $('#trip-result').selectOption('four');
  assert.match(await text('#trip-check'),/符合/);
  await trip('end');
  assert.match(await stats(),/1 \/ 1/);
  assert.match(await stats(),/参考站位 1 局/);
  assert.match(await text('.tripStat[data-target="4"]'),/暂无登记/);
  const raw=await download(page,trip,'export','.json');
  const {trips:items}=JSON.parse(raw);
  assert.deepEqual(items[0].events.map(e=>e.name),['朝谒','授法']);
  assert.deepEqual(items[0].events.map(e=>e.planned),[true,false]);
  assert.equal(raw.includes('private note'),false);
  await trip('erase');await trip('eraseAll');assert.match(await stats(),/暂无/);
  await upload(page,trip,raw,'新增 1 局');
  await upload(page,trip,raw,'新增 0 局');
  assert.match(await stats(),/1 \/ 1/);
  items[0].result='quit';
  await upload(page,trip,Buffer.from(JSON.stringify({rogueLensTrips:1,trips:items})),'冲突');
  assert.match(await stats(),/1 \/ 1/);
  await $('nav [data-screen=log]').click();
  assert.equal(await $('#entries .item').count(),2);
  assert.match(await text('#entries'),/private note/);
});
scenario('窄窗路径、练习、关卡误记、非 N18 隔离和待核结局',async({page,$,click,text})=>{
  const trip=trips($);
  await page.setViewportSize({width:320,height:780});
  await $('nav [data-screen=voyage]').click();
  await trip('choice','4');await trip('start','practice');await trip('begin');
  await trip('item','滚动先祖');await trip('item','阿纳萨羯磨');
  assert.match(await text('.tripMini'),/思维矫正/);
  assert.equal(await page.evaluate(()=>document.body.scrollWidth),320);
  await trip('pair');assert.match(await text('#comparison'),/洞天福地/);
  await $('#difficulty').selectOption('14');
  await click('outcome','fail');assert.equal(await $('#joinTrip').count(),0);
  await click('submitRun');await trip('go');
  assert.match(await text('.tripHistory'),/还没有/);
  await trip('restore');await trip('stage','思维矫正');
  await click('outcome','pass');await click('submitRun');await trip('go');
  await trip('undo');await trip('confirmUndo');
  assert.match(await text('.tripHistory'),/还没有/);
  await trip('finish');await $('#trip-result').selectOption('four');
  assert.match(await text('#trip-check'),/待核/);await trip('end');
  assert.match(await text('.tripStat[data-target="4"]'),/暂无登记/);
  await trip('start','live');await trip('begin');
  await trip('finish');await $('#trip-result').selectOption('quit');await trip('end');
  assert.match(await text('.tripStat[data-target="4"]'),/1 放弃/);
  await trip('start','live');await trip('begin');
  await trip('finish');await $('#trip-result').selectOption('four');await trip('end');
  const results=await text('.tripStat[data-target="4"]');
  assert.match(results,/0 \/ 2/);assert.match(results,/1 待核/);
});

async function download(page, click, action, ext) {
  const [file] = await Promise.all([page.waitForEvent('download'), click(action)]);
  assert.ok(file.suggestedFilename().endsWith(ext));
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function upload(page, click, buffer, expected) {
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), click('import')]);
  await picker.setFiles({ name: 'fixture.json', mimeType: 'application/json', buffer });
  await page.locator('#toast').filter({hasText: expected}).waitFor();
}

scenario('记录与复盘、筛选、删除、JSON 恢复和去重、CSV 字段转义', async ({page, $, click, text, change}) => {
  const note = '第一波，等 "猎狗" <到位> 再开技能';
  await click('mode', 'hard', '#brief');
  await click('cycle', '阻挡', '#team');
  await change('#cost', '17');
  await click('relics');
  await click('toggleRelic', '人偶之家');
  await $('#doneRel').click();
  await click('outcome', 'fail');
  await $('#reason').selectOption('技能时机');
  await $('#note').fill(note);
  await click('submitRun');
  assert.ok((await text('#tactics')).includes(note));
  await click('stage', '公害', '#list');
  await click('outcome', 'pass');
  await click('submitRun');
  await click('reset');
  await click('confirmReset');
  assert.equal(await $('#relics .item').count(), 0);
  await page.reload();
  await $('#query').fill('公害');
  await click('history');
  const totals = () => $('#log .grid3 b').allTextContents();
  assert.deepEqual(await totals(), ['2', '1', '1']);
  await $('#historyFilter').selectOption('坏邻居');
  assert.equal(await $('#entries .item').count(), 1);
  const data = await download(page, click, 'export', '.json');
  assert.equal(JSON.parse(data).records.length, 2);
  assert.equal(JSON.parse(data).records[1].note, note);
  const csv = await download(page, click, 'csv', '.csv');
  assert.ok(csv.toString().includes('第一波，等 ""猎狗"" <到位> 再开技能'));
  await click('delete', null, '#entries');
  await click('confirmDelete');
  assert.deepEqual(await totals(), ['1', '1', '0']);
  await upload(page, click, Buffer.from('{"rogueLens":1,"records":[{}]}'), '备份无效');
  assert.deepEqual(await totals(), ['1', '1', '0']);
  await upload(page, click, data, '新增 1 条');
  await upload(page, click, data, '新增 0 条');
  assert.deepEqual(await totals(), ['2', '1', '1']);
  await $('#historyFilter').selectOption('坏邻居');
  await click('replay', null, '#entries');
  assert.equal(await text('#stageName'), '坏邻居');
  assert.equal(await $('#cost').inputValue(), '17');
  assert.equal(await $('#team .roles .yes').count(), 1);
  assert.ok(await $('#brief.hard').isVisible());
  assert.match(await text('#relics'), /人偶之家/);
  assert.match(await text('#record'), /当前 1 场/);
  assert.equal(await $('#list .stage.on').getAttribute('data-v', {timeout: 500}), '坏邻居');
  await click('mode', 'normal', '#brief');
  assert.match(await text('#record'), /暂无同条件样本/);
});

scenario('同条件满十场才展示个人历史比例，切换难度后隔离样本', async ({page, $, click, text}) => {
  await click('history');
  const records = Array.from({length: 10}, (_, i) => ({
    name: '坏邻居', d: 15, hard: false, depth: 1, win: i < 7,
    when: 1700000000000 + i, relics: [], roles: {}, cost: 0, ore: 0
  }));
  const backup = Buffer.from(JSON.stringify({rogueLens: 1, records}));
  await upload(page, click, backup, '新增 10 条');
  await $('[data-screen="play"]').click();
  assert.match(await text('#record'), /历史通过率 70%.*95% 区间/);
  await $('#difficulty').selectOption('14');
  assert.match(await text('#record'), /暂无同条件样本/);
  await click('history');
  await click('delete', '0', '#entries');
  await click('confirmDelete');
  await $('[data-screen="play"]').click();
  await $('#difficulty').selectOption('15');
  assert.match(await text('#record'), /当前 9 场/);
  assert.doesNotMatch(await text('#record'), /95% 区间/);
});

scenario('窄窗、平板、桌面布局与移动端查找', async ({page, $, click, text}) => {
  const overflow = [];
  for (const width of [1440, 1130, 961, 960, 768, 700, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    assert.equal(await $('.catalog').isVisible(), width > 960);
    assert.equal(await $('.mobile [data-action="find"]').isVisible(), width <= 960);
    assert.equal(await $('.mobile [data-action="team"]').isVisible(), width <= 700);
    const excess = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (excess > 1) overflow.push({ width, excess });
  }
  await click('find');
  await $('#qstage').fill('安全检查');
  await click('stage', '安全检查', '#stagePick');
  assert.equal(await text('#stageName'), '安全检查');
  await click('team');
  await page.waitForFunction(() => {
    const top = document.getElementById('team').getBoundingClientRect().top;
    return top >= 0 && top < innerHeight;
  });
  await page.keyboard.press('/');
  assert.ok(await $('#qstage').isVisible());
  await page.keyboard.press('Escape');
  assert.ok(await $('#modal').isHidden());
  assert.deepEqual(overflow, []);
});

scenario('双王转场独立示例能换地图、校时、传入本局且不污染战绩',async({page,$,text})=>{
  page.setDefaultTimeout(12000);
  const saved=()=>page.evaluate(()=>['rl2:state','rl2:log'].map(k=>localStorage.getItem(k)));
  const before=await saved();
  const ready=()=>$('#crownBoard[open][data-busy=false] #cReading').waitFor();
  const cmd=(k,v)=>$('#crownBoard [data-cmd="'+k+'"]'+(v==null?'':'[data-value="'+v+'"]')).click();
  const set=k=>$('[data-param="'+k+'"]');
  await page.goto(url+'#demo=crown');
  await ready();
  assert.match(await text('#cCompare'),/G8↑/);
  assert.match(await text('#cCompare'),/84\.1 秒/);
  assert.match(await text('#cPage'),/共 121 费/);
  assert.equal(await $('.cChoices button').count(),4);
  assert.equal(await $('.cStep').count(),7);
  await cmd('exit','1');
  assert.match(await text('.cCaption'),/已撤回/);
  assert.match(await text('#cOffset'),/\+17\.37s/);
  await cmd('policy','3');
  assert.match(await text('#cCompare'),/102\.93 秒/);
  assert.equal(await $('.cStep').count(),5);
  await cmd('policy','0');
  await cmd('jump','0');
  assert.match(await text('#cOffset'),/\+10\.97s/);
  assert.match(await text('#cReading'),/10%/);
  await cmd('side','base');
  assert.equal(await $('.cStep').count(),5);
  await cmd('side','chosen');
  await cmd('who','4');
  assert.match(await text('.cCaption'),/逻各斯/);
  await cmd('tab','waves');
  assert.match(await text('#cPage'),/5,000/);
  await cmd('map','魂灵朝谒');await ready();
  assert.match(await text('#cCompare'),/E11←/);
  assert.match(await text('#cPage'),/38/);
  await cmd('tab','opts');
  await set('karma').check();await ready();
  assert.equal(await set('protect').inputValue(),'2');
  await cmd('tab','moves');
  assert.match(await text('#cCompare'),/309,001/);
  await cmd('policy','2');
  assert.match(await text('#cPage'),/避开莲座/);
  assert.match(await text('#cPage'),/输出从 1 人减到 0 人/);
  await cmd('tab','opts');
  await set('confusion').check();await ready();
  await cmd('tab','waves');
  assert.match(await text('#cBands'),/阿纳萨羯磨/);
  assert.match(await text('#cPage'),/裹骸死士 ×11/);
  assert.match(await text('#cPage'),/托生莲座/);
  await cmd('tab','moves');
  await page.setViewportSize({width:350,height:640});
  for(const k of ['#crownBoard','.cBody','#cVisual','#cPage','#cReading']){
    assert.equal(await $(k).evaluate(n=>n.scrollWidth<=n.clientWidth+2),true,k);
  }
  await cmd('source');await ready();
  assert.match(await text('#cPage'),/本局还没有干员/);
  assert.doesNotMatch(await text('#cBands'),/独立示例|阿纳萨羯磨/);
  await cmd('close');
  assert.deepEqual(await saved(),before);
  await page.goto(url+'#stage='+encodeURIComponent('朝谒')+'&n=18');
  await $('#routes [data-action=crownLab]:not([data-v])').click();
  await ready();
  assert.match(await text('#cBands'),/本局试算/);
  await page.keyboard.press('Escape');
  await $('#crownBoard').waitFor({state:'hidden'});
  assert.equal(await $('#crownBoard .cSteps').count(),0);
});

scenario('二转四链接独立试算保人代价和撤退时钟，关闭后回到本局',async({page,$,text})=>{
  page.setDefaultTimeout(22000);
  const ready=()=>$('#crownBoard[open][data-busy=false] #cReading').waitFor();
  await page.goto(url+'#demo=relay');await ready();
  assert.match(await text('#cBands'),/阿纳萨羯磨/);
  assert.match(await text('#cCompare'),/98,927/);
  assert.match(await text('#cPage'),/输出从 3 人减到 1 人/);
  const button=$('.cWithdraw').last();
  assert.match(await button.innerText(),/避开莲座/);
  await button.click();assert.match(await text('.cCaption'),/已撤回/);
  await $('#crownBoard [data-cmd=tab][data-value=opts]').click();
  const protect=$('[data-param=protect]');
  assert.equal(await protect.inputValue(),'6');
  await protect.selectOption('0');await ready();
  assert.match(await text('#cCompare'),/61,468/);
  await $('#crownBoard [data-cmd=source]').click();await ready();
  assert.doesNotMatch(await text('#cBands'),/阿纳萨羯磨/);
  await $('#crownBoard [data-cmd=close]').click();
});

scenario('真伤页定位重构体、回台与备用技能时刻，换人风险可以展开对照',async({page,$,text})=>{
  page.setDefaultTimeout(40000);
  await page.goto(url+'#demo=truth');
  const ready=()=>$('#crownBoard[open][data-busy=false] #cReading').waitFor();
  const cmd=(k,v)=>$('#crownBoard [data-cmd="'+k+'"][data-value="'+v+'"]').click();
  const jump=t=>$('#cPage [data-cmd=moment]').filter({hasText:t+' 秒'}).first().click();
  await ready();
  assert.match(await text('#cBands'),/阿纳萨羯磨/);
  assert.match(await text('#cCompare'),/H8↑/);
  assert.match(await text('#cCompare'),/139.53 秒/);
  const times=await $('#cJump button').evaluateAll(bs=>bs.map(b=>Number(b.dataset.value)));
  assert.deepEqual(times,times.slice().sort((a,b)=>a-b));
  assert.match(await text('.cReason summary'),/首钩落空.+259,902/);
  await $('.cReason summary').click();
  assert.match(await text('.cReason p'),/六成/);
  assert.equal(await $('#cMap .cBossLabel').count(),1);
  await cmd('policy','1');
  assert.match(await text('.cReason summary'),/300,842/);
  await cmd('policy','0');
  const tokens=$('.cToken');
  assert.equal(await tokens.count(),3);
  assert.match(await tokens.first().innerText(),/40s.*?F7/s);
  await tokens.first().click();
  assert.match(await text('.cCaption'),/Mon3tr.*G9←/);
  assert.match(await text('#cOffset'),/\+40s/);
  assert.equal(await $('#cMap .pin.core').count(),1);
  await cmd('tab','truth');
  assert.match(await text('#cPage'),/32 击 · 4 次治疗回技/);
  assert.match(await text('#cPage'),/56.55 秒/);
  await jump('53.87');
  assert.match(await text('#cOffset'),/\+64.83s/);
  assert.match(await text('.cCaption'),/Mon3tr.*F7/);
  assert.equal(await $('#cMap .pin.core').count(),0);
  assert.equal(await $('#cMap .pin.home').count(),1);
  await jump('68.87');
  assert.equal(await $('#cMap .pin.core').count(),1);
  assert.match(await $('#cMap .pin.core title').textContent(),/G8/);
  await jump('78.87');
  assert.equal(await $('#cMap .pin.home').count(),0);
  assert.match(await text('.cCaption'),/治疗范围/);
  await page.setViewportSize({width:350,height:640});
  for(const k of ['#crownBoard','.cBody','#cPage','#cVisual']){
    assert.ok(await $(k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),k);
  }
  await cmd('tab','opts');
  assert.ok(await $('[data-param=evade]').isChecked());
  await $('[data-param=evade]').uncheck();
  await ready();
  assert.ok(!await $('[data-param=evade]').isChecked());
  await cmd('tab','truth');
  assert.doesNotMatch(await text('#cPage'),/延后熔毁/);
  await $('#crownBoard [data-cmd=close]').click();
});

scenario('收尾示例包含 38 项、限时布防、拾取顺序和混乱时的反隐门槛',async({page,$,text})=>{
  page.setDefaultTimeout(40000);
  await page.goto(url+'#demo=finish');
  const ready=()=>$('#crownBoard[open][data-busy=false] #eSeek').waitFor();
  const action=(k,v)=>$('[data-end="'+k+'"]'+(v==null?'':'[data-ev="'+v+'"]')).first().click();
  const field=(key,id)=>$('#e_'+key).selectOption(String(id));
  const tab=id=>$('#cNav [data-value="'+id+'"]').click();
  await ready();
  assert.match(await text('.eHead'),/预计开场 230.5 秒/);
  assert.match(await text('#eReading'),/受保护 11/);
  assert.match(await text('.eCompare'),/7,240/);
  assert.match(await text('.eCompare'),/G6↑/);
  assert.equal(await $('#eMap .eHalo').count(),1);
  await field('form','逻各斯/skill');
  assert.match(await text('.eLedger'),/冷却 57.7 秒.*72.7s/);
  await field('form','阿米娅/skill');
  assert.match(await text('.cNote.amber'),/目标已离场/);
  await $('[data-scope=manual]').check();
  assert.match(await text('.eCompare'),/30 秒/);
  await $('#e_rate').fill('20000');await $('#e_rate').press('Tab');
  assert.match(await text('.eCalc'),/8,109/);
  await action('page','facts');await action('sample');
  assert.match(await text('#eStats'),/31.2 – 31.33/);
  await action('order','reverse');await action('page','table');
  assert.equal(await $('.eRoster button').count(),38);
  await $('.eRoster button').first().click();assert.match(await text('#eOffset'),/开场/);
  await field('key','fixed');await action('page','table');
  assert.equal(await $('.eRoster button').count(),72);
  assert.equal(await $('.eRoster i').count(),48);
  await page.setViewportSize({width:350,height:664});
  for(const k of ['#crownBoard','.cBody','#eVisual','#cPage','.eRoster']){
    assert.ok(await $(k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),k);
  }
  await page.setViewportSize({width:1240,height:820});
  await tab('opts');await $('[data-param=confusion]').check();
  await $('#crownBoard[data-busy=false] [data-param=confusion]').waitFor();
  await tab('finish');await ready();
  assert.match(await text('.eAdvice'),/闪避 40%/);
  assert.match(await text('.cNote.amber'),/反隐/);
  await $('[data-scope=reveal]').check();
  assert.equal(await $('.eCompare').count(),1);
  await tab('moves');
  assert.match(await text('#cCompare'),/优先试/);
  await $('#crownBoard [data-cmd=close]').click();
});

scenario('开局挡球与剑气能校正站位、切换预算并将逐球实况带入转场',async({page,$,text,change})=>{
  page.setDefaultTimeout(30000);
  await page.goto(url+'#demo=guard');
  const ready=()=>$('#crownBoard[open][data-busy=false]').waitFor();
  const g=(k,v)=>$('[data-guard="'+k+'"]'+(v==null?'':'[data-gv="'+v+'"]')).first().click();
  const tab=k=>$('#cNav [data-value="'+k+'"]').click();
  await ready();await $('#g_event').waitFor();
  assert.match(await text('#gReading'),/18 秒 起手/);
  assert.match(await text('.gSummary'),/砾 · C7/);
  assert.equal(await $('#gMap .ghost').count(),10);
  assert.equal(await $('#gMap .side').count(),1);
  await g('step',-1);
  assert.match(await text('#gReading'),/12 秒 斩出/);
  assert.equal(await $('#gMap .cut').count(),11);
  assert.equal(await $('#g_cell').inputValue(),'H6');
  await g('mode','place');await g('at','H6');
  assert.equal(await $('#gMap .friend').count(),1);
  await g('mode','clear');await g('at','C9');
  assert.equal(await $('#gMap .cut').count(),10);
  await g('mode','inspect');await g('at','C7');
  assert.match(await text('#cPage'),/2 道/);
  await g('mode','boss');await g('at','C8');await g('dir',1);await g('step',1);
  assert.match(await text('#gVisual .eHead'),/几何估计/);
  await g('undo');await g('page','schedule');
  assert.match(await text('#cPage'),/22 \/ 32/);
  assert.equal(await $('.gTrade button').count(),4);
  await g('choice','1100');assert.match(await text('#cPage'),/13 \/ 32/);
  await g('choice','1110');
  await g('page','relay');await $('#g_orb0').selectOption('no');
  await change('#g_exitsText','25×2, 22×3');
  assert.ok(await $('#gApply').isDisabled());
  await change('#g_exitsText','25×2, 51.5×3');
  assert.match(await text('#gApply'),/50 技力和 0 次/);
  await g('apply');await ready();await tab('opts');
  assert.equal(await $('[data-param=sp]').inputValue(),'50');
  assert.equal(await $('[data-param=previous]').inputValue(),'0');
  await tab('guard');await g('page','params');await g('speed','光环');await ready();
  await g('page','params');assert.match(await text('.gTitle'),/0.1225 格/);
  await change('#g_killed','2');await ready();assert.match(await text('#gVisual'),/没有完整/);
  await tab('opts');await $('[data-cmd=reset]').click();await ready();await tab('guard');
  await g('page','params');assert.match(await text('.gTitle'),/0.175 格/);
  await page.setViewportSize({width:335,height:680});
  for(const sub of ['field','params','relay','schedule']){
    await g('page',sub);
    for(const k of ['#crownBoard','.cBody','#gVisual','#cPage','#cNav'])
      assert.ok(await $(k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),sub+' '+k);
  }
  await $('#crownBoard [data-cmd=close]').click();
});

scenario('授法送船排位、减员与清火跨两区联动，无外部请求',async({page,$,text,change})=>{
  page.setDefaultTimeout(12000);
  const button=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const cmd=(k,v)=>button(k,v).click();
  const pick=k=>$('#sermonBoard [data-sparam="'+k+'"]');
  await page.goto(url+'#demo=sermon');
  await $('#sermonBoard[open] #sNow').waitFor();
  assert.match(await text('#sStrip'),/1,709,322/);
  assert.match(await text('#sPanel'),/30\.87 秒 放/);
  assert.equal(await $('#sMap .mOrder').count(),3);
  assert.match(await text('#sMessage'),/11.03 秒/);
  await cmd('mode','lock');await cmd('cell','D9');
  assert.match(await text('#sPanel'),/168.83 秒/);
  await cmd('mode','shade');await cmd('cell','D6');
  assert.match(await text('#sPanel'),/169.9 秒/);
  await cmd('resetRow');await cmd('trip',2);
  assert.match(await text('#sPanel'),/Mon3tr\s+D7/);
  await cmd('tab','end');
  assert.equal(await $('#sMap .mOrder').count(),4);
  assert.match(await text('#sPanel'),/6 \/ 6 部署位/);
  await cmd('tab','fires');
  assert.match(await text('#sPanel'),/Mon3tr\s+E18↑/);
  assert.match(await text('#sPanel .sStats'),/治满消失\s*1 团/);
  await pick('uptime').selectOption('0.65');
  assert.match(await text('#sPanel .sStats'),/治满消失\s*0 团/);
  await pick('uptime').selectOption('1');
  await cmd('tab','crew');await cmd('lost','Mon3tr');
  await cmd('tab','end');
  assert.match(await text('#sPanel'),/已排除未送达的 Mon3tr/);
  assert.equal(await $('#sMap .mMed').count(),0);
  await cmd('tab','adds');await pick('batch').selectOption('10');
  assert.match(await text('#sPanel'),/无羁的“盛怒”/);
  assert.match(await text('#sPanel'),/190 个出场事件/);
  await pick('pause').check();
  assert.match(await text('#sPanel'),/159 个出场事件/);
  await cmd('tab','clock');await cmd('relic','锈刃-久居');
  await change('[data-sparam=stacks]','8');await cmd('fast');
  assert.match(await text('#sMessage'),/无阻挡路线/);
  await cmd('source');assert.match(await text('#sPanel'),/这趟空载/);
  await cmd('source');assert.match(await text('#sMessage'),/决战可用 7 人/);
  await page.setViewportSize({width:335,height:680});
  for(const v of ['end','fires','adds','crew','clock','ride']){
    await cmd('tab',v);
    for(const k of ['#sermonBoard','#sPanel','#sTabs','.sChart'])
      assert.ok(await $(k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),v+' '+k);
  }
  await cmd('close');
  await page.goto(url+'#stage='+encodeURIComponent('授法')+'&n=18');
  await $('#routes [data-action=sermonLab]').first().click();
  assert.match(await text('#sSource'),/本局队伍/);
  await cmd('close');
});

scenario('授法火力按真实费用和操作间隔复算，可切换队形、复测与源石锭',async({page,$,text,change})=>{
  page.setDefaultTimeout(45000);
  await page.goto(url+'#demo=quilon');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const cmd=(k,v)=>b(k,v).click();
  const ready=()=>$('#sermonBoard[data-computing=false] [data-sact=fAction]').first().waitFor();
  await ready();
  assert.match(await text('#sStrip'),/95 源石锭/);
  assert.match(await text('#sMessage'),/25\.57 秒 击倒首领 · 尚有 2 个增援 · 只算第二条生命/);
  assert.equal(await $('#sPanel [data-sact=fAction]').count(),9);
  assert.match(await text('#sPanel'),/1,709,322/);
  await cmd('fAction','3/60');
  assert.match(await text('#sfNext'),/维什戴尔 开技\s*余 0 费/);
  await cmd('fAction','2/95');
  assert.match(await text('#sNow'),/322\.37/);
  await cmd('fSide',1);
  assert.match(await text('#sMessage'),/408,688/);
  await cmd('fSide',0);
  await cmd('fPanel','test');
  assert.match(await text('#sPanel .sfCase.miss'),/5,205/);
  assert.match(await text('#sPanel .sStats'),/0 \/ 24[\s\S]+24 \/ 24/);
  await cmd('fPanel','damage');
  assert.match(await text('#sPanel'),/维娜·维多利亚[\s\S]*724,730/);
  assert.match(await text('#sPanel'),/170,932/);
  assert.match(await text('#sPanel'),/113,003/);
  await page.setViewportSize({width:335,height:740});
  for(const v of ['moves','damage','test','params']){
    await cmd('fPanel',v);
    for(const k of ['#sermonBoard','#sPanel','#sTabs','.sChart'])
      assert.ok(await $(k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),v+' '+k);
  }
  await change('[data-sparam=sf_ore]','80');
  await cmd('fRun');await ready();
  assert.match(await text('#sStrip'),/80 源石锭/);
  assert.match(await text('#sMessage'),/34\.63 秒 击倒首领/);
  await cmd('fPanel','test');
  assert.match(await text('#sPanel .sStats'),/联排击倒\s*0 \/ 24/);
  await cmd('close');
});

scenario('无忧觉收尾 · 四种安排、击倒后地图与按敌人核对，离线可用',async({page,$,text})=>{
  page.setDefaultTimeout(55000);
  await page.goto(url+'#demo=sweep');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const cmd=(k,v)=>b(k,v).click();
  await $('#sermonBoard[data-computing=false] [data-sact=fBranch]').first().waitFor();
  assert.equal(await $('#sPanel [data-sact=fBranch]').count(),4);
  assert.match(await text('#sPanel'),/5人改排[\s\S]*40\.27 秒 清掉首批[\s\S]*29\.73 秒/);
  assert.match(await text('#sPanel'),/127 费/);
  assert.equal(await $('#sPanel [data-sact=fAction]').count(),11);
  await cmd('fBranch',1);
  assert.match(await text('#sMessage'),/26\.87/);
  await cmd('fBranch',2);
  assert.match(await text('#sMessage'),/56\.8/);
  assert.equal(await $('#sPanel [data-sact=fAction]').count(),4);
  assert.match(await text('#sPanel'),/阿米娅\s*E18→[\s\S]*伊内丝\s*F21←/);
  await cmd('fAction','5/1415');
  assert.match(await text('#sMode'),/47\.17 秒/);
  assert.match(await text('#sfNext'),/阿米娅 开技/);
  assert.equal(await $('#sMap .mMob').count(),1);
  assert.equal(await $('#sMap .mBoss').count(),0);
  await cmd('fDetail','units');
  assert.equal(await $('#sPanel [data-sact=fEnemy]').count(),4);
  assert.match(await text('#sPanel'),/4\.97 秒[\s\S]*1\.4 秒/);
  await cmd('fEnemy',1);
  assert.match(await text('#sMode'),/56\.77 秒/);
  assert.equal(await $('#sMap .mMob').count(),1);
  await cmd('fTime','1704');
  assert.equal(await $('#sMap .mMob').count(),0);
  await cmd('fDetail','checks');
  assert.match(await text('#sPanel'),/两项都关闭\s*首批漏 1 个/);
  await cmd('fBranch',3);await cmd('fDetail','steps');
  assert.match(await text('#sPanel'),/163,863/);
  assert.match(await text('#sMessage'),/扣 1 点/);
  await page.setViewportSize({width:335,height:740});
  for(const v of ['steps','units','checks']){
    await cmd('fDetail',v);
    for(const k of ['#sermonBoard','#sPanel','#sTabs','.sChart'])
      assert.ok(await $(k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),v+' '+k);
  }
  await cmd('fPanel','moves');
  assert.equal(await $('#sPanel [data-sact=fAction]').count(),9);
  assert.match(await text('#sMessage'),/尚有 2 个增援/);
  await cmd('fPanel','tail');
  assert.match(await text('#sMessage'),/首批漏 1 个/);
  await cmd('close');
});

scenario('无忧觉混乱排阵 · 模型、费用校正与藏品对照，335 像素可用',async({page,$,text})=>{
  page.setDefaultTimeout(55000);
  await page.goto(url+'#demo=storm');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const cmd=(k,v)=>b(k,v).click();
  const box=k=>$('#sermonBoard [data-sparam="'+k+'"]');
  const update=async(k,n)=>{await box(k).fill(String(n));await box(k).press('Tab');};
  await $('#sermonBoard[data-computing=false] [data-sact=fPlan]').first().waitFor();
  assert.match(await text('#sStrip'),/思维混乱/);
  assert.match(await text('#sPanel'),/复测通过[\s\S]*复测通过数不代表整局胜率/);
  assert.match(await text('#sPanel'),/111 套排法/);
  assert.match(await text('#sPanel'),/47\.27 秒 清掉首批[\s\S]*29\.33 秒[\s\S]*171 费[\s\S]*24 \/ 24/);
  assert.ok(await $('#sPanel [data-sact=fPlan]').count()>=2);
  const cases=await $('#sPanel [data-sact=fAction]').count();
  assert.ok(cases>=6);
  await cmd('fPage','lag');
  assert.equal(await $('#sPanel .sgStep[data-sact]').count(),cases);
  await cmd('fAction');
  assert.match(await text('#sMode'),/无忧觉|转场|现身/);
  await cmd('fPage','units');
  assert.ok(await $('#sPanel [data-sact=fEnemy]').count()>=4);
  await cmd('fEnemy',1);
  assert.match(await text('#sPanel'),/新硎/);
  await cmd('fPage','damage');
  await cmd('fSelect',1);
  assert.match(await text('#sPanel'),/落地面板[\s\S]*潜能 6[\s\S]*专精 3/);
  await cmd('fPlan',1);
  await cmd('fPage','check');
  assert.match(await text('#sPanel'),/少 3 费[\s\S]*晚半秒/);
  assert.equal(await $('#sPanel .sfCase').count(),8);
  await cmd('fPage','items');
  assert.equal(await b('fPlan',0).getAttribute('aria-pressed'),'true');
  assert.equal(await $('#sPanel .sgItem').count(),6);
  assert.match(await text('#sPanel'),/两件都带 · 当前/);
  assert.match(await text('#sPanel'),/236,207[\s\S]*6 \/ 24[\s\S]*1 \/ 24/);
  assert.match(await text('#sStrip'),/95 源石锭/);
  await page.setViewportSize({width:335,height:740});
  for(const v of ['do','items','check','damage','units','lag']){
    await cmd('fPage',v);
    for(const k of ['#sermonBoard','#sPanel','#sTabs','.sChart'])
      assert.ok(await $(k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),v+' '+k);
  }
  await cmd('fPanel','params');
  assert.equal(await box('sf_card_0').inputValue(),'34');
  await update('sf_card_0',23);
  assert.match(await text('#sPanel'),/实填/);
  await cmd('fPrices');
  assert.equal(await box('sf_card_0').inputValue(),'34');
  await update('sf_reserve',4);
  await cmd('fRun');
  await $('#sermonBoard[data-computing=false] [data-sact=fStorm]').first().waitFor();
  assert.match(await text('#sPanel'),/可用部署位只有 2 个/);
  await cmd('close');
});

scenario('阵雷预警 · 校时、换算法、补救、虚线格和 335 像素宽的地图',async({page,$,text})=>{
  page.setDefaultTimeout(55000);
  await page.goto(url+'#demo=thunder');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const click=(k,v)=>b(k,v).click();
  const ready=()=>$('#sermonBoard[data-computing=false] .sbPick').waitFor();
  const number=async(k,n)=>{
    const q=$('#sPanel [data-sparam="'+k+'"]');
    await q.fill(String(n));await q.press('Tab');
  };
  await ready();
  assert.match(await text('#sMessage'),/首批漏 1 个/);
  assert.equal(await $('#sMap .sbMark').count(),3);
  assert.equal(await $('#sMap .sTile').count(),72);
  assert.equal(await $('#sMap .sbCross3').getAttribute('data-sv'),'D24');
  assert.match(await text('#sPanel'),/两种重叠算法得出了不同结果/);
  await click('fBView','other');
  assert.match(await text('#sMessage'),/清掉首批/);
  await click('fBView','hit');
  await click('fBTask','rescue');await ready();
  assert.match(await text('.sbAdvice'),/延后部署.*维什戴尔[\s\S]*17 秒 D24←/);
  assert.equal(await $('.sbScore b').innerText(),'8 / 12 → 12 / 12');
  await click('fBView','repair');
  assert.match(await text('#sMessage'),/43.07 秒 清掉首批/);
  await click('fBTask','survey');await ready();
  assert.equal(await $('#sPanel > .sbTable tbody tr').count(),3);
  assert.match(await text('#sPanel > .sbTable'),/59,640/);
  assert.ok(await $('#sMap .sbHigh').count()>0);
  await click('fBSample','0');
  assert.equal(await $('.sbAdvice').count(),0);
  await click('cell','H25');
  assert.match(await text('#sPanel'),/已有 3 个中心/);
  await click('fBClear');
  await click('cell','H25');await click('cell','D24');
  await b('cell','D23').press('Enter');
  assert.equal(await b('cell','D23').getAttribute('aria-pressed'),'true');
  assert.equal(await b('cell','H25').getAttribute('aria-pressed'),'true');
  await click('fBAt','1374');
  assert.equal(await $('#sMap .sbHigh').count(),0);
  assert.match(await text('#sNow'),/365 秒/);
  await click('fBMerge','once');
  await number('sf_boltTime',9.3);await number('sf_boltLag',1.5);
  assert.match(await text('#sPanel'),/预警 \+4.3 秒/);
  await click('fPanel','guide');await click('fPanel','bolt');
  assert.equal(await $('#sPanel [data-sparam="sf_boltLag"]').inputValue(),'1.5');
  assert.match(await text('#sMode'),/9.3 秒/);
  await page.setViewportSize({width:335,height:800});
  assert.ok((await b('cell','D23').boundingBox()).width>22);
  for(const k of ['#sermonBoard','#sPanel','#sTabs','.sChart'])
    assert.ok(await $(k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),k);
  await click('close');
});

scenario('历史对照 · 本地 JSON 和多账户 SQLite 分离，不覆盖实战，不向网络请求',async({page,$,text})=>{
  const {execFileSync}=require('node:child_process');
  const fixture=execFileSync('python',[require('node:path').join(__dirname,'history_fixture.py'),'512','39','63','2']);
  const panel=k=>$('#historyDesk '+k);
  const click=(kind,value)=>panel('[data-hist="'+kind+'"]'+(value==null?'':'[data-hv="'+value+'"]')).first().click();
  const snapshot=()=>page.evaluate(()=>JSON.stringify(localStorage));
  const upload=async(name,buffer)=>{
    await $('#historyFile').setInputFiles({name,buffer,mimeType:'application/octet-stream'});
    await page.waitForFunction(()=>!!document.querySelector('#hhBody .hhWarning, #hhBody .hhNav'));
  };
  const before=await snapshot();
  await page.goto(url+'#demo=history');
  await panel('.hhNav').waitFor();
  assert.match(await text('.hhBadge'),/合成演示/);
  assert.match(await text('.hhHero'),/41.7%/);
  await click('pane','openers');
  assert.match(await text('#hhBody'),/不作实战推荐/);
  await click('pane','cross');
  assert.match(await text('#hhBody'),/禁用时间匹配/);
  await click('pane','losses');await click('fail','0');
  await $('#atlasDialog[open]').waitFor();
  assert.match(await text('#atlasTitle'),/轻舟共渡.*历史试排/);
  await $('#atlasDialog [data-map="tab"][data-key="plan"]').click();
  assert.match(await text('.labConditions'),/合成演示/);
  await $('#atlasDialog [data-map="close"]').first().click();
  await page.waitForFunction(()=>document.getElementById('atlasTitle').textContent==='');
  await upload('two.db',fixture);
  assert.match(await text('#hhSet'),/档案 1 · 20 局/);
  assert.match(await text('#hhBody'),/计入 13 局得分/);
  await $('#hhSet').selectOption('1');
  assert.match(await text('.hhScope'),/19 局/);
  await click('pane','rows');await panel('.hhRow summary').first().click();
  assert.doesNotMatch(await $('#historyDesk').innerHTML(),/PRIVATE_|UNRELATED_|fixture-/);
  await upload('one.json',Buffer.from(JSON.stringify({history:{records:[{
    id:'example',modeGrade:18,startTs:1750000000,band:{id:'rogue_4_band_7'},
    success:1,lastStage:'授法',endingText:'<img src=bad>',uid:'PRIVATE_SENTINEL'
  }]}})));
  assert.match(await text('.hhBadge'),/JSON/);
  assert.match(await text('.hhHero'),/100%/);
  assert.equal(await panel('#hhSet').count(),0);
  await page.setViewportSize({width:335,height:840});
  for(const pane of ['summary','losses','openers','cross','rows']){
    await click('pane',pane);
    assert.ok(await $('#hhBody').evaluate(e=>e.scrollWidth<=e.clientWidth+1),pane);
    assert.doesNotMatch(await $('#historyDesk').innerHTML(),/PRIVATE_|src=bad/);
  }
  await upload('broken.db',fixture.subarray(0,380));
  assert.equal(await panel('.hhHero').count(),0);
  assert.match(await text('.hhWarning'),/数据库不完整/);
  await click('close');
  await page.waitForFunction(()=>!document.querySelector('#historyDesk *'));
  assert.equal(await $('#historyFile').inputValue(),'');
  assert.equal(before,await snapshot());
  await $('.tailChoices summary').click();
  assert.match(await text('.tailChoices'),/一片寂静/);
  await $('[data-trip="historic"]').first().click();
  assert.match(await text('#historyDesk'),/rogue_data.db/);
  await click('close');
});

scenario('普通 N18 推荐 γ。强制选其他档位后，难度切换只提示，确认才替换',async({page,$,click,text})=>{
  await $('#difficulty').selectOption('18')
  await click('relics')
  await $('#qrel').fill('凉拌海草')
  assert.equal(await $('#relicPick button').count(),1)
  assert.match(await text('#relicPick'),/凉拌海草-γ.*N18/)
  await $('#allTiers').check()
  assert.equal(await $('#relicPick button').count(),4)
  await click('toggleRelic','凉拌海草-β')
  await $('#doneRel').click()
  const bag=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('rl2:state')).relics)
  assert.deepEqual(await bag(),['凉拌海草-β'])
  assert.match(await text('#relics'),/改用 凉拌海草-γ/)
  await click('fixTier','凉拌海草-β')
  assert.deepEqual(await bag(),['凉拌海草-γ'])
  assert.match(await text('#relics'),/攻速\+7/)
  await $('#difficulty').selectOption('2')
  assert.deepEqual(await bag(),['凉拌海草-γ'])
  assert.match(await text('#relics'),/N2 · 1 件档位不同/)
  await click('fixTier','凉拌海草-γ')
  assert.deepEqual(await bag(),['凉拌海草'])
  assert.equal(await $('.tierNotice').count(),0)
  await click('relics')
  await $('#qrel').fill('凉拌海草-α')
  assert.equal(await $('#relicPick button').count(),1)
  assert.match(await text('#relicPick'),/凉拌海草-α/)
})

scenario('支援道具按单独一个位置替换，刷新后不叠加、保留档位和背包',async({page,$,click,text})=>{
  await click('relics')
  await $('#qrel').fill('支援道具')
  assert.equal(await $('#relicPick button').count(),6)
  await click('toggleRelic','支援起重机')
  await click('toggleRelic','支援地雷组')
  await $('#doneRel').click()
  assert.match(await text('#relics'),/3个干扰地雷/)
  assert.doesNotMatch(await text('#relics'),/起重机/)
  await page.reload()
  await $('body[data-ready="yes"]').waitFor()
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('rl2:state')).relics),['支援地雷组'])
  await click('removeRelic','支援地雷组')
  assert.doesNotMatch(await text('#relics'),/干扰地雷/)
})

scenario('藏品截图核对可撤销，切换难度后不回滚其他设置',async({page,$,click,text})=>{
  const shot=await page.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=48;canvas.height=48
    return canvas.toDataURL()
  })
  async function manual(name){
    await page.goto(url+'#demo=belt')
    await $('#reader[open]').waitFor()
    await $('#readLayout').selectOption('loot')
    await $('#pictureFile').setInputFiles({name:'empty.png',mimeType:'image/png',buffer:Buffer.from(shot.split(',')[1],'base64')})
    await $('[data-manual="0"]').fill(name)
    assert.match(await text('#mergeDetails'),/新增 1 件/)
    await $('#applyImage').click()
  }
  await manual('支援补给站')
  assert.match(await text('#relics'),/支援补给站/)
  await click('undoRelics')
  assert.doesNotMatch(await text('#relics'),/支援补给站/)
  await manual('地形图')
  assert.match(await text('#relics'),/地形图/)
  await $('#difficulty').selectOption('18')
  assert.equal(await $('[data-action=undoRelics]').count(),0)
  assert.match(await text('#relics'),/地形图/)
})

scenario('二选一独立示例比较到位、攻击和出场下界，改灵感、交换或窄窗不写回本局',async({page,$,text})=>{
  const state=()=>page.evaluate(()=>localStorage.getItem('rl2:state'))
  const snapshot=await state()
  await page.goto(url+'#demo=choice')
  await $('#trialOffers .offerVerdict').waitFor()
  assert.match(await text('.offerVerdict'),/优先铺场.*原始痕迹/)
  assert.match(await text('.offerWave'),/仁慈之触 × 6/)
  assert.match(await text('.offerWave'),/68\.73/)
  assert.equal(await $('.offerMeter').count(),2)
  await $('[data-cfg=goal]').selectOption('attack')
  assert.match(await text('.offerVerdict'),/提高锏攻击.*老近卫军之锋/)
  assert.equal(await $('.offerWave').count(),0)
  await $('[data-cfg=goal]').selectOption('start')
  await $('[data-cfg=inspiration]').selectOption('yes')
  assert.match(await text('.offerVerdict'),/到位相同/)
  await $('[data-cfg=first]').selectOption('维什戴尔')
  assert.equal(await $('[data-cfg=second]').inputValue(),'锏')
  await $('[data-cfg=inspiration]').selectOption('')
  assert.match(await text('.offerVerdict'),/先确认/)
  assert.equal(await $('.offerMeter').count(),0)
  await $('[data-mode=exchange]').click()
  assert.match(await text('.offerVerdict'),/古怪的长笛.*热水壶/)
  assert.equal(await $('.offerCard').count(),10)
  await page.setViewportSize({width:335,height:745})
  assert.ok(await page.evaluate(()=>['#modal','.offerTools','.offerList','.offerFields'].every(q=>{
    const el=document.querySelector(q)
    return el.scrollWidth<=el.clientWidth+1
  })))
  assert.equal(await $('#saveOffer button').count(),0)
  assert.equal(await state(),snapshot)
})

scenario('取舍手填候选可修正未知名，确认只加入选择的一边',async({page,$,click,text})=>{
  await click('offers')
  await $('[data-side="0"]').fill('constructor')
  assert.equal(await $('[data-side="0"]').getAttribute('aria-invalid'),'true')
  await $('[data-side="1"]').fill('原始痕迹')
  assert.equal(await $('#saveOffer button').count(),1)
  await $('[data-side="0"]').fill('红色蝴蝶结')
  assert.equal(await $('#saveOffer button').count(),2)
  assert.match(await text('.offerList'),/希望 \+2/)
  await $('#saveOffer button').first().click()
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('rl2:state')).relics),['红色蝴蝶结'])
  await click('offers')
  await $('[data-side="0"]').fill('红色蝴蝶结')
  assert.match(await text('.offerList'),/背包已有/)
  assert.equal(await $('#saveOffer button').count(),0)
})

scenario('奖励识图只允许明确收下一件，低分核名后仍需点选，交换页不接受结局物品',async({page,$,text,click})=>{
  const data=await page.evaluate(()=>{
    // Isolate the UI from model scores and artwork. Pixel replay is a separate test.
    window.LensBelt.find=()=>({boxes:[[0,0,40,40],[50,0,40,40],[100,0,40,40],[150,0,40,40]],gain:1})
    window.LensOffer.find=()=>({kind:window.offerKind||'choice',boxes:[[0,0,64,64],[64,0,64,64]]})
    window.LensVision.identifyRelic=(m,e,img,rect)=>({
      accepted:!!rect[0],reason:'复核',items:[{name:rect[0]?'原始痕迹':'老近卫军之锋',score:.92}]
    })
    const canvas=document.createElement('canvas')
    canvas.width=320;canvas.height=160
    return canvas.toDataURL('image/png').split(',')[1]
  })
  const upload=async mode=>{
    await click('picture','belt','#relics')
    await $('#readLayout').selectOption(mode)
    await $('#pictureFile').setInputFiles({name:'icons.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})
    await $('#offerComparison .offerVerdict').waitFor()
  }
  await upload('loot')
  assert.equal(await $('#readLayout').inputValue(),'offers')
  assert.ok(await $('#stashFrame').isHidden())
  assert.ok(await $('#applyImage').isDisabled())
  assert.equal(await $('#candidates input[type="radio"]:checked').count(),0)
  assert.match(await text('#offerComparison'),/待核对的名称/)
  await $('[data-select="0"]').selectOption('老近卫军之锋')
  assert.ok(await $('#applyImage').isDisabled())
  await $('[data-check="0"]').check()
  await $('[data-check="1"]').check()
  assert.equal(await $('#candidates input[type="radio"]:checked').count(),1)
  assert.match(await text('#applyImage'),/只加入「原始痕迹」/)
  await $('#applyImage').click()
  const bag=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('rl2:state')).relics)
  assert.deepEqual(await bag(),['原始痕迹'])
  await page.evaluate(()=>{window.offerKind='exchange'})
  await upload('offers')
  await $('[data-correct="0"]').click()
  await $('[data-manual="0"]').fill('片瓣')
  assert.ok(await $('#applyImage').isDisabled())
  assert.match(await text('#applyImage'),/不可交换/)
  await $('[data-manual="0"]').fill('古怪的长笛')
  assert.match(await text('#offerComparison'),/已结算项/)
  await $('#applyImage').click()
  assert.deepEqual((await bag()).sort(),['古怪的长笛','原始痕迹'].sort())
  await click('undoRelics')
  assert.deepEqual(await bag(),['原始痕迹'])
})

scenario('压血示例可切换套装和优先属性，丢失条件时不保留上次的建议',async({page,$,text})=>{
  const saved=()=>page.evaluate(()=>localStorage.getItem('rl2:state'))
  const state=await saved()
  await page.goto(url+'#demo=life')
  const set=label=>$('[data-life-set="'+label+'"]').click()
  assert.match(await text('.offerVerdict'),/选「诸王的冠冕」/)
  assert.deepEqual(await $('.offerMeter b').allTextContents(),['1598','1022'])
  assert.match(await text('.offerList'),/6 个不同职业，攻击 \+60%/)
  assert.match(await text('.lifeHint .on'),/祭器（三件套）/)
  await set('1/3')
  assert.match(await text('.lifeHint .off'),/旗帜/)
  await set('2/3')
  assert.match(await text('.offerVerdict'),/选「老蒲扇」/)
  assert.deepEqual(await $('.offerMeter b').allTextContents(),['639','1022'])
  await set('2/2')
  assert.match(await text('.lifeHint .on'),/旗帜/)
  await $('#offerNow').fill('6')
  assert.match(await text('.lifeHint'),/超过上限/)
  assert.match(await text('.offerVerdict'),/先核对/)
  assert.equal(await $('.offerMeter').count(),0)
  await $('#offerNow').fill('')
  assert.equal(await $('.offerCard.favorable').count(),0)
  await set('1/1')
  await $('#offerShield').selectOption('')
  assert.match(await text('.lifeHint .todo'),/湖中神盾/)
  assert.equal(await $('.offerCard.favorable').count(),0)
  await $('#offerShield').selectOption('no')
  await $('[data-side="0"]').fill('长生者之证')
  await $('[data-cfg=goal]').selectOption('hp')
  assert.match(await text('.offerVerdict'),/生命相同/)
  await $('[data-immediate]').check()
  assert.match(await text('.offerVerdict'),/生命相同/)
  assert.match(await text('.offerList'),/7\/7/)
  assert.match(await text('.offerList'),/上限和当前生命各加 6/)
  await $('[data-cfg=goal]').selectOption('speed')
  assert.match(await text('.offerVerdict'),/提高伊内丝攻速.*老蒲扇/)
  assert.deepEqual(await $('.offerMeter b').allTextContents(),['130','180'])
  await page.setViewportSize({width:335,height:725})
  for(const tag of ['#modalBody','.lifeFields','.lifeHint','.offerBars'])
    assert.ok(await $(tag).evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  assert.equal(await saved(),state)
})
scenario('本局面板保存当前目标生命、上限和开战护盾，换关清空，错填不可提交',async({page,$,click,text,action})=>{
  const data=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('rl2:state')))
  await page.evaluate(()=>{
    const k='rl2:state',v=JSON.parse(localStorage.getItem(k))
    v.squad=['伊内丝'];v.relics=['国王的延伸','魔王的旗帜','湖中神盾']
    localStorage.setItem(k,JSON.stringify(v))
  })
  await page.reload()
  await click('relicCondition')
  await $('#lifeNow').fill('3')
  await $('#lifeMax').fill('2')
  assert.ok(await action('applyRun').isDisabled())
  await $('#lifeMax').fill('0')
  assert.ok(await action('applyRun').isDisabled())
  await $('[data-life-set="1/1"]').click()
  await $('#lifeShield').selectOption('yes')
  await click('applyRun')
  assert.deepEqual((await data()).field.life,{current:1,max:1,shield:'yes'})
  await click('teamStats')
  assert.match(await text('#fieldBox'),/每 2 秒补 1 技力/)
  assert.match(await text('#fieldBox'),/目标生命 1\/1/)
  await page.keyboard.press('Escape')
  await click('stage','授法')
  assert.deepEqual((await data()).field.life,{current:null,max:null,shield:''})
})

scenario('印痕演练 · 整组改路、锁技、双人费用、手动拆刺和示例隔离',async({page,$,text,change})=>{
  const saved=()=>page.evaluate(()=>JSON.stringify(localStorage))
  const initial=await saved()
  await page.evaluate(()=>{location.hash='demo=imprint'})
  const box=$('#atlasDialog')
  await box.locator('.inkAdvice').waitFor({timeout:10000})
  const action=(n,k)=>box.locator(`[data-map="${n}"]${k!=null?`[data-key="${k}"]`:''}`).first().click()
  assert.equal(await $('.imprintCell').count(),19)
  assert.match(await text('.inkStrip'),/23\.33s/)
  assert.match(await text('.inkAdvice'),/先守 D9/)
  assert.match(await text('.inkStress'),/77,038/)
  assert.match(await text('.inkOp >> nth=0'),/提丰/)
  await $('#inkLimit').selectOption('120')
  assert.match(await text('.inkStress'),/107\.03s/)
  assert.match(await text('.inkAdvice'),/晚 70\.37s/)
  await action('inkMove',0)
  assert.ok(await $('.laneMap .cover').count()>0)
  await action('inkTeam',0)
  assert.equal(await $('.inkOp').count(),1)
  await action('inkTeam',1)
  await box.getByRole('button',{name:'95% 年代之刺'}).click()
  assert.match(await text('.inkAdvice'),/B5 → B10/)
  assert.equal(await $('.imprintCell').count(),8)
  assert.match(await text('.inkStrip'),/没有经过/)
  await box.getByRole('button',{name:'5% 饮泣之刺'}).click()
  await change('#inkClear','15')
  assert.match(await text('.inkStrip'),/6\.67s/)
  await action('inkReset')
  assert.match(await text('.inkStrip'),/23\.33s/)
  await action('tab','wave')
  await action('tab','imprint')
  assert.match(await text('.inkAdvice'),/先守 D9/)
  await page.setViewportSize({width:360,height:800})
  const spills=await box.evaluate(d=>[d,...d.querySelectorAll('.atlasShell,#planResult,#routeView')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.id))
  assert.deepEqual(spills,[])
  await action('close')
  await box.waitFor({state:'hidden'})
  assert.equal(await saved(),initial)
})

scenario('无忧觉第二批莲座 · 提前调开技和倒下后补位分开核算，窄窗可回放',async({page,$,text})=>{
  page.setDefaultTimeout(60000);
  const state=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const initial=await state();
  await page.goto(url+'#demo=late');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const click=(k,v)=>b(k,v).click();
  const ready=()=>$('#sermonBoard[data-computing=false] .srPanel .srAlert').waitFor();
  await ready();
  assert.match(await text('.srAlert'),/34,784[\s\S]*伊内丝[\s\S]*E21↓[\s\S]*13 费/);
  assert.equal(await $('.srDelays .ok').count(),10);
  assert.match(await text('.srRisk'),/0 \/ 24/);
  assert.equal(await $('#sMap .mBoat').count(),1);
  assert.ok(await $('#sMap .sLatePath').count()>=5);
  await click('fRearChoice',0);
  assert.match(await text('#sMessage'),/漏 1 个/);
  await click('fRearTab','seat');
  assert.equal(await $('#sMap .mBoat').count(),1);
  assert.equal(await $('.srPanel button').filter({hasText:'F21 '}).count(),2);
  await click('fTime',2098);
  assert.match(await text('#sMode'),/69\.93 秒/);
  assert.match(await text('#sBar'),/仅作轨迹参考/);
  await click('fRearTab','help');await click('fRearChoice',1);
  await click('fRearTab','early');await ready();
  assert.match(await text('.srAlert'),/14 \/ 24/);
  assert.match(await text('#sMode'),/23 秒/);
  await click('fRearPreview','before');
  assert.match(await text('#sMode'),/24 秒/);
  await click('fRearPreview','after');
  assert.match(await text('#sMode'),/23 秒/);
  await $('.srInputs').filter({hasText:'更换要调整'}).locator('summary').click();
  await click('fRearToggle',0);await click('fRearToggle',2);
  assert.equal(await b('fRearSearch').isDisabled(),true);
  await click('fRearToggle',0);await click('fRearToggle',3);
  assert.equal(await b('fRearSearch').isDisabled(),false);
  await page.setViewportSize({width:335,height:800});
  await $('.srInputs').filter({hasText:'逐项对照'}).locator('summary').click();
  assert.equal(await $('.srPanel tbody tr').count(),24);
  for(const k of ['#sermonBoard','#sPanel','#sTabs','.sChart','.srPanel'])
    assert.ok(await $(k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),k);
  await page.setViewportSize({width:1366,height:900});
  await click('fRearApply');await ready();
  assert.match(await text('.srPanel'),/已自调开技/);
  assert.equal(await $('[data-sparam=sf_rearHold2]').inputValue(),'9');
  assert.equal(await $('[data-sparam=sf_rearHold0]').inputValue(),'23');
  await click('fRearTab','ops');
  assert.match(await text('.sfEvents'),/策略：熔毁[\s\S]*\+9 秒/);
  await click('fPanel','params');await click('fPanel','rear');
  assert.equal(await b('fRearTab','ops').getAttribute('aria-pressed'),'true');
  assert.match(await text('.sfEvents'),/熔毁[\s\S]*\+9 秒/);
  await click('fRearOre',95);await ready();
  assert.match(await text('.srAlert'),/不必专门/);
  assert.equal(await $('.srMove').count(),0);
  await click('fRearTab','seat');
  assert.match(await text('.srPanel'),/106\.2 秒 到点/);
  await click('close');
  await $('#sermonBoard').waitFor({state:'hidden'});
  assert.equal(await state(),initial);
});

scenario('授法重排 · 从首船错过到第三船避开 D9 爆炸，支持逐次撤销和手机窄窗',async({page,$,text})=>{
  const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const initial=await snapshot();
  await page.goto(url+'#demo=recover');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const click=(k,v)=>b(k,v).click();
  assert.match(await text('.rpNext'),/2 秒后落地/);
  assert.match(await text('.rpPrimary'),/维什戴尔\s+D11[\s\S]*35\.87 秒[\s\S]*余 52/);
  assert.match(await text('.rpRisk.hot'),/蕾缪安 D9[\s\S]*3,500 法伤/);
  await $('.rpRisk.hot [data-sact=rpDodge]').click();
  assert.match(await text('.rpPanel'),/D9 避让[\s\S]*37\.27 秒[\s\S]*37\.6 秒 离场/);
  assert.equal(await $('.rpRisk').count(),0);
  await click('rpUndo');await click('rpBack');
  await $('.rpRisks summary').click();await click('rpDodge',0);
  assert.match(await text('.rpPanel'),/伊内丝 D12 避让[\s\S]*42\.23 秒/);
  await click('rpUndo');await click('rpBack');
  await click('rpTab',2);
  assert.equal(await $('.rpDelays button').count(),10);
  await click('rpDelay',150);
  assert.match(await text('.rpPanel'),/未排上船\s+维什戴尔/);
  await click('rpTab',1);await click('rpWant','维什戴尔');
  await click('rpTab',0);assert.match(await text('.rpPanel'),/未排上船\s+蕾缪安/);
  await page.setViewportSize({width:335,height:760});
  assert.ok(await $('.rpPanel').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await click('rpKeep');await click('rpMiss',0);await click('rpTab',1);
  assert.equal(await b('rpWant','维什戴尔').getAttribute('aria-pressed'),'true');
  assert.equal(await $('[data-sparam=rpWait]').inputValue(),'5');
  await click('rpUndo');assert.equal(await $('.rpRibbon').count(),1);
  await click('rpUndo');assert.equal(await $('.rpRibbon').count(),0);
  assert.match(await text('#sPanel'),/阿米娅[\s\S]*D9[\s\S]*30\.87 秒/);
  await click('close');assert.equal(await snapshot(),initial);
});

// Read a locally drawn strip. Do not depend on external screenshots.
function sampleHUD(){
  const c=document.createElement('canvas');
  c.width=1280;c.height=720;
  const g=c.getContext('2d');
  g.fillStyle='#343b45';g.fillRect(0,0,2600,720);
  const badge=(x,y,size)=>{
    g.save();g.translate(x,y);g.scale(size,size);
    g.fillStyle='#fff';g.beginPath();g.moveTo(-23,0);g.lineTo(0,-23);g.lineTo(23,0);g.lineTo(0,23);g.fill();
    g.lineWidth=5.8;g.strokeStyle='#000';g.beginPath();g.arc(.3,0,8.8,.55,Math.PI*2-.55);g.stroke();
    g.restore();
  };
  function label(n,x,y,sz){
    g.font=sz+'px Arial';g.textAlign='center';g.fillStyle='white';g.textBaseline='alphabetic';
    g.fillText(String(n),x,y+sz*.345);
  }
  function one(u,v){
    g.save();g.translate(u,v);
    g.fillStyle='#14181f';g.fillRect(-200,-43,350,130);

    badge(0,0,1);
    label(28,81,-3,69);
    g.font='27px Microsoft YaHei';g.fillText('剩余可放置角色',-40,78);
    label(5,105,68,30);
    for(const [x,n] of [[-96,18],[82,12]]){
      g.fillStyle='#070809';g.fillRect(x-23,120,46,48);

      badge(x,120,.44);label(n,x,142.5,34);
    }
    g.restore();
  }
  one(1116,415);

  return c.toDataURL('image/png').split(',')[1];
}

scenario('授法重排 · 虚拟部署栏读数需确认，撤销后恢复默认费用和空位',async({page,$,text})=>{
  page.setDefaultTimeout(12000);
  await page.goto(url+'#demo=recover');
  const click=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first().click();
  await click('rpTab',1);await click('rpHand');
  const sample=await page.evaluate(sampleHUD);
  await $('#pictureFile').setInputFiles({name:'example.png',mimeType:'image/png',buffer:Buffer.from(sample,'base64')});
  await $('#handStatus').waitFor();
  assert.match(await text('.handStart'),/75% 血线后 33\.87 秒/);
  assert.equal(await $('#handStart').isChecked(),false);
  assert.equal(await $('#handDP').inputValue(),'28');
  assert.equal(await $('#handSlots').inputValue(),'5');
  assert.equal(await $('#applyImage').isDisabled(),true);
  await $('#handStart').check();
  await $('[data-passenger="1"]').selectOption('维什戴尔');
  assert.match(await text('#handStatus'),/当前 28 费 · 空位 5[\s\S]*维什戴尔 12 费/);
  assert.match(await text('#applyImage'),/带入重排/);
  await $('#applyImage').click();
  assert.match(await text('.rpPanel'),/已校准 28 费[\s\S]*维什戴尔 12 费/);
  assert.equal(await $('[data-sparam=rpSlots]').inputValue(),'5');
  await click('rpTab',0);assert.match(await text('.rpPrimary'),/12 费 · 余 18/);
  await click('rpTab',1);await click('rpWallet');
  await click('rpTab',0);assert.match(await text('.rpPrimary'),/23 费 · 余 52/);
  await click('rpTab',1);await click('rpHand');await $('#escapeImage').click();
  assert.match(await text('.rpClocks'),/估算 73 费/);
  await click('close');
});

scenario('正面阻挡 · 核算漏送后的缺口，复看迟放后能回到原条件，并核对可用保护',async({page,$,text})=>{
  const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const initial=await snapshot();
  await page.goto(url+'#demo=hold');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const click=(k,v)=>b(k,v).click();
  assert.match(await text('.bhPanel'),/煌\s+F10↑[\s\S]*7\.03 秒[\s\S]*8\.17 秒[\s\S]*余 40 费/);
  await click('bhTab',2);
  assert.match(await text('.bhTop'),/29 \/ 36[\s\S]*166\.67 秒 放 · 36 \/ 36/);
  await click('bhCell','2/60');
  assert.match(await text('.bhPanel'),/晚放 2 秒[\s\S]*6\.97 秒[\s\S]*惩五戒 1 · 紧急除颤/);
  assert.equal(await b('bhBand',0).getAttribute('aria-pressed'),'true');
  await click('bhRestore');
  await click('bhLead',5000);
  assert.match(await text('.bhTop'),/离场前 0\.17 秒[\s\S]*75% 血线后 53\.6 秒[\s\S]*182\.67 秒 退场/);
  assert.equal(await b('bhBand',1).getAttribute('aria-pressed'),'true');
  await click('cell','F8');
  assert.match(await text('.bhPanel'),/煌\s+F8→[\s\S]*6\.73 秒[\s\S]*0\.3 秒/);
  await click('bhTab',3);await click('bhFlag','spent');await click('bhTab',1);await click('bhBand',0);
  assert.match(await text('.bhPanel'),/挡住首领\s+0 秒[\s\S]*惩五戒 1 使干员退场/);
  await page.setViewportSize({width:335,height:760});
  assert.ok(await $('.bhPanel').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await click('bhAt');await click('tab','ride');
  await $('.rpPanel [data-sact=tab][data-sv=block]').click();
  assert.match(await text('.bhPanel'),/煌\s+F8→/);
  await click('close');assert.equal(await snapshot(),initial);
});

scenario('正面压血 · 首船校时、命中与退场、迟开对照、排除乘客和切换阻挡条件',async({page,$,text})=>{
  const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const initial=await snapshot();
  await page.goto(url+'#demo=front');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const click=(k,v)=>b(k,v).click();
  const wait=()=>$('.fpPanel').waitFor({timeout:22000});
  await wait();
  assert.match(await text('.fpHero'),/玛恩纳 \+ Mon3tr[\s\S]*9\.5 秒[\s\S]*提前 8\.47 秒[\s\S]*427,171/);
  await click('cell','C8');
  assert.match(await text('#sRead'),/所选\s+Mon3tr C8/);
  await click('fpTab',1);
  assert.match(await text('.fpPanel'),/撤退 玛恩纳[\s\S]*105\.4 秒[\s\S]*50% 船 玛恩纳[\s\S]*15 费/);
  assert.match(await text('.fpPanel'),/撤退 Mon3tr[\s\S]*106\.2 秒[\s\S]*25% 船 Mon3tr[\s\S]*24 费/);
  await click('fpTab',2);
  assert.equal(await $('.fpLate button').count(),9);
  await click('fpDelay',2);
  assert.match(await text('.fpHero'),/还差 10,734/);
  await click('fpPick',0);
  assert.match(await text('.fpHero'),/仅用留守干员[\s\S]*64,741/);
  await click('fpTab',3);await click('fpReset');await wait();
  await click('fpSkip','玛恩纳');await wait();
  assert.equal(await b('fpSkip','玛恩纳').getAttribute('aria-pressed'),'false');
  await click('fpTab',0);
  assert.match(await text('.fpHero'),/维娜·维多利亚 \+ Mon3tr/);
  await click('fpPick',0);
  assert.match(await text('.fpHero'),/74,004/);
  await click('fpBand',1);
  assert.match(await text('#sRead'),/假设到 50%/);
  await page.setViewportSize({width:335,height:780});
  for(const s of ['#sTabs','.fpPanel','.fpBands'])assert.ok(await $(s).evaluate(e=>e.scrollWidth<=e.clientWidth),s);
  await click('tab','block');assert.match(await text('.bhTop'),/煌\s+F10/);
  await click('tab','front');await wait();
  assert.match(await text('.fpHero'),/仅用留守干员/);
  await click('close');assert.equal(await snapshot(),initial);
});

scenario('正面续接 · 复看首船后束缚、火区、重部署、换格和两次出场，回压血表保留开场',async({page,$,text})=>{
  const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const initial=await snapshot();
  await page.goto(url+'#demo=bind');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const click=(k,v)=>b(k,v).click();
  await $('.fbPanel').waitFor({timeout:22000});
  assert.match(await text('.fbHero'),/伊桑 F10←[\s\S]*到 50%[\s\S]*191\.4 秒[\s\S]*25\.87 秒/);
  assert.match(await text('.fbList'),/开 夜莺[\s\S]*C11 火熄灭[\s\S]*180\.57 秒[\s\S]*Mon3tr D11↓[\s\S]*重构体 F11/);
  assert.equal(await $('#sSeek').getAttribute('max'),'5742');
  assert.match(await text('#sRead'),/所选\s+Mon3tr F11/);
  await click('fpAt','5417/202');
  assert.match(await text('#sRead'),/所选\s+Mon3tr D11/);
  await click('fpAt','4924/329');
  assert.match(await text('#sRead'),/所选\s+伊桑 F10/);
  await click('fbPane',2);
  assert.equal(await $('.fbRolls button').count(),26);
  assert.equal(await $('.fbRolls .fbHit').count(),20);
  const first=await text('.fbRolls');
  await $('.fbRolls button').nth(3).click();
  assert.match(await text('#sNow'),/167\.43/);
  await click('fbSeed');assert.notEqual(await text('.fbRolls'),first);
  await click('fbPane',1);await click('fbReset');
  const spot=$('[data-sparam="fbSpot"]');
  assert.equal(await spot.locator('option').count(),16);
  await spot.selectOption('1');
  assert.match(await text('.fbHero'),/伊桑 F9←/);
  await click('fbReset');await click('fbDelay',3);
  await click('fbChoice',1);
  assert.match(await text('.fbHero'),/未接上[\s\S]*180\.07 秒 熄灭波及/);
  await click('fbChoice',0);
  assert.match(await text('.fbHero'),/193\.73 秒/);
  await click('fbReset');await click('fbMiss',12);
  assert.match(await text('.fbHero'),/未接上/);
  await click('fbReset');await click('fbOffset',18);
  await page.setViewportSize({width:335,height:780});
  for(const s of ['#sTabs','.fbPanel','.fbHero','.fbCompare','.fbSelect'])assert.ok(await $(s).evaluate(e=>e.scrollWidth<=e.clientWidth),s);
  await click('fbPane',2);
  assert.ok(await $('.fbRolls').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await click('fpTab',0);assert.match(await text('.fpHero'),/427,171/);
  await click('fpPick',0);
  await click('fpTab',4);assert.match(await text('.fbPanel'),/第一段未到 75%/);
  await click('fpTab',0);await click('fpPick',1);await click('fpTab',4);
  assert.match(await text('.fbHero'),/191\.4 秒/);
  await click('close');assert.equal(await snapshot(),initial);
});

scenario('两条生命联排 · 过岸卡费、决战地图、技能与重新部署，错过可恢复',async({page,$,text})=>{
  const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const initial=await snapshot();
  await page.goto(url+'#demo=chain');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const click=(k,v)=>b(k,v).click();
  const done=()=>$('.fcHero button:has-text("决战 +")').waitFor({timeout:30000});
  const field=k=>$('[data-sparam="'+k+'"]');
  await done();
  assert.match(await text('.fcHero'),/6 人过岸 · 98 费[\s\S]*102\.8 s[\s\S]*191\.4 s[\s\S]*272\.7 s[\s\S]*379\.37 s[\s\S]*首批已清[\s\S]*33\.9 秒/);
  assert.equal(await $('#sSeek').getAttribute('max'),'12709');
  assert.match(await text('.fcPanel'),/正面 200 次杂兵[\s\S]*阿米娅 D9↓[\s\S]*技能命中 33 次/);
  assert.match(await text('#sRead'),/阿米娅 D9/);

  assert.match(await text('.cpDoor'),/8 只圣杯/);
  await click('fcPane',4);
  assert.equal(await $('.cpRow').count(),8);
  assert.match(await text('.cpHero'),/未到 50%[\s\S]*377,972/);
  assert.equal(await $('#sSeek').getAttribute('max'),'7397');
  assert.ok(await $('#sMap .cpRange').count()>=3);
  assert.match(await text('#sRead'),/圣杯 1[\s\S]*569,722/);
  await click('cpSwap');
  assert.match(await text('.cpHero'),/378,010/);
  await click('cpReset');await click('cpPick',4);
  assert.match(await text('.cpDue'),/15\.63 秒[\s\S]*36,447/);
  assert.match(await text('#sRead'),/参考时刻/);
  await click('cpBack');
  await click('cpFirst',3);assert.match(await text('.cpHero'),/未到 25%[\s\S]*391,844/);
  await click('cpFirst',7);assert.match(await text('.cpHero'),/首次击倒 379\.37 秒/);
  await click('cpClear',6);assert.match(await text('.cpHero'),/402,478/);
  await click('cpReset');await click('cpLife',.1);
  assert.match(await text('.cpHero'),/24,309/);
  await click('fcPane',0);
  assert.equal(await $('#sSeek').getAttribute('max'),'12709');
  assert.match(await text('.fcHero'),/假设已清杯/);
  await click('fcBand',0);
  assert.match(await text('.fcPanel .fbList'),/夜莺 E6↑[\s\S]*蕾缪安 D5→[\s\S]*重构体 C8/);
  await click('fcBand',3);
  assert.match(await text('.fcPanel .fbList'),/返 9[\s\S]*登船 Mon3tr D7[\s\S]*阿米娅 D11↓/);
  await click('fcPane',1);
  assert.match(await text('.fcPanel'),/伊内丝 D20↑[\s\S]*开 伊内丝[\s\S]*开 玛恩纳[\s\S]*维什戴尔 G19→/);
  assert.equal(await $('#sMap .mPlace').count(),1);
  await $('.fcPanel .fbLine').filter({hasText:'开 玛恩纳'}).first().click();
  assert.equal(await $('#sSeek').inputValue(),'12120');
  assert.match(await text('#sRead'),/玛恩纳/);
  await click('fpAt','12709/');
  assert.match(await text('#sRead'),/首领已倒 · 场上 0 个/);
  await click('zone',0);
  assert.match(await text('#sMode'),/自在/);
  await click('zone',1);assert.match(await text('#sMode'),/无忧觉/);
  await click('fcPane',3);
  assert.equal(await $('.fcOK').count(),24);
  assert.match(await text('.fcPanel'),/不预支命中回费[\s\S]*未能按时付费/);
  await click('fcPane',2);
  assert.equal(await field('fcFee5').inputValue(),'40');
  await click('fcHand');
  const sample=await page.evaluate(sampleHUD);
  await $('#pictureFile').setInputFiles({name:'example.png',mimeType:'image/png',buffer:Buffer.from(sample,'base64')});
  await $('#handStatus').waitFor();
  assert.match(await text('.handStart'),/无忧觉刚转场/);
  assert.equal(await $('#handStart').isChecked(),false);
  assert.equal(await $('#handDP').inputValue(),'28');
  assert.equal(await $('#handSlots').inputValue(),'5');
  assert.equal(await $('#applyImage').isDisabled(),true);
  await $('#handStart').check();
  await $('[data-passenger="1"]').selectOption('维什戴尔');
  assert.match(await text('#handStatus'),/起手 28 费 · 预留 1 位[\s\S]*维什戴尔 12 费/);
  assert.equal(await $('[data-passenger="1"] option').count(),7);
  await $('#applyImage').click();
  assert.match(await text('.fcPanel'),/已读 28 费 · 预留 1 位/);
  assert.equal(await field('fcFee0').inputValue(),'12');
  assert.equal(await field('fcReserve').inputValue(),'1');
  await click('fcUndoHand');await done();
  assert.equal(await field('fcFee0').inputValue(),'34');
  assert.equal(await field('fcReserve').inputValue(),'0');
  await field('fcReserve').fill('6');await field('fcReserve').blur();
  await $('.fcPanel .sWarn').filter({hasText:'当前没有空余部署位'}).waitFor();
  await click('fcUndo');await done();
  assert.match(await text('.fcPanel'),/手动撤退返 44 费[\s\S]*多 2\.4 费/);
  await click('fcFlag','refund');await done();
  assert.match(await text('.fcHero'),/95 费/);
  await field('fcFee5').fill('30');await field('fcFee5').blur();
  await done();
  assert.equal(await field('fcFee5').inputValue(),'30');
  await field('fcFirst').selectOption('D7←');
  assert.match(await text('.fcHero'),/卡在第一条生命/);
  assert.equal(await $('.fcHero button:has-text("决战 +")').count(),0);
  await click('fcReset');await done();
  assert.match(await text('.fcHero'),/98 费/);
  await page.setViewportSize({width:335,height:780});
  for(const i of [0,1,2,3,4]){
    await click('fcPane',i);
    for(const s of i===4?['.cpPane','.cpDue','.cpList','.cpHero']:['#sPanel','.fcPanel','.fcHero','.fcClock']){
      assert.ok(await $(s).evaluate(e=>e.scrollWidth<=e.clientWidth),s+' · '+i);
    }
  }
  await click('fpTab',4);
  assert.match(await text('.fbHero'),/191\.4 秒/);
  await click('fbPane',1);await click('fbMiss',12);
  assert.match(await text('.fbHero'),/未接上/);
  await click('fpTab',5);
  assert.match(await text('.fcPanel'),/请先在「续接」/);
  await click('close');assert.equal(await snapshot(),initial);
});

scenario('授法对空 · 左右分守、射程、进门生命和真伤时刻可以逐帧核实',async({page,$,text})=>{
  const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const initial=await snapshot();
  await page.goto(url+'#demo=sky');
  const b=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const click=(k,v)=>b(k,v).click();
  const ready=()=>$('.syTop').waitFor({timeout:45000});
  await ready();
  assert.match(await text('.syTop'),/零漏杯[\s\S]*368\.4 s[\s\S]*击落 18 · 进门 0[\s\S]*转场清除 4 只/);
  assert.match(await text('.syPanel'),/夜莺 E6→[\s\S]*开 逻各斯[\s\S]*伊桑 F10←[\s\S]*第二条命耗时 18\.47 秒/);
  assert.match(await text('#sRead'),/能天使 E2→/);
  assert.ok(await $('#sMap .sTile.reach').count()>0);
  await click('syTab',1);
  assert.equal(await $('.syDots button').count(),22);
  await click('syCup',0);
  assert.match(await text('.syPanel'),/开局 E4 1[\s\S]*直击 能天使/);
  assert.ok(await $('#sMap .cpChosen').count());
  await click('syCup',18);
  assert.match(await text('.syPanel'),/转场清除[\s\S]*没有可记录/);
  await click('syTab',2);
  assert.match(await text('.syPanel'),/直接打杯[\s\S]*能天使 E2→[\s\S]*逻各斯 E8→/);
  await click('syTab',0);
  await click('syAt');
  assert.match(await text('#sRead'),/等待首领现身|首领余/);
  await click('zone',0);
  await click('syTab',4);await ready();
  assert.equal(await $('.syTable button').count(),6);
  assert.match(await text('.syTable'),/提前开技[\s\S]*9 只[\s\S]*左右分守[\s\S]*0 只/);
  await click('syPreset',3);await ready();
  assert.match(await text('.syTop'),/扣 9 生命/);
  await click('syTab',1);await click('syLeak');
  assert.match(await text('#sNow'),/153\.5 秒/);
  assert.match(await text('#sRead'),/进门 1[\s\S]*第 4 只 · 进门/);
  await click('syTab',3);
  const bank=$('[data-sparam="syBank"]');
  await bank.fill('1');await bank.press('Tab');
  assert.match(await text('.syPanel'),/153\.5 秒 耗尽/);
  await $('[data-sparam="syWing"]').selectOption('能天使');await ready();
  assert.match(await text('.syPanel'),/零漏杯[\s\S]*剩 1 点生命/);
  await page.setViewportSize({width:335,height:780});
  for(const p of [0,1,2,3,4]){
    await click('syTab',p);await ready();
    for(const s of ['#sPanel','.syPanel','.syClock','.syTop']){
      assert.ok(await $(s).evaluate(el=>el.scrollWidth<=el.clientWidth+1),s+' · '+p);
    }
  }
  await click('fpTab',0);
  assert.equal(await $('.syTop').count(),0);
  await click('close');
  assert.equal(await snapshot(),initial);
});

scenario('授法开局 · 按路线查法弹、等双雷再下卡、复测可回放并保留原队伍',async({page,$,text})=>{
  const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const initial=await snapshot();
  await page.goto(url+'#demo=early');
  const el=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const press=(k,v)=>el(k,v).click();
  await $('.eaTop').waitFor({timeout:20000});
  assert.match(await text('.eaTop'),/零漏[\s\S]*24[\s\S]*16[\s\S]*仍在场[\s\S]*8/);
  assert.match(await text('.eaList'),/玛恩纳 F8←[\s\S]*夜莺 D7↓[\s\S]*逻各斯 E6→[\s\S]*能天使 E8←[\s\S]*伊桑 F6→/);
  assert.equal(await $('#sSeek').getAttribute('max'),'2851');
  assert.ok(await $('#sMap .sTile.reach').count());
  await press('eaLast');
  assert.equal(await $('.eaOne').count(),8);
  await press('eaFilter',0);await press('eaPick',2);
  assert.equal(await $('.eaOne').count(),24);
  assert.equal(await $('.eaRange').count(),1);
  assert.equal(await $('.eaAim').count(),1);
  assert.ok(await $('#sMap .sTrace').count());
  assert.match(await text('#sRead'),/第 3 只[\s\S]*A2 → F7/);
  assert.match(await text('.eaPanel'),/瞄准 逻各斯/);
  await press('eaTab',2);
  assert.match(await text('.eaPanel'),/最低 [\d,]+[\s\S]*← 妒/);
  await press('eaTab',3);
  await press('eaDouble');
  assert.equal(await $('#sMap .sbMark').count(),2);
  assert.match(await text('.eaPanel'),/35 秒[\s\S]*逻各斯倒下[\s\S]*3,000[\s\S]*35.5 秒/);
  await press('eaSafe');
  assert.match(await text('.eaTop'),/零漏/);
  assert.match(await text('#sNow'),/35\.5/);
  await press('eaClear');
  await press('eaStorm',1);await press('cell','E8');await press('cell','E9');
  assert.match(await text('.eaPanel'),/能天使倒下/);
  assert.equal(await $('button[data-sact="eaSafe"]').count(),0);
  await press('eaMerge');
  assert.match(await text('.eaTop'),/零漏/);
  await press('eaClear');await press('eaMerge');
  await press('eaTab',4);await press('eaPlan',3);
  await press('eaTab',0);await press('eaFirst');
  assert.match(await text('#sNow'),/23.17 秒/);
  assert.match(await text('#sRead'),/第 1 只 · 进门/);
  await press('eaTab',4);await press('eaPlan',0);await press('eaCard',2);
  await $('[data-sparam="eaLabel"]').selectOption('E8→');
  assert.match(await text('.eaTop'),/重复/);
  await press('eaPlan',0);
  await press('eaTab',5);
  await press('eaRun');
  await $('.eaCases').waitFor({timeout:50000});
  assert.equal(await $('.eaCases button').count(),32);
  await $('.eaCases button.eaLost').first().click();
  assert.match(await text('.eaTop'),/复测 \d+[\s\S]*返回/);
  assert.match(await text('.eaTop'),/进门|倒下/);
  await press('eaHome');
  assert.match(await text('.eaTop'),/零漏/);
  await press('eaTab',4);await press('eaPack',90);
  assert.match(await text('#sStrip'),/90 源石锭/);
  assert.match(await text('.eaTop'),/已击倒[\s\S]*19[\s\S]*仍在场[\s\S]*5/);
  await page.setViewportSize({width:335,height:780});
  for(let i=0;i<6;i++){
    await press('eaTab',i);
    for(const s of ['#sTabs','#sPanel','.eaPanel','.eaTop','#sFast']){
      assert.ok(await $(s).evaluate(el=>el.scrollWidth<=el.clientWidth+1),s+' · '+i);
    }
  }
  await press('source');
  assert.match(await text('.eaPanel'),/缺少匹配|开技|按一倍速操作/);
  await press('source');
  await press('tab','ride');
  assert.equal(await $('.eaPanel').count(),0);
  await press('close');
  assert.equal(await snapshot(),initial);
});

scenario('授法首船 · 连续回放、残敌与四轮雷、查召唤物、换阵和返回开局',async({page,$,text})=>{
  const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const initial=await snapshot();
  await page.goto(url+'#demo=meet');
  const el=(k,v)=>$('#sermonBoard [data-sact="'+k+'"]'+(v==null?'':'[data-sv="'+v+'"]')).first();
  const press=(k,v)=>el(k,v).click();
  await $('.emHeadline').waitFor({timeout:20000});
  assert.match(await text('.emHeadline'),/128\.47 秒 到 75%[\s\S]*五人留一位[\s\S]*28 \/ 28[\s\S]*无人倒下/);
  assert.equal(await $('#sSeek').getAttribute('max'),'3854');
  assert.match(await text('.eaList'),/玛恩纳 F8↑[\s\S]*能天使 E8←[\s\S]*夜莺 D7↓[\s\S]*伊桑 F6→[\s\S]*逻各斯 D9↓/);
  await press('eaTab',6);
  assert.match(await text('#sRead'),/奎隆 E10 · 75\.00%/);
  assert.doesNotMatch(await text('#sRead'),/−0/);
  assert.equal(await $('#sMap .emUnit').count(),5);
  assert.equal(await $('#sMap .emUnit .life').count(),5);
  assert.equal(await $('.emCheckpoint [data-sact="eaCarry"]').count(),8);
  assert.match(await text('.eaPanel'),/夜莺 D7[\s\S]*155\.87 秒 接触[\s\S]*逻各斯 D9[\s\S]*165\.77 秒 接触/);
  await press('cell','D9');
  assert.match(await text('#sRead'),/逻各斯 D9 · [\d,]+ \/ [\d,]+/);
  await press('eaAt','2851/');
  assert.match(await text('#sRead'),/地面出场 24 · 击倒 16 · 进门 0/);
  await press('eaCarry',13);
  assert.match(await text('#sNow'),/104\.93/);
  assert.match(await text('#sRead'),/第 14 只 · 击倒/);
  await press('eaTab',3);await press('eaStorm',3);await press('cell','E10');
  assert.match(await text('.eaPanel'),/125 秒 落雷[\s\S]*奎隆 E10 × 1[\s\S]*−1,500/);
  assert.doesNotMatch(await text('.eaPanel'),/999,999,|1,000,000,000,/);
  await press('eaClear');
  await press('eaTab',4);await press('eaPlan',2);
  await press('eaTab',7);
  assert.match(await text('.emHeadline'),/123\.4 秒 到 75%[\s\S]*右路重炮/);
  assert.equal(await $('#sMap .emUnit.spirit').count(),2);
  assert.match(await text('#sRead'),/魂灵之影 3 D11 · 3,500 \/ 3,500/);
  assert.match(await text('.eaPanel'),/魂灵之影 2 · F9[\s\S]*117\.63 秒 离场[\s\S]*魂灵之影 3 · D11[\s\S]*余 5 弹/);
  await press('eaTab',5);await press('eaRun');
  await $('.eaCases').waitFor({timeout:60000});
  assert.equal(await $('.eaCases button').count(),32);
  await $('.eaCases button.eaLost').first().click();
  assert.match(await text('.eaPanel'),/复测 \d+[\s\S]*返回/);
  await press('eaHome');
  assert.match(await text('.emHeadline'),/123\.4 秒/);
  await press('eaTab',4);await press('eaPlan',1);await press('eaCard',0);
  const again=$('[data-sparam="eaAgain"]');
  await again.fill('108');await again.blur();
  assert.equal(await again.inputValue(),'108');
  await press('eaShift',1);await press('eaRemove');
  await press('eaAdd','玛恩纳');
  assert.match(await text('.emHeadline'),/自定时刻/);
  await press('eaPack',60);
  assert.match(await text('.emHeadline'),/距首船差 24,134 伤害/);
  await press('eaMore');
  assert.equal(await $('#sSeek').getAttribute('max'),'2851');
  assert.match(await text('#sSource'),/现身前防守/);
  await press('eaMore');
  assert.match(await text('#sSource'),/开局至首船/);
  assert.match(await text('.emHeadline'),/124\.07 秒 奎隆进门/);
  assert.equal(await $('#sSeek').getAttribute('max'),'3721');
  await press('eaTab',4);await press('eaPack',90);
  await page.setViewportSize({width:335,height:780});
  for(let i=0;i<8;i++){
    await press('eaTab',i);
    for(const s of ['#sTabs','#sPanel','#sMap','.eaPanel','.emHeadline','#sFast']){
      assert.ok(await $(s).evaluate(el=>el.scrollWidth<=el.clientWidth+1),s+' · '+i);
    }
  }
  await press('source');
  assert.match(await text('.eaPanel'),/缺少匹配|开技|按一倍速操作/);
  await press('source');await press('close');
  assert.equal(await snapshot(),initial);
});

scenario('拆东补西 · 勾选挡路状态和引爆时刻，在窄屏对照五个目标',async({page,$})=>{
  await page.goto(url+'#demo=detour');
  const hit=(a,v)=>$('[data-map="'+a+'"][data-key="'+v+'"]').click();
  await $('#corrAt').waitFor();
  assert.match(await $('#corrSnapshot').innerText(),/在途 5 · 到门 7/);
  assert.equal(await $('#corrMarkers circle').count(),5);
  await hit('corrPress',10);
  assert.match(await $('.corrNote').innerText(),/30.88 秒/);
  await hit('corrTime',69.4);
  assert.ok(!await $('#corrGate').isVisible());
  await hit('corrPress','hold');
  assert.ok(await $('#corrGate').isVisible());
  assert.match(await $('.corrNote').innerText(),/37.19 秒/);
  await hit('obstacle',67);
  assert.match(await $('.corrNote').innerText(),/30.88 秒/);
  await hit('corrPress',58);
  assert.match(await $('.empTip').innerText(),/58.75 秒 命中/);
  await $('#corrAt').fill('20');await hit('corrPress','input');
  assert.match(await $('.corrNote').innerText(),/33.17/);
  await $('#corrTime').fill('21.7');assert.ok(!await $('#corrGate').isVisible());
  await $('#corrTime').fill('21.3');assert.ok(await $('#corrGate').isVisible());
  await page.setViewportSize({width:320,height:720});
  for(const id of ['atlasDialog','planResult','routeView']){
    assert.ok(await $('#'+id).evaluate(x=>x.scrollWidth<=x.clientWidth+1),id);
  }
  await $('#triggerSelect').selectOption('0');
  assert.equal(await $('#corrAt').count(),0);
  await $('#triggerSelect').selectOption('-1');
  assert.match(await $('.corrNote').innerText(),/37.19/);
});

scenario('拆东补西 · 读数记录 B4 和独立枷锁，不改动当前队伍',async({page,$})=>{
  const state=()=>page.evaluate(()=>localStorage.getItem('rl2:state'));
  const before=await state();
  await page.goto(url+'#demo=gate');await $('#watchBlast').waitFor();
  const hint=()=>$('#watchAction').innerText();
  assert.match(await hint(),/E5/);
  await $('#watchBlast').click();
  assert.match(await hint(),/B7/);
  await $('#watchBind button').click();
  assert.match(await hint(),/B2/);
  await $('#watchAdvance').click();
  assert.match(await $('#watchGateState').innerText(),/B4 通路/);
  await $('#watchHold').click();await $('#watchAt').fill('58');await $('#watchWhen').click();
  assert.match(await $('#watchGateState').innerText(),/默认/);
  await $('#watchAt').fill('10');await $('#watchWhen').click();
  assert.match(await $('#watchGateState').innerText(),/10 秒已记/);
  await $('#watchSeconds').fill('2');await $('#watchSync').click();
  assert.match(await $('#watchGateState').innerText(),/默认/);
  await $('#watchSwitch').click();assert.ok(!await $('#watchEMP').isVisible());
  assert.equal(await state(),before);
});

scenario('拆东补西 · 点选半秒重排、追踪第二次枷锁并复查练度与装置分支',async({page,$,text})=>{
  page.setDefaultTimeout(20000);
  const state=()=>page.evaluate(()=>localStorage.getItem('rl2:state'));
  const before=await state();
  await page.goto(url+'#demo=shackle');
  const conditions=$('.bindCompare tbody tr');
  const last=async()=>{
    await $('.bindCompare').waitFor();
    assert.equal(await conditions.count(),6);
    return (await conditions.last().locator('td').allTextContents()).join(' ');
  };
  assert.equal(await last(),'27/27 0 0 0 2');
  assert.equal(await $('.bindStep').count(),5);
  assert.equal(await $('.bindEvent').count(),2);
  assert.equal(await $('.bindBand button').count(),9);
  assert.equal(await $('.bindBand .green').count(),9);
  assert.match(await $('.bindStep').nth(2).innerText(),/54 \/ 115\.7/);
  await $('[data-map="bindHands"]').click();
  await $('.bindHands table').waitFor();
  assert.match(await text('.bindHands'),/6\/12\s+11\/12/);
  assert.match(await text('.bindRescue'),/山 1 组/);
  await $('.bindHands summary').first().click();
  assert.match(await text('.bindHands'),/猎狗pro/);
  await $('[data-map="bindHands"]').click();await last();
  assert.equal(await $('.bindHands table').count(),0);
  await $('[data-map="bindExample"][data-key="85.5"]').click();
  assert.equal(await last(),'22/27 5 0 0 3');
  assert.match(await text('.bindHint'),/85 秒/);
  assert.match(await text('.bindWarning'),/山 在 F4 离场/);
  await $('.bindWarning').click();
  assert.match(await text('.bindNote'),/猎狗pro/);
  assert.match(await text('.bindNote'),/133\.83 秒抵达 D7/);
  await $('.bindStep').nth(1).click();
  assert.match(await text('.tileLine'),/F4/);
  assert.match(await text('.bindStep[aria-pressed="true"]'),/山/);
  await $('#bindAt').fill('1');
  await $('[data-map="nudgeBind"][data-key="0"]').click();
  assert.ok(await $('#bindAt').evaluate(el=>el.validity.rangeUnderflow));
  await $('.bindBand [data-key="85"]').click();
  assert.equal(await last(),'27/27 0 0 0 2');
  assert.equal(await $('#bindAt').inputValue(),'85');
  assert.equal(await $('.bindNote,.bindWarning').count(),0);
  assert.match(await $('.bindStep').nth(3).innerText(),/85 \/ 156/);
  await $('.bindEvent').last().click();
  assert.match(await text('#routeView .laneTitle'),/萨卡兹术师/);
  assert.match(await text('.tileLine'),/D5/);
  await $('[data-map="bindExample"][data-key="74"]').click();await last();
  assert.match(await text('.bindHint'),/74\.5 秒/);
  await $('[data-map="bindLevel"]').click();
  assert.equal(await last(),'27/27 0 0 0 2');
  assert.equal(await $('.bindBand .green').count(),9);
  await $('[data-map="bindDevice"]').click();
  assert.equal(await last(),'27/27 0 0 0 2');
  assert.match(await text('[data-map="bindDevice"]'),/有/);
  await page.setViewportSize({width:320,height:720});
  for(const selector of ['#atlasDialog','#planResult','.bindCompare','.bindHeading','#bindLab','.bindHands']){
    assert.ok(await $(selector).evaluate(x=>x.scrollWidth<=x.clientWidth+1),selector);
  }
  await $('[data-map="clear"]').click();
  assert.equal(await last(),'27/27 0 0 0 2');
  assert.equal(await $('#bindAt').inputValue(),'78');
  assert.match(await text('[data-map="bindLevel"]'),/精一/);
  assert.match(await text('[data-map="bindDevice"]'),/无/);
  const nudge=shift=>$('[data-map="nudgeBind"][data-key="'+shift+'"]').click();
  await $('#bindAt').fill('77.25');await nudge(0);await last();
  assert.equal(await $('#bindAt').inputValue(),'77.27');
  await nudge(.5);await last();
  assert.equal(await $('#bindAt').inputValue(),'77.77');
  await nudge(-.5);await last();
  assert.equal(await $('#bindAt').inputValue(),'77.27');
  await page.keyboard.press('Escape');
  await $('#atlasDialog').waitFor({state:'hidden'});
  assert.equal(await state(),before);
});

scenario('演练目录 · 搜索、分类、入口与跟随试排时钟，关窗保留原方案',async({page,$,text})=>{
  const state=()=>page.evaluate(()=>JSON.stringify(localStorage));
  const before=await state();
  await page.goto(url+'#demo=practice');
  await $('#practice').waitFor();
  const entries=$('#practiceChoices button');
  const ids=await entries.evaluateAll(nodes=>nodes.map(n=>n.dataset.demo));
  assert.equal(ids.length,34);
  assert.equal(new Set(ids).size,ids.length);
  for(const key of ['shackle','follow','bind','relay','history','belt','exchange','lotus'])assert.ok(ids.includes(key));
  await $('#practiceQuery').fill('伊桑 首船');
  assert.equal(await entries.count(),1);
  assert.equal(await entries.first().getAttribute('data-demo'),'bind');
  await $('[data-lesson-group="第二结局"]').click();
  assert.equal(await entries.count(),0);
  await $('#practiceReset').click();
  await $('[data-lesson-group="第四结局"]').click();
  assert.equal(await entries.count(),14);
  await $('#practiceReset').click();
  for(const width of [320,430,630,880,1080]){
    await page.setViewportSize({width,height:760});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  await $('#practiceQuery').fill('五人部署');
  await $('#practiceQuery').press('Enter');
  await $('#orderName').waitFor({timeout:12000});
  assert.match(await text('#orderName'),/B5.*朝上/);
  assert.match(await text('#orderRisk'),/3.13.*枷锁/);
  assert.equal(await $('#orderSteps button').count(),13);
  await $('#orderNextBtn').click();assert.equal(await text('#orderTime'),'1.0');
  await $('#orderNextBtn').click();assert.match(await text('#orderName'),/山.*F4/);
  await $('#orderPrev').click();assert.equal(await text('#orderTime'),'1.0');
  await $('#orderRate').click();assert.equal(await text('#orderRate'),'2×');
  await $('#orderPlay').click();
  await page.waitForFunction(()=>Number(document.querySelector('#orderTime').innerText)>1);
  await $('#orderPlay').click();
  const paused=await text('#orderTime');
  await page.waitForTimeout(190);
  assert.equal(await text('#orderTime'),paused);
  await $('[data-order-step="7"]').click();
  assert.match(await text('#orderName'),/玛恩纳.*E5.*3 技能/);
  assert.match(await text('#orderEnemy'),/萨卡兹刀兵/);
  assert.equal(await $('#orderChart .pin.focused').count(),1);
  assert.equal(await $('#orderChart .pin.lost').count(),1);
  await page.setViewportSize({width:320,height:720});
  await $('[data-order-step="12"]').click();
  assert.equal(await text('#orderTime'),'220.0');
  assert.match(await text('#orderName'),/第 3 次/);
  assert.equal(await $('#orderChart .pin.lost').count(),2);
  for(const selector of ['#reader','#orderSteps','#orderBar']){
    assert.ok(await $(selector).evaluate(n=>n.scrollWidth<=n.clientWidth+1),selector);
  }
  await page.keyboard.press('Escape');
  await $('#reader').waitFor({state:'hidden'});
  await $('[data-map=follow]').click();
  assert.equal(await text('#orderTime'),'0.0');
  await $('#escapeImage').click();
  await page.keyboard.press('Escape');
  assert.equal(await $('#practiceQuery').inputValue(),'五人部署');
  assert.equal(await state(),before);
});

scenario('二次开技 · 同组藏品切换首人，弹药制不猜就绪时刻，窄屏不溢出',async({page,$,text})=>{
  const state=()=>page.evaluate(()=>localStorage.getItem('rl2:state'))
  const initial=await state()
  await page.goto(url+'#demo=again')
  await $('#trialOffers .offerVerdict').waitFor()
  assert.match(await text('.offerVerdict'),/逻各斯第二轮.*选「衣卡兹」/)
  assert.deepEqual(await $('.offerMeter b').allTextContents(),['+71 秒','+101 秒'])
  assert.match(await text('.offerWave'),/仁慈之触 × 15/)
  assert.match(await text('.offerWave'),/A3/)
  await $('[data-cfg=first]').selectOption('伊内丝')
  assert.deepEqual(await $('.offerMeter b').allTextContents(),['+18.1 秒','+38 秒'])
  await $('[data-cfg=first]').selectOption('维什戴尔')
  assert.match(await text('.offerVerdict'),/弹药/)
  assert.equal(await $('.offerMeter').count(),0)
  assert.equal(await $('.offerCard.favorable').count(),0)
  const duration=$('[data-ammo-time]')
  assert.ok(await duration.isVisible())
  await duration.fill('30')
  assert.deepEqual(await $('.offerMeter b').allTextContents(),['+75 秒','+105 秒'])
  await duration.fill('600.2')
  assert.equal(await $('.offerMeter').count(),0)
  await duration.fill('35.77')
  assert.deepEqual(await $('.offerMeter b').allTextContents(),['+80.8 秒','+110.8 秒'])
  await $('[data-cfg=first]').selectOption('逻各斯')
  assert.ok(await duration.isHidden())
  assert.equal(await duration.inputValue(),'')
  await page.setViewportSize({width:335,height:740})
  assert.ok(await page.evaluate(()=>['#modalBody','.offerSwitch','.offerTools'].every(
    s=>document.querySelector(s).clientWidth>=document.querySelector(s).scrollWidth)))
  assert.equal(await state(),initial)
})
