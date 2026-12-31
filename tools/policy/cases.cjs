/* Reproducible synthetic stress cases. No screenshots or local run logs. */
'use strict';
global.window={};
for(const f of ['facts','profiles','unit-effects'])require('../../docs/'+f+'.js');
const {FACTS:D,RLProfiles:B,RLEffects:R}=window;
const M=require('../../docs/operators'),F=require('../../docs/field');
const E=require('../../docs/engine'),T=require('../../docs/transit');
const C=require('../../docs/combat'),Z=require('../../docs/tempo');
const P=require('../../docs/planner'),W=require('../../docs/pressure');

const HOLDOUT='坏邻居 有序清场 盲盒商场 现代战争法则 巫咒同盟 莱茵卫士 洞天福地 “外道” 朝谒 魂灵朝谒 授法 轻舟共渡'.split(' ');
const TUNE='公害 拆东补西 遮天蔽日 猩红甬道 争议频发 浮空城接舷战 谋求共识 奉献 紧急授课 思维矫正'.split(' ');
const TRAIN=D.stages.filter(s=>/^[12345]$/.test(s.floor)&&!HOLDOUT.includes(s.name)&&!TUNE.includes(s.name)).map(s=>s.name);
const SPLITS={train:TRAIN,tune:TUNE,test:HOLDOUT};
const fighters='山 风笛 拉普兰德 桃金娘 伊内丝 银灰 阿斯卡纶 乌尔比安 斑点 玛恩纳 史尔特尔 棘刺 煌 黍 锏 缄默德克萨斯 红豆 蛇屠箱 芬 讯使 砾 古米'.split(' ');
const ranged='维什戴尔 逻各斯 能天使 提丰 阿米娅 寒芒克洛丝 杰西卡 鸿雪 艾雅法拉 克洛丝 史都华德 梅 白雪 流星'.split(' ');
const support='安赛尔 芙蓉 苏苏洛 夜莺 白面鸮 纯烬艾雅法拉 赫默'.split(' ');
const relicPool='开裂的束缚带 奇渊面具 教母的信物 镶金骨骰 “黑夜呢喃” 《大静谧》 锈蚀刀片 赶车夫的长鞭 “复仇者” 制式防暴用具 皇帝的收藏 “璀璨悲泣” 人偶之家 微缩舞台模型 缠梦古堡模型 远程协议-遥击 突击协议-利刃 精选兽肉罐头-γ 教堂救济餐券 尖叫樱桃-β 红色蝴蝶结 独奏八音盒 金酒之杯 投币玩具 特级馥郁咖啡豆'.split(' ');
const preferred=Object.fromEntries(Object.keys(Z.info).map(k=>[k.slice(0,-1),Number(k.at(-1))]));
const specials=['朝谒','魂灵朝谒'];
for(const n of [...fighters,...ranged,...support])if(!M.has(B,n))throw new Error(n);
for(const n of relicPool)if(!D.relics.some(x=>x.name===n))throw new Error(n);
for(const n of [...HOLDOUT,...TUNE])if(!D.stages.some(x=>x.name===n))throw new Error(n);

function random(seed){
  let x=seed>>>0;
  return ()=>{
    x=(x+0x6D2B79F5)>>>0;
    let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}
function sample(split,i,salt=0){
  const pool=SPLITS[split];
  const name=pool[i%pool.length],series=Math.floor(i/pool.length);
  const s=D.stages.find(t=>t.name===name);
  const seed=(Math.imul(0x9e3779b1,i+1)+({train:503,tune:3907,test:9511})[split]+salt)>>>0;
  const rand=random(seed);
  const choose=arr=>arr[Math.floor(rand()*arr.length)];
  function draw(arr,n){
    const pool=arr.slice(),items=[];
    while(items.length<n&&pool.length)items.push(pool.splice(Math.floor(rand()*pool.length),1)[0]);
    return items;
  }
  const early=Number(s.floor)<=2,depth=name==='轻舟共渡'?5:+s.floor;
  const boosted=series%4>=2;
  const premium='山 维什戴尔 逻各斯 伊内丝 玛恩纳 桃金娘 黍 纯烬艾雅法拉 阿斯卡纶 乌尔比安'.split(' ');
  const line=boosted?draw(premium,early?2:5):[];
  const cap=early?choose([3,4,5,6]):choose([5,6,7,8,9,10]);
  const squad=[...new Set([...line,choose(fighters),choose(ranged),
    ...(rand()<.72?[choose(support)]:[]),...draw([...fighters,...ranged],12)])].slice(0,cap);
  const depthMod=early?0:depth<=3?2:4;
  const relics=draw(relicPool,Math.floor(rand()*(3+depthMod))+(boosted?depthMod:0));
  if(specials.includes(name))relics.push('巴别塔誓言');
  if(name==='授法'||(specials.includes(name)||['紧急授课','思维矫正'].includes(name))&&series%2)relics.push('阿纳萨羯磨');
  if(name==='授法'&&series%4>=2)relics.push('巴别塔誓言');
  if(name==='轻舟共渡')relics.push('片瓣');
  const details={};
  for(const n of squad){
    const max=B.units[n].phases.length-1;
    const phase=max===2&&!boosted&&rand()<(early?.52:.23)?1:max;
    const top=B.units[n].phases[phase][0];
    details[n]=M.normalize(B,n,{phase,level:boosted?top:Math.max(1,top-Math.floor(rand()*25)),
      skill:preferred[n],rank:boosted?10:choose([7,8,9,10]),trust:choose([40,100,100,200]),potential:choose([1,1,2,6]),known:true});
  }
  const state={d:split==='train'?choose([12,15,16,17,18,18,18]):18,depth,
    tech:rand()<.8,cluster:rand()<.08,confusion:rand()<.08,
    roles:{},hard:!!s.hasEmergency&&series%2===1,relics,squad,details,ore:Math.floor(rand()*45)};
  const view=E.advise(s,null,state,D,[]);
  const crew=F.roster(M,B,R,state,view);
  const cfg={},opts={width:5,fps:30,probes:12};
  if(name==='轻舟共渡'){
    const ids=T.duelIds(view.board).filter(j=>view.board.units[j].name==='托生莲座');
    if(!ids.length)throw Error('Missing lotus seat');
    cfg.duel=[ids[0],ids[0]];
  }
  if(name==='授法'&&series%2===1){
    cfg.trigger=0;opts.sent=squad.slice(0,Math.min(squad.length,choose([3,4,5,6])));
  }
  const scene=T.assemble(view,cfg);
  return {seed,name,series,i,split,scene,crew,opts,view,cfg,state};
}
module.exports={D,B,E,T,M,F,R,P,W,C,Z,SPLITS,random,sample};
