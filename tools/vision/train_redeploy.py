"""Recognize a redeploying operator using only the unoccluded portrait.

Uses the same local training references as train_deploy. No screenshots,
recorded game states, font shapes, digits or job labels enter the model.
"""
import argparse

import torch
from torch.nn import functional as F

from train_deploy import hand_batch
import train_noisy as trainer


def shape(device):
    y = torch.arange(32, device=device).view(32, 1)
    x = y.T
    outer = (x - 15.5)**2 + (y - 17.1)**2 >= 10.45**2
    return (outer & (x >= 2) & (x <= 29) & (y >= 9) & (y <= 28)
            & ~((x < 8) & (y > 23)))


def normalize(images, keep):
    field = keep.float()
    count = field.sum((2, 3), keepdim=True).clamp(min=1)
    mean = (field * images).sum((2, 3), keepdim=True) / count
    delta = field * (images - mean)
    var = delta.square().sum((1, 2, 3), keepdim=True) / (count * 3)
    return (delta * .35 / var.clamp(min=1.e-5).sqrt()).clamp(-1, 1)


def sample(x, y, indices, transform, portraits=True, books=False):
    rgb, label = hand_batch(x, y, indices, transform, portraits, books)
    n, device = len(indices), x.device

    def draw(*dims):
        return torch.rand(n, *dims, device=device)

    def scalar():
        return draw(1, 1, 1)

    # Low contrast, nonuniform colour noise and JPEG blocks become
    # prominent after subtracting the red tint and rescaling contrast.
    luminance = (rgb * rgb.new_tensor([.26, .62, .12]).view(1, 3, 1, 1)).sum(1, keepdim=True)
    rgb = rgb + (luminance - rgb) * scalar()**2
    smooth = F.avg_pool2d(rgb, 3, 1, 1)
    rgb = rgb + (smooth - rgb) * scalar() * .62
    block = F.interpolate(draw(3, 8, 8)-.5, (32, 32), mode='bilinear', align_corners=False)
    noise = .015 + .39 * scalar()**2
    rgb = rgb + noise * ((draw(1, 32, 32)-.5) + .7 * block + .5 * (draw(3, 32, 32)-.5))
    # Sometimes one side of the card is obscured or a status annotation
    # obscures the strip directly beneath the fee.
    keep = shape(device)[None, None] & (draw(1, 32, 32) > .09 * scalar())
    cols = torch.arange(32, device=device).view(1, 1, 1, 32)
    rows = cols.transpose(2, 3)
    keep = keep & (cols <= 29-3*scalar()*(scalar() < .13))
    keep = keep & (rows >= 9-1.e-5+3*scalar()*(scalar() < .22))
    return normalize(rgb, keep), label


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--cache', default='cache')
    p.add_argument('--manifest', default='cache/index3.json')
    p.add_argument('--rejects', default='cache/train-neg.json')
    p.add_argument('--out', default='redeploy32')
    p.add_argument('--cpu', action='store_true')
    p.add_argument('--steps', type=int, default=14500)
    p.add_argument('--batch', type=int, default=320)
    p.add_argument('--seed', type=int, default=350101)
    p.add_argument('--interval', type=int, default=500)
    p.add_argument('--rest', type=float, default=.11)
    p.set_defaults(books=False, portraits=True)
    trainer.train(p.parse_args(), batch_builder=sample)
