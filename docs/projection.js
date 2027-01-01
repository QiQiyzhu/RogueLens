// Local visual annotation only. Positive z measures height above ground.
// Camera facts and calibration assumptions are documented in VISION.md.
(function(root){
'use strict';
const common=typeof module==='object'&&module.exports;
const catalog=common?require('./cameras'):root.RLCameras;
const DEG=Math.PI/180;
const focus=.5/Math.tan(20*DEG);
const lift=Math.sqrt(.75);
function lens(board,width,height,{side=false,shift=0,rect=null,adjust='normal'}={}){
  const base=catalog.poses[catalog.ids[board?.id]]?.[+side];
  if(!base||!(height>0&&width>0))return null;
  const [ox,oy,w,h]=rect||[0,0,width,height];
  if(![ox,oy,w,h,shift].every(Number.isFinite)||w<=0||h<=0)return null;
  const aspect=adjust==='flat'?0:Math.max(0,Math.min(1,(h/w-9/16)/(3/4-9/16)));
  const yaw=side?DEG*10:0,sin=Math.sin(yaw),cos=Math.cos(yaw);
  // Public camera notes disagree on the non-widescreen axes. Treat
  // these only as candidates and require agreement with BOTH gate colors.
  const pull=adjust==='depth';
  const cx=(board.grid[0].length-1)*.5+base[0]+shift-(pull?0:1.4*aspect);
  const cy=(board.grid.length-1)*.5-base[1]+(pull?1.4:2.8)*aspect;
  const cz=base[2]-(pull?2.8*aspect:0);
  const raised=([x,y])=>'^TMA'.includes(board.grid[y]?.[x])?0.4:0;
  function project(x,y,z=0){
    const u=x-cx,v=cy-y,depth=-cz-z;
    const axis=depth*cos-u*sin;
    const scale=focus*h/(v*.5+lift*axis);
    return [ox+w/2+scale*(u*cos+depth*sin),oy+h/2+scale*(axis*.5-lift*v)];
  }
  function tile(p,z=raised(p)){
    return project(p[0],p[1],z);
  }
  function corners([x,y],z,r=.5){
    return [project(x-r,y-r,z),project(x+r,y-r,z),project(x+r,y+r,z),project(x-r,y+r,z)];
  }
  return {width,height,w,h,ox,oy,side,shift,adjust,project,raised,tile,corners,derived:!!catalog.derived[board.id]};
}
function gates(board,geo,range=null){
  const out=[];
  for(const [y,row] of board.grid.entries())for(let x=0;x<row.length;x++){
    if(!'SGA'.includes(row[x])||range&&(x<range.min||x>=range.max))continue;
    const pos=[x,y],origin=geo.tile(pos,0);
    if(origin[0]<=0||origin[0]>=geo.width||origin[1]<=0||origin[1]>=geo.height)continue;
    out.push({pos,origin,goal:row[x]==='G',air:row[x]==='A',name:String.fromCharCode(y+65)+(x+1)});
  }
  return out;
}
function edges(geo,gate,r=.485,z=.935){
  const top=geo.corners(gate.pos,z,r),low=geo.corners(gate.pos,0,r),out=[];
  for(let j=0;j<4;j++){
    const k=(j+1)%4;
    out.push([top[j],top[k]],[low[j],low[k]],[top[j],low[j]]);
  }
  return out;
}
function scan(photo,geo,gate,dim=false){
  const {width,height,data}=photo;
  const blue=gate.goal;
  const gain=dim?2.35:1;
  const px=Math.max(1,Math.min(8,Math.round(geo.h/265)));
  const gateColor=(r,g,b)=>blue?
    b>=117&&g>=70&&b-r>=40&&b-g>=12&&g-r>=13:
    r>=131&&r-g>=54&&r-b>=48;
  const seek=(x,y)=>{
    const left=Math.max(0,x-px),right=Math.min(width-1,x+px);
    const base=Math.max(0,y-px),end=Math.min(height-1,y+px);
    let best=0;
    for(let j=base;j<=end;j++){
      let p=(j*width+left)*4;
      for(let i=left;i<=right;i++,p+=4){
        const red=data[p]*gain,g=data[p+1]*gain,b=data[p+2]*gain;
        if(!gateColor(red,g,b))continue;
        const contrast=blue?Math.min(1,(b-red)/108,(b-g)/43):Math.min(1,(red-Math.max(g,b))/112);
        const score=contrast*(1-.24*Math.hypot(x-i,y-j)/px);
        if(score>best)best=score;
      }
    }
    return best;
  };
  let hits=0,score=0,valid=0;
  const lines=[];
  const contour=edges(geo,gate);
  for(const [a,b] of contour){
    let v=0,n=0;
    for(let i=0;i<9;i++){
      const t=.1+.1*i;
      const x=Math.round(a[0]+(b[0]-a[0])*t),y=Math.round(a[1]+(b[1]-a[1])*t);
      if(x<px||y<px||x>=width-px||y>=height-px)continue;
      n++;
      v+=seek(x,y);
    }
    if(n<5)continue;
    const s=v/n;
    if(s>.45)hits++;
    lines.push(s);score+=s;valid++;
  }
  let solid=0,sampled=0;
  const ps=contour.flat();
  const xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]);
  const left=Math.min(...xs),top=Math.min(...ys),dx=Math.max(...xs)-left,dy=Math.max(...ys)-top;
  for(let iy=0;iy<17;iy++)for(let ix=0;ix<17;ix++){
    const x=Math.round(left+(ix+.5)*dx/17),y=Math.round(top+(iy+.5)*dy/17);
    if(x<0||x>=width||y<0||y>=height)continue;
    const p=(y*width+x)*4;
    const red=data[p]*gain,g=data[p+1]*gain,b=data[p+2]*gain;
    if(gateColor(red,g,b))solid++;
    sampled++;
  }
  const coverage=sampled?solid/sampled:1;
  // Noise or a solid HUD badge can also satisfy a dense edge probe.
  // Require noticeably more contour signal than the nearby background.
  let noise=0,count=0;
  for(let j=0;j<12;j++)for(let k=0;k<4;k++){
    const t=(j+.5)/12;
    const x=Math.round(left+dx*(k<2?t:k===2?-.14:1.14));
    const y=Math.round(top+dy*(k>=2?t:k===0?-.14:1.14));
    if(x<px||x>=width-px||y<px||y>=height-px)continue;
    count++;noise+=seek(x,y);
  }
  const background=count?noise/count:1;
  return {...gate,valid,hits,value:valid?score/valid:0,coverage,background,lines};
}
function inspect(photo,board,opts={}){
  const geo=lens(board,photo.width,photo.height,opts);
  if(!geo)return null;
  const tags=gates(board,geo,opts.region).map(g=>scan(photo,geo,g,opts.dim));
  const total=tags.reduce((s,q)=>s+q.value,0);
  const score=tags.length?total/tags.length:0;
  return {geo,tags,score};
}

