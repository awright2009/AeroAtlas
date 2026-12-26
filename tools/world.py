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

def overview(directory,parent,z,x,y):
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
            reproject(rasterio.band(ds,1),heights,dst_transform=tr,dst_crs='EPSG:3857',resampling=Resampling.bilinear)
        v=np.rint((np.maximum(0,heights)+32768)*256).astype('uint32')
        rgb=np.stack((v>>16,v>>8,v),axis=2).astype('uint8')
        source='ETOPO 60 arcsec'
    buf=io.BytesIO()
    Image.fromarray(rgb).save(buf,'PNG',compress_level=1)
    return buf.getvalue(),source