'use strict';
// Three deterministic evolutionary sweeps over public numerical examples.
// Only the resulting formation descriptions need to ship to the browser.
// Random choices are local to each run and independent of thread count.
const H=require('./sermon-run-check.cjs');
const J=require('./sermon-sweep-check.cjs');
const N=require('../../docs/sermon-run');
const Y=require('../../docs/sermon-sweep');
const {fr}=require('../../docs/ferry');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const FS=require('node:fs');
const keepers=names=>({...H.seat,wanted:names});
const alternate=H.seat.wanted.filter(x=>x!=='蕾缪安').concat('逻各斯');
function scene(o){
  let crew=o.crew===1?alternate:o.crew===2?H.seat.wanted.concat('逻各斯'):H.seat.wanted;
  return H.scene(o.ore,o.settings||{},{confusion:o.confusion,...o.mods},keepers(crew));
}
function code(q){
  return q.name+':'+q.label.replaceAll(' ','')+(q.hold?'@'+q.hold:'');
}
function decode(set,line){
  const list=[];
  for(const v of line.split(' ')){
    const [name,address]=v.split(':'),[label,hold]=address.split('@');
    const k=set.specs.find(a=>a.u.name===name);
    const move=k&&N.menu(set,k,true).find(q=>q.label.replaceAll(' ','')===label);
    if(!move)return [];
    list.push({...move,hold:Number(hold)||0});
  }
  return list;
}
const encode=x=>x.map(code).join(' ');
function mine(o,send=()=>{}){
  const s=scene(o);
  // Discovery uses the original conservative fallback. Scoring, training
  // and the application also check locked timings on oscillating schedules.
  s.opts={...s.opts,fastDraft:true};
  const t=Date.now(),queue=new Map();
  const candidates=s.specs.map(k=>N.menu(s,k,true)).filter(list=>list.length);
  let state=o.seed>>>0;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const take=a=>a[Math.floor(random()*a.length)];
  const biased=a=>a[Math.floor(random()**2.5*a.length)];
  function form(spec,order=[]){
    const valid=candidates.filter(x=>!order.some(m=>m.name===x[0].name)&&(!spec||x[0].spec.u===spec.u));
    if(!valid.length)return;
    const pool=take(valid).filter(m=>!N.conflict(order,m));
    if(!pool.length)return;
    const m=biased(pool);
    return {...m,hold:random()<.28?take([4,7,9,11,13,15,17,19,21,24]):0};
  }
  function alter(prev){
    const a=prev.slice();
    const add=m=>{if(m)a.splice(Math.floor(random()*(a.length+1)),0,m);};
    const steps=1+(random()<.3?1:0)+(random()<.1?2:0);
    for(let j=0;j<steps;j++){
      const dice=random(),i=Math.floor(random()*a.length);
      if(!a.length||dice<.18&&a.length<s.slots){
        add(form(null,a));continue;
      }
      if(dice<.28){const m=a.splice(i,1)[0];add(m);continue;}
      if(dice<.37){const t=Math.floor(random()*a.length);[a[t],a[i]]=[a[i],a[t]];continue;}
      if(dice<.45&&a.length>3){a.splice(i,1);continue;}
      const b=a[i];
      if(dice<.69){
        const h=random()<.25?0:random()<.5?take([0,2,4,5,7,8,10,13,15,18,19,20,21,25,29]):Math.min(39,Math.max(0,b.hold+take([-4,-2,-1,-.5,.5,1,2,4])));
        a[i]={...b,hold:h};continue;
      }
      const m=form(dice<.9?b.spec:null,a.filter((q,k)=>k!==i));
      if(m)a[i]=random()<.75?{...m,hold:b.hold}:m;
    }
    return a;
  }
  function fresh(){
    const a=[],n=take([4,5,5,6]);
    for(let i=0;i<n;i++){
      const m=form(null,a);
      if(m)a.push(m);
    }
    return a;
  }
  const score=(r,formed)=>{
    const struck=!r.pending&&r.down,clear=r.clean;
    const full=(r.down?70000:0)+(struck?70000:0)+(clear?390000:0);
    const expense=r.cost*15+formed.length*700;
    if(clear)return full-r.ended*20-r.fall*68-expense-r.lost*10000;
    const loss=(o.style===1 ? .22:.08)*r.left+r.count*260+r.slips*3000+r.lost*4000;
    return full-r.hp-loss-(r.down?r.ended*20:0)-expense/4;
  };
  let tries=0,lead=null;
  function record(input){
    if(input.length<2)return;
    const id=encode(input);
    if(queue.has(id))return;
    tries++;
    const w=N.run(s,input,{sweep:true});
    const a=w.deploy.moves.filter(m=>fr(m.at)<=w.ended).map(q=>input.find(p=>p.name===q.name));
    if(a.length!==input.length){queue.set(id,null);if(a.length>=2)record(a);return;}
    const r=Y.result(w);
    let value=score(r,a),n=0;
    if(r.clean&&o.robust){
      const checks=[{loss:7,delay:.35,space:.15,wind:.64,tap:.45,seed:211909},{loss:2,delay:.2,output:.965,wind:1.4,tap:.35,seed:63419}];
      for(const check of checks){
        const z=Y.result(N.scenario(s,a,{sweep:true,...check}));
        if(z.clean)n++;
        value+=z.clean?98000-z.ended*15:-Math.min(165000,z.hp+z.slips*7000+.2*z.left+Number(z.pending)*33000);
      }
    }
    const row={id,a,value,r,n};
    queue.set(id,row);
    if(!lead||row.value>lead.value)lead=row;
    return row;
  }
  const summarize=q=>({id:q.id,n:q.n,value:Math.round(q.value),hp:Math.round(q.r.hp),side:Math.round(q.r.left),count:q.r.count,
    entry:q.r.slips,ko:q.r.fall,end:q.r.ended,lost:q.r.lost,cost:q.r.cost});
  function group(n,values){
    const different=new Set(),out=[];
    for(const q of values){
      const sig=n===0?q.a.map(v=>v.name).sort().join(' '):n===1?q.a.map(v=>v.name).join(' '):
        q.a.map(v=>v.name+v.key).sort().join(' ');
      if(different.has(sig))continue;
      different.add(sig);out.push(q);
    }
    return out;
  }
  for(const line of [H.four,J.five,J.mirror,...(o.start||[])]) {
    const converted=line.replace(/:([0-9.]+)(?= |$)/g,'@$1');
    const list=decode(s,converted);
    if(list.length)record(list);
  }
  for(let i=0;i<65;i++)record(fresh());
  let front=[];
  for(let epoch=0;epoch<o.steps;epoch++){
    const ranking=[...queue.values()].filter(Boolean).sort((a,b)=>b.value-a.value);
    front=[...new Set([...ranking.slice(0,10),...group(0,ranking).slice(0,8),...group(1,ranking).slice(0,16),...group(2,ranking).slice(0,22)])];
    if(epoch%8===0||epoch===o.steps-1)send({i:o.i,t:(Date.now()-t)/1000,epoch,tries,lead:summarize(lead)});
    const old=tries;
    for(let i=0;i<600&&tries<old+o.width;i++){
      if(random()<.045){record(fresh());continue;}
      const p=(random()<.25?take(front):biased(front)).a;
      let q=p;
      if(random()<.2){
        const left=p.slice(0,Math.ceil(p.length*random()));
        for(const m of take(front).a)if(left.length<s.slots&&!N.conflict(left,m))left.push(m);
        q=left;
      }
      record(alter(q));
    }
  }
  const all=[...queue.values()].filter(Boolean).sort((a,b)=>b.value-a.value);
  const top=[...new Set([...all.slice(0,80),...group(1,all).slice(0,80),...group(2,all).slice(0,80)])];
  return {tries,time:(Date.now()-t)/1000,total:all.length,clean:all.filter(q=>q.r.clean).length,lead:summarize(lead),top:top.map(summarize)};
}

