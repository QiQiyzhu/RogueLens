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
  assert.equal(await $('#stagedNames button').count(),3);
  assert.equal(await $('#stagedNames [data-remove="地形图-γ"]').count(),1);
  assert.ok(await $('#applyImage').isDisabled());
  assert.deepEqual((await get()).relics,[]);
  await click('[data-remove="原始痕迹"]');
  assert.match(await txt('#walkCount'),/已暂存 2/);
  await request(3);await emit({type:'preview',id:3,jpg});await count(3);
  assert.equal(await $('#stagedNames button').count(),2);
  assert.equal(await $('#stagedNames [data-remove="原始痕迹"]').count(),0);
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

check('手工构造数字，验证缩放、三位数、零值、灰卡和双面板拒读',async({page})=>{
  const got=await page.evaluate(()=>{
    function sampleHUD({dp=28,slots=5,scale=1,copy=false,omit=false,dim=1,exposure=1}={}){
      const c=document.createElement('canvas');
      c.width=Math.round((copy?2500:1280)*scale);c.height=Math.round(720*scale);
      const g=c.getContext('2d');g.scale(scale,scale);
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
        g.globalAlpha=exposure;
        if(!omit)badge(0,0,1);
        label(dp,81,-3,69);
        g.font='27px Microsoft YaHei';g.fillText('剩余可放置角色',-40,78);
        label(slots,105,68,30);
        for(const [x,n] of [[-96,18],[82,12]]){
          g.fillStyle='#070809';g.fillRect(x-23,120,46,48);
          g.globalAlpha=dim;
          badge(x,120,.44);label(n,x,142.5,34);
        }
        g.restore();
      }
      one(1116,415);
      if(copy)one(2336,415);
      return LensHUD.read(g.getImageData(0,0,c.width,c.height));
    }
    return [{},{dp:0,slots:0},{dp:101,slots:2,scale:.7},{scale:.56},
      {scale:1.42,dim:.5},{copy:true},{omit:true},{dp:8,slots:1,exposure:.56}].map(arg=>{
        const h=sampleHUD(arg);
        return h?[h.dp,h.slots,!!h.ambiguous,h.cards.map(c=>c.fee)]:null;
      });
  });
  assert.deepEqual(got,[
    [28,5,false,[18,12]],[0,0,false,[18,12]],[101,2,false,[18,12]],[28,5,false,[18,12]],
    [28,5,false,[18,12]],[null,null,true,[]],null,[8,1,false,[18,12]]
  ]);
});

check('部署栏连续预览、目标切换和晚到截图，均不更新队伍或藏品',async({page,$,act,click,get,emit,txt})=>{
  const before=await get();
  await emit({type:'state',target:'测试窗口 A',selection:2});
  await act('hand','#capture');
  assert.equal(await $('#readLayout').inputValue(),'hud');
  const jpg=await page.evaluate(()=>{
    let i=0;
    LensHUD.read=()=>({dp:++i+22,slots:3,cards:[{fee:20,job:'近卫',box:[5,8,52,52],
      hit:{accepted:true,items:[{name:'史尔特尔',score:.99}]}}]});
    return fakeImage();
  });
  const request=id=>page.waitForFunction(id=>window.sent.includes('preview:'+id),id);
  const send=id=>emit({type:'preview',id,jpg});
  await click('#walkToggle');await request(1);await send(1);
  await $('.handCard').waitFor();
  assert.match(await txt('#candidates'),/未连续确认/);
  assert.ok(await $('#applyImage').isDisabled());
  await request(2);await send(2);
  await page.waitForFunction(()=>document.querySelector('.handCard')?.dataset.trusted==='yes');
  assert.match(await txt('#candidates'),/24/);
  await click('#walkToggle');
  assert.match(await txt('#readerMessage'),/已暂停/);
  assert.equal(await txt('#applyImage'),'看完，关闭');
  await click('#walkToggle');await request(3);
  await emit({type:'state',target:'测试窗口 B',selection:3});await send(3);
  assert.equal(await $('.handCard').count(),0);
  assert.equal(await $('#frameView').getAttribute('width'),'1');
  await click('#walkToggle');await request(4);
  await emit({type:'preview',id:4,error:'窗口已关闭'});
  assert.equal(await txt('#readerMessage'),'窗口已关闭');
  assert.equal(await $('#walkToggle').getAttribute('aria-pressed'),'false');
  await click('#escapeImage');
  assert.deepEqual(await get(),before);
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes('/9j/')));
});

