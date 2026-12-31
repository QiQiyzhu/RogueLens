"""Compact crop classifier for RogueLens. No network or screen input.

Requires torch, numpy and opencv-python. The training cache contains reference
PNGs only. Labels are read from a separate index. No PNGs are exported.
"""
import argparse, json, math, time
from pathlib import Path
import numpy as np
import cv2
import torch
from torch import nn
from torch.nn import functional as F

SIDE=32
def refs(folder,manifest,rejects=None,relic_only=False):
    data=[];ids=[];kinds=[];names=[['none','']];seen={}
    examples=json.loads(Path(manifest).read_text('utf-8'))
    if relic_only:
        examples=[x for x in examples if x[0]=='relic']+[['none','',p] for k,n,p in examples if k=='operator'][::10]
    if rejects:
        examples.extend(['none','',p] for p in json.loads(Path(rejects).read_text('utf-8')))
    seen['none','']=0
    for kind,name,path in examples:
        p=Path(folder)/path
        img=cv2.imread(str(p),-1)
        if img is None or img.ndim!=3 or img.shape[2]!=4:raise ValueError(path)
        key=(kind,name)
        if key not in seen:seen[key]=len(names);names.append([kind,name])
        a=img.astype('float32')/255.
        a[:,:,:3]=a[:,:,2::-1]*a[:,:,3:]
        side=max(a.shape[:2]);t,b=(side-a.shape[0])//2,(side-a.shape[1])//2
        full=np.zeros((side,side,4),np.float32)
        full[t:t+a.shape[0],b:b+a.shape[1]]=a
        data.append(cv2.resize(full,(64,64),interpolation=cv2.INTER_AREA))
        ids.append(seen[key]);kinds.append(1 if kind=='operator' else 0)
    return np.stack(data),np.array(ids),np.array(kinds),names

