"""Read an unpacked AeroAtlas library without loading the ZIP index."""
from pathlib import Path
import os
root=Path(os.environ['AEROATLAS_ROOT']).expanduser().resolve(strict=True)
viewer=root/'viewer'
if not (viewer/'data/tiles.json').is_file():
    raise RuntimeError('Expected viewer/data/tiles.json below AEROATLAS_ROOT')
grids={f.name:str(f) for f in (root/'3dep').glob('USGS_1_n??[we]???.tif')}
def read(name):
    base=viewer if name.startswith(('data/osm/','data/cultural/')) else root
    f=(base/name).resolve()
    return f.read_bytes() if f.is_relative_to(base/'data') and f.is_file() else None
