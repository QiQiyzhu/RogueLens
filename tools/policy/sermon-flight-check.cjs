'use strict';
const assert=require('node:assert/strict');
const setup=require('./sermon-check.cjs'),H=require('./sermon-run-check.cjs');
const F=require('./sermon-block-check.cjs'),L=require('./sermon-chain-check.cjs');
const V=require('../../docs/sermon-flight'),A=require('../../docs/sermon-bind');
const U=require('../../docs/sermon'),W=require('../../docs/sermon-front');
const B=require('../../docs/sermon-block'),Sky=require('../../docs/sermon-sky');
const C=require('../../docs/sermon-chain'),G=require('../../docs/sermon-guide-data');
const kit=['老蒲扇','镶金骨骰','“复仇者”'];
const left={med:'夜莺/261/0',logo:'E8→',at:80,wing:'能天使'};
const right={...left,wing:null};
const check=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b);
const round=x=>Math.ceil(x*30-1e-8);
function scene(extra=kit,mods={}){
  const actors={...setup.example,'能天使':[3,'']};
  delete actors['黍'];
  const ctx=setup.context({ore:90,relics:H.charge.concat(extra),...mods},actors);
  const base=F.scene(ctx);
  const q=B.solve(base,{clear:2}).find(s=>s.id==='煌/F10');
  const block=B.test(base,q.data,q.seat,{clear:2},B.scenarios[1],true);
  return W.prepare(ctx,base.z,block,{...H.seat,first:18,helpers:3});
}
function fees(view){
  const {set,result}=view,{rows,exits}=result.build;
  const {ctx,spacing,seats,z:{plan,k}}=set;
  let prior=-Infinity,peak=0;
  const count=new Map();
  for(const t of exits.map(q=>q.t).concat(rows.map(q=>q.at)).sort((a,b)=>a-b)){
    assert.ok(t-prior>=spacing,'card or exit spacing');
    prior=t;
  }
  const receipt=plan.receipt;
  const stamp=k.trips[receipt.i].start+receipt.now;
  assert.equal(receipt.length,0);
  let value=set.dp*30,j=0;
  for(let t=0;t<=k.ko;t++){
    if(t)value=Math.min(value+set.rate,set.cap*30);
    if(t===stamp)value=Math.min(value,receipt.money*30);
    if(rows[j]?.at!==t)continue;
    const p=rows[j++],n=count.get(p.name)||0;
    const u=ctx.crew.find(q=>q.name===p.name);
    const expected=p.kind==='core'?3:Math.floor(u.v.dp*Math.min(2,1+.5*n)+1e-8);
    assert.equal(p.price,expected);
    value-=30*expected;
    assert.ok(value>=-1e-5);
    check(p.bank,value/30);
    count.set(p.name,n+1);
    const current=rows.filter(q=>q.at<=t&&q.off>t);
    assert.equal(new Set(current.map(q=>q.key)).size,current.length);
    const crew=current.filter(q=>q.kind!=='core');
    assert.equal(crew.length,p.used);
    peak=Math.max(peak,p.used);
    assert.ok(p.used<=seats);
    assert.equal(new Set(crew.map(q=>q.name)).size,crew.length);
  }
  assert.equal(j,rows.length);check(result.build.finish,value/30);
  for(const e of exits){
    const u=ctx.crew.find(q=>q.name===e.name);
    const next=rows.find(p=>p.name===e.name&&p.at>e.t);
    if(!next)continue;
    assert.equal(next.at,e.slot);
    assert.ok(next.at-e.t>=round(u.v.redeploy));
    assert.equal(next.price,e.fee);
  }
  return {cards:j,peak};
}
// Rerun the actual route by walking each segment and the hold separately.
// The reference clock consumes time in seconds. A wait has unit speed,
// including on the fraction of a tick after reaching the waiting point.
function follow(q,until,detail=true){
  const z=q.slot,parts=z.r.segments.concat(z.r.waits).sort((a,b)=>a.start-b.start);
  let index=0,used=(z.at-z.shift)/30-parts[0].start,rate=1,f=0;
  const coords=new Map();
  for(let t=z.at;t<=until&&(q.death==null||t<=q.death);t++){
    if(index>=parts.length){
      assert.equal(q.arrival,t);
      assert.equal(Sky.position(q,t),null);
      return coords;
    }
    const segment=parts[index];
    const p=segment.pos||segment.a.map((v,i)=>v+used*(segment.b[i]-v)/(segment.end-segment.start));
    coords.set(t,p);
    if(detail){
      const current=Sky.position(q,t);
      assert.ok(current,q.code+' '+t);
      check(current[0],p[0]);check(current[1],p[1]);
    }
    while(q.clocks[f]?.t===t)rate=q.clocks[f++].rate;
    let dt=1/30;
    while(index<parts.length&&dt>1e-9){
      const piece=parts[index],speed=piece.pos?1:rate;
      const width=piece.end-piece.start;
      const remaining=(width-used)/speed;
      if(remaining>dt+1e-9){used+=dt*speed;break;}
      dt-=remaining;used=0;index++;
    }
  }
  if(q.death!=null)assert.equal(Sky.position(q,q.death+1),null);
  assert.equal(q.arrival,null);
  return coords;
}