function windows(width,height){
  const choices=[null],shape=width/height;
  const pad=height-width*9/16;
  if(pad>=5&&pad<=height*.16){
    // A captured window can include a title bar or letterboxing.
    for(const top of [pad,pad/2,0])choices.push([0,top,width,height-pad]);
  }
  if(shape>16/9+.02){
    const inner=height*16/9;
    choices.push([(width-inner)*.5,0,inner,height]);
  }
  return choices;
}

// A captured window often has dark padding on different sides. Only use
// a strip as a hypothesis. Gate agreement still decides whether to draw.
function trim(photo){
  const {width:w,height:h,data}=photo;
  function edge(vertical,reverse){
    const end=vertical?w:h,span=vertical?h:w;
    const limit=Math.min(320,Math.floor(end*.135));
    const ref=[0,0,0];
    for(let d=0;d<=limit;d++){
      const pos=reverse?end-1-d:d;
      let diffs=0;
      for(let i=0;i<43;i++){
        const k=Math.round(span*(.08+.02*i));
        const off=4*(vertical?k*w+pos:pos*w+k);
        if(!d&&!i){
          for(let c=0;c<3;c++)ref[c]=data[off+c];
          if(Math.max(...ref)>94)return 0;
        }
        if(Math.abs(data[off]-ref[0])>6||Math.abs(data[off+1]-ref[1])>6||
          Math.abs(data[off+2]-ref[2])>6)diffs++;
        if(diffs>=7)return d;
      }
    }
    return 0;
  }
  const l=edge(true,false),r=edge(true,true);
  const top=edge(false,false),bottom=edge(false,true);
  if(l+r+top+bottom<5)return null;
  const width=w-l-r,height=h-top-bottom;
  if(width<440||height<250||width/height<1.3||width/height>2.5)return null;
  return [l,top,width,height];
}
function frames(photo){
  const {width,height}=photo,inner=trim(photo),out=windows(width,height);
  if(!inner)return out;
  const [x,y,w,h]=inner;
  for(const rect of windows(w,h)){
    const box=rect?[x+rect[0],y+rect[1],rect[2],rect[3]]:inner;
    if(!out.some(o=>o&&o.every((k,i)=>Math.abs(k-box[i])<.01)))out.push(box);
  }
  return out;
}


