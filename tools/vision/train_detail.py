"""Learn class directions for compressed collectible icons and reject crops.

Uses only local reference art in the training manifest and its training rejects.
No player screens, validation crops, UI texts or network input. The quantized
head shares the RLV1 runtime with the larger independent cosine verifier.
"""
import argparse
import json
from pathlib import Path
import random
import time

import cv2
import numpy as np
import torch
from torch.nn import functional as F

import fit_model as fm
from train_anchor import loss_fn, save
from train_noisy import cosine, quantize


def originals(folder, manifest, rejects, min_size=0):
    """Preserve subpixel aliasing in a separate high resolution source."""
    entries = json.loads(Path(manifest).read_text('utf8'))
    positives = [(k, n, p) for k, n, p in entries if k == 'relic']
    names = [['none', '']] + [[k, n] for k, n, _ in positives]
    if len(set(n for _, n in names)) != len(names):
        raise ValueError('Duplicate collectible name')
    negatives = json.loads(Path(rejects).read_text('utf8'))
    paths = [p for _, _, p in positives] + negatives
    paths.extend([p for k, _, p in entries if k == 'operator'][::10])
    labels = np.zeros(len(paths), np.int64)
    labels[:len(positives)] = np.arange(1, len(positives)+1)
    images = np.zeros((len(paths), 192, 192, 4), np.uint8)
    for j, p in enumerate(paths):
        raw = cv2.imread(str(Path(folder)/p), -1)
        if raw is None or raw.shape[-1] != 4:
            raise ValueError(p)
        # Images are centered at their native scale before premultiplying.
        a = cv2.cvtColor(raw, cv2.COLOR_BGRA2RGBA)
        h, w = a.shape[:2]
        d = max(h, w, min_size)
        ratios = (np.array([w, h])*192/d).round().astype(int)
        x, y = (192-ratios)//2
        a[:, :, :3] = ((a[:, :, :3].astype(np.float32)*a[:, :, 3:]/255).round()).astype(np.uint8)
        patch = cv2.resize(a, tuple(ratios), interpolation=cv2.INTER_LINEAR)
        images[j, y:y+ratios[1], x:x+ratios[0]] = patch
    return images, labels, names


def compress(raw, matrix, freq, q):
    r, g, b = raw.unbind(1)
    y = (.299*r+.587*g+.114*b)[:, None]
    chroma = torch.cat(((raw[:, :1]-y)*.7133, (raw[:, 2:]-y)*.5643), 1)
    chroma = F.avg_pool2d(chroma, 2, stride=2, ceil_mode=True)
    scale = torch.where(q < 50, 50/q, 2-q/50)
    level = (scale[:, :, :, :, None, None]*freq).round().clamp(1, 255)
    y = quantize(y-.5, matrix, level/255)+.5
    chroma = quantize(chroma, matrix, ((level+9)*1.35).clamp(max=255)/255)
    cr, cb = F.interpolate(chroma, scale_factor=2, mode='bilinear',
                           align_corners=False)[:, :, :y.size(2), :y.size(3)].chunk(2, 1)
    return y + torch.cat((1.402*cr, -.7141*cr-.3441*cb, 1.772*cb), 1)


