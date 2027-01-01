'use strict';
// Two gates in the N18 fixture. Do not omit misses on the first one.
const assert=require('node:assert/strict');
const Q=require('./sermon-front-check.cjs');
const W=require('../../docs/sermon-front'),A=require('../../docs/sermon-bind');
const eq=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,String(x)+' vs '+y);
const stack=[
  {name:'逻各斯',label:'E8↑',help:false},{name:'伊桑',label:'F11←',help:false},
  {name:'玛恩纳',label:'C6→',help:true},{name:'Mon3tr',label:'D7↑ / C8',help:true}
];
function scene(set=Q.scene(),opts={}){
  const r=W.follow(set,stack,opts);
  return A.opening(r,opts);
}
// 7/40 tiles per second. Count actual movement per frame from successful
// attacks, independently of the simulator's path interpolation or holds.
function tile(movement){
  const dist=movement*7/1200;
  const z=dist-2-7/40;
  if(dist<2)return 6+64*Math.floor(2.5-dist+1e-8);
  if(z<0)return null;
  if(z<2)return 9+64*Math.floor(3.5+z+1e-8);
  if(z<5-1e-8)return 5*64+Math.floor(11.5-z+1e-8);
  return -1;
}
function verify(v,opts={}){
  const {result:r,path,set}=v,{k}=set.z;
  const sums=Q.verify(v,opts);
  const history=new Map();
  let moved=0,end=-1,h=0,slowed=0;
  const rolls=new Map(path.rolls.map(o=>[o.t,o]));
  const member=r.build.moves.find(m=>m.name==='伊桑');
  const hasModule=member?.spec.u.c.module==='AMB-X/3';
  const normal=hasModule?.28:.25;
  const row=r.all.find(m=>m.name==='伊桑');
  const actor=r.all.filter(m=>m.name==='Mon3tr').at(-1);
  let seed=(opts.bindSeed??817)>>>0;
  const stamped=new Set();
  let index=0;
  for(const step of path.steps){
    const {t,i,key}=step;
    const leg=k.portions[i];
    assert.ok(t>=leg.a&&t<leg.b);
    const place=tile(moved);
    assert.notEqual(place,-1);
    assert.equal(key,place);
    eq(step.age,moved*100);
    history.set(t,key);
    const roll=rolls.get(t);
    if(roll){
      assert.ok(!stamped.has(t));stamped.add(t);
      assert.ok(member.idle.has(place));assert.equal(roll.key,place);
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const skill=row.casts.some(a=>a.t<=t&&t<a.t+900);
      const probability=normal*(skill?3:1);
      const yes=opts.control!==false&&index>=(opts.misses||0)&&seed/2**32<probability;
      eq(roll.roll,seed/2**32);eq(roll.chance,probability);
      assert.equal(roll.active,skill);
      assert.equal(roll.success,yes);
      if(yes)end=t+(hasModule?105:90);
      index++;
    }
    if(place!=null&&t<end){assert.equal(step.step,0);h++;}
    else if(hasModule&&member.idle.has(place)&&opts.control!==false&&t>=row.at&&(row.off==null||row.off>t)){
      assert.equal(step.step,80);slowed++;moved+=.8;
    }else{
      assert.equal(step.step,100);moved++;
    }
  }
  eq(moved,path.age);
  assert.equal(h,path.windows.reduce((s,w)=>s+w.locked,0));
  assert.equal(slowed,path.windows.reduce((s,w)=>s+w.slowed,0));
  assert.equal(index,path.rolls.length);
  if(path.leak!=null)assert.equal(tile(moved),-1);
  assert.equal(r.strikes.filter(a=>a.name==='伊桑'&&a.type==='phys').length,stamped.size);
  let trueHits=0;
  for(const hit of r.strikes){
    assert.equal(history.get(hit.t),hit.key);
    assert.notEqual(hit.key,null);
    if(hit.name==='伊桑'&&hit.type==='phys')assert.ok(stamped.delete(hit.t));
    if(hit.name!=='Mon3tr'||hit.i!==1)continue;
    assert.equal(hit.type,'true');
    assert.ok(actor.casts.some(o=>o.t<hit.t&&o.t+750>hit.t));
    assert.ok(r.build.moves.filter(m=>m.name==='Mon3tr').at(-1).active.has(hit.key));
    const loss=r.fires.debuffs.some(o=>o.name===hit.name&&o.at<=hit.t&&hit.t<o.end)?.5:0;
    eq(hit.amount,Math.round(972*(4.3-loss))*2.5);
    trueHits++;
  }
  if(v.ok){
    assert.equal(k.trips[1].start,r.rows[1].met+1);
    assert.ok(v.stable&&r.build.ok);
    const last=v.last??1;
    for(let j=0;j<=last;j++)assert.equal(k.portions[j].b,r.rows[j].met+1);
    assert.equal(path.steps.at(-1).t,r.rows[last].met);
    assert.equal(r.rows[0].paid,427331);assert.equal(r.rows[1].paid,427330);
  }
  return {...sums,path:path.steps.length,rolls:index,trueHits};
}

