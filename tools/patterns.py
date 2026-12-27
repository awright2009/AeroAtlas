"""Join local runway geometry to FAA NASR pattern fields. No network access."""
import math, re, csv, io, json, sys, zipfile
from pathlib import Path

data = Path(sys.argv[2]) / 'viewer/data'
def read(name):
    return json.loads((data / name).read_text(encoding='utf8'))

with zipfile.ZipFile(sys.argv[1]) as z:
    def rows(name):
        path = next(p for p in z.namelist() if p.endswith('/'+name) or p == name)
        with z.open(path) as src:
            yield from csv.DictReader(io.TextIOWrapper(src, encoding='utf-8-sig', errors='replace'))
    base = {a['ARPT_ID']: a for a in rows('APT_BASE.csv')}
    flags = {(r['ARPT_ID'], r['RWY_END_ID']): r['RIGHT_HAND_TRAFFIC_PAT_FLAG']
             for r in rows('APT_RWY_END.csv')}

out = {}
runways = read('runways.json')
for a in read('airports.json'):
    if len(a)<11 or a[9] not in base:
        continue
    lid = a[9]
    tpa = base[lid]['TPA']
    ends = []
    rows_for_site = list(runways.get(a[0], []))
    measured = {r[0] for r in rows_for_site}
    for name, length, *_ in a[12]:
        if name in measured or not re.fullmatch(r'[0-3]?\d[LRC]?/[0-3]?\d[LRC]?', name) or not str(length).isdigit() or not int(length):
            continue
        # Schematic fallback for strips without surveyed end coordinates.
        angle = math.radians(int(re.match(r'\d+', name)[0])*10)
        half = int(length)*.3048/1852/120
        dx = half*math.sin(angle)/math.cos(math.radians(a[2]))
        dy = half*math.cos(angle)
        rows_for_site.append([name,[a[3]-dx,a[2]-dy],[a[3]+dx,a[2]+dy]])
    for name, start, end, *_ in rows_for_site:
        ids = name.split('/')
        if len(ids)!=2 or start==end:
            continue
        for ident, x, y in zip(ids,[start,end],[end,start]):
            ends.append(dict(estimated=name not in measured,id=ident,a=x,b=y,flag=flags.get((lid,ident),'')))
    if ends and a[4] is not None:
        out[a[0]] = dict(ft=a[4],tpa=int(tpa) if tpa.isdigit() and int(tpa)>0 else None,ends=ends)
print(len(out),sum(len(a['ends']) for a in out.values()),out.get('T67'),out.get('KFTW'))
(data/'patterns.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf8')
