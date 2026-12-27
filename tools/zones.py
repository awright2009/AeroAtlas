"""Generate airport IANA time zones from local timezonefinder polygons."""
import json, sys
from pathlib import Path
from timezonefinder import TimezoneFinder

data=Path(sys.argv[1])/'viewer/data'
finder=TimezoneFinder(in_memory=True)
zones={}
for code,_,lat,lon,*rest in json.loads((data/'airports.json').read_bytes()):
    zone=finder.timezone_at(lat=lat,lng=lon)
    if zone and not zone.startswith('Etc/GMT'):
        zones[code]=zone
print(len(zones),{k:zones.get(k) for k in ['KDFW','52F','T67','KPHX','KJFK','PHNL','PANC','EGLL']})
(data/'airport-zones.json').write_text(json.dumps(zones,separators=(',',':')),encoding='utf8')
