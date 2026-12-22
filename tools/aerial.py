"""Cache USGS basemap and NAIP photography as XYZ tiles on demand."""
from pathlib import Path
import os
from urllib.request import urlopen
import io,threading,time,shutil,math
from limits import imagery
from PIL import Image,ImageStat
root=Path(os.environ.get('AEROATLAS_ROOT',Path(__file__).resolve().parents[1])).resolve()
locks=[threading.Lock() for _ in range(257)]
remote=threading.BoundedSemaphore(5)
missing={}
def fetch(z,x,y,detail=False):
 n=2**z
 if not(12<=z<=16 and 0<=x<n and 0<=y<n and -126<=x/n*360-180<=-65 and 23<=math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n))))<=51):return
 kind='naip' if detail else 'imagery'
 if detail and z!=16:return
 file=root/'data'/kind/str(z)/str(x)/(str(y)+'.jpg')
 key=(kind,z,x,y)
 with locks[hash(key)%len(locks)]:
  if file.exists():return file.read_bytes()
  if not detail and z==16:
   old=root/'viewer'/'data'/'cultural'/'16'/str(x)/(str(y)+'.jpg')
   if not old.exists():old=old.with_suffix('.png')
   if old.exists() and old.stat().st_size>2500:return old.read_bytes()
  if time.monotonic()<missing.get(key,0):return
  if detail:
   f=lambda v:20037508.342789244*(2*v/n-1)
   bbox='%f,%f,%f,%f'%(f(x),-f(y+1),f(x+1),-f(y))
   url='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?bbox='+bbox+'&bboxSR=3857&imageSR=3857&size=1024,1024&format=jpg&compressionQuality=92&f=image'
  else:url=f'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'
  with remote:
   if not imagery.enter():return
   try:
    with urlopen(url,timeout=22 if detail else 7) as r:b=r.read(4000000)
    size=1024 if detail else 256
    with Image.open(io.BytesIO(b)) as im:
     if im.size!=(size,size) or im.format!='JPEG' or max(ImageStat.Stat(im).stddev)<1:return
    if shutil.disk_usage(root).free>2*1024**3:
     file.parent.mkdir(parents=True,exist_ok=True)
     tmp=file.with_suffix('.'+str(os.getpid())+'.part')
     tmp.write_bytes(b);tmp.replace(file)
    return b
   except Exception as e:
    if len(missing)>4096:missing.clear()
    missing[key]=time.monotonic()+300
    imagery.failed(e)
    return