def batch(refs, classes, indices, matrix, freq):
    count = len(indices)
    dev = indices.device
    labels = classes[indices]
    def rand(*shape):
        return torch.rand(count, *shape, device=dev)
    def u():
        return rand(1, 1, 1)
    side = random.choice([18, 20, 21, 23, 24, 26, 28, 29, 31, 32, 34, 36, 39, 44])
    ticks = (torch.arange(side, device=dev)+.5)/side-.5
    x = ticks[None, None, None, :]
    y = ticks[None, None, :, None]
    # Small UI slots, both centered and off by several pixels. Low-pass
    # copies model a scaled game window; point samples model cropped icons.
    tray = u() < .25
    zoom = torch.where(tray, .84+.33*u(), .52+.80*u())
    stretch = .892+.227*u()
    dx = (u()-.5)*torch.where(tray, .155, .335)
    dy = (u()-.5)*torch.where(tray, .170, .298)+.014
    roll = (u()-.5)*.082
    tx, ty = x-dx, y-dy
    pts = torch.cat([(tx+roll*ty)/stretch, (ty-roll*tx)*stretch], 1)*2/zoom
    bank = random.choices(refs, weights=(.49,.25,.26))[0]
    icon = F.grid_sample(bank[indices], pts.permute(0, 2, 3, 1), align_corners=False)
    base = torch.where(tray, .045+.20*u(), .046+.88*u())
    bg = base+(x-y)*(u()-.5)*.36+(rand(3,1,1)-.5)*.075
    ring = ((x*x+y*y).sqrt()-.45).abs()<.012+.016*u()
    wall = torch.where(tray & ring, .11+.29*u(), bg)
    rgb = icon[:, :3]+(1-icon[:, 3:])*wall
    # Let the model distinguish background text / badges from identity.
    a = torch.where(u()<.18, -x, x)
    b = torch.where(u()<.12, -y, y)
    cover = (a<-.40+.21*u()) & (b<-.43+.20*u()) & (u()<.80)
    rgb = torch.where(cover, .02+.96*(u()<.48).float(), rgb)
    edge = (a<-.49+.040*u()) & (u()<.61)
    rgb = torch.where(edge, .08+.78*u(), rgb)
    floor = .27+.15*u()
    strip = (b>floor) & (u()<.86)
    letter = (b>floor+.012+.05*u()) & (b<floor+.073+.073*u())
    rows = (a.abs()<.13+.29*u()) & (rand(1, 1, side)>.49)
    rgb = torch.where(strip, torch.where(letter & rows, .46+.50*u(), rgb*(.12+.41*u())), rgb)
    fade = ((.21+.32*u()-x)*(1+2.6*u())).clamp(.08, 1)
    rgb = torch.where(tray & (u()<.20), rgb*fade+wall*(1-fade), rgb)
    z = u()
    rgb = torch.where(z < .05, wall, torch.where(z<.079, rgb.roll(side//2, 3), rgb))
    labels = torch.where(z.flatten()<.079, 0, labels)
    rgb = (.59+.56*u())*rgb+(rand(3,side,side)-.5)*u()*.058
    if random.random()<.95:
        q = 18+u()**1.45*58
        rgb = compress(rgb.clamp(0,1), matrix, freq, q)
    # Nearest-center sampling, including less aggressive zoom variants.
    tx = (torch.arange(32, device=dev)+.5)/32-.5
    size = torch.where(u()<.46, 1., .86+.27*u())
    offsets = (rand(2,1,1)-.5)*.035
    ix = ((tx[None,None,None,:]*size+offsets[:,:1]+.5)*side).long().clamp(0, side-1)
    iy = ((tx[None,None,:,None]*size+offsets[:,1:]+.5)*side).long().clamp(0, side-1)
    k = (iy*side+ix).view(count,1,-1).expand(count,3,-1)
    sample = rgb.flatten(2).gather(2,k).view(count,3,32,32)
    return sample.clamp(0,1)*2-1, labels


def train(opts, sampler=batch, min_size=0):
    torch.set_num_threads(3)
    device = 'cuda' if torch.cuda.is_available() and not opts.cpu else 'cpu'
    torch.manual_seed(opts.seed)
    random.seed(opts.seed)
    np.random.seed(opts.seed)
    fm.SIDE = 32
    raw, y, names = originals(opts.cache, opts.manifest, opts.rejects, min_size)
    hi = (torch.from_numpy(raw).to(device).float()/255).permute(0,3,1,2).contiguous()
    refs = [hi, F.avg_pool2d(hi, 2, 2), F.avg_pool2d(hi, 4, 4)]
    labels = torch.from_numpy(y).to(device)
    weights = torch.where(labels==0, .24, 1.)
    net = fm.arch(len(names)).to(device)
    trunk = net[:-1]
    opt = torch.optim.AdamW(net.parameters(), lr=.0032, weight_decay=.014)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, .0033, total_steps=opts.steps,
                                                pct_start=.12, div_factor=12, final_div_factor=12)
    matrix = cosine(device)
    p = torch.arange(8, device=device).float()
    freq = (10+.94*(p[:,None]**2+p**2)+.74*p[:,None]*p[None,:]).clamp(max=108)
    begin = time.monotonic()
    print('device', device, 'inputs', len(labels), 'targets', len(names)-1, flush=True)
    for i in range(1, opts.steps+1):
        idx = torch.multinomial(weights, opts.batch, replacement=True)
        img, goal = sampler(refs, labels, idx, matrix, freq)
        opt.zero_grad(set_to_none=True)
        h = F.normalize(trunk(img), dim=1)
        sim = F.linear(h, F.normalize(net[-1].weight[1:], dim=1))
        loss = loss_fn(sim, goal, .107*min(i/3400,1))
        loss.backward()
        opt.step()
        sched.step()
        if i==1 or not i%opts.interval or i==opts.steps:
            with torch.no_grad():
                top, k = sim.max(1)
                acc = (torch.where(top>.39, k+1, 0)==goal).float().mean()
                print(i, 'loss %.3f batch %.4f sec %.1f' %
                      (loss.item(), acc.item(), time.monotonic()-begin), flush=True)
                if i>1:
                    save(net, names, opts.out)
        if i%25==0 and opts.rest>0:
            if device=='cuda':
                torch.cuda.synchronize()
            time.sleep(opts.rest)


def options():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', default='cache')
    parser.add_argument('--manifest', default='cache/index3.json')
    parser.add_argument('--rejects', default='cache/train-neg.json')
    parser.add_argument('--out', default='detail32')
    parser.add_argument('--cpu', action='store_true')
    parser.add_argument('--steps', type=int, default=22500)
    parser.add_argument('--batch', type=int, default=240)
    parser.add_argument('--seed', type=int, default=836259)
    parser.add_argument('--interval', type=int, default=900)
    parser.add_argument('--rest', type=float, default=.16)
    return parser


if __name__=='__main__':
    train(options().parse_args())