function verify(frame,detail=true){
  const {view,shield,group,cap}=frame;
  const {set,result:r}=view;
  assert.ok(frame.through&&frame.valid);
  assert.equal(cap,set.z.k.transfer-1);
  assert.equal(view.path.stop,set.z.k.ko);
  assert.equal(r.rows.at(-1).met,set.z.k.ko-1);
  const tile=([x,y])=>Math.floor(x+.5000001)+64*Math.floor(y+.5000001);
  const counts=fees(view);
  const hits=new Map();
  for(const h of r.strikes){
    const k=[h.t,h.name,h.type].join();
    if(!hits.has(k))hits.set(k,[]);
    hits.get(k).push(h.amount);
    assert.ok(h.t<set.z.k.ko);
  }
  let direct=0,share=0,due=0,lost=0,frames=0,impacts=0;
  const points=new Map();
  for(const p of group){
    const coords=follow(p,cap,detail);frames+=coords.size;
    points.set(p.code,coords);
    let hp=p.initial,air=0,paid=0;
    const entries=V.diary(frame,p);
    for(const e of entries){
      const pos=coords.get(e.t);
      assert.ok(pos);
      assert.equal(tile(pos),e.key);
      if(e.paid!=null){
        const g=A.point(view,e.t),target=U.walk(set.ctx,g.age);
        assert.ok(target&&!target.hidden);
        assert.ok(Math.hypot(pos[0]-target.pos[0],pos[1]-target.pos[1])<=1.7000002);
        check(e.moved,e.before*.95);
        const batch=hits.get([e.t,e.name,e.type].join());
        const i=batch.findIndex(n=>Math.abs(n-.05*e.before)<1e-5);
        assert.ok(i>=0,'missing boss packet');batch.splice(i,1);
        check(Math.min(hp,e.moved),e.paid);
        hp-=e.paid;paid+=e.paid;due+=e.moved;
      }else{
        impacts++;
        assert.ok(e.amount>0&&e.amount<=hp+1e-5);
        const m=r.build.moves.find(q=>q.name===e.name&&q.key===e.source&&
          e.t>=round(q.at)&&(e.t<round(q.leave??Infinity)||
          round(q.leave??Infinity)===set.z.k.ko&&e.t<set.z.k.transfer&&
          !r.build.exits.some(d=>d.t===set.z.k.ko&&d.name===q.name)));
        assert.ok(m,e.name+' at '+e.t);
        const cover=e.active?m.active:m.idle;
        if(e.name==='能天使'){
          assert.equal(e.type,'phys');
          assert.ok(cover.has(e.key));
          const v=m.spec.u.v;
          const mark=r.build.moves.find(m=>m.name==='蕾缪安');
          const available=mark&&e.t>=round(mark.at+6)&&e.t<round(mark.leave);
          const weakened=r.fires.debuffs.some(q=>q.name===e.name&&e.t>=q.at&&e.t<q.end);
          const normal=v.atk*(weakened?.58:1.08)*(e.active?1.1:1)*set.ctx.view.m.phys*.9;
          const exact=Math.abs(e.amount-Math.min(hp,normal))<1e-5;
          assert.ok(exact||available&&Math.abs(e.amount-Math.min(hp,normal*1.18))<1e-5);
        }
        if(e.name==='逻各斯'&&e.type!=='element'||e.name==='阿米娅'){
          assert.ok(cover.has(e.key),e.name+' at '+e.t);
        }
        hp-=e.amount;air+=e.amount;
      }
      check(hp,e.left);
    }
    check(hp,p.life);check(air,p.direct);check(paid,p.absorbed);
    check(air+paid+p.life,p.initial);
    if(p.death!=null){
      check(hp,0);assert.equal(entries.at(-1).t,p.death);
      assert.equal(p.arrival,null);
    }
    if(p.arrival!=null){assert.ok(hp>0);lost+=p.slot.r.enemy.lifeCost;}
    direct+=air;share+=paid;
  }
  check(direct,frame.damage);check(due,shield.due);check(share,shield.total);
  check(lost,frame.cost);assert.equal(impacts,frame.hits);
  assert.equal(frame.total,frame.down+frame.leaks+frame.rest);
  return {...counts,frames,impacts,split:shield.events.length,lost};
}
function sample(set,cfg,rolls){
  const tally={samples:0,ko:0,noLeak:0,both:0,clean:0,nearest:0,ceil:0,why:{},loss:{}};
  const line=G.lines[110];
  for(const row of rolls){
    const full=V.close(V.start(set,V.example,cfg,{...row,trace:false,frames:false}),cfg);
    const frame=V.read(full,cfg);
    tally.samples++;
    if(!frame.through){
      const k=frame.reason;
      tally.why[k]=(tally.why[k]||0)+1;
      continue;
    }
    tally.ko++;
    const fee=C.transfer(full.view);
    const a=L.tail(fee,line);
    tally.loss[frame.cost]=(tally.loss[frame.cost]||0)+1;
    tally.noLeak+=+(frame.cost===0);
    tally.both+=+a.ok;
    if(a.ok&&!frame.cost){
      tally.clean++;
      if(row.roundUp)tally.ceil++;
      else tally.nearest++;
    }
  }
  return tally;
}

