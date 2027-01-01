"""Run an independent Torch reference calculation on shipped weights.

The synthetic inputs are seeded, unstructured tensors. This checks strides,
padding, channel layout, signed int8 / scale handling, and the flatten order.
Does not use training data, downloaded game assets, or screen captures.
"""
from pathlib import Path
import argparse
import base64
import json
import re
import subprocess

import numpy as np
import torch
from torch.nn import functional as F


ROOT = Path(__file__).resolve().parents[2]
NODE = """
const fs=require('node:fs');
const V=require(process.argv[1]);
const {encoded, pixels, count, cosine}=JSON.parse(fs.readFileSync(0,'utf8'));
const model=V.load(Buffer.from(encoded,'base64'));
const bytes=Buffer.from(pixels,'base64');
const each=model.side**2*3,rows=[];
for(let i=0;i<count;i++){
  const input=new Float32Array(bytes.buffer,bytes.byteOffset+i*each*4,each);
  const out=model.infer(input,cosine);
  rows.push(Buffer.from(out.buffer,out.byteOffset,out.byteLength));
}
process.stdout.write(Buffer.concat(rows));
"""


def torch_forward(raw, meta, offset, pixels, cosine):
    x = torch.from_numpy(pixels).permute(0, 3, 1, 2)
    for i, layer in enumerate(meta["layers"]):
        dims = layer["dims"]
        count = dims[0]
        layer_len = int(np.prod(dims))
        scales = np.frombuffer(raw, "<f4", count, offset=offset)
        bias = np.frombuffer(raw, "<f4", count, offset=offset+count*4)
        weights = np.frombuffer(raw, "i1", layer_len, offset=offset+count*8)
        matrix = weights.reshape(count, -1)*scales[:, None]
        w = torch.from_numpy(matrix.reshape(dims))
        b = torch.from_numpy(bias.copy())
        offset += layer_len + 8*count
        if i < 4:
            x = F.relu(F.conv2d(x, w.permute(0, 3, 1, 2), b, stride=2, padding=1))
        elif i == 4:
            x = F.relu(F.linear(x.permute(0, 2, 3, 1).flatten(1), w, b))
        else:
            if cosine:
                x = F.normalize(x, dim=1)
            x = F.linear(x, w, b)
    if offset != len(raw):
        raise ValueError("unexpected trailing data")
    return x.numpy()


def check(encoded, runtime, cosine=False):
    raw = base64.b64decode(encoded, validate=True)
    if raw[:4] != b"RLV1":
        raise ValueError("invalid header")
    offset = 8+int.from_bytes(raw[4:8], "little")
    meta = json.loads(raw[8:offset])
    side = meta["side"]
    batch = np.random.default_rng(7431).uniform(-1, 1, (12, side, side, 3)).astype("<f4")
    batch[0] = 0
    batch[1] = 1
    batch[2] = -1
    batch[3] = 0
    batch[3, 0, 0, 1] = 1
    batch[3, -1, -1, 2] = -1
    with torch.no_grad():
        expected = torch_forward(raw, meta, offset, batch, cosine)
    request = dict(encoded=encoded, pixels=base64.b64encode(batch.tobytes()).decode(), count=len(batch), cosine=cosine)
    out = subprocess.check_output(["node", "-e", NODE, str(runtime)],
                                  input=json.dumps(request).encode("ascii"))
    actual = np.frombuffer(out, "<f4").reshape(expected.shape)
    np.testing.assert_allclose(actual, expected, rtol=2e-5, atol=4e-5)
    np.testing.assert_array_equal(actual.argmax(1), expected.argmax(1))
    print(f"{side}x{side}: {actual.size} logits, max absolute error "
          f"{abs(actual-expected).max():.7g}, all {len(actual)} winners match")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--bundle", type=Path, default=ROOT / "docs" / "models.js")
    p.add_argument("--runtime", type=Path, default=ROOT / "docs" / "vision.js")
    opts = p.parse_args()
    torch.set_num_threads(2)
    weights = re.findall(r'window\.RL(Weights|Relics|Noisy|Portrait|Books|Deploy|Redeploy|Anchor|Support|Corner|Detail|Clipped|Tray)="([a-zA-Z0-9+/=]+)";',
                         opts.bundle.read_text("ascii"))
    if len(weights) != 13 or len(dict(weights)) != 13:
        raise ValueError("missing embedded weights")
    for key, item in weights:
        check(item, opts.runtime, key in ('Anchor', 'Detail', 'Clipped', 'Tray'))
