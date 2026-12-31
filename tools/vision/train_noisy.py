"""Train a 32px or 48px specialist for small or obstructed cells.

Only consumes manifest reference tensors. No game captures, remote calls or
test-set files. This stress generator is independent of verify_model.py.
"""
import argparse
import math
from pathlib import Path
import random
import time

import numpy as np
import torch
from torch.nn import functional as F

import fit_model as fm


def cosine(device):
    u = torch.arange(8, device=device, dtype=torch.float32)
    dct = .5 * torch.cos(math.pi / 8 * u[:, None] * (u + .5))
    dct[0] *= math.sqrt(.5)
    return dct


def quantize(img, matrix, strength):
    # Vary the 8x8 block phase and quantize higher frequencies more strongly.
    n, c, h, w = img.shape
    dy, dx = random.randrange(8), random.randrange(8)
    a = F.pad(img, (dx, (-w-dx) % 8, dy, (-h-dy) % 8), mode='replicate')
    a = a.unfold(2, 8, 8).unfold(3, 8, 8).contiguous()
    a = matrix @ a @ matrix.T
    a = (a / strength).round() * strength
    a = matrix.T @ a @ matrix
    a = a.transpose(3, 4).reshape(n, c, a.shape[2]*8, a.shape[3]*8)
    return a[:, :, dy:dy+h, dx:dx+w]


