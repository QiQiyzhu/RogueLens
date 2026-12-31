"""Small digit recognizer trained on numeric glyph masks, with no game art or screenshots."""
from pathlib import Path
import argparse
import os
import json
import base64
import numpy as np
from PIL import ImageFont
import torch
from torch import nn
from torch.nn import functional as F


def alphabet(fonts):
    forms = []
    for font in fonts:
        f = ImageFont.truetype(str(font), size=64)
        for number in range(10):
            mask = f.getmask(str(number), mode="L")
            a = np.array(mask, dtype='float32').reshape(mask.size[::-1])/255
            buffer = np.zeros((64, 48), dtype='float32')
            w = min(a.shape[1], 44)
            h = min(a.shape[0], 60)
            top, left = (64-h)//2, (48-w)//2
            buffer[top:top+h, left:left+w] = a[:h,:w]
            forms.append(buffer)
    return torch.from_numpy(np.stack(forms)[:,None])


def batch(t, n):
    device = t.device
    def rand():
        return torch.rand(n,device=device)
    idx = torch.randint(len(t), (n,), device=device)
    label = idx%10
    # A 12 x 16 input contains a digit about 7.6 x 11.4 pixels tall.
    tx = (rand()-.5)*.31
    ty = (rand()-.5)*.26
    xx = .79 + rand()*.35
    yy = .82 + rand()*.27
    angle = (rand()-.5)*.08
    transform = torch.stack([xx,angle,tx,-angle,yy,ty],dim=1).reshape(n,2,3)
    grid = F.affine_grid(transform,(n,1,16,12),align_corners=False)
    glyph = F.grid_sample(t[idx],grid,align_corners=False)
    # Simulate adjacent digits. Most interference occurs at the outside columns.
    other = F.grid_sample(t[torch.randint(len(t),(n,),device=device)],grid,align_corners=False)
    glyph += torch.roll(other,(0,9),(2,3)) * (torch.arange(12,device=device)[None,None,None,:]>8) * (rand()>.35)[:,None,None,None]
    glyph += torch.roll(other,(0,-9),(2,3)) * (torch.arange(12,device=device)[None,None,None,:]<3) * (rand()>.35)[:,None,None,None]
    blur = rand()[:,None,None,None]*.76
    glyph += (F.avg_pool2d(glyph,3,1,1)-glyph)*blur
    glyph = glyph*(.66+rand()[:,None,None,None]*.57)
    glyph += (torch.rand_like(glyph)-.52)*.19
    glyph += (rand()-.56)[:,None,None,None]*.21
    return glyph.flatten(1).clamp(0,1),label


def train(opts):
    torch.manual_seed(12113)
    torch.set_num_threads(2)
    fonts = [opts.font_dir / (v+'.ttf') for v in opts.fonts.split(',')]
    device = 'cuda' if torch.cuda.is_available() and not opts.cpu else 'cpu'
    masks = alphabet([f for f in fonts if f.exists()]).to(device)
    print('fonts',len(masks)//10,flush=True)
    model = nn.Sequential(nn.Linear(192,96),nn.ReLU(),nn.Linear(96,48),nn.ReLU(),nn.Linear(48,10)).to(device)
    optimizer = torch.optim.AdamW(model.parameters(),lr=.002)
    cycle = torch.optim.lr_scheduler.OneCycleLR(optimizer,.003,total_steps=opts.steps,pct_start=.1)
    for step in range(opts.steps):
        x,y = batch(masks,384)
        logits = model(x)
        loss = F.cross_entropy(logits,y,label_smoothing=.01)
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        optimizer.step()
        cycle.step()
        if (step+1)%1000==0:
            print(step+1,round(loss.item(),4),round((logits.argmax(1)==y).float().mean().item(),4),flush=True)
    buf = bytearray()
    for layer in (model[0],model[2],model[4]):
        w = layer.weight.detach().cpu().numpy()
        b = layer.bias.detach().cpu().numpy()
        scale = np.max(np.abs(w))/127.
        buf.extend(np.float32(scale).tobytes())
        buf.extend(b.astype('<f4').tobytes())
        buf.extend(np.rint(w/scale).clip(-127,127).astype(np.int8).tobytes())
    blob = base64.b64encode(buf).decode('ascii')
    opts.out.write_bytes(('globalThis.RLDigitWeights='+json.dumps(blob)+';\n').encode('ascii'))


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--font-dir',type=Path,default=Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts')
    p.add_argument('--fonts',default='arial,arialbd,arialn,segoeui,segoeuib,tahoma,tahomabd,calibri,calibrib,trebuc,trebucbd,verdana,verdanab,Roboto-Bold,consola,consolab,corbel,corbelb,bahnschrift')
    p.add_argument('--steps',type=int,default=5000)
    p.add_argument('--cpu',action='store_true')
    p.add_argument('--out',type=Path,default=Path('digits.js'))
    train(p.parse_args())
