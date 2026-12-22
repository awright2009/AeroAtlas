from pathlib import Path
import os
import json,datetime,shutil,threading
from urllib.request import urlopen
from limits import metadata
root=Path(os.environ.get('AEROATLAS_ROOT',Path(__file__).resolve().parents[1])).resolve()/'data'/'naip'
slots=threading.BoundedSemaphore(2)
def photo_date(x,y):
 if not (-14100000<x<-7200000 and 2550000<y<6650000):return {}
 tx=int(32768+x*32768/20037508.342789244)
 ty=int(32768-y*32768/20037508.342789244)
 image=root/'16'/str(tx)/(str(ty)+'.jpg')
 if not image.exists():return {}
 path=root/'dates'/str(tx)/str(ty)/f'{x}_{y}.json'
 try:
  if path.exists():return json.loads(path.read_bytes())
  url=f'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/identify?geometry={x},{y}&geometryType=esriGeometryPoint&pixelSize=0.597164,0.597164&returnGeometry=false&returnCatalogItems=true&f=json'
  with slots:
   if not metadata.enter():return {}
   if path.exists():return json.loads(path.read_bytes())
   with urlopen(url,timeout=8) as r:j=json.load(r)
  dates=set()
  for f,v in zip(j['catalogItems']['features'],j['catalogItemVisibilities']):
   if not v:continue
   a=f['attributes']
   d=a.get('acquisition_date')
   if d:dates.add(datetime.datetime.fromtimestamp(d/1000,datetime.timezone.utc).date().isoformat())
   elif a.get('Year'):dates.add(str(a['Year']))
   else:return {}
  result={'dates':sorted(dates)}
  if dates and shutil.disk_usage(root).free>2*1024**3:
   path.parent.mkdir(parents=True,exist_ok=True)
   temp=path.with_suffix(f'.{threading.get_ident()}.tmp')
   temp.write_text(json.dumps(result));temp.replace(path)
  return result
 except Exception as error:
  metadata.failed(error)
  return {}
