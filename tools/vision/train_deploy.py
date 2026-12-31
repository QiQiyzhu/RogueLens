"""Train a specialist for the deployment hand using reference tensors only.

Run from a prepared local tools/vision cache. No screenshots are read.
The top-centre block is excluded both here and by docs/hud.js so that
changing a price or a job icon cannot change this classifier's input there.
"""
import argparse
import random

import torch
from torch.nn import functional as F

import train_noisy as trainer


def hand_batch(x, y, indices, transform, portraits=True, books=False):
    if not portraits or books:
        raise ValueError("requires operator labels")
    size = 32
    n, device = len(indices), x.device

    def random_values(*dims):
        return torch.rand(n, *dims, device=device)

    def scalar():
        return random_values(1, 1, 1)

    z = (torch.arange(size, device=device)+.5) / size
    col, row = z[None, None, None, :], z[None, None, :, None]
    # A card at rest occupies almost exactly the portrait cell. Include small
    # offsets for an in-motion card, non-integer scaling and compressed hands.
    broad = scalar() < .24
    jitter = torch.where(broad, .19, .078)
    zoom = 1.0 + (scalar()-.5)*torch.where(broad, .31, .14)
    dx = col-.515 - (scalar()-.5)*jitter
    dy = row-.5 - (scalar()-.5)*jitter
    stretch = .965+.07*scalar()
    grid = torch.cat((dx.expand(-1, -1, size, -1)*stretch,
                      dy.expand(-1, -1, -1, size)/stretch), 1)*(2/zoom)
    source = x[indices]
    if random.random() < .6:
        source = F.avg_pool2d(source, 3, 1, 1)
    patch = F.grid_sample(source, grid.permute(0, 2, 3, 1), align_corners=False)
    texture = F.interpolate(random_values(3, 5, 5)-.5, (size, size),
                            mode='bilinear', align_corners=False)
    bg = .03 + .73*scalar()**1.6 + .32*texture + .11*(random_values(3, 1, 1)-.5)
    rgb = patch[:, :3]+(1-patch[:, 3:])*bg
    # Independently randomized side occlusion and card-edge decorations.
    side = (col < .03*scalar()) | (col > .98-.22*scalar()*(scalar() < .28))
    edge = (row < .02*scalar()) | (row > .94+.06*scalar())
    streak = (col < .08+.15*scalar()) & (row > .72+.22*scalar())
    rgb = torch.where(side | edge, .12+.74*scalar()+texture*.4, rgb)
    rgb = torch.where(streak & (random_values(1, size, size)<.46), .75+.25*scalar(), rgb)
    q = scalar()
    decoy = torch.where(q < .045, bg, rgb.roll((13, 16), (2, 3)))
    rgb = torch.where(q < .075, decoy, rgb)
    target = torch.where(q.flatten() < .075, 0, y[indices])
    rgb = rgb*(.62+.53*scalar()) + .07*(random_values(3, 1, 1)-.5)
    rgb = rgb + .07*(random_values(3, size, size)-.5)
    if random.random() < .44:
        smooth = F.avg_pool2d(rgb, 3, 1, 1)
        rgb += (smooth-rgb)*scalar()*.67
    if random.random() < .54:
        matrix, freq = transform
        noise = (.008+.16*scalar()**1.5).unsqueeze(-1).unsqueeze(-1)
        rgb = trainer.quantize(rgb-.5, matrix, freq*noise)+.5
    rgb = rgb.clamp(0, 1)*2-1
    rgb[:, :, :9, 7:25] = -.42
    return rgb, target


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--cache', default='cache')
    p.add_argument('--manifest', default='cache/index3.json')
    p.add_argument('--rejects', default='cache/train-neg.json')
    p.add_argument('--out', default='deploy32')
    p.add_argument('--cpu', action='store_true')
    p.add_argument('--steps', type=int, default=14500)
    p.add_argument('--batch', type=int, default=320)
    p.add_argument('--seed', type=int, default=182661)
    p.add_argument('--interval', type=int, default=500)
    p.add_argument('--rest', type=float, default=.16)
    p.set_defaults(books=False, portraits=True)
    trainer.train(p.parse_args(), batch_builder=hand_batch)