check('授法读数逐人修正、空栏校验、手动确认与撤销，关闭后释放控件和画面',async({page,$,act,click,get,txt,image})=>{
  const before=await get();
  await click('[data-screen=about]');
  await click('[data-action=sermonLab][data-v=storm]');
  const cmd=(key,value)=>click('#sermonBoard [data-sact='+key+']'+(value?'[data-sv='+value+']':''));
  const field=k=>$('#sermonBoard [data-sparam="sf_'+k+'"]');
  await cmd('fPanel','params');
  const original=await field('dp').inputValue();
  await cmd('fHand');
  assert.ok(await $('#readLayout').isDisabled());
  await page.evaluate(()=>{
    LensHUD.read=()=>({dp:76,slots:4,cards:[
      {fee:3,job:'装置或召唤物',box:[0,70,60,60]},
      {fee:24,job:'狙击',box:[60,70,60,60],hit:{accepted:true,items:[{name:'维什戴尔',score:.999}]}},
      {fee:9,job:'特种',box:[120,70,60,60],hit:{accepted:true,items:[{name:'砾',score:.999}]}}
    ]});
  });
  await $('#pictureFile').setInputFiles(await image());
  await $('#handStatus').waitFor();
  const selections=await page.locator('[data-passenger]').evaluateAll(nodes=>nodes.map(n=>n.value));
  assert.deepEqual(selections,['','维什戴尔','']);
  assert.ok(await $('#handDP').isDisabled());
  assert.match(await txt('#handStatus'),/维什戴尔 24/);
  await $('#handFee1').fill('');
  assert.ok(await $('#applyImage').isDisabled());
  await $('#handFee1').fill('26');
  await $('[data-passenger="2"]').selectOption('维什戴尔');
  assert.match(await txt('#handStatus'),/重复/);
  await $('[data-passenger="2"]').selectOption('');
  await $('#handStart').check();
  await $('#handDP').fill('100');
  assert.ok(await $('#applyImage').isDisabled());
  await $('#handDP').fill('76');
  await $('#handSlots').fill('7');
  assert.ok(await $('#applyImage').isDisabled());
  await $('#handSlots').fill('4');
  await page.setViewportSize({width:335,height:740});
  assert.ok(await $('#reader').evaluate(b=>b.scrollWidth<=b.clientWidth+1));
  await click('#applyImage');
  assert.equal(await field('dp').inputValue(),'76');
  assert.equal(await field('reserve').inputValue(),'2');
  assert.match(await txt('#sPanel'),/维什戴尔 · 实填/);
  assert.equal(await $('#frameView').getAttribute('width'),'1');
  assert.equal(await $('.handCard').count(),0);
  await cmd('fUndoHand');
  assert.equal(await field('dp').inputValue(),original);
  assert.equal(await field('reserve').inputValue(),'0');
  assert.doesNotMatch(await txt('#sPanel'),/维什戴尔 · 实填/);
  await cmd('close');
  await click('[data-screen=play]');
  await act('picture','#team');
  assert.ok(await $('#readLayout').isEnabled());
  assert.equal(await $('#readLayout').inputValue(),'cards');
  await click('#escapeImage');
  assert.deepEqual(await get(),before);
});

check('战况提醒按所选窗口的截帧时间走，识别失败或切窗不留上一帧建议',async({page,$,act,click,emit,txt,get})=>{
  await emit({type:'state',target:'测试窗口 A',selection:2});
  const before=await get();
  await act('hand','#capture');
  const jpg=await page.evaluate(()=>{
    window.count={defeated:0,total:31,life:3,paused:false,speed:2};
    LensHUD.read=()=>({dp:32,slots:3,cards:[],meter:{...window.count}});
    return fakeImage();
  });
  const send=async(id,at,changes={})=>{
    await page.waitForFunction(id=>sent.includes('preview:'+id),id);
    await page.evaluate(d=>Object.assign(count,d),changes);
    await emit({type:'preview',id,jpg,at,span:10});
    await page.waitForFunction(id=>document.querySelector('#readerMessage').textContent.startsWith('第 '+id+' 帧'),id);
  };
  await click('#walkToggle');await send(1,5000);
  assert.ok(await $('#watchSync').isDisabled());
  await $('#watchStage').selectOption('0授法');
  await $('#watchSeconds').fill('9');
  await click('#watchSync');
  assert.match(await txt('#watchNext'),/3.2 秒后出现/);
  await send(2,6050);
  assert.match(await txt('#watchStatus'),/11.1/);
  assert.match(await txt('#watchNext'),/1.1 秒后出现/);
  await send(3,7050,{paused:true});
  const hold=await txt('#watchStatus');
  assert.match(hold,/± 1/);
  await send(4,8050);
  assert.equal(await txt('#watchStatus'),hold);
  await send(5,9050,{speed:null,paused:false});
  assert.ok(await $('#watchResult').isHidden());
  assert.equal(await txt('#watchNext'),'');
  assert.match(await txt('#watchStatus'),/倍速/);
  await send(6,10050,{speed:1});
  assert.ok(await $('#watchResult').isHidden());
  await click('#watchSync');
  await click('#walkToggle');
  assert.match(await txt('#watchStatus'),/定格/);
  await emit({type:'state',target:'测试窗口 B',selection:3});
  assert.ok(await $('#battleWatch').isHidden());
  assert.equal(await $('#watchNext').count(),0);
  assert.deepEqual(await get(),before);
});

