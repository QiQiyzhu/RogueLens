/* Session-only staging. Store labels and tentative card attributes, never crops,
 * rectangles, target titles, screenshots, OCR text or model scores. */
(function(root){
'use strict';
const family=n=>n.replace(/-[αβγ]$/,'');
const R=typeof module==='object'&&module.exports?require('./relic-tiers'):root.RLRelicTiers;
const key=(kind,n)=>kind==='relic'?R.slot(n):n;
function compact(kind,{name,hit={}}){
  const h={};
  if(kind==='operator'&&hit.first===name&&!hit.inconsistent&&[0,1,2].includes(hit.h?.phase)){
    const {phase,level,skill,rank}=hit.h;
    h.phase=phase;
    if(Number.isInteger(level)&&level>=1&&level<=90)h.level=level;
    if(Number.isInteger(skill)&&skill>=1&&skill<=3)h.skill=skill;
    if(h.skill&&Number.isInteger(rank)&&rank>=1&&rank<=[4,7,10][phase])h.rank=rank;
  }
  return {name,hit:{first:name,h}};
}

function create(){
  let kind='',pending=new Map();
  const stored=new Map(),omit=new Set(),manual=new Set();
  function values(){
    return Array.from(stored.values());
  }
  function reset(){
    pending.clear();
  }
  function clear(){
    kind='';stored.clear();manual.clear();omit.clear();reset();
  }
  function need(type){
    if(!['operator','relic'].includes(type)||kind&&type!==kind)throw new Error('请先合并或清空上次的暂存');
    kind=type;
  }
  function merge(type,entries){
    if(kind&&kind!==type)throw new Error('待核对的类型不同');
    const list=new Map(stored);
    for(const row of entries)if(row.name)list.set(key(type,row.name),compact(type,row));
    return Array.from(list.values());
  }
  function add(type,entries){
    need(type);
    for(const row of entries){
      if(!row.name)continue;
      const k=key(type,row.name);
      stored.set(k,compact(type,row));manual.add(k);omit.delete(k);
    }
    reset();
    if(!stored.size)kind='';
  }
  function remove(name){
    const k=key(kind,name);
    pending.delete(k);stored.delete(k);manual.delete(k);omit.add(k);
    if(!stored.size)kind='';
  }
  function observe(type,hits,selectedOnly=false){
    need(type);
    const current=new Map(),duplicate=new Set();
    const offer=type==='operator'&&hits.some(r=>r.candidate||r.h?.recruit);
    if(!offer)for(const row of hits){
      if(!row.first||!row.result?.accepted||row.result.obscured||row.multi||row.inconsistent)continue;
      if(selectedOnly&&type==='operator'&&!row.h?.selected)continue;
      const id=key(type,row.first);
      if(omit.has(id)||manual.has(id))continue;
      if(current.has(id))duplicate.add(id);
      const name=type==='relic'&&row.tier?.allow&&family(row.tier.name)===id?row.tier.name:row.first;
      current.set(id,compact(type,{name,hit:row}));
    }
    // Conflicting crops can occur mid-scroll. Neither is independent evidence.
    for(const k of duplicate)current.delete(k);
    let added=0;
    for(const [id,entry] of current){
      const prev=pending.get(id);
      if(!prev||prev.name!==entry.name||stored.has(id))continue;
      const a=prev.hit.h,b=entry.hit.h;
      if(a.phase!==b.phase||a.level!==b.level||a.skill!==b.skill||a.rank!==b.rank)continue;
      stored.set(id,entry);added++;
    }
    pending=current;
    if(!stored.size)kind='';
    return {offer,eligible:current.size,duplicates:duplicate.size,added,total:stored.size};
  }
  return {values,clear,reset,add,remove,merge,observe,kind:()=>kind};
}

const api={create};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LensObservations=api;
})(globalThis);