function generator(seed){
  return function(lo,hi){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return lo+Math.floor(seed*(hi-lo+1)/4294967296);
  };
}
function validation(n=192,matched=true){
  const set=Q.scene(),main=generator(0x5f720d),after=generator(matched?0xdaf6b71:0x5b31512d);
  const counts=['冷却即下','等火灭','不控','不回场','先控 D10','预留空拍'].map(name=>({
    name,reach:0,high:0,low:1e9,avg:0,fire:0,leak:0,short:0,invalid:0,other:0,example:null}));
  const checks={check:0,path:0,count:0,trueHits:0,rolls:0};
  let allowed=0,saved=0,lost=0;
  const fixed=matched?null:scene(set);
  for(let i=0;i<n;i++){
    const opts=matched?{delay:main(0,60)/30,tap:main(6,18)/30,seed:main(1,16384),dodgeSeed:main(1,16384),
      roundUp:main(0,1)===1}:{};
    const settings={...opts,offset:after(0,32),bindSeed:after(0,4294967295),
      returnDelay:after(0,120)/30,coreGap:after(24,39)/30,trace:true,frames:true};
    const d=fixed||scene(set,opts);
    if(!d.ok){
      assert.match(d.reason,/75%/);
      continue;
    }
    allowed++;
    const pair=d.pairs.find(p=>p.key===202&&p.core.key===330);
    const hit=[];
    for(const [j,c] of counts.entries()){
      const config={...settings,avoid:j!==0,control:j!==2};
      if(j===5)config.misses=6;
      const seat=d.seats.find(o=>o.label===(j===4?'F10↑':'F10←'));
      assert.ok(pair&&seat);
      const v=A.finish(d,seat,j===3?null:pair,config);
      const f=verify(v,config);
      for(const k of Object.keys(checks))checks[k]+=f[k];
      hit.push(v.ok);
      if(v.ok){
        c.reach++;c.high=Math.max(c.high,v.met);c.low=Math.min(c.low,v.met);c.avg+=v.met;
      }else{
        const r=v.result;
        if(!r.build.ok)c.invalid++;
        else if(j!==3&&r.all.at(-1).death===5402)c.fire++;
        else if(v.path.leak!=null)c.leak++;
        else if(v.met==null)c.short++;
        else c.other++;
        if(c.example==null)c.example={i,short:Math.round(r.rows[1].left)};
      }
    }
    saved+=+(hit[1]&&!hit[0]);lost+=+(hit[0]&&!hit[1]);
  }
  for(const c of counts){
    if(!c.reach)c.avg=c.low=c.high=null;
    else c.avg/=c.reach;
  }
  return {n,matched,allowed,counts,checks,saved,lost};
}
module.exports={stack,scene,verify,validation,tile};
if(require.main===module){
  const fixed=process.argv.includes('--fixed');
  console.log(JSON.stringify(validation(fixed?160:192,!fixed)));
}