check('两结局出怪演练，已占格、转场、阵雷和窄窗口可操作，演练不写入本局',async({page,$,act,click,txt,get})=>{
  const before=await get();
  await act('hand','#capture');
  await click('#watchExample');
  assert.match(await txt('#watchName'),/授法 · N18/);
  assert.match(await txt('#watchNext'),/G12 → F7/);
  assert.match(await txt('#watchAction'),/试放/);
  const first=await $('#watchExclude').getAttribute('data-tile');
  await click('#watchExclude');
  assert.notEqual(await $('#watchExclude').getAttribute('data-tile'),first);
  assert.ok(await txt('#watchTaken'));
  await click('#watchUndo');
  assert.equal(await $('#watchExclude').getAttribute('data-tile'),first);
  await $('#watchSeconds').fill('32');
  await click('#watchSync');
  assert.match(await txt('#watchWarnings'),/3 秒后落雷/);
  await $('#watchBranch').selectOption('0');
  assert.ok(await $('#watchResult').isHidden());
  await click('#watchSync');
  assert.match(await txt('#watchNext'),/奎隆/);
  assert.match(await txt('#watchAction'),/已送达/);
  assert.equal(await txt('#watchWarnings'),'');
  await click('#watchSwitch');
  assert.match(await txt('#watchName'),/朝谒/);
  assert.match(await txt('#watchStatus'),/仁慈之触/);
  await $('#watchAnchor').selectOption('');
  await click('#watchSync');
  assert.match(await txt('#watchWarnings'),/换波/);
  await click('#watchWarnings button');
  assert.match(await txt('#watchStatus'),/参照点后 0/);
  await page.setViewportSize({width:375,height:770});
  await click('#watchAdvance');
  assert.match(await txt('#watchStatus'),/参照点后 5/);
  assert.ok(await $('#reader').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await click('#watchExit');
  assert.ok(await $('#battleWatch').isHidden());
  assert.ok(await $('#openFirst').isVisible());
  assert.deepEqual(await get(),before);
});

check('从独立绘制的笔画读取计数、倍速和暂停，拒绝缺标、倒置数字与遮挡字段',async({page})=>{
  const got=await page.evaluate(()=>{
    function sample(n,total,life,{scale=1,pause=false,speed=2,hide=false,extra=false}={}){
      const c=document.createElement('canvas');
      c.width=1920*scale;c.height=1080*scale;
      const g=c.getContext('2d');
      g.scale(scale,scale);g.fillStyle='#222931';g.fillRect(0,0,1920,1080);
      function stroke(x,y,u,v,width=3,color='white'){
        g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.lineWidth=width;g.strokeStyle=color;g.stroke();
      }
      function tri(x,y,w,h){
        g.fillStyle='white';g.beginPath();g.moveTo(x,y-h/2);g.lineTo(x+w,y);g.lineTo(x+.205*h,y+h/2);g.fill();
      }
      g.save();
      g.translate(extra?899:762,39);
      const color='#ff7d00';
      if(!hide){
        g.lineWidth=3;g.strokeStyle=color;
        for(const r of [16,29]){
          g.beginPath();g.arc(0,0,r,0,Math.PI*2);g.stroke();
        }
        stroke(-35,0,35,0,3,color);
        stroke(-10,34,10,34,4,color);
        g.fillStyle=color;g.fillRect(-15,11,30,6);g.fillRect(-8,-7,16,10);
      }
      g.fillStyle='#fff';g.fillRect(276,-14,16,42);
      g.fillRect(271,-16,26,8);g.fillRect(267,19,34,10);
      g.font='35px Arial';g.textAlign='left';g.textBaseline='alphabetic';
      const a=g.measureText(n).width,b=g.measureText(total).width;
      const mid=107+(a-b)/2;
      g.fillText(n,mid-9-a,18);g.fillText(total,mid+9,18);
      stroke(mid-5.6,18,mid+5.6,-6);
      if(life!=null){
        g.textAlign='center';g.fillStyle='#ff7777';g.fillText(life,378,18);
      }
      g.restore();
      if(speed){
        const x=speed===2?1662:1656;
        stroke(x-16,45,x+16,81,7);stroke(x+11,45,x-11,81,7);
        for(let j=0;j<speed;j++)tri(1638-(speed-1)*11+j*20,103,27,25);
      }
      if(pause)tri(1775,80,51,45);
      else for(const x of [1780,1812])stroke(x,58,x+9,102,17);
      // Currency and a status line supply the independent lower anchor.
      g.translate(1772,775);
      g.fillStyle='white';
      g.beginPath();g.moveTo(-23,0);g.lineTo(0,-23);g.lineTo(23,0);g.lineTo(0,23);g.fill();
      g.lineWidth=5.8;g.strokeStyle='black';g.beginPath();g.arc(.3,0,8.8,.55,Math.PI*2-.55);g.stroke();
      g.font='69px Arial';g.textAlign='center';g.fillText('28',81,21);
      g.font='27px Microsoft YaHei';g.fillText('剩余可放置角色',-40,78);
      g.font='30px Arial';g.fillText('5',105,78);
      const result=LensHUD.read(g.getImageData(0,0,c.width,c.height));
      return result?.meter??null;
    }
    return [sample(3,27,5),sample(22,32,6,{scale:.8,pause:true,speed:1}),
      sample(2,44,25,{extra:true}),sample(2,32,null,{speed:null}),
      sample(4,35,6,{hide:true}),sample(25,20,3),sample(45,60,6,{scale:.55})];
  });
  assert.deepEqual(got,[
    {defeated:3,total:27,life:5,paused:false,speed:2},
    {defeated:22,total:32,life:6,paused:true,speed:1},
    {defeated:2,total:44,life:25,paused:false,speed:2},
    {defeated:2,total:32,life:null,paused:false,speed:null},null,
    {defeated:null,total:null,life:3,paused:false,speed:2},
    {defeated:45,total:60,life:6,paused:false,speed:2}
  ]);
});

check('按读数重算只影响本页，生命变化、画面丢失和切关后不继承旧加成',async({page,$,act,click,emit,txt,get})=>{
  await page.evaluate(()=>{
    const k='rl2:state',v=JSON.parse(localStorage.getItem(k));
    Object.assign(v,{squad:['伊内丝'],name:'授法',d:18,relics:['国王的新枪','诸王的冠冕','国王的延伸','湖中神盾','魔王的旗帜']});
    v.field.life={current:2,max:3,shield:'yes'};
    localStorage.setItem(k,JSON.stringify(v));
  });
  await page.reload();
  const ref=await get();
  await emit({type:'state',target:'测试窗口 A',selection:2});
  await act('hand','#capture');
  const jpg=await page.evaluate(()=>{
    const suggest=LensWatch.suggest;
    LensWatch.suggest=(...args)=>{
      window.fighter=args[3][0];
      return suggest(...args);
    };
    window.count={defeated:0,total:31,life:1,paused:true,speed:1};
    LensHUD.read=()=>({dp:32,slots:3,cards:[],meter:{...count}});
    return fakeImage();
  });
  const tick=async(id,life)=>{
    await page.waitForFunction(id=>sent.includes('preview:'+id),id);
    await page.evaluate(n=>count.life=n,life);
    await emit({type:'preview',id,jpg,at:4000+900*id,span:5});
    await page.waitForFunction(id=>document.querySelector('#readerMessage').textContent.startsWith('第 '+id+' 帧'),id);
  };
  const stats=()=>page.evaluate(()=>[fighter.v.atk,fighter.v.speed,fighter.v.hp]);
  await click('#walkToggle');await tick(1,1);
  await $('#watchSeconds').fill('9');await click('#watchSync');
  await $('#watchOperator').selectOption('伊内丝');
  const low=await stats();
  assert.match(await txt('#watchLifeNote'),/暂停相关加成/);
  await click('#watchLifeApply');
  const high=await stats();
  assert.equal(high[0],Math.round(low[0]*2.5));
  assert.equal(high[1],low[1]+50);
  assert.equal(high[2],low[2]);
  assert.match(await txt('#watchLifeNote'),/1\/3/);
  await tick(2,1);
  assert.deepEqual(await stats(),high);
  await tick(3,null);
  assert.deepEqual(await stats(),low);
  assert.ok(await $('#watchLifeApply').isDisabled());
  await tick(4,3);
  assert.deepEqual(await stats(),low);
  await click('#watchLifeApply');
  assert.equal((await stats())[1],low[1]+30);
  await tick(5,4);
  assert.ok(await $('#watchLifeApply').isDisabled());
  assert.match(await txt('#watchLifeNote'),/超过上限/);
  await $('#watchStage').selectOption('0朝谒');
  assert.match(await txt('#watchLifeNote'),/\?\/\?/);
  assert.match(await txt('#watchLifeNote .todo'),/神盾/);
  await click('#walkToggle');
  assert.deepEqual(await get(),ref);
});

check('冷却补位 · 倒计时与演练倍速同步，切成定格或窄窗可换排法和排除格子',async({page,$,act,click,txt,get})=>{
  const before=await get();
  await act('hand','#capture');await click('#watchExample');await click('[data-ticks="85"]');
  await $('.watchWindow').first().waitFor();
  assert.match(await txt('#watchAction'),/冷却后试放 伊内丝 · F8 → 朝右/);
  assert.match(await txt('#watchInfo'),/可试阻挡[\s\S]*2.0 秒[\s\S]*8.5 秒[\s\S]*0.4 秒操作/);
  await click('#watchExclude');
  assert.doesNotMatch(await txt('#watchAction'),/F8/);
  assert.match(await txt('#watchTaken'),/F8/);
  await click('#watchUndo');
  await click('[data-delay="-1"]');
  assert.doesNotMatch(await txt('#watchAction'),/伊内丝/);
  await click('[data-delay="0"]');
  assert.match(await txt('#watchAction'),/伊内丝/);
  await click('[data-ticks="110"]');
  assert.match(await txt('#watchAction'),/F9 ←/);
  assert.match(await txt('#watchInfo'),/只算射程/);
  await click('[data-ticks="251"]');
  assert.match(await txt('#watchAction'),/赶不上/);
  assert.equal(await $('.watchGauge').count(),0);
  await click('[data-ticks="85"]');
  await click('#watchPause');
  const frozen=await txt('#watchWait');
  await click('#watchAdvance');
  assert.equal(await txt('#watchWait'),frozen);
  await click('#watchRestart');await click('#watchRate');
  assert.match(await txt('#watchWait'),/7.0 秒/);
  assert.match(await txt('#watchInfo'),/0.8 秒操作/);
  await click('#watchAdvance');
  assert.ok(await $('#watchWait').isHidden());
  assert.doesNotMatch(await txt('#watchAction'),/冷却后/);
  await page.setViewportSize({width:320,height:730});
  for(const n of [251,85,110]){
    await click('[data-ticks="'+n+'"]');
    for(const sel of ['#reader','#battleWatch','#watchWait','#watchInfo','#watchAction']){
      assert.ok(await $(sel).evaluate(el=>el.scrollWidth<=el.clientWidth+1),sel);
    }
  }
  await click('#watchSwitch');
  assert.ok(await $('#watchWait').isHidden());
  await click('#watchExit');
  assert.deepEqual(await get(),before);
});

check('冷却补位 · 阵容和雷同卡面不混用，明暗变化、换卡、读数回跳或掉帧立即撤下旧建议',async({page,$,act,click,emit,txt,get})=>{
  await page.evaluate(()=>{
    const k='rl2:state',v=JSON.parse(localStorage.getItem(k));
    Object.assign(v,{squad:['伊内丝','山'],name:'授法',d:18});
    localStorage.setItem(k,JSON.stringify(v));
  });
  await page.reload();
  const before=await get();
  await emit({type:'state',target:'测试窗口 2',selection:4});
  await act('hand','#capture');
  const jpg=await page.evaluate(()=>{
    window.keys={ticks:85,job:'先锋',name:'伊内丝',ok:true};
    LensHUD.read=()=>({
      meter:{defeated:0,total:31,life:3,speed:1,paused:true},dp:35,slots:4,
      cards:[{fee:13,cooldown:true,coolTicks:keys.ticks,job:keys.job,box:[40,270,65,65],
        hit:{accepted:keys.ok,items:[{name:keys.name}]}}]
    });
    return fakeImage();
  });
  const read=async(id,patch={},at=900*id)=>{
    await page.waitForFunction(id=>sent.includes('preview:'+id),id);
    await page.evaluate(e=>Object.assign(keys,e),patch);
    await emit({type:'preview',id,jpg,at,span:4});
    await page.waitForFunction(id=>document.querySelector('#readerMessage').textContent.startsWith('第 '+id+' 帧'),id);
  };
  await click('#walkToggle');await read(1);
  await $('#watchSeconds').fill('9');await click('#watchSync');
  await click('[data-delay="0"]');
  assert.match(await txt('#watchAction'),/暂停读数/);
  await read(2);
  await click('[data-delay="0"]');
  assert.match(await txt('#watchAction'),/冷却后试放 伊内丝/);
  assert.match(await txt('.handCard'),/冷却约 8.5 秒/);
  await read(3);
  assert.match(await txt('#watchAction'),/冷却后试放 伊内丝/);
  await read(4,{ticks:187});
  assert.doesNotMatch(await txt('#watchAction'),/伊内丝/);
  await read(5,{job:'近卫',name:'山',ticks:64});
  await click('[data-delay="0"]');
  await read(6,{ticks:62});
  assert.doesNotMatch(await txt('#watchAction'),/冷却后试放/);
  await click('[data-delay="0"]');
  assert.match(await txt('#watchAction'),/冷却后试放 山/);
  await read(7,{},10400);
  assert.ok(await $('#watchResult').isHidden());
  assert.equal(await txt('#watchAction'),'');
  await read(8,{ok:false},11300);await click('#watchSync');
  await click('#walkToggle');
  await click('[data-delay="0"]');
  assert.equal(await $('#watchWaitName option').count(),2);
  await $('#watchWaitName').selectOption('山');
  assert.match(await txt('#watchInfo'),/手选假设/);
  await emit({type:'state',target:'测试窗口 3',selection:5});
  assert.ok(await $('#battleWatch').isHidden());
  assert.deepEqual(await get(),before);
});

check('冷却补位 · 本机数字模型读取小数点，拒绝遮挡、前导零、额外数字和非红底',async({page})=>{
  const report=await page.evaluate(()=>{
    function draw(text,scale=1,font='Arial',bg='#551B15',offset=0,mask=false){
      const canvas=document.createElement('canvas');
      canvas.width=Math.round(scale*200);canvas.height=Math.round(scale*208);
      const g=canvas.getContext('2d');
      g.scale(scale,scale);
      g.fillStyle=bg;g.fillRect(0,0,200,208);
      g.translate(100,115);
      g.strokeStyle='#b88b85';g.lineWidth=6;
      g.beginPath();g.arc(0,0,46,0,7);g.stroke();
      g.strokeStyle='#eee';g.beginPath();g.arc(0,0,46,1.75,4.9);g.stroke();
      g.fillStyle='#fff';
      g.font='bold 36px '+font;
      g.textAlign='center';
      if(text[0]==='-')g.fillText(text,0,15);
      else{
        const delta=20*(text.length-3);
        for(let i=0;i<text.length;i++){
          const center=i<text.length-2?-13-delta/2+20*i:i===text.length-2?2+delta/2:17+delta/2;
          g.fillText(text[i],center,15);
        }
      }
      if(mask){g.fillStyle=bg;g.fillRect(-40,9,80,10);}
      const img=g.getImageData(0,0,canvas.width,canvas.height);
      const x=(124+offset)*scale,y=(16+offset)*scale;
      return [LensHUD.cooldown(img,x,y,scale),LensHUD.countdown(img,x,y,scale)];
    }
    const valid=['0.0','1.1','9.9','10.0','11.1','85.2','99.9','27.1','25.1','67.3','66.4','52.5','8.5'];
    const invalid=['8 5','25 1','00.1','100.0','3.','8.','1.12','  .'];
    return {
      matches:valid.filter(s=>{const [visible,v]=draw(s);return visible&&v===Math.round(Number(s)*10);}),
      valid,
      cover:valid.some(s=>draw(s,1,'Arial',undefined,0,true)[1]!=null),
      other:valid.some(s=>draw(s,1,'Arial','#335454')[0]),
      guessed:invalid.filter(s=>draw(s)[1]!=null)
    };
  });
  assert.deepEqual(report.matches,report.valid);
  assert.equal(report.cover,false);
  assert.equal(report.other,false);
  assert.deepEqual(report.guessed,[]);
});

check('从抓帧推到显示 · 用本机耗时推进下一只与进门时间，按暂停回到截帧',async({page,$,act,click,emit,txt,get})=>{
  const before=await get();
  await emit({type:'state',target:'测试窗口 2',selection:8});
  await act('hand','#capture');
  const jpg=await page.evaluate(()=>{
    window.tick=200;
    Object.defineProperty(performance,'now',{value:()=>tick});
    LensHUD.read=()=>{
      tick+=300;
      return {meter:{defeated:0,total:31,life:3,speed:2,paused:false},dp:35,slots:4,cards:[]};
    };
    return fakeImage();
  });
  await click('#walkToggle');
  await page.waitForFunction(()=>sent.includes('preview:1'));
  await emit({type:'preview',id:1,jpg,at:98000,age:300,span:0});
  await page.waitForFunction(()=>document.querySelector('#readerMessage').textContent.startsWith('第 1 帧'));
  await $('#watchStage').selectOption('0授法');
  await $('#watchSeconds').fill('9');
  await click('#watchSync');
  assert.match(await txt('#watchStatus'),/10.2 游戏秒.*已推算 1.2 秒/);
  assert.match(await txt('#watchNext'),/2 秒后出现/);
  await page.evaluate(()=>{tick+=500;});
  await page.waitForFunction(()=>document.querySelector('#watchStatus').textContent.includes('11.2 游戏秒'));
  await click('#walkToggle');
  assert.match(await txt('#watchStatus'),/定格.*9 游戏秒/);
  assert.match(await txt('#watchNext'),/3.2 秒后出现/);
  assert.deepEqual(await get(),before);
});

check('按需读模型 · 脚本保序并行下载，演练不拉取权重。失败可在原截图重试',async({page,act,click,$,image,txt,get})=>{
  const before=await get(),requests=[];
  assert.ok(await page.evaluate(()=>Array.from(document.scripts).filter(s=>s.src).every(s=>s.defer&&!s.async)));
  await page.route('**/models.js?**',route=>{
    const request=route.request();
    requests.push([request.url(),request.method(),request.postData()]);
    return requests.length===1?route.abort():route.fallback();
  });
  await act('hand','#capture');await click('#watchExample');
  assert.equal(await page.evaluate(()=>window.RLWeights),undefined);
  assert.deepEqual(requests,[]);
  await click('#watchExit');
  await page.evaluate(()=>{
    LensHUD.read=(_image,options)=>({dp:23,slots:2,cards:[{fee:9,cooldown:true,coolTicks:85,
      job:'先锋',box:[3,190,108,110],hit:options?.redeploy?{items:[{name:'伊内丝'}],accepted:true}:null}]});
  });
  await $('#pictureFile').setInputFiles(await image());
  await page.waitForFunction(()=>document.querySelector('#readerMessage').textContent.includes('头像模型未加载'));
  assert.match(await txt('#candidates'),/23[\s\S]*姓名待核[\s\S]*先锋[\s\S]*8.5 秒/);
  await click('#runModel');
  await page.waitForFunction(()=>document.querySelector('#candidates').textContent.includes('伊内丝'));
  await click('#runModel');await $('.handCard').first().waitFor();
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0],requests[1]);
  assert.match(requests[0][0],/^https:\/\/roguelens\.local\/models\.js\?v=[0-9a-f]{12}$/);
  assert.deepEqual(requests[0].slice(1),['GET',null]);
  assert.deepEqual(await get(),before);
});

