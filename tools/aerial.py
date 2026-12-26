"""Only read installed imagery, including saved airfield close-ups."""
from pathlib import Path
import os
root=Path(os.environ.get('AEROATLAS_ROOT',Path(__file__).resolve().parents[2])).resolve()

def fetch(z,x,y,detail=False):
    if not (12<=z<=16 and 0<=x<2**z and 0<=y<2**z):return
    if detail and z!=16:return
    kind='naip' if detail else 'imagery'
    tile=root/'data'/kind/str(z)/str(x)/f'{y}.jpg'
    if tile.is_file():return tile.read_bytes()
    if not detail and z==16:
        for suffix in ('jpg','png'):
            old=root/'viewer'/'data'/'cultural'/'16'/str(x)/f'{y}.{suffix}'
            if old.is_file():return old.read_bytes()
