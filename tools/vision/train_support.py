"""Six support devices and a catch-all class, using reference art only."""
import argparse
import hashlib
import json
from pathlib import Path
import random
import tempfile
import time

import numpy as np
import torch
from torch.nn import functional as F

import fit_model as fm
from train_noisy import cosine, make_batch


def references(cache, manifest, negatives):
    spec = json.loads(Path(__file__).with_name('support_inputs.json').read_bytes())
    if len(spec) != 6:
        raise ValueError('expected six support device references')
    for i, (name, rel, digest) in enumerate(spec, 1):
        if rel != f'icons/rogue_4_active_tool_{i}.png' or (
                hashlib.sha256((cache / rel).read_bytes()).hexdigest() != digest):
            raise ValueError(f'changed support reference {i}')
    with tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp) / 'items.json'
        f.write_bytes(json.dumps([['relic', n, r] for n, r, _ in spec]).encode())
        tools, positive, _, names = fm.refs(cache, f)
    other, _, _, _ = fm.refs(cache, manifest, negatives, True)
    return np.concatenate((tools, other)), np.r_[positive, np.zeros(len(other))], names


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
    weights = torch.where(y == 0, 1., .17*(len(labels)-6))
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
        img, label = make_batch(x, y, idx, transform)
        opt.zero_grad(set_to_none=True)
        pred = net(img)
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
    parser.add_argument('--out', type=Path, default=Path('support32.rlv'))
    parser.add_argument('--cpu', action='store_true')
    parser.add_argument('--steps', type=int, default=10500)
    parser.add_argument('--batch', type=int, default=240)
    parser.add_argument('--seed', type=int, default=931741)
    parser.add_argument('--rest', type=float, default=.12)
    train(parser.parse_args())