function multiple(list,dest,workers=6){
  let active=0,next=0;
  const go=()=>{
    while(active<workers&&next<list.length){
      const i=next++,o=list[i];
      active++;
      const m=new Worker(__filename,{workerData:o});
      m.on('message',e=>{
        if(e.result){
          console.log('done',i,o.ore,o.confusion,o.crew,e.result.tries,e.result.clean,JSON.stringify(e.result.lead));
          FS.writeFileSync(dest+'/'+i+'.json',JSON.stringify({o,...e.result}));
        }else FS.appendFileSync(dest+'/progress.jsonl',JSON.stringify(e)+'\n');
      });
      m.on('exit',code=>{if(code!==0)throw Error('search failed '+code);active--;go();});
    }
  };
  FS.mkdirSync(dest,{recursive:true});go();
}
if(require.main===module&&!isMainThread){
  const r=mine(workerData,p=>parentPort.postMessage(p));
  parentPort.postMessage({result:r});
}
function batches(dest,pass){
  if(pass==='a'){
    return [95,105,125,150,80,70,95,105,135,95,80,65].map((ore,i)=>({
      ore,i,confusion:![4,5,10,11].includes(i),seed:723916+i*3691,style:i%2,
      steps:48,width:63,crew:i>=6&&i<=8?1:i===9?2:0
    }));
  }
  const source=Array.from({length:12},(_,i)=>JSON.parse(FS.readFileSync(dest+'/a/'+i+'.json','utf8')));
  const start=[...new Set(source.flatMap(v=>[v.lead.id,...v.top.filter((x,i)=>i%8===3).map(x=>x.id)]))];
  const use=(...items)=>H.charge.concat(...items);
  const p='统帅肖像',c='投币玩具',f='折戟-破釜沉舟',a='医者-妙手';

  if(pass==='c'){
    const more=Array.from({length:18},(_,i)=>JSON.parse(FS.readFileSync(dest+'/b/'+i+'.json','utf8')));
    const leads=source.concat(more).map(z=>z.lead.id);
    return Array.from({length:24},(_,i)=>{
      const j=i%6,h=Math.floor(i/6);
      const skip=['玛恩纳','Mon3tr','维娜·维多利亚','伊内丝'][j];
      const settings=skip?{skip:[skip]}:{reserve:j===4?1:2};
      const start=leads.map(row=>row.split(' ').filter(v=>!v.startsWith(skip+':')).slice(0,6-(settings.reserve||0)).join(' '));
      const mods={relics:[use(),use(p,c),use(p,c),use(p,c,f)][h]};
      return {i,ore:[95,80,105,125][h],confusion:h>1,crew:h%2?2:0,
        seed:957921+i*4591,style:i%2,start,robust:true,settings,mods,steps:36,width:45};
    });
  }
  const config=[
   [95,1,use(p)],[95,1,use(c)],[95,1,use(f)],[95,1,use(p),1],[80,0,use()],[70,0,use()],
   [110,1,use()],[120,1,use()],[95,1,use(p,c)],[95,1,use(p).filter(q=>q!==a)],[65,0,use()],[60,0,use(p)],
   [105,1,use(c)],[105,1,use(p)],[95,1,use('老近卫军之锋')],[95,1,use('损坏的左轮弹巢')],[55,0,use()],[95,1,use(),1]
  ];
  return config.map(([ore,confusion,relics,crew=0],i)=>({
    i,ore,confusion:!!confusion,crew,seed:397631+i*571,style:i%2,start,robust:true,
    mods:{relics},steps:36,width:45
  }));
}
function choose(a,b,c=[]){
  const input=[...a,...b,...c];
  const output=[J.mirror,J.five,H.four].map(line=>line.replace(/:([0-9.]+)(?= |$)/g,'@$1'));
  const seen=new Set(output);
  for(const g of input)for(const row of [g.lead,...g.top]){
    const compact=row.id.replace(/@[.\d]+/g,'');
    if(seen.has(compact))continue;
    seen.add(compact);output.push(row.id);
    break;
  }
  // Retain a small selection with different tile assignments as well.
  const groups=new Set(output.map(x=>x.replace(/@[.\d]+/g,'').split(' ').sort().join(' ')));
  for(const g of input)for(const {id} of g.top){
    const tiles=id.replace(/@[.\d]+/g,'').split(' ').sort().join(' ');
    if(groups.has(tiles))continue;
    groups.add(tiles);output.push(id);break;
  }
  return [...new Set(output)];
}
function build(dest){
  const part=(name,n)=>Array.from({length:n},(_,i)=>JSON.parse(FS.readFileSync(dest+'/'+name+'/'+i+'.json','utf8')));
  const a=part('a',12),b=part('b',18),c=part('c',24);
  const lines=choose(a,b,c);
  FS.writeFileSync(dest+'/lines.json',JSON.stringify(lines)+'\n');
  console.log('search evaluations',a.concat(b,c).reduce((k,t)=>k+t.tries,0),'formations',lines.length);
}
if(require.main===module&&isMainThread){
  const [pass,dest,threads='6']=process.argv.slice(2);
  if(!dest||!['a','b','c','lines'].includes(pass)||!Number.isInteger(+threads)||+threads<1)
    throw new Error('node tools/policy/sermon-mine.cjs a|b|c|lines OUTPUT [threads]');
  if(pass==='lines')build(dest);
  else multiple(batches(dest,pass),dest+'/'+pass,+threads);
}
module.exports={scene,encode,decode,choose,mine,batches};
