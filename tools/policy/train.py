"""Fit a small, portable placement scorer on local, synthetic pressure checks."""
import argparse
import json
from pathlib import Path
import random

import numpy as np
import torch
from torch import nn
from torch.nn import functional as fn


def load(folder, split):
    groups = []
    for path in sorted(folder.glob(f"{split}-*.ndjson")):
        with path.open(encoding="utf-8") as handle:
            groups.extend(json.loads(line) for line in handle)
    if not groups:
        raise ValueError(f"No {split} data")
    groups.sort(key=lambda g: g["i"])
    if len({g["i"] for g in groups}) != len(groups):
        raise ValueError("Duplicate identifiers. Use a separate output folder.")
    width = len(groups[0]["samples"][0]["x"])
    longest = max(len(g["samples"]) for g in groups)
    x = np.zeros((len(groups), longest, width), dtype=np.float32)
    y = np.full((len(groups), longest), -100, dtype=np.float32)
    for j, g in enumerate(groups):
        for k, row in enumerate(g["samples"]):
            x[j, k] = row["x"]
            y[j, k] = row["y"]
    if not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError("Non-finite targets or features")
    return x, y, {g["stage"] for g in groups}


def metrics(pred, y):
    valid = y > -5
    choice = pred.masked_fill(~valid, -100).argmax(dim=-1)
    realized = y.gather(1, choice.unsqueeze(1)).flatten()
    optimal = y.amax(-1)
    gap = optimal - realized
    return dict(gap=float(gap.mean()), within_01=float((gap <= .01).float().mean()),
                over_05=float((gap > .05).float().mean()), mean=float(realized.mean()))


def freeze(net, center, std):
    blocks = []
    for layer in net:
        if isinstance(layer, nn.Linear):
            blocks.append(dict(weights=layer.weight.detach().cpu().tolist(),
                               bias=layer.bias.detach().cpu().tolist()))
    return dict(center=center.tolist(), std=std.tolist(), layers=blocks)


def train(args):
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    torch.set_num_threads(4)
    device = torch.device(args.device)
    tx, ty, trained = load(args.source, "train")
    vx, vy, tuned = load(args.source, "tune")
    if trained & tuned:
        raise ValueError("Stage overlap")
    raw = tx[ty > -5].astype(np.float64)
    center = raw.mean(axis=0).astype(np.float32)
    std = np.maximum(.04, raw.std(axis=0)).astype(np.float32)
    print(f"Train {len(ty)} groups / {len(raw)} choices / {len(trained)} stages. "
          f"Development {len(vy)} / {(vy > -5).sum()} / {len(tuned)}.")
    del raw

    def inputs(x, y):
        norm = np.clip((x-center)/std, -5, 5)
        return torch.tensor(norm, device=device), torch.tensor(y, device=device)
    x, y = inputs(tx, ty)
    a, b = inputs(vx, vy)
    print("Hand ranking", metrics(torch.tensor(vx[..., 0], device=device), b))
    # Real training features exclude all identities and exact cell positions.
    net = nn.Sequential(nn.Linear(x.shape[-1], 32), nn.ReLU(),
                        nn.Linear(32, 16), nn.ReLU(), nn.Linear(16, 1)).to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=.004, weight_decay=.004)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, eta_min=.00018)
    best = float("inf")
    state = None
    for epoch in range(args.epochs):
        net.train()
        for index in torch.randperm(len(tx), device=device).split(192):
            feats, labels = x[index], y[index]
            mask = labels > -5
            pred = net(feats).squeeze(-1)
            # Group by identical prefix. Penalize wrong relative ordering and
            # limit scale drift with a pointwise smooth absolute error.
            logits = pred.masked_fill(~mask, -100.0) / .06
            target = torch.softmax(labels / .06, dim=-1)
            ranking = -(fn.log_softmax(logits, dim=-1)*target).sum(-1).mean()
            regression = fn.smooth_l1_loss(pred, labels, reduction="none", beta=.065)
            loss = ranking + 3.0*(regression*mask).sum()/mask.sum()
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 3.0)
            opt.step()
        schedule.step()
        net.eval()
        with torch.no_grad():
            dev = metrics(net(a).squeeze(-1), b)
            if epoch % 10 == 0 or epoch == args.epochs-1:
                print(epoch+1, {k: round(v, 6) for k, v in dev.items()}, flush=True)
            criterion = dev["gap"]
            if criterion < best:
                best = criterion
                state = freeze(net, center, std)
                state["epoch"] = epoch+1
                state["seed"] = args.seed
                state["samples"] = int((ty > -5).sum())
                state["groups"] = len(ty)
    print(f"Selected epoch {state['epoch']}. Development regret {best:.6f}")
    def compress(value):
        if isinstance(value, float):
            return round(value, 6)
        if isinstance(value, list):
            return [compress(v) for v in value]
        if isinstance(value, dict):
            return {k: compress(v) for k, v in value.items()}
        return value
    packed = json.dumps(compress(state), separators=(",", ":"), allow_nan=False)
    if args.output.suffix == ".js":
        packed = ("(function(d){if(typeof module==='object'&&module.exports)module.exports=d;"
                  "else globalThis.RLPolicyWeights=d;})(" + packed + ");\n")
    args.output.write_bytes(packed.encode("utf-8"))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--seed", type=int, default=3407)
    p.add_argument("--epochs", type=int, default=70)
    p.add_argument("--device", default="cpu", choices=["cpu", "cuda"])
    train(p.parse_args())