def arch(n):
    layers=[];c=3
    for out in [16,32,64,96]:
        layers.extend([nn.Conv2d(c,out,3,2,1,bias=False),nn.BatchNorm2d(out),nn.ReLU(inplace=True)])
        c=out
    layers.extend([nn.Flatten(),nn.Linear(96*(SIDE//16)**2,192,bias=False),nn.BatchNorm1d(192),nn.ReLU(),nn.Linear(192,n)])
    return nn.Sequential(*layers)

def gen(x,y,who,index,challenge=0,negatives=False):
    # Materialize only transient training tensors; all labels are reference identities.
    n=len(index);device=x.device
    def r(*ss):return torch.rand(n,*ss,device=device)
    is_face=who[index]
    label=y[index]
    if challenge==0:
        span=0.68+0.48*r()+is_face*.04
        jitter=.187
        wide=r()<.17
        span=torch.where(wide,.82+.58*r(),span)
    elif challenge==1:
        span=.81+.21*r()+is_face*.03
        jitter=.105
    elif challenge==2:
        span=.65+.52*r()+is_face*.04
        jitter=.22
    elif challenge==3:
        span=.55+.85*r()+is_face*.04
        jitter=.35
    if challenge==0 and SIDE==48:
        span=.69+.50*r()
        jitter=.16
        wide=r()<.13
        span=torch.where(wide,.6+.74*r(),span)
    shift=(r(2)-.5)*jitter*2.
    if challenge==0:
        shift[wide,1]-=.10
        shift*=.55+.94*r(1)
    rot=(r()-.5)*(.065 if challenge!=3 else .18)
    stretch=(r()-.5)*.16
    zeros=torch.zeros(n,2,3,device=device)
    zeros[:,0,0]=(1+stretch)/span;zeros[:,1,1]=(1-stretch)/span
    zeros[:,0,1]=rot;zeros[:,1,0]=-rot
    zeros[:,:,2]=shift
    grid=F.affine_grid(zeros,(n,4,SIDE,SIDE),align_corners=False)
    src=F.grid_sample(x[index],grid,mode='bilinear',padding_mode='zeros',align_corners=False)
    # Random light or dark UI surfaces with clutter, uneven tint, rare obstructed corners.
    tone=r(1,1,1)**1.7
    base=tone*(.55+.38*r(3,1,1))+.14*r(3,1,1)
    texture=F.interpolate(r(3,5,5)-.5,(SIDE,SIDE),mode='bilinear',align_corners=False)
    bg=base+texture*(.1+.4*r(1,1,1))
    sample=src[:,:3]+(1-src[:,3:])*bg
    if negatives:
        u=r(1,1,1)
        # Reject empty UI cells, stripes, severely off-centre and unrelated crops.
        sub=F.interpolate(r(3,8,8),(SIDE,SIDE),mode='nearest')
        fakes=torch.where(u<.032,bg,torch.where(u<.055,sub*(.3+.7*bg),torch.roll(sample,(17,17),(2,3))))
        sample=torch.where(u<.09,fakes,sample)
        label=torch.where(u.flatten()<.09,0,label)
    q=torch.arange(SIDE,device=device,dtype=torch.float32)
    row=q[None,None,:,None];col=q[None,None,None,:]
    # Optional slot border, badge and text-shaped occlusion at the edges.
    edge=torch.minimum(torch.minimum(row,col),torch.minimum(SIDE-1-row,SIDE-1-col))
    mask=(edge < (r(1,1,1)*3-1.5))|((col<3+5*r(1,1,1))&(row<2+5*r(1,1,1))&(r(1,1,1)<.34))|((row>26+4*r(1,1,1))&(r(1,1,1)<.3))
    if SIDE==48:
        mask=(edge<r(1,1,1)*4-2)|((col<5+6*r(1,1,1))&(row<4+7*r(1,1,1))&(r(1,1,1)<.27))|((row>40+5*r(1,1,1))&(r(1,1,1)<.24))
    sample=torch.where(mask,r(3,1,1)*.6+.25*bg,sample)
    if challenge==0 and SIDE==48:
        # Dark trays, circular borders, compression and occasional edge clipping.
        rad=((row-23.5)**2+(col-23.5)**2)
        rim=(rad>428+r(1,1,1)*105)&(rad<545+r(1,1,1)*76)
        sample=torch.where(rim&(r(1,1,1)<.48),sample*.28+r(1,1,1)*.34,sample)
        sample=torch.where((r(1,1,1)<.12)&(col>37+9*r(1,1,1)),sample*r(1,1,1),sample)
        sub=F.interpolate(sample,(26,26),mode='bilinear',align_corners=False)
        soft=F.interpolate(sub,(48,48),mode='bilinear',align_corners=False)
        sample+=(soft-sample)*r(1,1,1)**2
        sample+=((F.interpolate(r(3,8,8),(48,48),mode='nearest')-.5)*.15)*r(1,1,1)
    if challenge==0 and SIDE==32:
        # Partial overlays from a horizontal squad panel. The white strokes
        # simulate numbered selections, with their tint removed before inference.
        face=is_face.reshape(-1,1,1,1)>0
        panel=(r(1,1,1)<.58)&face
        vertical=(col>26+r(1,1,1)*5)&(row>r(1,1,1)*10+4)&(row<r(1,1,1)*6+21)
        sample=torch.where(panel&vertical,.3*texture+.72*r(3,1,1),sample)
        covered=(r(1,1,1)<.43)&panel
        dx=col-(17+r(1,1,1)*4)
        dy=row-(5+r(1,1,1)*3)
        width=1.2+r(1,1,1)*1.3
        stripe=(dy.abs()<(4.3+r(1,1,1)*2))&((dx+dy*(r(1,1,1)-.5)).abs()<width)
        arc=((dx*dx+dy*dy-12).abs()<9)&(dy<2.5)
        rect=((dx.abs()<(3+2*r(1,1,1)))&(dy.abs()<5))&(r(1,1,1)<.24)
        sample=torch.where(covered&(stripe|arc|rect),.94+.05*r(1,1,1),sample)
        sample=torch.where(covered,sample+(.23*r(3,1,1)-.11),sample)
        # The collectible belt can show a pale rim against a very dark surface.
        rad=((row-15.5)**2+(col-15.5)**2)
        rim=(rad>200+r(1,1,1)*34)&(rad<240+r(1,1,1)*30)
        sample=torch.where((~face)&rim&(r(1,1,1)<.31),sample*.33+r(1,1,1)*.31,sample)
    if challenge==0:
        # Mimic softer chroma and low-resolution captures.
        luma=sample.mean(1,keepdim=True)
        chroma=sample-luma
        chroma_blur=F.interpolate(F.avg_pool2d(chroma,2,2),scale_factor=2,mode='bilinear',align_corners=False)
        sample+=r(1,1,1)**2*(chroma_blur-chroma)
        low=F.interpolate(F.avg_pool2d(sample,2,2),scale_factor=2,mode='bilinear',align_corners=False)
        sample+=r(1,1,1)**3*(low-sample)
    blur=r(1,1,1)*(.45 if challenge!=3 else .9)
    sample=sample*(1-blur)+F.avg_pool2d(sample,3,1,1)*blur
    luma=sample.mean(1,keepdim=True)
    sample=luma+(.60+r(1,1,1)*.68)*(sample-luma)
    noise=(r(3,SIDE,SIDE)-.5)*(.10 if challenge<2 else .17)
    sample=(sample-.4)*(.70+r(1,1,1)*.60)+.4+(r(3,1,1)-.5)*.128+noise
    return sample.clamp(0,1)*2.-1.,label

def fused(net):
    net.eval();result=[]
    for i in (0,3,6,9,13,16):
        layer=net[i]
        w=layer.weight.detach().cpu().numpy()
        b=np.zeros(len(w),np.float32)
        if i!=16:
            bn=net[i+1]
            scale=bn.weight.detach().cpu().numpy()/np.sqrt(bn.running_var.cpu().numpy()+bn.eps)
            b=bn.bias.detach().cpu().numpy()-scale*bn.running_mean.cpu().numpy()
            w=w*scale.reshape((-1,)+(1,)*(w.ndim-1))
        else:b=layer.bias.detach().cpu().numpy()
        if w.ndim==4: w=w.transpose(0,2,3,1)
        elif i==13:w=w.reshape((192,96,SIDE//16,SIDE//16)).transpose(0,2,3,1).reshape(192,-1)
        result.append((np.ascontiguousarray(w),np.ascontiguousarray(b)))
    return result

def export(net,names,dest):
    model=[{'dims':list(w.shape),'bias':len(b)} for w,b in fused(net)]
    hdr=json.dumps(dict(version=1,side=SIDE,names=names,layers=model),ensure_ascii=False,separators=(',',':')).encode()
    with dest.open('wb') as f:
        f.write(b'RLV1'+len(hdr).to_bytes(4,'little')+hdr)
        for w,b in fused(net):
            # Signed int8, independent dequantization scales per output channel.
            scale=np.maximum(np.abs(w).reshape(len(w),-1).max(1),1e-7)/127.
            q=np.rint(w.reshape(len(w),-1)/scale[:,None]).clip(-127,127).astype(np.int8)
            f.write(scale.astype('<f4').tobytes());f.write(b.astype('<f4').tobytes());f.write(q.tobytes())

def train(args):
    global SIDE
    SIDE=48 if args.relic else 32
    torch.set_num_threads(3)
    device='cuda' if torch.cuda.is_available() and not args.cpu else 'cpu'
    torch.manual_seed(args.seed);np.random.seed(args.seed)
    a,b,c,names=refs(args.cache,args.manifest,args.rejects,args.relic)
    x=torch.from_numpy(a).to(device).permute(0,3,1,2);y=torch.LongTensor(b).to(device);k=torch.FloatTensor(c).to(device)
    # Balance each kind, retaining out-of-vocabulary training examples.
    weights=torch.where(y==0,1.45,torch.where(k>0,1.,3.)).float()
    weights=weights/weights.sum()
    model=arch(len(names)).to(device)
    opt=torch.optim.AdamW(model.parameters(),lr=.004,weight_decay=.012)
    lr=torch.optim.lr_scheduler.OneCycleLR(opt,.0045,total_steps=args.steps,pct_start=.09,div_factor=12,final_div_factor=5)
    start=time.monotonic()
    print('device',device,'sources',len(x),'classes',len(names)-1,flush=True)
    for step in range(1,args.steps+1):
        model.train()
        index=torch.multinomial(weights,args.batch,replacement=True)
        a1,b1=gen(x,y,k,index,negatives=True)
        opt.zero_grad(set_to_none=True)
        z=model(a1)
        loss=F.cross_entropy(z,b1,label_smoothing=.012)
        loss.backward();opt.step();lr.step()
        if step==1 or step%args.interval==0 or step==args.steps:
            with torch.no_grad():
                model.eval();scores={}
                for level in (1,2,3):
                    idx=torch.arange(len(x),device=device);imgs,labels=gen(x,y,k,idx,level)
                    prob=model(imgs).softmax(1);best,t=prob.max(1)
                    scores[level]=[round((t==labels).float().mean().item(),4),round((best>.68).float().mean().item(),4)]
                print('step',step,'loss',round(loss.item(),3),'acc/accept',scores,'elapsed',round(time.monotonic()-start,2),flush=True)
                if step==args.steps or step%1000==0:
                    export(model,names,Path(args.out+'.rlv'))
                    torch.save(model.state_dict(),args.out+'.pt')
        if step%25==0 and args.rest>0:
            if device=='cuda':torch.cuda.synchronize()
            time.sleep(args.rest)
    print('saved',args.out,flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--cache',default='cache');p.add_argument('--manifest',default='cache/index3.json')
    p.add_argument('--relic',action='store_true',help='Train a 48-pixel second opinion for collectible slots')
    p.add_argument('--rejects',default='cache/train-neg.json')
    p.add_argument('--out',default='icon-net');p.add_argument('--cpu',action='store_true')
    p.add_argument('--steps',type=int,default=21000);p.add_argument('--batch',type=int,default=320);p.add_argument('--seed',type=int,default=711)
    p.add_argument('--interval',type=int,default=500);p.add_argument('--rest',type=float,default=.20)
    train(p.parse_args())
