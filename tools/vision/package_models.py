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
    p.add_argument('--redeploy',default='redeploy32.rlv')
    p.add_argument('--books',default='book48.rlv')
    p.add_argument('--anchor',default='anchor48.rlv')
    p.add_argument('--support',default='support32.rlv')
    p.add_argument('--tray',default='tray32.rlv')
    p.add_argument('--clipped',default='clipped32.rlv')
    p.add_argument('--detail',default='detail32.rlv')
    p.add_argument('--corner',default='corner32.rlv')
    p.add_argument('--contour',type=Path,default=Path('contour.bin'))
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
    content+='window.RLRedeploy="'+encode(args.redeploy,32)+'";\n'
    raw=Path(args.anchor).read_bytes()
    if json.loads(raw[8:8+int.from_bytes(raw[4:8],'little')])['names']!=labels:
        raise ValueError('cosine verifier and relic labels differ')
    content+='window.RLAnchor="'+encode(args.anchor,48)+'";\n'
    raw=Path(args.detail).read_bytes()
    if json.loads(raw[8:8+int.from_bytes(raw[4:8],'little')])['names']!=labels:
        raise ValueError('detail verifier and relic labels differ')
    content+='window.RLDetail="'+encode(args.detail,32)+'";\n'
    raw=Path(args.clipped).read_bytes()
    if json.loads(raw[8:8+int.from_bytes(raw[4:8],'little')])['names']!=labels:
        raise ValueError('clipped verifier and relic labels differ')
    content+='window.RLClipped="'+encode(args.clipped,32)+'";\n'
    raw=Path(args.tray).read_bytes()
    if json.loads(raw[8:8+int.from_bytes(raw[4:8],'little')])['names']!=labels:
        raise ValueError('tray verifier and relic labels differ')
    content+='window.RLTray="'+encode(args.tray,32)+'";\n'
    tool=Path(args.support).read_bytes()
    extra=json.loads(Path(__file__).with_name('support_inputs.json').read_bytes())
    if json.loads(tool[8:8+int.from_bytes(tool[4:8],'little')])['names'][1:]!=[['relic',n] for n, _, _ in extra]:
        raise ValueError('support labels changed')
    contour=args.contour.read_bytes()
    if len(contour)!=(len(labels)-1+len(extra))*124:
        raise ValueError('invalid contour file')
    content+='window.RLSupport="'+encode(args.support,32)+'";\n'
    content+='window.RLContour="'+base64.b64encode(contour).decode('ascii')+'";\n'
    content+='window.RLCorner="'+encode(args.corner,32)+'";\n'
    args.out.write_bytes(content.encode('ascii'))