function robust(n=256,salt=0x48121633){
  let seed=salt>>>0;
  const integer=(lo,hi)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return lo+Math.floor((hi-lo+1)*seed/4294967296);
  };
  const rolls=[];
  for(let j=0;j<n;j++){
    // Arm the same script. Widen every delay, reserve three guaranteed
    // Ethan misses, and vary the core booking and the cost of reaction.
    rolls.push({
      seed:integer(1,1e7),bindSeed:integer(1,4294967295),dodgeSeed:integer(1,1e7),
      delay:integer(15,90)/30,tap:integer(9,24)/30,roundUp:!!integer(0,1),
      offset:integer(0,40),misses:3,returnDelay:integer(0,180)/30,
      coreGap:integer(24,54)/30,firstDelay:integer(0,135)/30,lastDelay:integer(0,135)/30
    });
  }
  return rolls;
}
module.exports={scene,left,right,kit,fees,follow,verify,sample,robust};
if(require.main===module){
  const n=process.argv.includes('--full')?384:16;
  const base=scene(),draw=process.argv.includes('--stress')?robust():L.samples(n,true);
  for(const cfg of [right,left]){
    const frame=V.run(base,V.example,cfg);
    console.log(JSON.stringify({lane:cfg.wing||'right',audit:verify(frame),check:sample(base,cfg,draw)}));
  }
}
