"""Read locally staged chart products and render completed WorldCover COGs."""
import functools,io,json,math,os,re,threading,zipfile
from pathlib import Path

import numpy as np
from PIL import Image
import rasterio
from rasterio.vrt import WarpedVRT
from rasterio.transform import from_bounds

root=Path(os.environ.get('AEROATLAS_PRODUCTS',os.environ.get('AEROATLAS_ROOT','.')))
archives=root/'products'
sat=root/'data/esa2021'
locks=threading.BoundedSemaphore(2)

@functools.lru_cache(8)
def archive(path):
    return zipfile.ZipFile(path)

def read(name,member):
    path=archives/(name+'.zip')
    try:
        return archive(path).read(member)
    except (KeyError,OSError,zipfile.BadZipFile):
        return None

@functools.lru_cache(64)
def metadata(path):
    return json.loads(read(path.stem,'sheet.json'))

def sheets():
    return [metadata(p) for p in sorted(archives.glob('enroute-261224-[HL][0-9][0-9].zip'))]

def product(path):
    # Only immutable final archives are visible. Never extract request paths.
    if path=='enroute-261224/index.json':
        items=sheets()
        return json.dumps(items).encode() if items else None
    m=re.fullmatch(r'(2613)/(index\.json|[A-Z0-9_-]+\.PDF)|(eham-2026)/(area\.json|1[4-7]/\d{1,6}/\d{1,6}\.jpg)',path)
    if m:return read(m[1] or m[3],m[2] or m[4])
    m=re.fullmatch(r'enroute-261224/([HL]\d\d)/(\d{1,2}/\d{1,5}/\d{1,5}\.webp)',path)
    if m:return read('enroute-261224-'+m[1],m[2])

def cell(y,x):
    return ('N' if y>=0 else 'S')+f'{abs(y):02}'+('E' if x>=0 else 'W')+f'{abs(x):03}'

@functools.lru_cache(128)
def render(z,x,y,paths):
    radius=math.pi*6378137
    size=2*radius/(1<<z)
    left,top=x*size-radius,radius-y*size
    transform=from_bounds(left,top-size,left+size,top,256,256)
    rgb=np.zeros((3,256,256),dtype='uint16')
    with rasterio.Env(GDAL_CACHEMAX=96*1024**2):
        for path in paths:
            with rasterio.open(path) as src,WarpedVRT(src,crs='EPSG:3857',
                    transform=transform,width=256,height=256,nodata=0,
                    resampling=rasterio.enums.Resampling.bilinear) as vrt:
                a=vrt.read([1,2,3])
                np.copyto(rgb,a,where=a.any(axis=0))
    valid=rgb.any(axis=0)
    if not valid.any():return None
    # Display stretch only. Preserve the source reflectance data on disk.
    color=(255*np.clip(rgb.astype('float32')/3000,0,1)**.65).astype('uint8')
    im=Image.fromarray(color.transpose(1,2,0))
    if not valid.all():im.putalpha(Image.fromarray(valid.astype('uint8')*255))
    stream=io.BytesIO()
    im.save(stream,'WEBP',quality=89,method=1)
    return stream.getvalue()

def imagery(z,x,y):
    if not 8<=z<=14 or not 0<=x<2**z or not 0<=y<2**z:return None
    n=2**z
    def lat(i):return math.degrees(math.atan(math.sinh(math.pi*(1-2*i/n))))
    paths=[]
    for j in range(math.floor(lat(y+1)),math.ceil(lat(y))):
        for i in range(math.floor(360*x/n-180),math.ceil(360*(x+1)/n-180)):
            name=cell(j,i)
            path=sat/name[:3]/(name+'.tif')
            if path.is_file():paths.append(path)
    if paths:
        with locks:
            try:return render(z,x,y,tuple(paths))
            except (OSError,rasterio.errors.RasterioError):return None