function contour(t){
  if(t.valid<7||t.coverage>=.57||t.value-t.background<.23)return false;
  if(t.hits>=5&&t.value>=.42)return true;
  // One face can be covered by a unit. Keep the three projected axes
  // independently constrained instead of accepting a single bright stripe.
  if(t.valid!==12||t.hits<4||t.value<.39||t.background>.12||t.coverage<.035)return false;
  const supports=axes=>axes.some(i=>t.lines[i]>.45);
  return supports([0,1,6,7])&&supports([3,4,9,10])&&supports([2,5,8,11]);
}

function judge(result){
  const {tags,score}=result;
  const good=tags.filter(contour);
  const sides=good.some(t=>t.goal)&&good.some(t=>!t.goal);
  const quality=sides&&score>=.45&&good.length>=Math.ceil(.55*tags.length);
  return {...result,good,quality};
}
function fit(photo,board,options={}){
  if(!(photo?.width>=480&&photo.height>=270&&photo.data?.length===4*photo.width*photo.height))return null;
  const shape=photo.width/photo.height;
  if(shape<1.31||shape>2.5||!catalog.poses[catalog.ids[board?.id]])return null;
  if(board.id==='ro4_b_8'||board.id.startsWith('ro4_duel'))return null;
  const shift=board.id==='ro4_b_7'&&options.part==='final'?14:0;
  let best=null;
  for(const rect of frames(photo)){
    const modes=(rect?rect[2]/rect[3]:shape)<1.77?['normal','depth','flat']:['normal'];
    for(const adjust of modes)for(const side of [false,true]){
      const item=judge(inspect(photo,board,{...options,shift,rect,side,adjust}));
      if(!best||Number(item.quality)>Number(best.quality)||
         item.quality===best.quality&&item.score>best.score)best=item;
    }
  }
  return best;
}


// The marker is a ground projection of an unblocked route. Never draw a
// connecting line across a portal, or a marker during a concealed wait.
function track(geo,route,at){
  const lines=[];
  let leg=null,last=null,dot=null;
  if(!route||route.incomplete)return {lines,dot};
  const project=p=>geo.tile(p,0);
  for(const s of route.segments){
    const {a,b,start,end}=s;
    if(s.leg!==leg||!last||a[0]!==last[0]||a[1]!==last[1]){
      lines.push([project(a)]);
    }
    lines.at(-1).push(project(b));
    leg=s.leg;last=b;
    if(start<=at&&at<end){
      const f=(at-start)/(end-start);
      dot=project([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]);
    }
  }
  const wait=route.waits.find(w=>w.start<=at&&at<w.end);
  if(wait)dot=wait.hidden?null:project(wait.pos);
  return {lines,dot};
}

const api={lens,gates,edges,scan,inspect,windows,trim,frames,judge,fit,track};
if(common)module.exports=api;
else root.LensProjection=api;
})(globalThis);
