(function(root){
'use strict';
// Wiš'adel S3 and her separate, non-blocking summons. Deployment cells
// are taken from the current board, never from a picture or a fixed lane.
const node=typeof module==='object'&&module.exports;
const C=node?require('./combat'):root.LensCombat;
const data=node?require('./lotus-data'):root.RLLotusData;
const {FPS,fr}=node?require('./ferry'):root.LensFerry;
const base=data.direct.shade;
const eps=1e-7;
const near=(a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])===1;
const dist=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
const apart=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
const up=p=>p?.up&&!p.dead&&!p.withdrew;
const here=p=>p.m?.key??p.key;
const alive=f=>f.life>eps&&f.arrival==null&&!!f.pos;
const id=f=>f.mob?.code||f.cup?.code||'boss';
function values(level){
  const amount=(x,y)=>Math.round(x+(y-x)*(Math.max(1,Math.min(base.level,level))-1)/(base.level-1));
  return {hp:amount(base.low,base.high),res:base.res,block:base.block,
    atk:amount(base.lowAttack,base.attack),def:amount(base.lowDefense,base.defense)};
}
function squares(sites,m){
  return Array.from(sites.values()).filter(s=>m.idle.has(s.key)&&s.key!==m.key)
    .sort((a,b)=>dist(a.pos,m.pos)-dist(b.pos,m.pos)||b.pos[1]-a.pos[1]||a.pos[0]-b.pos[0]);
}
function setup(model,move,cfg){
  if(!move||move.spec.u.c.phase<2||move.spec.u.c.skill!==3)return null;
  const {kit}=move.spec;
  const v=values(move.spec.u.c.level);
  const sites=squares(model.sites,move);
  const trace=!!cfg.trace;
  const data={sites:sites.map(s=>s.key),values:v,deploy:[],missed:[],cloaks:[],shots:[],blast:[],
    count:0,hits:0,stuns:0,marks:0,cloaked:0,conflict:null,credit:0};
  const team=[];
  let owner,created=false,cast=0,shield=null;
  let seed=cfg.shadeSeed??cfg.seed;
  const roll=()=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296;
  };
  const random=seed!=null;
  const block=cfg.shadows===false;
  function retire(q,t,why){
    if(q.record.end!=null)return;
    q.record.end=t;q.record.why=why||q.fallsTo||'倒下';q.record.hp=Math.max(0,q.hp);
    q.dead=true;q.up=false;
  }
  function add(t,all,skill,initial){
    if(block)return;
    const free=team.filter(up).length<3&&sites.find(a=>!all.some(p=>up(p)&&here(p)===a.key));
    if(!free){data.missed.push({t,skill});return;}
    const at=t+fr(base.need-initial);
    const name='魂灵之影 '+(team.length+1);
    const record={name,t,key:free.key,hp:v.hp,ready:at,initial,skill,
      grants:near(free.pos,move.pos),shots:0,end:null};
    const shade={u:{v,name,op:{branch:'revenant'}},kind:'shade',up:true,dead:false,shade:true,
      creator:move,anchor:free.pos,key:free.key,hp:v.hp,record,lost:0,at:t,damage:0,kills:0,
      kit:{one:{},two:{},gear:{}},next:at,form:{atk:v.atk}};
    team.push(shade);all.push(shade);data.deploy.push(record);
  }
  function camouflage(t){
    const yes=up(owner)&&team.some(q=>up(q)&&q.record.grants);
    owner.camouflage=!!yes;
    if(yes&&!shield){shield={t,end:null};data.cloaks.push(shield);}
    else if(!yes&&shield){shield.end=t;shield=null;}
  }
  function frame(t,all){
    if(!t)owner=all.find(p=>p.m===move);
    if(!owner||t<owner.at)return;
    if(!created&&up(owner)&&t>=owner.start){
      created=true;add(t,all,false,0);
    }
    for(const q of team)if(q.record.end==null){
      if(!up(owner)||!up(q))retire(q,q.end==null?t:fr(q.end),!up(owner)?'持有者离场':null);
      else{
        const other=all.find(p=>!p.shade&&p.at===t&&up(p)&&here(p)===q.key);
        if(other){
          data.conflict??={t,key:q.key,who:other.u.name,token:q.u.name};
          retire(q,t,'后续部署被占');
        }
      }
    }
    camouflage(t);
  }
  function shoot(t,all,foes,punch,slow){
    if(!created||!up(owner))return;
    if(cast<owner.casts.length){
      cast=owner.casts.length;
      for(let i=0;i<kit.ability.max_cnt;i++){
        const grant=cfg.swapSP?i===kit.ability.max_cnt-1:i===0;
        add(t,all,true,grant?kit.ability.sp:0);
      }
    }
    camouflage(t);
    if(owner.camouflage)data.cloaked++;
    for(const p of team)if(up(p)&&p.next<=t){
      let target=null;
      for(const f of foes){
        if(!alive(f)||f.cup||f.path?.airborne||!owner.cover.has(f.pos.key))continue;
        if(!target||target.ghost&&!f.ghost||target.ghost===f.ghost&&
          (f.left<target.left||f.left===target.left&&f.index<target.index))target=f;
      }
      if(!target)continue;
      const earned=random?base.sp_min+Math.floor(roll()*(base.sp_max-base.sp_min)):1;
      p.next=t+fr(base.need-earned);p.record.shots++;data.count++;
      const fresh=!target.ghost;
      target.ghost=true;
      const damage=punch(p,target,v.atk,'arts',t);
      data.credit+=damage;
      if(alive(target))slow(target,base.sluggish,t);
      if(trace)data.shots.push({t,name:p.u.name,code:id(target),key:target.pos.key,
        source:p.key,fresh,damage,earned,next:p.next});
    }
  }
  function finish(end){
    for(const p of team){
      if(!up(p))retire(p,p.end==null?end:fr(p.end));
      p.record.hp=Math.max(0,p.hp);
    }
    if(shield)shield.end=end;
    return data;
  }
  function shot(p,main,foes,t,h,punch){
    const active=p.using,range=active?2.5:1.1;
    const scale=active?p.form.scale:1;
    const atk=p.form.atk+C.castBonus(p.u,t/FPS,p.casts.at(-1)?.at);
    const targets=foes.filter(f=>alive(f)&&(active||!f.cup)&&apart(f.pos,main.pos)<=range*range+eps);
    main.ghost=true;
    const hit=factor=>{
      for(const f of targets)if(alive(f)){
        const gain=f===main?(kit.one.main_atk_scale||1):1;
        punch(p,f,atk*scale*gain*factor,'phys',t,h);
      }
    };
    hit(1);
    const echoes=1+(kit.gear.enable_third_attack||0);
    let triggers=0,stuns=0;
    for(let n=0;n<echoes;n++){
      const marks=[];
      for(const f of targets)if(alive(f)&&f.ghost){
        const chance=active?kit.ability.prob:kit.one.prob;
        // Do not grant an unobserved random explosion in the base line.
        if(chance===1||random&&roll()<chance)marks.push(f);
      }
      hit(kit.gear.append_atk_scale??.5);
      for(const origin of marks){
        triggers++;
        for(const f of foes)if(alive(f)&&apart(f.pos,origin.pos)<=kit.one.range_radius**2+eps){
          punch(p,f,atk*kit.one.bomb_atk_scale,'phys',t,h);
          if(f.mob&&alive(f)&&kit.one.stun>0&&cfg.stun!==false){
            f.stun=Math.max(f.stun||0,t+fr(kit.one.stun));
            stuns++;
          }
        }
      }
    }
    data.hits++;data.marks+=triggers;data.stuns+=stuns;
    if(trace)data.blast.push({t,active,code:id(main),key:main.pos.key,targets:targets.map(id),
      triggers,stuns,ammo:active?p.ammo-p.shots-1:null});
  }
  return {frame,shoot,shot,finish,data};
}
const api={setup,values,squares};
if(node)module.exports=api;
else root.LensSermonShades=api;
})(globalThis);