def make_batch(x, y, indices, transform, portraits=False, books=False):
    n = len(indices)
    device = x.device
    size = random.choice((19, 22, 26, 29, 32, 36, 40, 48, 53, 64))
    if books:
        size = random.choice((23,27,31,35,37,42,46,49,55,62,69))
    def rnd(*shape):
        return torch.rand(n, *shape, device=device)
    def u():
        return rnd(1, 1, 1)
    label = y[indices]
    # A mix of dark trays and reward/shop cells. Shift in units of cell width.
    tray = u() < (.10 if portraits else .37)
    zoom = torch.where(tray, .88 + .32*u(), .49 + .97*u())
    offset = (rnd(2, 1, 1)-.5) * torch.where(tray, .17*u(), .12+.30*u())
    if portraits:
        zoom = torch.where(u()<.24, .9+.31*u(), zoom+.05)
        offset[:,1:] += u()*.071
    if books:
        # Include the tray, notebook headers and small award cells at varied zoom.
        rare = u()<.18
        zoom = torch.where(rare, zoom, .70+.67*u())
        offset *= torch.where(rare, 1., .70)
        offset[:,1:] += torch.where(zoom>1.15, .09*u(), 0.)
    stretch = .89 + .22*u()
    tilt = .14*(u()-.5)
    coord = ((torch.arange(size, device=device)+.5)/size-.5)
    cy = coord[None, None, :, None] - offset[:, 1:]
    cx = coord[None, None, None, :] - offset[:, :1]
    grid = torch.cat(((cx+tilt*cy)/stretch, (cy-tilt*cx)*stretch), 1) * (2/zoom)
    # Subpixel filtering for low-res icons.
    source = x[indices]
    if random.random() < .45:
        source = F.avg_pool2d(source, 3, 1, 1)
    icon = F.grid_sample(source, grid.permute(0, 2, 3, 1), align_corners=False)
    y0, x0 = coord[None, None, :, None], coord[None, None, None, :]
    base = torch.where(tray, .038+.12*u(), .03+.90*u()**1.5)
    texture = F.interpolate(rnd(3, 4, 4)-.5, (size, size), mode='bilinear', align_corners=False)
    bg = base + (rnd(3, 1, 1)-.5)*.14 + (x0-y0)*(u()-.5)*.35 + texture*u()*.32
    radius = (x0*x0+y0*y0).sqrt()
    rim = (radius-(.41+.065*u())).abs() < (.009+.029*u())
    bg = torch.where(rim & (tray | (u()<.12)), .12+.28*u(), bg)
    rgb = icon[:, :3]+(1-icon[:, 3:])*bg
    if portraits:
        # The selection marker is opaque, and names and rank badges can clip a portrait.
        card = u()<.56
        letter = u()<.38
        xx = x0-(u()*.14+.04)+(y0+.26)*(u()-.5)*.5
        yy = y0+.20+u()*.13
        stroke = (xx.abs()<.03+u()*.045) & (yy.abs()<.13+u()*.07)
        hook = ((xx*xx+yy*yy-.014).abs()<.009) & (yy<.03)
        right = (x0>.29+u()*.16) & (y0.abs()<.12+u()*.22)
        rgb = torch.where(card & right, .62*rnd(3,1,1)+texture*.21, rgb)
        rgb = torch.where(card & letter & (stroke|hook), .89+.11*u(), rgb)
    # Blocks and text-like stripes distributed on either edge, or slot fade-out.
    xx = torch.where(u()<.28, -x0, x0)
    yy = torch.where(u()<.24, -y0, y0)
    tag = (xx<-.42+.24*u()) & (yy<-.44+.23*u()) & (u()<.51)
    rgb = torch.where(tag, (.04+.91*u())+.12*texture, rgb)
    shaded = (yy>.24+.23*u()) & (u()<.65)
    stripe = (yy-.33-.09*u()).abs()<(.013+.036*u())
    glyph = stripe & (xx.abs()<.17+.28*u()) & (rnd(1, 1, size)>.4)
    rgb = torch.where(shaded, torch.where(glyph, .53+.47*u(), rgb*(.08+.65*u())), rgb)
    side = (xx<-.49+.055*u()) & (u()<.59)
    rgb = torch.where(side, .04+.87*u(), rgb)
    fade = ((.11+.40*u()-xx)*(.9+2.8*u())).clamp(.02, 1)
    rgb = torch.where((u()<.21) & tray, rgb*fade+base*(1-fade), rgb)
    # Also learn to reject partial elements, vacant circles, type and texture.
    z = u()
    flipped = rgb.roll((size//2, size//2), (2, 3))
    filler = torch.where(stripe|tag|side, .23+.68*u(), bg)
    rgb = torch.where(z<.07, filler, torch.where(z<.105, flipped, rgb))
    label = torch.where(z.flatten()<.105, 0, label)
    rgb = (rgb-.32)*(.68+.59*u())+.32+(rnd(3, 1, 1)-.5)*.10
    rgb = rgb * (.56+.56*u())
    rgb = rgb + (rnd(3, size, size)-.5)*u()*.095
    # Chroma subsampling and DCT compression, then small cells back to 32.
    if random.random() < .86:
        r, g, b = rgb.unbind(1)
        luma = (.299*r+.587*g+.114*b)[:, None]
        chroma = torch.cat(((rgb[:, :1]-luma)*.7133,(rgb[:, 2:]-luma)*.5643),1)
        chroma = F.avg_pool2d(chroma, 2, 2, ceil_mode=True)
        strength = (.008 + u()**1.2*.255).unsqueeze(-1).unsqueeze(-1)
        dct, freq = transform
        luma = quantize(luma-.5,dct,strength*freq)+.5
        chroma = quantize(chroma,dct,strength*(freq*1.3+.28))
        dr, db = F.interpolate(chroma,(size,size),mode='bilinear',align_corners=False).chunk(2,1)
        rgb = luma + torch.cat((1.402*dr,-.7141*dr-.3441*db,1.772*db),1)
    rgb = F.interpolate(rgb, (fm.SIDE,fm.SIDE), mode=random.choice(('nearest-exact','bilinear')))
    return rgb.clamp(0, 1)*2.-1., label


def train(args, batch_builder=make_batch):
    torch.set_num_threads(3)
    device = 'cuda' if torch.cuda.is_available() and not args.cpu else 'cpu'
    torch.manual_seed(args.seed)
    np.random.seed(args.seed)
    random.seed(args.seed)
    fm.SIDE = 48 if args.books else 32
    a,b,_,names = fm.refs(args.cache,args.manifest,args.rejects,not args.portraits)
    if args.portraits or args.books:
        labels = [0]+[i for i,v in enumerate(names) if (
            v[0]=='operator' if args.portraits else '-' in v[1] or v[1].startswith('论断：'))]
        names = [names[i] for i in labels]
        mapping = np.zeros(int(b.max())+1, np.int64)
        mapping[labels] = np.arange(len(labels))
        b = mapping[b]
    x = torch.from_numpy(a).to(device).permute(0,3,1,2)
    y = torch.as_tensor(b, dtype=torch.long, device=device)
    reject = .035 if args.books else .47 if args.portraits else .27
    weights = torch.where(y==0,reject,1.)
    if args.books:
        # Additional supervision for profession marks and common badge motifs.
        # This is used only for training. The JS layer still reads exact labels.
        groups = []
        for keys in ([v[1].split('-')[0] for v in names],
                     [v[1].split('-')[-1] if '-' in v[1] else v[1] for v in names]):
            ids = {name:i for i,name in enumerate(sorted(set(keys)))}
            target = torch.tensor([ids[name] for name in keys], device=device)
            groups.append((target,F.one_hot(target).float()))
    net = fm.arch(len(names)).to(device)
    opt = torch.optim.AdamW(net.parameters(),lr=.0035,weight_decay=.009)
    rate = torch.optim.lr_scheduler.OneCycleLR(opt,.004,total_steps=args.steps,pct_start=.09,div_factor=12,final_div_factor=8)
    f = torch.arange(8, device=device, dtype=torch.float32)
    transform = cosine(device), (.15 + (f[:,None]**2+f**2)/34).clamp(max=2.2)
    start = time.monotonic()
    print('device',device,'sources',len(x),'classes',len(names)-1, flush=True)
    for step in range(1,args.steps+1):
        idx = torch.multinomial(weights,args.batch,replacement=True)
        img,label = batch_builder(x,y,idx,transform,args.portraits,args.books)
        net.train()
        opt.zero_grad(set_to_none=True)
        pred = net(img)
        loss = F.cross_entropy(pred,label,label_smoothing=.005)
        if args.books:
            for target,group in groups:
                classes = (pred.softmax(1)@group).clamp_min(1e-7).log()
                loss = loss + .18*F.nll_loss(classes,target[label])
        loss.backward()
        opt.step()
        rate.step()
        if step == 1 or step % args.interval == 0 or step == args.steps:
            with torch.no_grad():
                accuracy = (pred.argmax(1)==label).float().mean()
                print(step, 'loss %.3f batch %.4f sec %.2f' % (loss.item(),accuracy.item(),time.monotonic()-start),flush=True)
                if step>1:
                    fm.export(net,names,Path(args.out+'.rlv'))
                    torch.save(net.state_dict(),args.out+'.pt')
        if step % 25 == 0 and args.rest>0:
            if device=='cuda':
                torch.cuda.synchronize()
            time.sleep(args.rest)
    print('saved',args.out,flush=True)


if __name__=='__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--cache',default='cache')
    p.add_argument('--manifest',default='cache/index3.json')
    p.add_argument('--rejects',default='cache/train-neg.json')
    p.add_argument('--out',default='noise32')
    task = p.add_mutually_exclusive_group()
    task.add_argument('--books',action='store_true',help='Specialist for book covers, contracts and judgments')
    task.add_argument('--portraits',action='store_true',help='Read operator portraits instead of collectible cells')
    p.add_argument('--cpu',action='store_true')
    p.add_argument('--steps',type=int,default=18500)
    p.add_argument('--batch',type=int,default=288)
    p.add_argument('--seed',type=int,default=74331)
    p.add_argument('--interval',type=int,default=500)
    p.add_argument('--rest',type=float,default=.28)
    train(p.parse_args())
