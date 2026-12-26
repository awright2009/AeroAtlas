"""Return only previously recorded local photo dates."""
from aerial import root as library
import json
root=library/'data'/'naip'
def photo_date(x,y):
 if not (-14100000<x<-7200000 and 2550000<y<6650000):return {}
 tx=int(32768+x*32768/20037508.342789244)
 ty=int(32768-y*32768/20037508.342789244)
 image=root/'16'/str(tx)/(str(ty)+'.jpg')
 if not image.exists():return {}
 path=root/'dates'/str(tx)/str(ty)/f'{x}_{y}.json'
 try:
  if path.exists():return json.loads(path.read_bytes())
 except (ValueError,OSError):pass
 return {}
