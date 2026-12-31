/* Standard 直面魂灵 difficulty only. See tools/vision/check_tiers.py. */
(function(root){
'use strict';
const suffix=['','-α','-β','-γ'];
const family=name=>name.replace(/-[αβγ]$/u,'');
const level=d=>Number.isInteger(d)&&d>=0&&d<=18?Math.min(3,Math.floor(d/3)):null;

// One device can be held at a time. Never stack its uses in an inventory.
const devices=[["支援补给站","每次战斗中携带1个便携式补给站"],
  ["支援地雷组","每次战斗中携带3个干扰地雷"],
  ["支援轰隆隆","每次战斗中携带2个轰隆隆先生"],
  ["支援起重机","每次战斗中携带2个雪雉的安全起重机"],
  ["支援防暴桩","每次战斗中携带2个防暴桩"],
  ["支援雾机","每次战斗中携带1个失修舞台雾机"]].map(([name,usage])=>({
    name,usage,t:['支援','道具'],m:{}
  }));
const support=new Set(devices.map(x=>x.name));
const slot=name=>support.has(name)?'支援道具':family(name);
function plan(bag,read){
  const bySlot=new Map(bag.map(n=>[slot(n),n]));
  const added=[],kept=[],changes=[];
  for(const name of unique(read)){
    const held=bySlot.get(slot(name));
    if(!held)added.push(name);
    else if(held!==name)changes.push({from:held,to:name});
    else kept.push(name);
    bySlot.set(slot(name),name);
  }
  return {next:[...bySlot.values()],added,kept,changes};
}
function unique(names){
  const held=new Map();
  for(const name of names)held.set(slot(name),name);
  return [...held.values()];
}
function conflict(name,bag){
  return support.has(name)&&bag.some(v=>support.has(v)&&name!==v);
}

function create(names){
  const catalog=new Set(names),families=new Set();
  for(const n of catalog){
    if(n===family(n)&&suffix.every(end=>catalog.has(n+end)))families.add(n);
  }
  function expected(name,d){
    const k=level(d),key=family(name);
    return k!==null&&families.has(key)?key+suffix[k]:null;
  }
  function check(bag,d){
    const records=[];
    for(const from of bag){
      const to=expected(from,d);
      if(to&&to!==from)records.push({from,to});
    }
    return records;
  }
  function recommendation(name,state,result){
    const d=state.d,pick=expected(name,d);
    if(!pick)return null;
    const clash=state.relics.some(n=>family(n)===family(name)&&n!==pick);
    const allow=!!result.accepted&&!result.obscured&&!clash;
    return {name:pick,d,clash,allow};
  }
  function text(names,d){
    const explicit=new Set(names.filter(n=>n!==family(n)).map(family));
    return [...new Set(names.filter(n=>!explicit.has(n)||n!==family(n))
      .map(n=>n!==family(n)?n:expected(n,d)||n))];
  }
  return {count:families.size,expected,check,recommendation,text};
}
const api={family,level,create,devices,support,slot,unique,plan,conflict};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.RLRelicTiers=api;
})(globalThis);
