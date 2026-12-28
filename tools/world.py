"""Read completed global datasets only. Partial downloads are never served."""
import gzip, sqlite3, io, math
from contextlib import closing
from pathlib import Path
import numpy as np
import rasterio
from PIL import Image
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_bounds

def vector(directory,z,x,y):
    path=Path(directory)/'world.mbtiles'
    if not path.is_file():return b''
    with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro&immutable=1',uri=True)) as db:
        row=db.execute('SELECT tile_data FROM tiles WHERE zoom_level=? AND tile_column=? AND tile_row=?',
                       (z,x,(1<<z)-1-y)).fetchone()
    if not row:return b''
    return gzip.decompress(row[0]) if row[0].startswith(b'\x1f\x8b') else row[0]

def slope(left,right):
    """Uniform-grid PCHIP tangent. Zero at extrema or on a plateau."""
    denom=left+right
    return np.divide(2*left*right,denom,out=np.zeros_like(denom),where=(left*right>0))

def cubic(a,b,c,d,t):
    """Monotone Hermite polynomial on the central interval, b to c."""
    delta=c-b
    start=slope(b-a,delta)
    end=slope(delta,d-c)
    return b+t*(start+t*(3*delta-2*start-end+t*(start+end-2*delta)))

def axes(z,x,y):
    # Compute from absolute XYZ pixel centers so adjacent tiles agree.
    scale=2**(z+8)
    k=np.arange(256)+.5
    lon=(256*x+k)*360/scale-180
    lat=np.degrees(np.arctan(np.sinh(np.pi*(1-2*(256*y+k)/scale))))
    return lon,lat

def surface(ds,lon,lat):
    """Sample a north-up geographic raster with a two-sample halo."""
    tr=ds.transform
    u=(lon-tr.c)/tr.a-.5
    v=(lat-tr.f)/tr.e-.5
    i=np.floor(u).astype(int)
    j=np.floor(v).astype(int)
    # Only the source rows and columns needed for this tile. Wrap global
    # longitude and extend the edge of a local grid by replicating samples.
    first,last=i.min()-1,i.max()+3
    top,bottom=j.min()-1,j.max()+3
    rows=np.clip(np.arange(top,bottom),0,ds.height-1)
    cols=np.arange(first,last)
    if abs(ds.width*tr.a-360)<1e-6:cols%=ds.width
    else:cols=np.clip(cols,0,ds.width-1)
    pieces=[]
    for chunk in np.split(cols,np.where(np.diff(cols)<0)[0]+1):
        a=ds.read(1,window=((rows[0],rows[-1]+1),(chunk[0],chunk[-1]+1)),out_dtype='float32')
        pieces.append(a[np.ix_(rows-rows[0],chunk-chunk[0])])
    data=np.concatenate(pieces,axis=1)
    if ds.nodata is not None:data[data==ds.nodata]=0
    along=cubic(*(data[:,i-first+k] for k in (-1,0,1,2)),u-i)
    return cubic(*(along[j-top+k] for k in (-1,0,1,2)),(v-j)[:,None])

def local_surface(heights,folder,z,x,y,tr):
    """Blend available GLO-30 patches into the coarse ETOPO backdrop."""
    if z<8 or folder is None:return False
    lon,lat=axes(z,x,y)
    used=False
    for south in range(math.floor(lat[-1]),math.floor(lat[0])+1):
        for west in range(math.floor(lon[0]),math.floor(lon[-1])+1):
            name=f'Copernicus_DSM_COG_10_{"N" if south>=0 else "S"}{abs(south):02}_00_{"E" if west>=0 else "W"}{abs(west):03}_00_DEM.tif'
            path=folder/name
            if not path.is_file():continue
            with rasterio.open(path) as ds:
                if z>=12:
                    values=surface(ds,lon,lat)
                else:
                    values=np.full_like(heights,np.nan)
                    reproject(rasterio.band(ds,1),values,dst_transform=tr,dst_crs='EPSG:3857',
                              resampling=Resampling.average,dst_nodata=np.nan)
            # Fade only at the geographic perimeter, never at XYZ tile seams.
            dx=np.minimum(lon-west,west+1-lon)
            dy=np.minimum(lat-south,south+1-lat)
            t=np.clip(np.minimum(dx,dy[:,None])/.035,0,1)
            w=t*t*(3-2*t)
            valid=(w>0)&np.isfinite(values)
            heights[valid]+=w[valid]*(values[valid]-heights[valid])
            used|=bool(valid.any())
    return used



def overview(directory,parent,z,x,y,terrain=None):
    n=2**z
    lon=(x+.5)*360/n-180
    lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+.5)/n))))
    if z>=6 and -126<=lon<=-66 and 24<=lat<=50:
        try:return parent('dem',z,x,y),'overview'
        except FileNotFoundError:pass
    path=Path(directory)/'world.tif'
    rgb=np.zeros((256,256,3),dtype='uint8')
    rgb[:,:,0]=128
    source='unavailable'
    if path.is_file() and z>=5:
        r=math.pi*6378137
        tr=from_bounds((2*x/n-1)*r,(1-2*(y+1)/n)*r,(2*(x+1)/n-1)*r,(1-2*y/n)*r,256,256)
        with rasterio.open(path) as ds:
            heights=np.zeros((256,256),dtype='float32')
            if z>=7:
                heights=surface(ds,*axes(z,x,y))
            else:
                reproject(rasterio.band(ds,1),heights,dst_transform=tr,dst_crs='EPSG:3857',resampling=Resampling.bilinear)
        local=local_surface(heights,terrain,z,x,y,tr)
        v=np.rint((np.maximum(0,heights)+32768)*256).astype('uint32')
        rgb=np.stack((v>>16,v>>8,v),axis=2).astype('uint8')
        source='Copernicus GLO-30 / ETOPO' if local else 'ETOPO 60 arcsec'
    buf=io.BytesIO()
    Image.fromarray(rgb).save(buf,'PNG',compress_level=1)
    return buf.getvalue(),source