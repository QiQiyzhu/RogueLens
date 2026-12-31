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
    p.add_argument('--noisy',default='noise32.rlv')
    p.add_argument('--signatures',type=Path,default=Path('left.bin'))
    p.add_argument('--portrait',default='portrait32.rlv')
    p.add_argument('--deploy',default='deploy32.rlv')
    p.add_argument('--books',default='book48.rlv')
    p.add_argument('--out',type=Path,default=Path(__file__).resolve().parents[2]/'docs'/'models.js')
    args=p.parse_args()
    content='window.RLWeights="'+encode(args.main,32)+'";\nwindow.RLRelics="'+encode(args.expert,48)+'";\n'
    expert=Path(args.expert).read_bytes()
    labels=json.loads(expert[8:8+int.from_bytes(expert[4:8],'little')])['names']
    partial=args.signatures.read_bytes()
    if len(partial)!=(len(labels)-1)*64:
        raise ValueError('signature length differs from classifier label count')
    content+='window.RLNoisy="'+encode(args.noisy,32)+'";\n'
    content+='window.RLPartial="'+base64.b64encode(partial).decode('ascii')+'";\n'
    content+='window.RLPortrait="'+encode(args.portrait,32)+'";\n'
    content+='window.RLBooks="'+encode(args.books,48)+'";\n'
    content+='window.RLDeploy="'+encode(args.deploy,32)+'";\n'
    args.out.write_bytes(content.encode('ascii'))
