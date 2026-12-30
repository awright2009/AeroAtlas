"""AeroAtlas local XYZ and on-demand 3DEP tile server."""
import sys,os,io,re,json,threading,math,functools,webbrowser
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from urllib.parse import urlsplit
site=Path(__file__).resolve().parents[1]
root=site.parent
unpacked=bool(os.environ.get('AEROATLAS_ROOT'))
if unpacked:
    import loose as packs
else:
    import packs
import aerial,dates,chart_products as products
import numpy as np,rasterio
from PIL import Image
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_bounds
sys.path.insert(0,str(site/'tools'))
import references
os.chdir(site)
data=Path('data')
elev=root/'3dep'
import world
world_dir=Path(os.environ.get('AEROATLAS_ROOT',root))/'data'
slots=threading.BoundedSemaphore(4)
def lat(y):return math.degrees(math.atan(math.sinh(math.pi*(1-2*y))))
def png(im):
    b=io.BytesIO()
    im.save(b,'PNG',compress_level=1)
    return b.getvalue()
def parent(kind,z,x,y):
    for l in range(min(z,11 if kind=='imagery' else 9),-1,-1):
        scale=1<<(z-l)
        name=data/kind/str(l)/str(x//scale)/str(y//scale)
        for ext in (['.png'] if kind=='dem' else ['.jpg','.png']):
            f=name.with_suffix(ext)
            payload=packs.read(f.as_posix())
            if payload is None:continue
            if scale==1:return payload
            with Image.open(io.BytesIO(payload)) as im:
                a,b=(x%scale)*256/scale,(y%scale)*256/scale
                return png(im.resize((256,256),Image.Resampling.NEAREST if kind=='dem' else Image.Resampling.BILINEAR,box=(a,b,a+256/scale,b+256/scale)))
    raise FileNotFoundError()
@functools.lru_cache(maxsize=180)
def high(z,x,y):
    n=2**z
    w,e=x/n*360-180,(x+1)/n*360-180
    s,t=lat((y+1)/n),lat(y/n)
    R=math.pi*6378137
    tr=from_bounds((2*x/n-1)*R,(1-2*(y+1)/n)*R,(2*(x+1)/n-1)*R,(1-2*y/n)*R,256,256)
    h=np.full((256,256),np.nan,dtype='float32')
    for a in range(math.floor(s)+1,math.ceil(t)+1):
        for b in range(math.floor(w),math.ceil(e)):
            f=packs.grids.get(f'USGS_1_n{a:02}{"w" if b<0 else "e"}{abs(b):03}.tif')
            if not f:continue
            with rasterio.open(f) as ds:
                reproject(rasterio.band(ds,1),h,dst_transform=tr,dst_crs='EPSG:3857',resampling=Resampling.bilinear,init_dest_nodata=False,dst_nodata=np.nan)
    if np.isnan(h).all():raise FileNotFoundError()
    v=np.rint((np.nan_to_num(h)+32768)*256).astype('uint32')
    rgb=np.stack((v>>16,v>>8,v),axis=2).astype('uint8')
    bad=np.isnan(h)
    if bad.any():
        with Image.open(io.BytesIO(world.overview(world_dir,parent,z,x,y,terrain_dir)[0])) as im:rgb[bad]=np.asarray(im.convert('RGB'))[bad]
    return png(Image.fromarray(rgb)),('mixed' if bad.any() else '3DEP')
blank=png(Image.new('RGBA',(256,256)))
overlay=os.environ.get('AEROATLAS_DOF_ROOT')
terrain_dir=Path(overlay)/'terrain' if overlay else world_dir.parent/'terrain'
dof_dir=(Path(overlay)/'viewer/data/dof').resolve() if overlay else None
ortho_dir=((Path(overlay)/'viewer' if overlay else packs.viewer if unpacked else site)/'data/ortho').resolve()
chart_dir=(packs.viewer if unpacked else site)/'data/charts'
def chart_info():
    return dict(plates=(chart_dir/'2613/index.json').is_file() or (products.archives/'2613.zip').is_file(),
                enroute=(chart_dir/'enroute-261224/index.json').is_file() or bool(next(products.archives.glob('enroute-261224-*.zip'),None)),
                eham=(chart_dir/'eham-2026/area.json').is_file() or (products.archives/'eham-2026.zip').is_file(),
                sentinel=products.sat.is_dir(),
                sectional=(world_dir/'sectional-261224/complete.json').is_file() or (products.archives/'sectional-261224.zip').is_file())
class Files(SimpleHTTPRequestHandler):
    extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.js':'text/javascript','.pbf':'application/x-protobuf'}
    def translate_path(self,path):
        target=Path(super().translate_path(path))
        if unpacked and target.is_relative_to(site/'data'):
            return str(packs.viewer/target.relative_to(site))
        return str(target)
    def send_head(self):
        path=Path(self.translate_path(self.path)).resolve()
        if path==site:path=site/'index.html'
        base=packs.viewer/'data' if unpacked and path.is_relative_to(packs.viewer/'data') else site
        if (not path.is_relative_to(base) or not path.is_file() or
            any(p.startswith('.') for p in path.relative_to(base).parts) or
            path.suffix.lower() not in {'.html','.svg','.css','.js','.json','.pbf','.woff2','.webp','.jpg','.png','.geojson','.gz','.csv','.pdf'}):
            return self.send_error(404)
        return super().send_head()
    def log_message(self,*args):pass
    def handle(self):
        try:super().handle()
        except ConnectionError:pass
    def sendbytes(self,b,typ,source):
        self.send_response(200)
        self.send_header('Content-Type',typ)
        self.send_header('Content-Length',str(len(b)))
        self.send_header('X-Atlas-Source',source)
        if source=='NAIP mosaic':
            self.send_header('Cache-Control','public, max-age=86400')
        elif source in ('imagery','naip','overview'):
            self.send_header('Cache-Control','private, max-age=300')
        self.end_headers()
        self.wfile.write(b)
    def do_OPTIONS(self):
        if urlsplit(self.path).path!='/weather/winds':
            return self.send_error(404)
        # The deployment proxy supplies the allowed front-end origin.
        self.send_response(204)
        self.send_header('Access-Control-Allow-Methods','POST')
        self.send_header('Access-Control-Allow-Headers','Content-Type')
        self.end_headers()
    def do_POST(self):
        return references.weather_post(self,urlsplit(self.path).path)
    def do_GET(self):
        path=urlsplit(self.path).path
        m=re.fullmatch(r'/data/charts/sentinel/(\d{1,2})/(\d{1,5})/(\d{1,5})',path)
        if m:
            with slots:
                b=products.imagery(*map(int,m.groups()))
            return self.sendbytes(b or blank,'image/webp' if b else 'image/png','ESA 2021' if b else 'overview')
        if path.startswith('/data/charts/'):
            name=path[len('/data/charts/'):]
            if re.fullmatch(r'[A-Za-z0-9_/-]+[.](?:json|PDF|webp|jpg)',name) and not name.startswith('/') and (chart_dir/name).is_file():
                return super().do_GET()
            with slots:
                payload=products.product(name)
            if not payload:return self.send_error(404)
            return self.sendbytes(payload,self.guess_type(name),'local')
        if path.startswith('/data/ortho/'):
            name=path[len('/data/ortho/'):]
            if not re.fullmatch(r'[a-z0-9-]+/1[4-7]/[0-9]{1,6}/[0-9]{1,6}[.]jpg',name):
                return self.send_error(404)
            f=(ortho_dir/name).resolve()
            if not f.is_relative_to(ortho_dir) or not f.is_file():
                return self.send_error(404)
            return self.sendbytes(f.read_bytes(),'image/jpeg','NAIP mosaic')
        if dof_dir and path.startswith('/data/dof/'):
            name=path[len('/data/dof/'):]
            if not re.fullmatch(r'(index|tiles/[a-f0-9]{64})[.]json',name):
                return self.send_error(404)
            f=(dof_dir/name).resolve()
            if not f.is_relative_to(dof_dir) or not f.is_file():
                return self.send_error(404)
            return self.sendbytes(f.read_bytes(),'application/json','FAA DOF')
        point=re.fullmatch('/photo-date/(-[0-9]{7,8})/([0-9]{7})',path)
        if point:
            result=dates.photo_date(*map(int,point.groups()))
            return self.sendbytes(json.dumps(result).encode(),'application/json','NAIP')
        photo=re.fullmatch('/aerial/(naip|imagery)/([0-9]{2})/([0-9]{1,5})/([0-9]{1,5})',path)
        if photo:
            z,x,y=map(int,photo.groups()[1:])
            b=None
            if not unpacked and z==16 and photo[1]=='imagery':
                b=packs.read(f'data/cultural/16/{x}/{y}.jpg')
            if not b:b=aerial.fetch(z,x,y,photo[1]=='naip')
            return self.sendbytes(b or blank,'image/jpeg' if b and b.startswith(b'\xff') else 'image/png',photo[1] if b else 'overview')
        if references.serve(self,path):return
        if path=='/library.json':
            manifest=ortho_dir/'index.json'
            regions=json.loads(manifest.read_text()) if manifest.is_file() else {}
            info=dict(products=chart_info(),orthos=list(regions.values()),planet=(world_dir/'world.mbtiles').is_file(),total=len(packs.grids) if unpacked else 1161,grids=len(packs.grids),charts=None if unpacked else 37,
                      pyramid=bool(packs.read('data/sectional/0/0/0.webp')))
            return self.sendbytes(json.dumps(info).encode(),'application/json','local')
        m=re.fullmatch(r'/xyz/(dem|sectional|imagery|osm)/(\d{1,2})/(\d{1,6})/(\d{1,6})',path)
        if not m:
            if not unpacked and re.fullmatch(r'/data/cultural/([A-Z0-9]+\.geojson|16/\d+/\d+\.jpg)',path):
                payload=packs.read(path[1:])
                if payload is not None:
                    return self.sendbytes(payload,'image/jpeg' if path.endswith('.jpg') else 'application/geo+json','local')
            return super().do_GET()
        kind=m[1]
        z,x,y=map(int,m.groups()[1:])
        if z>14 or max(x,y)>=1<<z:return self.send_error(400)
        src=kind
        with slots:
            if kind=='osm':
                f=data/kind/str(z)/str(x)/f'{y}.pbf'
                return self.sendbytes(packs.read(f.as_posix()) or world.vector(world_dir,z,x,y),'application/x-protobuf',src)
            if kind=='sectional':
                if (products.archives/'sectional-261224.zip').is_file():
                    b=products.read('sectional-261224',f'{z}/{x}/{y}.webp')
                    return self.sendbytes(b or blank,'image/webp' if b else 'image/png','FAA 2026-12-24')
                if (world_dir/'sectional-261224/complete.json').is_file():kind='sectional-261224'
                f=data/kind/str(z)/str(x)/f'{y}.webp'
                b=packs.read(f.as_posix())
                if b is None:
                    b=blank
                    for level in range(min(8,z-1),-1,-1):
                        scale=1<<(z-level)
                        buf=packs.read(f'data/{kind}/{level}/{x//scale}/{y//scale}.webp')
                        if buf is None:continue
                        with Image.open(io.BytesIO(buf)) as im:
                            w=im.width/scale
                            a,c=x%scale*w,y%scale*w
                            b=png(im.resize(im.size,Image.Resampling.BILINEAR,box=(a,c,a+w,c+w)))
                        break
            elif kind=='dem':
                try:
                    if z<10:raise FileNotFoundError()
                    b,src=high(z,x,y)
                except FileNotFoundError:b,src=world.overview(world_dir,parent,z,x,y,terrain_dir)
            else:
                try:b=parent(kind,z,x,y)
                except FileNotFoundError:b=blank
        self.sendbytes(b,'image/png' if b.startswith(b'\x89PNG') else 'image/jpeg' if b.startswith(b'\xff') else 'image/webp',src)
if __name__=='__main__':
    ThreadingHTTPServer.request_queue_size=64
    port=int(sys.argv[1]) if len(sys.argv)>1 else 8766
    url=f'http://127.0.0.1:{port}/'
    try:server=ThreadingHTTPServer(('127.0.0.1',port),Files)
    except OSError:
        if len(sys.argv)>1:raise
        server=ThreadingHTTPServer(('127.0.0.1',0),Files)
        url=f'http://127.0.0.1:{server.server_port}/'
    print(url,flush=True)
    if len(sys.argv)==1:webbrowser.open(url)
    server.serve_forever()