check('按需读模型 · 等待时关窗换图，只处理最后一帧',async({page,$,act,click,image,get})=>{
  const before=await get();
  let hits=0,done;
  const waiting=new Promise(resolve=>{done=resolve;});
  await page.route('**/models.js?**',async route=>{
    hits++;await waiting;await route.fallback();
  });
  await page.evaluate(()=>{window.framesRead=0;LensHUD.read=()=>{framesRead++;return {dp:35,slots:2,cards:[]};};});
  try{
    await act('hand','#capture');
    await $('#pictureFile').setInputFiles(await image());
    await page.waitForFunction(()=>document.querySelector('#readerMessage').textContent.includes('加载识图模型'));
    await click('#escapeImage');
    assert.equal(await $('#frameView').evaluate(c=>c.width),1);
    await act('hand','#capture');
    await $('#pictureFile').setInputFiles(await image());
    await page.waitForFunction(()=>document.querySelector('#readerMessage').textContent.includes('加载识图模型'));
    done();
    await page.waitForFunction(()=>document.querySelector('#candidates').textContent.includes('35'));
    assert.equal(hits,1);
    assert.equal(await page.evaluate(()=>framesRead),1);
    assert.deepEqual(await get(),before);
  }finally{done();}
});

check('透视预览核对门与总数，空编队按本帧试排，排除格和切换练度均不写回',async({page,$,click,act,txt,get})=>{
  const before=await get();
  await act('hand','#capture');
  const encoded=await page.evaluate(()=>{
    const G=LensProjection,board=RLAtlas.ro4_n_2_2;
    const c=document.createElement('canvas');
    c.width=1280;c.height=720;
    const ctx=c.getContext('2d'),geo=G.lens(board,c.width,c.height);
    ctx.fillStyle='#333';ctx.fillRect(0,0,c.width,c.height);ctx.lineWidth=3;
    for(const g of G.gates(board,geo)){
      ctx.strokeStyle=g.goal?'#38b4ff':'#ff5040';
      for(const [a,b] of G.edges(geo,g)){
        ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
      }
    }
    LensHUD.read=()=>({dp:56,slots:5,meter:{defeated:7,total:28,speed:2,life:1,paused:false},
      cards:[{job:'狙击',fee:22,hit:{accepted:true,items:[{name:'维什戴尔'}]},box:[100,619,88,100]}]});
    return c.toDataURL().split(',')[1];
  });
  await $('#pictureFile').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(encoded,'base64')});
  await $('[data-match="0拆东补西"]').waitFor();
  assert.equal(await $('#watchSightCandidates button').count(),2);
  await click('[data-match="0拆东补西"]');
  await $('#watchSeconds').fill('20');await click('#watchSync');
  assert.match(await txt('#watchFloor'),/35.4 秒/);
  assert.match(await txt('#watchStatus'),/计数超过/);
  assert.ok(await $('#watchSight').isHidden());
  await $('#watchSeconds').fill('58');await click('#watchSync');
  await $('.scopePin').waitFor();
  assert.equal(await $('#sightFrame').evaluate(c=>c.width),1280);
  assert.match(await txt('#sightLabel'),/对齐 4 处/);
  assert.match(await txt('#watchInfo'),/精1 .*S2/);
  await $('#watchTrialLevel').selectOption('2');
  assert.match(await txt('#watchInfo'),/精2 .*S3/);
  const pos=await $('.scopePin').getAttribute('data-tile');
  assert.ok((await txt('#watchAction')).includes(pos));
  await click('#sightRange');
  assert.ok(await $('.scopeReach').count()>1);
  const cell=$('.scopeTouch[data-name="'+pos+'"]');
  await cell.click();
  assert.equal(await cell.getAttribute('aria-pressed'),'true');
  assert.ok((await txt('#watchTaken')).includes(pos));
  assert.notEqual(await $('.scopePin').getAttribute('data-tile'),pos);
  await cell.press('Enter');
  assert.equal(await cell.getAttribute('aria-pressed'),'false');
  assert.equal(await $('.scopePin').getAttribute('data-tile'),pos);
  await $('#watchTrialLevel').selectOption('0');
  assert.equal(await $('.scopePin').count(),0);
  assert.ok(await $('#watchSight').isVisible());
  await $('#watchTrialLevel').selectOption('1');
  assert.equal(await $('.scopePin').count(),1);
  await page.setViewportSize({width:320,height:720});
  for(const sel of ['#reader','#battleWatch','#watchSight','#watchSightCandidates']){
    assert.ok(await $(sel).evaluate(el=>el.scrollWidth<=el.clientWidth+1),sel);
  }
  await page.evaluate(()=>{window.oldPreview=document.getElementById('sightFrame');});
  await click('[data-match="1拆东补西"]');
  assert.equal(await page.evaluate(()=>oldPreview.width),1);
  assert.ok(await $('#watchSight').isHidden());
  await click('#escapeImage');
  assert.equal(await $('#sightFrame').count(),0);
  assert.deepEqual(await get(),before);
  assert.deepEqual(await page.evaluate(()=>sent),['hello']);
});
check('演练箭头与方向、枷锁和震撼装置联动，关闭后不留演练格',async({page,$,act,txt,click})=>{
  await act('hand','#capture');await click('#watchExample');await click('#watchGate');
  const pin=async(id,dir)=>{
    assert.equal(await $('.scopePin').getAttribute('data-tile'),id);
    assert.equal(await $('.scopePin').getAttribute('data-dir'),String(dir));
    assert.ok((await txt('#watchAction')).includes(id));
  };
  assert.match(await txt('#sightLabel'),/演练/);
  await pin('E5',2);
  assert.equal(await $('.scopeDevice').count(),1);
  assert.equal(await $('.scopeBind[data-now="true"]').count(),10);
  assert.equal(await $('.scopeBind[data-risk="E5"]').count(),0);
  assert.match(await txt('#sightRisk'),/37\.2 秒.*10 格/);
  assert.match(await $('.scopeTouch[data-name="B6"]').getAttribute('aria-label'),/术师 1 枷锁范围内/);
  await click('#sightDanger');
  assert.equal(await $('.scopeBind').count(),0);
  await pin('E5',2);
  await click('#sightDanger');
  assert.match(await txt('#sightTrail'),/猎狗pro.*C1 → D7.*17\.2 秒/);
  assert.equal(await $('#sightDot').getAttribute('visibility'),'visible');
  await click('#sightTrace');
  assert.ok(await $('#sightTrail').isHidden());
  assert.equal(await $('.scopeTrace').count(),0);
  await click('#sightTrace');
  await click('.scopeTouch[data-name=E5]');await pin('F5',2);
  await click('#watchUndo');await pin('E5',2);
  await click('#watchBlast');await pin('B7',2);
  assert.equal(await $('.scopeBind[data-risk="B2"]').count(),1);
  await click('#watchBind button');await pin('B2',1);
  assert.equal(await $('.scopeBind').count(),0);
  assert.match(await txt('#sightRisk'),/未发现/);
  await click('#watchBind button');
  await click('#watchAdvance');
  assert.equal(await $('.scopeDevice').count(),0);
  assert.equal(await $('.scopeBind[data-risk="B4"]').getAttribute('data-now'),'false');
  assert.equal(await $('.scopeBind text').count(),0);
  assert.match(await txt('#sightRisk'),/虚线 11 格约 3 秒后入圈/);
  await click('#watchAdvance');
  assert.equal(await $('.scopeBind[data-risk="B4"]').getAttribute('data-now'),'true');
  await click('#watchSwitch');
  assert.equal(await $('.scopeTouch').count(),0);
  assert.ok(await $('#watchSight').isHidden());
});

