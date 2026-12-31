"""Train a cosine verifier for compressed collectible icons.

Only read the prepared reference manifest and its TRAINING negatives.
The first (none) row is zero in the exported head. Decode each remaining
inner product divided by the penultimate activation's L2 norm.
"""
import argparse
from copy import deepcopy
from pathlib import Path
import random
import time

import numpy as np
import torch
from torch.nn import functional as F

import fit_model as fm
from train_noisy import cosine, make_batch


def loss_fn(similarity, labels, margin):
    """Pull correct identities together, limit resemblance to unseen crops."""
    known = (labels != 0).float()
    hit = F.one_hot(labels, similarity.shape[1]+1)[:, 1:].float()
    pos = (similarity * hit).sum(1)
    # A constant reject logit makes an all-low-similarity input abstain.
    z = torch.cat([torch.full_like(known[:, None], .39), similarity - margin * hit], 1)
    ce = F.cross_entropy(29 * z, labels, reduction='none')
    highest_wrong = (similarity-hit*2).amax(dim=1)
    return (ce + 4 * known * F.relu(.83-pos).square() +
            4 * F.relu(highest_wrong-.36).square()).mean()


@torch.no_grad()
def save(net, names, stem):
    out = deepcopy(net).cpu().eval()
    out[-1].weight.data.copy_(F.normalize(out[-1].weight, dim=1))
    out[-1].weight[0].zero_()
    out[-1].bias.zero_()
    fm.export(out, names, Path(stem+'.rlv'))


def train(opts):
    torch.set_num_threads(3)
    device = 'cuda' if torch.cuda.is_available() and not opts.cpu else 'cpu'
    random.seed(opts.seed)
    torch.manual_seed(opts.seed)
    np.random.seed(opts.seed)
    fm.SIDE = 48
    a, b, _, names = fm.refs(opts.cache, opts.manifest, opts.rejects, True)
    x = torch.from_numpy(a).to(device).permute(0, 3, 1, 2)
    y = torch.as_tensor(b, dtype=torch.long, device=device)
    weights = torch.where(y == 0, .21, 1.)
    net = fm.arch(len(names)).to(device)
    backbone = net[:-1]
    opt = torch.optim.AdamW(net.parameters(), lr=.003, weight_decay=.014)
    rate = torch.optim.lr_scheduler.OneCycleLR(
        opt, .0032, total_steps=opts.steps, pct_start=.10, div_factor=12, final_div_factor=8)
    f = torch.arange(8, device=device, dtype=torch.float32)
    transform = cosine(device), (.15 + (f[:, None]**2+f**2)/34).clamp(max=2.2)
    print('device', device, 'sources', len(x), 'classes', len(names)-1, flush=True)
    start = time.monotonic()
    for step in range(1, opts.steps+1):
        idx = torch.multinomial(weights, opts.batch, replacement=True)
        img, label = make_batch(x, y, idx, transform)
        # The crop can be smaller than 48 px. Increase exposure to partly
        # obscured, off-center and doubly resampled reference presentations.
        if random.random() < .44:
            side = random.choice([19, 22, 24, 26, 29, 32, 36, 39])
            rgb = F.interpolate(img, (side, side), mode='bilinear', align_corners=False)
            img = F.interpolate(rgb, (48, 48), mode='nearest-exact')
        opt.zero_grad(set_to_none=True)
        h = F.normalize(backbone(img), dim=1)
        sim = F.linear(h, F.normalize(net[-1].weight[1:], dim=1))
        loss = loss_fn(sim, label, min(.125, .125*step/2800))
        loss.backward()
        opt.step()
        rate.step()
        if step == 1 or step % opts.interval == 0 or step == opts.steps:
            with torch.no_grad():
                top, k = sim.max(dim=1)
                pred = torch.where(top > .39, k+1, 0)
                accuracy = (pred == label).float().mean()
                elapsed = time.monotonic()-start
                print(step, 'loss %.3f batch %.4f sec %.2f' %
                      (loss.item(), accuracy.item(), elapsed), flush=True)
                if step > 1:
                    save(net, names, opts.out)
        if step % 25 == 0 and opts.rest > 0:
            if device == 'cuda':
                torch.cuda.synchronize()
            time.sleep(opts.rest)
    print('saved', opts.out, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', default='cache')
    parser.add_argument('--manifest', default='cache/index3.json')
    parser.add_argument('--rejects', default='cache/train-neg.json')
    parser.add_argument('--out', default='anchor48')
    parser.add_argument('--cpu', action='store_true')
    parser.add_argument('--steps', type=int, default=22000)
    parser.add_argument('--batch', type=int, default=288)
    parser.add_argument('--seed', type=int, default=172639)
    parser.add_argument('--interval', type=int, default=1000)
    parser.add_argument('--rest', type=float, default=.12)
    train(parser.parse_args())
