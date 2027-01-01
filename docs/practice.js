'use strict';
// All examples use this one index, both from the local desktop and from shared URLs.
window.LensPractice=function({$,esc,normalize,launch}){
const groups=[
  ['开局与选关',[
    ['follow','拆东补西','跟着时钟练五人部署','山 安赛尔 玛恩纳 斑点 预备干员 位置 开技 时间轴 紧急','detour'],
    ['shackle','拆东补西','调整玛恩纳开技时机，查枷锁给谁','山 安赛尔 预备干员 斑点 费用 五人 紧急','detour'],
    ['detour','拆东补西','第 10 秒开 B4，谁会提前到门','绕路 猎狗 术师 枷锁 紧急','detour'],
    ['gate','拆东补西','E5 被占后，给伊内丝找补位','枷锁 B4 术师 叠图 紧急 路线','watch'],
    ['imprint','争议频发','饮泣之刺该不该拆','爆破 攻坚手 分支 试拆','imprint'],
    ['lotus','轻舟共渡','守住两座托生莲座','第五层 登船 4结局 四结局','lotus']
  ]],
  ['第二结局',[
    ['guard','魂灵朝谒','躲过第一刀，排班接前三球','逻各斯 剑气 开局'],
    ['crown','魂灵朝谒','打空第一条血后，拉开双王','转场 卡位'],
    ['truth','魂灵朝谒','用真伤和熔毁处理第二条血','尊主 技能'],
    ['finish','魂灵朝谒','尊主倒下后，两路怎么收尾','清场 圣杯 涡流'],
    ['relay','二转四','带着羯磨，谁该撤下、谁去坐莲座','双王 朝谒 24 2转4 2→4 第四结局 换人']
  ],'crown'],
  ['第四结局',[
    ['early','授法','守前 95 秒，盯紧阿咬和双雷','开局 妒 玛恩纳 落雷'],
    ['meet','授法','开局留人，一直推到首船','75% 玛恩纳 逻各斯'],
    ['front','授法','压到 75% 前，何时撤人赶船','玛恩纳 Mon3tr 伊桑 费用 再部署'],
    ['sermon','授法','选人上船，排好三趟接力','奎隆 清火 落点 75%'],
    ['bind','授法','首船离场后，伊桑在哪里开二技能','束缚 避火 第二趟 Mon3tr 拖延'],
    ['hold','授法','用煌多拖几秒，比较接敌格','奎隆 迟放 进门'],
    ['recover','授法','有人没赶上船，按新费用重排','避让 补救 阿米娅'],
    ['sky','授法','分守两路飞行圣杯','能天使 逻各斯 对空'],
    ['chain','授法','50% 后留谁，转场够下几人','两条命 阿米娅 费用 决战'],
    ['quilon','无忧觉','奎隆现身前后，怎么下人开技','火力 费用 决战'],
    ['storm','无忧觉','思维混乱时，用藏品补足火力','奎隆 慢开 技能 容错'],
    ['thunder','无忧觉','看阵雷重叠，救下维什戴尔','落雷 补救'],
    ['late','无忧觉','第 40 秒才击倒奎隆，怎么续上莲座','转场 晚开'],
    ['sweep','无忧觉','奎隆倒下后，左路要不要补人','收尾 清场']
  ],'sermon'],
  ['识图与复盘',[
    ['hand','战斗截图','读取费用、空位和部署栏','干员 头像 冷却 识别 截图','reader'],
    ['belt','藏品截图','读底栏藏品，核对强化版','收藏品 支援道具 识别 截图','reader'],
    ['watch','出怪计时','看授法的第一只阿咬从哪里来','补位 路线 朝谒 出生','watch'],
    ['ready','部署冷却','伊内丝还有 8.5 秒，能赶上吗','授法 补位','watch'],
    ['choice','灵光乍现','比较两件藏品，谁能赶上第一波','老近卫军之锋 原始痕迹 二选一 收藏品','offer'],
    ['again','二次开技','返还技力，还是提高首秒攻击','再开技能 衣卡兹 绿叶菜罐头 叙拉古人的愤怒 逻各斯 伊内丝 维什戴尔 藏品 回技','offer'],
    ['life','生命条件','1/1 和 2/3 时，藏品该怎么选','诸王 冠冕 老蒲扇 压血 收藏品','offer'],
    ['exchange','失与得','交出哪件藏品损失最小','交换 收藏品 部署位','offer'],
    ['history','整局记录','找出最容易失利的关卡','历史 导入 RRA 复盘 战绩','history']
  ]]
];
const entries=new Map();
for(const [name,rows,base] of groups){
  for(const [key,area,label,tags,kind] of rows)
    entries.set(key,{key,area,label,group:name,kind:kind||base,index:normalize(name+area+label+tags)});
}
const root=$('practice');
let group='',built=false;
function list(){
  const q=$('practiceQuery').value.trim().split(/\s+/).filter(Boolean).map(normalize);
  let count=0;
  $('practiceChoices').innerHTML=groups.map(([name,rows])=>{
    if(group&&group!==name)return '';
    const matches=rows.map(([key])=>entries.get(key)).filter(x=>q.every(word=>x.index.includes(word)));
    if(!matches.length)return '';
    count+=matches.length;
    return `<section class="drills"><h2>${esc(name)}<small>${matches.length}</small></h2>${matches.map(x=>
      `<button data-demo="${x.key}"><small>${esc(x.area)}</small><span>${esc(x.label)}</span><i aria-hidden="true">↗</i></button>`).join('')}</section>`;
  }).join('')||'<p class="practiceEmpty">没有找到匹配项。试试关名、干员或机制。</p>';
  $('practiceCount').textContent=count+' 项';
  $('practiceReset').hidden=!group&&!$('practiceQuery').value;
  $('practiceHighlights').hidden=!!group||q.length>0;
  for(const btn of root.querySelectorAll('[data-lesson-group]'))btn.setAttribute('aria-pressed',String(group===btn.dataset.lessonGroup));
}
function render(){
  if(built)return;
  built=true;
  root.innerHTML=`<div class="practiceIntro"><div><h1>作战演练</h1><p>萨卡兹的无终奇语　·　示例推演和本机识图</p></div>
    <label><input type="search" id="practiceQuery" placeholder="关卡、干员、机制" aria-label="搜索演练" maxlength="70"><small id="practiceCount" role="status"></small></label></div>
    <div class="row practiceTabs">${['',...groups.map(g=>g[0])].map(g=>`<button data-lesson-group="${esc(g)}">${g||'全部'}</button>`).join('')}<button class="bare" id="practiceReset">重置</button></div>
    <div id="practiceHighlights">
      <button data-demo="follow"><small>N18　/　紧急拆东补西</small><b>练一次五人部署</b><span>跟着时钟看落点、朝向和开技顺序</span><em>开始演练　→</em></button>
      <button data-demo="relay"><small>02 → 04　/　魂灵朝谒</small><b>双王打完怎么转四</b><span>按羯磨和莲座安排换人</span></button>
      <button data-demo="meet"><small>04　/　授法</small><b>从开局接到首船</b><span>压血、清杂、送船连起来看</span></button>
    </div><div id="practiceChoices"></div>`;
  root.addEventListener('click',ev=>{
    const el=ev.target.closest('button');
    if(!el)return;
    if(el.dataset.demo)open(el.dataset.demo);
    else if(el.id==='practiceReset'){group='';$('practiceQuery').value='';list();$('practiceQuery').focus();}
    else if(el.hasAttribute('data-lesson-group')){group=el.dataset.lessonGroup;list();}
  });
  $('practiceQuery').oninput=list;
  $('practiceQuery').onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){
      // The dialog focuses its close button. Do not pass this same key on.
      e.preventDefault();$('practiceChoices').querySelector('button')?.click();
    }
  };
  list();
}
function open(key){
  const entry=entries.get(key);
  if(!entry)return false;
  launch(entry.kind,key);return true;
}
return {render,open};
};
