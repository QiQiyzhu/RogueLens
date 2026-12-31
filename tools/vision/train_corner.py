"""Classify the small profession mark independently of the full manual."""
import argparse
from pathlib import Path
import random
import time

import numpy as np
import torch
from torch.nn import functional as F

import fit_model as fm
from train_noisy import cosine, make_batch


PREFIXES = ['钝爪', '折戟', '铁卫', '残弩', '断杖', '支柱', '医者', '锈刃']


def references(cache, manifest, negatives):
    data, labels, _, classes = fm.refs(cache, manifest, negatives, True)
    names = [['none','']]+[['role', n] for n in PREFIXES]
    group = np.zeros(len(classes), dtype=np.int64)
    for i, (_, title) in enumerate(classes):
        key = title.split('-')[0]
        if key in PREFIXES and '-' in title:
            group[i] = PREFIXES.index(key)+1
    if (group > 0).sum() != 44:
        raise ValueError('expected 44 role-specific books')
    return data, group[labels], names


def corner(image):
    # Match deployment-time nearest-neighbor sampling of the top right area.
    # Never pass the bottom text or the entire central ticket to this head.
    return F.interpolate(image[:, :, :18, 11:], (32, 32), mode='nearest-exact')


def train(args):
    torch.set_num_threads(2)
    device = 'cuda' if torch.cuda.is_available() and not args.cpu else 'cpu'
    torch.manual_seed(args.seed)
    np.random.seed(args.seed)
    random.seed(args.seed)
    fm.SIDE = 32
    refs, labels, names = references(args.cache, args.manifest, args.rejects)
    x = torch.from_numpy(refs).to(device).permute(0, 3, 1, 2)
    y = torch.as_tensor(labels, dtype=torch.long, device=device)
    weights = torch.where(y == 0, .028, 1.)
    net = fm.arch(len(names)).to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=.003, weight_decay=.012)
    rate = torch.optim.lr_scheduler.OneCycleLR(
        opt, .003, total_steps=args.steps, pct_start=.09, div_factor=12, final_div_factor=8)
    f = torch.arange(8, device=device, dtype=torch.float32)
    transform = cosine(device), (.15 + (f[:, None]**2+f**2)/34).clamp(max=2.2)
    print('device', device, 'sources', len(x), 'classes', len(names)-1, flush=True)
    start = time.monotonic()
    for step in range(1, args.steps+1):
        idx = torch.multinomial(weights, args.batch, replacement=True)
        img, label = make_batch(x, y, idx, transform, books=True)
        opt.zero_grad(set_to_none=True)
        pred = net(corner(img))
        loss = F.cross_entropy(pred, label, label_smoothing=.004)
        loss.backward()
        opt.step()
        rate.step()
        if step == 1 or step % 1000 == 0 or step == args.steps:
            with torch.no_grad():
                accuracy = (pred.argmax(1) == label).float().mean()
                elapsed = time.monotonic()-start
                print(step, 'loss %.3f batch %.4f sec %.2f' %
                      (loss.item(), accuracy.item(), elapsed), flush=True)
        if step % 25 == 0 and args.rest > 0:
            if device == 'cuda':
                torch.cuda.synchronize()
            time.sleep(args.rest)
    fm.export(net, names, args.out)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, default=Path('cache'))
    parser.add_argument('--manifest', default='cache/index3.json')
    parser.add_argument('--rejects', default='cache/train-neg.json')
    parser.add_argument('--out', type=Path, default=Path('corner32.rlv'))
    parser.add_argument('--cpu', action='store_true')
    parser.add_argument('--steps', type=int, default=14500)
    parser.add_argument('--batch', type=int, default=240)
    parser.add_argument('--seed', type=int, default=67421)
    parser.add_argument('--rest', type=float, default=.12)
    train(parser.parse_args())
