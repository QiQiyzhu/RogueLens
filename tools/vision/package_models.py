"""Create a static offline weight bundle. No crop images or screenshots."""
from pathlib import Path
import argparse
import base64
import json


def encode(file,side):
    buf=Path(file).read_bytes()
    assert buf[:4]==b'RLV1'
    size=int.from_bytes(buf[4:8], 'little')
    hdr=json.loads(buf[8:8+size])
    assert hdr['side']==side
    return base64.b64encode(buf).decode('ascii')


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('main')
    p.add_argument('expert')
    p.add_argument('--out',type=Path,default=Path(__file__).resolve().parents[2]/'docs'/'models.js')
    args=p.parse_args()
    content='window.RLWeights="'+encode(args.main,32)+'";\nwindow.RLRelics="'+encode(args.expert,48)+'";\n'
    args.out.write_bytes(content.encode('ascii'))
