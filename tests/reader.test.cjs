'use strict';

const {before,after,test}=require('node:test');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {chromium}=require('playwright-core');

let browser;
before(async()=>{browser=await chromium.launch({channel:'msedge',headless:true});});
after(async()=>browser?.close());

function check(name,run){
  test(name,async()=>{
    const context=await browser.newContext({offline:true,serviceWorkers:'block',locale:'zh-CN',viewport:{width:1120,height:800}});
    const errors=[];
    try{
      const page=await context.newPage();
      page.setDefaultTimeout(4500);
      page.on('pageerror',error=>errors.push(error.message));
      // Exercise the packaged bridge on a locally fulfilled origin. No network.
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!=='https://roguelens.local'||!/^\/[\w.-]+\.(?:svg|js|css|html)$/.test(url.pathname)){
          errors.push(url.href);return route.abort();
        }
        return route.fulfill({path:resolve(__dirname,'../docs',url.pathname.slice(1))});
      });
      await page.addInitScript(()=>{
        window.sent=[];
        Object.defineProperty(window.chrome,'webview',{value:{
          postMessage(message){window.sent.push(message);},
          addEventListener(name,fn){if(name==='message')window.nativeEvent=data=>fn({data});}
        }});
        window.fakeImage=()=>{
          const c=document.createElement('canvas');
          c.width=640;c.height=360;
          const g=c.getContext('2d');g.fillStyle='#778899';g.fillRect(0,0,640,360);
          return c.toDataURL('image/jpeg').split(',')[1];
        };
      });
      await page.goto('https://roguelens.local/index.html');
      const $=s=>page.locator(s),click=s=>$(s).click(),txt=s=>$(s).innerText();
      const act=(key,from='')=>click(from+' [data-action="'+key+'"]');
      const emit=data=>page.evaluate(data=>window.nativeEvent(data),data);
      const get=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('rl2:state')));
      const image=async()=>({name:'sample.jpg',mimeType:'image/jpeg',buffer:Buffer.from(await page.evaluate(()=>window.fakeImage()),'base64')});
      await $('body[data-ready=yes]').waitFor();
      assert.deepEqual(await page.evaluate(()=>window.sent),['hello']);
      await run({page,$,click,act,txt,emit,get,image});
      assert.deepEqual(errors,[]);
    }finally{await context.close();}
  });
}

check('窗口预览只接受当前请求，切换窗口、断开和关闭都清空像素',async({page,$,act,click,emit,txt})=>{
  await emit({type:'state',target:'测试窗口 1'});
  await act('picture','#capture');
  await click('#grabWindow');await click('#grabWindow');
  assert.deepEqual(await page.evaluate(()=>window.sent),['hello','preview:1','preview:2']);
  const jpg=await page.evaluate(()=>window.fakeImage());
  await emit({type:'preview',id:1,jpg});
  assert.ok(await $('#frameView').isHidden());
  await emit({type:'state',target:'测试窗口 2'});
  await emit({type:'preview',id:2,jpg});
  assert.ok(await $('#frameView').isHidden());
  assert.match(await txt('#readerMessage'),/目标窗口已切换/);
  await click('#grabWindow');await emit({type:'preview',id:3,error:'窗口不可用'});
  assert.equal(await txt('#readerMessage'),'窗口不可用');
  await click('#grabWindow');await emit({type:'preview',id:4,jpg});
  await $('#frameView').waitFor();
  await emit({type:'state',target:''});
  assert.ok(await $('#grabWindow').isDisabled());
  assert.equal(await $('#frameView').evaluate(e=>e.width),1);
  await emit({type:'state',target:'测试窗口 3'});
  assert.ok(await $('#grabWindow').isEnabled());
  await click('#escapeImage');
  await emit({type:'preview',id:4,jpg});
  assert.equal(await $('#frameView').evaluate(e=>e.width),1);
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes('/9j/')));
});

check('拒绝伪造截图、对空白不猜答案，允许手动纠正，重复项与强化版不可同时导入',async({page,$,act,txt,click,get,image})=>{
  await act('picture','#relics');
  const input=$('#pictureFile');
  await input.setInputFiles({name:'wrong.png',mimeType:'image/png',buffer:Buffer.from('<svg/>')});
  await page.waitForFunction(()=>document.querySelector('#readerMessage').textContent.includes('只支持'));
  assert.ok(await $('#runModel').isDisabled());
  await input.setInputFiles(await image());
  await $('[data-manual="0"]').waitFor();
  assert.equal(await $('.recognitionRow select').count(),0);
  assert.ok(await $('#applyImage').isDisabled());
  await $('[data-manual="0"]').fill('无此名称');
  assert.ok(await $('#applyImage').isDisabled());
  const variants=await page.evaluate(()=>window.FACTS.relics.filter(x=>x.name.endsWith('-α')).map(x=>x.name));
  const original=variants[0].slice(0,-2);
  await $('[data-manual="0"]').fill(original);
  await $('[data-manual="1"]').fill(variants[0]);
  assert.match(await txt('#applyImage'),/重复项/);
  assert.ok(await $('#applyImage').isDisabled());
  await $('[data-check="0"]').uncheck();
  await click('#applyImage');
  assert.deepEqual((await get()).relics,[variants[0]]);
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes('sample.jpg')));
});

check('截图补录、核对技能和实测面板、切关、复盘与刷新后还原',async({page,$,click,act,txt,get,image})=>{
  await act('picture','#team');
  await $('#readLayout').selectOption('grid');
  await $('#pictureFile').setInputFiles(await image());
  await page.waitForFunction(()=>!document.querySelector('#runModel').disabled);
  await $('#readCols').fill('1');await click('#runModel');
  await $('[data-manual="0"]').fill('维什戴尔');await click('#applyImage');
  await click('#opList [data-action=editOperator][data-v="维什戴尔"]');
  await $('#unit_phase').selectOption('2');await $('#unit_level').fill('75');
  await $('#unit_skill').selectOption('3');await $('#unit_rank').selectOption('10');
  await click('#crewEdit details summary');await $('#unit_manual_atk').fill('1137');
  await act('confirmOperator');await act('applyRoster');
  await page.reload();
  const c=(await get()).details['维什戴尔'];
  assert.deepEqual([c.phase,c.level,c.skill,c.rank,c.manual.atk,c.known],[2,75,3,10,1137,true]);
  await act('relics');
  for(const n of ['原始痕迹','以勒什呓语','结晶之谜']){
    await $('#qrel').fill(n);await click('[data-action=toggleRelic][data-v="'+n+'"]');
  }
  await click('#doneRel');
  await act('relicCondition','#relics');
  await $('#isEpisode').check();await $('#inspired').selectOption('no');await act('applyRun');
  await $('#cost').fill('15');await $('#cost').press('Tab');
  await act('teamStats');
  assert.match(await txt('#fieldBox'),/原始痕迹/);
  assert.match(await txt('#fieldBox'),/20\/50/);
  await page.keyboard.press('Escape');
  await click('[data-action=outcome][data-v=pass]');await act('submitRun');
  await click('#list [data-action=stage][data-v="公害"]');
  const changed=(await get()).field;
  assert.deepEqual([changed.inspiration,changed.episode],['',false]);
  await act('history');await act('replay','#entries');
  const saved=(await get()).field;
  assert.deepEqual([saved.inspiration,saved.episode],['no',true]);
  await click('[data-action=removeRelic][data-v="原始痕迹"]');
  assert.equal((await get()).field.inspiration,'');
  assert.equal((await get()).field.episode,true);
});