check('蓝条连续两帧才避开，手动放行到信号消失，换窗销毁预览',async({page,$,act,click,txt,emit,get})=>{
  const before=await get();
  await emit({type:'state',target:'测试窗口 A',selection:2});
  await act('hand','#capture');
  const [empty,busy]=await page.evaluate(()=>{
    const G=LensProjection,board=RLAtlas.ro4_n_2_2;
    const c=document.createElement('canvas');
    c.width=1280;c.height=720;
    const ctx=c.getContext('2d'),geo=G.lens(board,c.width,c.height);
    ctx.fillStyle='#333';ctx.fillRect(0,0,c.width,c.height);ctx.lineWidth=3;
    for(const g of G.gates(board,geo)){
      ctx.strokeStyle=g.goal?'#38b4ff':'#ff5040';
      for(const [a,b] of G.edges(geo,g)){
        ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
      }
    }
    LensHUD.read=()=>({dp:56,slots:5,meter:{defeated:0,total:28,speed:1,life:3,paused:false},
      cards:[{job:'狙击',fee:22,hit:{accepted:true,items:[{name:'维什戴尔'}]},box:[100,619,88,100]}]});
    const jpeg=()=>c.toDataURL('image/jpeg',.96).split(',')[1],blank=jpeg();
    const [x,y]=geo.tile([5,4]);
    ctx.fillStyle='rgb(110,190,227)';ctx.fillRect(Math.round(x-41),Math.round(y+33),83,5);
    return [blank,jpeg()];
  });
  const send=async(id,jpg)=>{
    await page.waitForFunction(id=>sent.includes('preview:'+id),id);
    await emit({type:'preview',id,jpg,at:4500+id*510,span:10});
    await page.waitForFunction(id=>document.querySelector('#readerMessage').textContent.startsWith('第 '+id+' 帧'),id);
  };
  const tile=$('.scopeTouch[data-name="E6"]');
  const state=async(cue,taken)=>{
    assert.equal(await $('.scopeBar[data-cue="E6"]').count(),cue?1:0);
    assert.equal(await tile.getAttribute('aria-pressed'),String(taken));
    assert.equal((await txt('#watchTaken')).includes('E6'),taken);
    if(cue)assert.match(await txt('#sightBars'),taken?/已避开 E6/:/请核对 E6/);
  };
  await click('#walkToggle');await send(1,busy);
  await click('[data-match="0拆东补西"]');
  await $('#watchSeconds').fill('20');await click('#watchSync');
  await state(true,false);assert.equal(await $('.scopeBind').count(),0);await click('#sightTrace');await state(true,false);
  await send(2,busy);await state(true,true);
  await send(3,empty);await state(false,false);
  await send(4,busy);await state(true,false);
  await send(5,busy);await state(true,true);
  await tile.click();await state(true,false);
  await send(6,busy);await state(true,false);
  await send(7,empty);await send(8,busy);await send(9,busy);await state(true,true);
  await click('#watchUndo');await state(true,false);
  await tile.press('Enter');await state(true,true);
  await send(10,empty);await state(false,true);
  await page.evaluate(()=>{window.oldPreview=document.getElementById('sightFrame');});
  await emit({type:'state',target:'测试窗口 B',selection:3});
  assert.ok(await $('#watchSight').isHidden());
  assert.equal(await page.evaluate(()=>oldPreview.width),1);
  assert.equal(await $('.scopeBar').count(),0);
  assert.deepEqual(await get(),before);
});

