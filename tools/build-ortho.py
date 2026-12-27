"""Tile a rectangular mosaic of same-date, overlapping RGB NAIP GeoTIFFs.
Usage: python build-ortho.py UPDATE_ROOT REGION YYYY-MM-DD WEST SOUTH EAST NORTH FILE...
Requires rasterio, numpy and Pillow. Bounds are trimmed to complete z14 tiles.
"""
import sys, math, json, re, shutil, datetime
from pathlib import Path
from contextlib import ExitStack
import numpy as np
from PIL import Image
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds

root, region, date = sys.argv[1:4]
assert re.fullmatch('[a-z0-9-]+', region)
datetime.date.fromisoformat(date)
w,s,e,n=map(float,sys.argv[4:8])
N=2**14
def row(lat):
    return N*(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2
def lat(y):
    return math.degrees(math.atan(math.sinh(math.pi*(1-2*y/N))))
x0,x1=math.ceil((w+180)*N/360),math.floor((e+180)*N/360)
y0,y1=math.ceil(row(n)),math.floor(row(s))
assert x1>x0 and y1>y0
base=Path(root)/'viewer/data/ortho'
name=region+'-'+date
out=base/name
def tile(z,x,y):
    return out/str(z)/str(x)/f'{y}.jpg'
with ExitStack() as stack:
    sources=[stack.enter_context(rasterio.open(p)) for p in sys.argv[8:]]
    res=round(sources[0].res[0],3)
    for x in range(x0,x1):
        for y in range(y0,y1):
            if shutil.disk_usage(root).free<1_500_000_000:
                raise RuntimeError('Storage reserve reached')
            d=40075016.68557849/N
            left,top=(x-N/2)*d,(N/2-y)*d
            transform=from_bounds(left,top-d,left+d,top,4096,4096)
            rgb=np.zeros((3,4096,4096),np.uint8)
            for src in sources:
                reproject(rasterio.band(src,[1,2,3]),rgb,dst_transform=transform,
                          dst_crs='EPSG:3857',src_nodata=0,init_dest_nodata=False,
                          resampling=Resampling.bilinear,num_threads=2)
            if np.all(rgb==0,axis=0).mean()>.001:
                raise ValueError(f'Incomplete imagery at {x},{y}')
            im=Image.fromarray(rgb.transpose(1,2,0))
            for z in range(17,13,-1):
                scale=2**(z-14)
                for i in range(scale):
                    for j in range(scale):
                        path=tile(z,x*scale+i,y*scale+j)
                        path.parent.mkdir(parents=True,exist_ok=True)
                        im.crop((i*512,j*512,i*512+512,j*512+512)).save(path,quality=92)
                if z>14:im=im.resize((scale*256,)*2,Image.Resampling.LANCZOS)
            print(x,y,flush=True)
index=base/'index.json'
regions=json.loads(index.read_text()) if index.exists() else {}
regions[region]=dict(id=name,date=date,resolution=res,bounds=[
    x0*360/N-180,lat(y1),x1*360/N-180,lat(y0)],files=[Path(p).name for p in sys.argv[8:]])
index.with_suffix('.tmp').write_text(json.dumps(regions,indent=2))
index.with_suffix('.tmp').replace(index)
print(regions[region])