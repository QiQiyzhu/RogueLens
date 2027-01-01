"""Learn complete or partially visible collectible icons on a dim shelf.

Only training references, the same reject set and procedural occlusion.
No validation files. The runtime can offer names, never select this slot.
"""
import random

import torch
from torch.nn import functional as F

from train_detail import compress, options, train


def clipped(refs, classes, indices, matrix, freq, *, full=False):
    count = len(indices)
    dev = indices.device
    labels = classes[indices]

    def rand(*shape):
        return torch.rand(count, *shape, device=dev)

    def u():
        return rand(1, 1, 1)

    side = random.choice([26, 30, 32, 36, 40, 44, 47, 52, 56, 62, 67])
    ticks = (torch.arange(side, device=dev)+.5)/side-.5
    x = ticks[None, None, None, :]
    y = ticks[None, None, :, None]
    # The counter occupies a fixed-width slot. Render the page at a random
    # phase wrt. pixel centers and perturb slot pitch and vertical offset.
    zoom = .916+.17*u()
    stretch = .961+.078*u()
    dx = (u()-.5)*.131-.012
    dy = (u()-.5)*.16+.036
    tx, ty = x-dx, y-dy
    tilt = (u()-.5)*.042
    pts = torch.cat([(tx+tilt*ty)/stretch, (ty-tilt*tx)*stretch], 1)*2/zoom
    bank = random.choices(refs, weights=(.40, .25, .35))[0]
    icon = F.grid_sample(bank[indices], pts.permute(0, 2, 3, 1), align_corners=False)
    rim = ((x*x+y*y).sqrt()-(.389+.041*u())).abs()<.011+.026*u()
    base = .043+.081*u()
    back = base + rim.float()*(.052+.244*u()) + (x-y)*(u()-.5)*.049
    rgb = icon[:, :3]+(1-icon[:, 3:])*back
    z = u()
    rgb = torch.where(z < .057, back, torch.where(z < .084, rgb.roll(side//2, 3), rgb))
    labels = torch.where(z.flatten() < .084, 0, labels)
    # The shelf dims twice. Mask the right edge before JPEG compression,
    # then undo only the observable fraction as the runtime does.
    fade = ((.135+.148*(u()-.5)-x)/(.414+.139*u())).clamp(0, 1)
    if full:
        fade = torch.ones_like(fade)
        # Full slots also appear under dark menus and translucent panels.
        gain = torch.where(u()<.42, .115+.34*u(), .45+.68*u())
    else:
        gain = torch.where(u()<.24, .15+.48*u(), .51+.56*u())
    bg = base*gain
    rgb = bg + (rgb-base)*gain*fade
    rgb = rgb+(rand(3, side, side)-.5)*u()*.024
    if random.random()<.84:
        q = 28+u()**1.2*70
        rgb = compress(rgb.clamp(0, 1), matrix, freq, q)
    frac = ((.142+(u()-.5)*.035-x)/.484).clamp(.26, 1)
    if full:
        frac = torch.ones_like(frac)
    rgb = .082+(rgb-bg+(u()-.5)*.018)*(.83+.34*u())/(gain*frac)
    # Zoom over the current cell only, without including the next cell.
    tx = (torch.arange(32, device=dev)+.5)/32-.5
    size = torch.where(u()<.52, 1., .82+.344*u())
    offsets = (rand(2, 1, 1)-.5)*.024
    ix = ((tx[None, None, None, :]*size+offsets[:, :1]+.5)*side).long().clamp(0, side-1)
    iy = ((tx[None, None, :, None]*size+offsets[:, 1:]+.5)*side).long().clamp(0, side-1)
    k = (iy*side+ix).view(count, 1, -1).expand(count, 3, -1)
    sample = rgb.flatten(2).gather(2, k).view(count, 3, 32, 32)
    return sample.clamp(0, 1)*2-1, labels


if __name__=='__main__':
    parser = options()
    parser.set_defaults(out='clipped32', batch=192, steps=16200, seed=7741921)
    parser.add_argument('--full', action='store_true')
    opts = parser.parse_args()
    if opts.full:
        if opts.out=='clipped32':
            parser.error('--full needs its own output stem, e.g. --out tray32')
        from functools import partial
        train(opts, sampler=partial(clipped, full=True), min_size=180)
    else:
        train(opts, sampler=clipped, min_size=180)
