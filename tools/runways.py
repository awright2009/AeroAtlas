"""Build runway footprints from NASR ends, checking width against local orthoimagery."""
import csv,io,json,math,sys,zipfile,functools
from pathlib import Path
import numpy as np
from PIL import Image
from collections import Counter
root=Path(sys.argv[1])
data=root/'viewer/data'
archive=zipfile.ZipFile(sys.argv[2])
def rows(file):
    return csv.DictReader(io.TextIOWrapper(archive.open(file),encoding='latin1'))
ends={(r['ARPT_ID'],r['RWY_ID'],r['RWY_END_ID']):r for r in rows('APT_RWY_END.csv')}
airports={a[9]:a for a in json.loads((data/'airports.json').read_bytes()) if len(a)>10}
@functools.lru_cache(maxsize=48)
def tile(x,y):
    for d in (root/'data/naip',data/'cultural',root/'data/imagery'):
        path=d/'16'/str(x)/f'{y}.jpg'
        if path.exists():
            with Image.open(path) as im:return np.asarray(im.convert('L'))
    return None

def measure(a,b,width):
    # Sample orthogonal brightness transects away from threshold stripes.
    def project(lon,lat):
        return np.array([(lon+180)/360,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2])*65536
    p,q=project(*a),project(*b)
    across=(q-p)[::-1]*[1,-1]
    across/=np.linalg.norm(across)
    scale=65536/40075016.686/math.cos(math.radians(a[1]))
    if not width: return None
    span=width*.3048
    meters=np.linspace(-span,span,121)
    samples=p+(q-p)*np.linspace(.14,.86,17)[:,None,None]+across*meters[:,None]*scale
    pixels=np.full(samples.shape[:2],np.nan)
    ids=np.floor(samples).astype(int)
    for x,y in np.unique(ids.reshape(-1,2),axis=0):
        image=tile(x,y)
        if image is None:continue
        mask=(ids==[x,y]).all(axis=2)
        u,v=((samples[mask]-[x,y])*image.shape[0]).astype(int).T
        pixels[mask]=image[v,u]
    edges=[]
    for line in pixels:
        if not np.isfinite(line).all():continue
        strength=np.abs(np.convolve(line,np.ones(5)/5,'same')[6:]-np.convolve(line,np.ones(5)/5,'same')[:-6])
        peaks=[np.argmax(strength[i:i+28])+i for i in (13,74)]
        if min(strength[peaks])>=14 and abs(sum(peaks)-114)<=7:
            edges.append(meters[peaks[1]]-meters[peaks[0]])
    if len(edges)<7:return None
    median=np.median(edges)
    if np.median(np.abs(edges-median))>.085*span:return None
    return round(median/.3048)
out={}
counts=Counter()
for r in rows('APT_RWY.csv'):
    lid,name=r['ARPT_ID'],r['RWY_ID']
    if lid not in airports or '/' not in name or 'WATER' in r['SURFACE_TYPE_CODE']:continue
    airport=airports[lid]
    try:
        pair=[ends[lid,name,n] for n in name.split('/')]
        a,b=[[float(e['LONG_DECIMAL']),float(e['LAT_DECIMAL'])] for e in pair]
        if a==b:continue
        width=int(r['RWY_WIDTH'] or 0)
        bearings=[int(e['TRUE_ALIGNMENT']) if e['TRUE_ALIGNMENT'] else None for e in pair]
    except (ValueError,KeyError):continue
    code=airport[0]
    photo=None
    if (data/'cultural'/f'{code}.geojson').exists():
        photo=measure(a,b,width)
        counts['cultural']+=1
        if photo:
            counts['measured']+=1
            if abs(photo-width)<=max(6,.15*width):counts['confirmed']+=1
    out.setdefault(code,[]).append([name,a,b,width,bearings,photo])
    counts['all']+=1
dest=data/'runways.json'
dest.with_suffix('.tmp').write_text(json.dumps(out,separators=(',',':')))
dest.with_suffix('.tmp').replace(dest)
print(len(out),counts,out.get('KDFW'))