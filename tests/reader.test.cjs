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

check('识图可跨图暂存、移除、换同系列，未点击合并前不改本局',async({page,$,act,txt,click,get,image})=>{
  await act('picture','#relics');
  const put=async names=>{
    await $('#pictureFile').setInputFiles(await image());
    await $('[data-manual="0"]').waitFor();
    for(const [k,name] of names.entries())await $('[data-manual="'+k+'"]').fill(name);
  };
  await put(['地形图-α','原始痕迹']);
  await click('#stashFrame');
  assert.deepEqual((await get()).relics,[]);
  assert.equal(await $('#frameView').evaluate(c=>c.width),1);
  assert.equal(await $('#stagedNames button').count(),2);
  assert.ok(await $('#readLayout option[value=cards]').isDisabled());
  await put(['地形图-β','彩虹瓮']);
  assert.match(await txt('#applyImage'),/3/);
  await click('#stashFrame');
  assert.equal(await $('#stagedNames button').count(),3);
  await click('[data-remove="原始痕迹"]');
  assert.equal(await $('#stagedNames button').count(),2);
  await click('#applyImage');
  assert.deepEqual((await get()).relics,['地形图-β','彩虹瓮']);
  await act('picture','#relics');
  assert.ok(await $('#staged').isHidden());
  await put(['原始痕迹']);await click('#stashFrame');
  await click('#escapeImage');
  await act('picture','#relics');
  assert.equal(await $('#stagedNames button').count(),0);
  assert.ok(await $('#readLayout option[value=cards]').isEnabled());
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes('原始痕迹')));
});

check('连续收集按请求匹配，只在两帧后暂存，断开和同名窗口切换都会清空',async({page,$,act,click,emit,txt,get})=>{
  await emit({type:'state',target:'游戏',selection:1});
  await act('picture','#relics');
  const jpg=await page.evaluate(()=>{
    // Test only message ordering and UI state with synthetic classifier outputs.
    window.LensBelt.find=()=>({boxes:Array.from({length:4},()=>[0,0,50,50])});
    window.LensBelt.readPixels=(image,b,i)=>({image,rect:[i,0,50,50]});
    window.LensVision.identifyRelic=(m,e,img,r)=>({
      accepted:true,items:[{name:['原始痕迹','地形图','彩虹瓮'][r[0]],score:.99}]
    });
    return window.fakeImage();
  });
  const request=async id=>page.waitForFunction(id=>window.sent.includes('preview:'+id),id);
  const count=async n=>page.waitForFunction(n=>document.querySelector('#walkCount').textContent.includes('第 '+n+' 帧'),n);
  await click('#walkToggle');await request(1);
  await emit({type:'preview',id:8,jpg});
  assert.equal(await txt('#walkCount'),'等候第一帧');
  await emit({type:'preview',id:1,jpg});await count(1);
  assert.equal(await $('#stagedNames button').count(),0);
  await request(2);await emit({type:'preview',id:2,jpg});await count(2);
  assert.equal(await $('#stagedNames button').count(),2);
  assert.ok(await $('#applyImage').isDisabled());
  assert.deepEqual((await get()).relics,[]);
  await click('[data-remove="原始痕迹"]');
  assert.match(await txt('#walkCount'),/已暂存 1/);
  await request(3);await emit({type:'preview',id:3,jpg});await count(3);
  assert.equal(await $('#stagedNames button').count(),1);
  await emit({type:'state',target:'游戏',selection:2});
  assert.equal(await $('#stagedNames button').count(),0);
  assert.equal(await $('#walkToggle').getAttribute('aria-pressed'),'false');
  assert.match(await txt('#readerMessage'),/已切换/);
  await click('#walkToggle');await request(4);await click('#walkToggle');
  await emit({type:'preview',id:4,jpg});
  assert.equal(await txt('#walkCount'),'');
  await click('#walkToggle');await request(5);
  await emit({type:'preview',id:5,error:'目标窗口已关闭'});
  assert.equal(await txt('#readerMessage'),'目标窗口已关闭');
  assert.equal(await $('#walkToggle').getAttribute('aria-pressed'),'false');
  await click('#walkToggle');await request(6);
  await emit({type:'state',target:''});
  await emit({type:'preview',id:6,jpg});
  assert.ok(await $('#walkToggle').isDisabled());
  assert.ok(await $('#staged').isHidden());
  await click('#escapeImage');
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes('/9j/')));
});

check('横卡的三技能专三随暂存传到练度面板，复扫不覆盖已确认配置',async({page,$,act,txt,click,get,image})=>{
  await page.evaluate(()=>{
    window.LensCards.findCards=()=>[{
      box:[20,20,60,60],phase:2,level:90,certain:true,skill:3,rank:10
    }];
    window.LensVision.identifyPortrait=()=>({
      accepted:true,items:[{name:'维什戴尔',score:.99}]
    });
  });
  async function scan(){
    await act('picture','#team');
    await $('#pictureFile').setInputFiles(await image());
    await click('#stashFrame');
    assert.match(await txt('#stagedNames'),/S3 专三/);
    await click('#applyImage');
    await click('#opSummary [data-action=editOperator][data-v="维什戴尔"]');
  }
  await scan();
  assert.equal(await $('#unit_skill').inputValue(),'3');
  assert.equal(await $('#unit_rank').inputValue(),'10');
  await $('#unit_rank').selectOption('7');
  await act('confirmOperator');await act('applyRoster');
  assert.equal((await get()).details['维什戴尔'].known,true);
  await scan();
  assert.equal(await $('#unit_rank').inputValue(),'7');
});