check('跟随试排 · 桌面演练入口、连续核对、卡费冲突、计数换局、断开后清空',async({page,$,click,txt,emit,get})=>{
  const initial=await get();
  await emit({type:'state',target:'练习窗口',selection:4});
  await click('button[data-screen=practice]');
  await click('#practiceHighlights [data-demo=follow]');
  await $('#orderPlay').waitFor({timeout:12000});
  assert.match(await txt('#orderName'),/B5.*朝上/);
  const jpg=await page.evaluate(()=>{
    const G=LensProjection,board=RLAtlas.ro4_n_2_2;
    const c=document.createElement('canvas');
    c.width=1280;c.height=720;
    const ctx=c.getContext('2d'),geo=G.lens(board,c.width,c.height);
    ctx.fillStyle='#333';ctx.fillRect(0,0,c.width,c.height);ctx.lineWidth=3;
    for(const g of G.gates(board,geo)){
      ctx.strokeStyle=g.goal?'#38b4ff':'#ff5040';
      for(const [a,b] of G.edges(geo,g)){
        ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
      }
    }
    window.feed={total:27,price:11,dp:15};
    LensHUD.read=()=>({dp:feed.dp,slots:4,meter:{defeated:0,total:feed.total,speed:1,life:3,paused:true},
      cards:[{job:'近卫',fee:feed.price,hit:{accepted:true,items:[{name:'山'}]},box:[100,619,88,100]}]});
    return c.toDataURL('image/jpeg',.96).split(',')[1];
  });
  const send=async(id,update={})=>{
    await page.waitForFunction(id=>sent.includes('preview:'+id),id);
    await page.evaluate(update=>Object.assign(feed,update),update);
    await emit({type:'preview',id,jpg,at:2000+id*550,span:10});
    await page.waitForFunction(id=>document.querySelector('#readerMessage').textContent.startsWith('第 '+id+' 帧'),id);
  };
  const pin=async cell=>assert.deepEqual(await $('.scopePin').evaluateAll(a=>a.map(e=>e.dataset.tile)),cell?[cell]:[]);
  await click('#orderPlay');await click('#walkToggle');await send(1);
  assert.ok(await $('#orderDrill').isHidden());
  assert.match(await txt('#orderName'),/校时/);
  assert.ok(await $('#watchBranch').isHidden());
  assert.ok(await $('#watchStage').isHidden());
  assert.ok(await $('#watchEMP').isHidden());
  await $('#watchSeconds').fill('10');await click('#watchSync');
  await pin(null);assert.match(await txt('#orderCheck'),/未可靠/);
  await send(2);await pin('F4');
  assert.match(await txt('#orderName'),/山.*F4.*朝左/);
  assert.ok(await $('#watchOperator').isHidden());
  await click('.scopeTouch[data-name=F4]');await pin(null);
  assert.match(await txt('#orderCheck'),/F4 已排除/);
  await click('#watchUndo');await pin('F4');
  await send(3,{dp:8});await pin(null);assert.match(await txt('#orderCheck'),/差 3 费/);
  await send(4,{dp:20,price:12});await send(5);
  await pin(null);assert.match(await txt('#orderCheck'),/卡费与试排/);
  await send(6,{total:28});await pin(null);
  assert.match(await txt('#orderName'),/异常|校时/);
  await click('#watchSync');await pin(null);
  assert.match(await txt('#orderName'),/画面 28，试排 27/);
  await emit({type:'state',target:'另一个窗口',selection:5});
  await pin(null);
  assert.match(await txt('#orderName'),/等待/);assert.equal(await txt('#orderNext'),'');
  await click('#orderBack');assert.match(await txt('#orderName'),/B5/);
  assert.equal(await $('#frameView').evaluate(el=>el.width),1);
  await click('#escapeImage');assert.ok(await $('#atlasDialog').isVisible());
  assert.deepEqual(await get(),initial);
});
check('打开战术图时锁定关卡，退出后连续文字识别才可自动切关',async({page,$,click,act,emit,get})=>{
  await emit({type:'state',target:'窗口',selection:9});
  await act('autoSwitch','#capture');
  const old=await get();
  await click('#routes .laneActions [data-map=open]');
  await emit({type:'ocr',text:'拆东补西'});
  assert.ok(await $('#atlasDialog').isVisible());
  assert.deepEqual(await get(),old);
  await page.keyboard.press('Escape');
  await emit({type:'ocr',text:'拆东补西'});
  assert.equal((await get()).name,'拆东补西');
});
