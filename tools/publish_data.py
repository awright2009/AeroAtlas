"""Assemble independently replaceable browser data packs. Rerunning skips unchanged sources."""
import os,sys,json,hashlib,zipfile,shutil,math
from collections import defaultdict
from pathlib import Path
root=Path(sys.argv[1])
dest=root/'AeroAtlas-Data'
dest.mkdir(exist_ok=True)
app=Path(sys.argv[2])
state=root/'pack-state.json'
info=json.loads(state.read_text()) if state.exists() else {}
inventory={}
def reserve(size):
    if shutil.disk_usage(root).free < 2*1024**3+size+10485760:raise RuntimeError('Drive reserve')
def digest(f):
    with f.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
def pack(key,sources,raw=False):
    f=dest/key
    f.parent.mkdir(exist_ok=True,parents=True)
    sig=hashlib.sha256()
    total=0
    for name,path in sources:
        st=path.stat()
        sig.update(f'{name}:{st.st_size}:{st.st_mtime_ns}'.encode())
        total+=st.st_size
    token=sig.hexdigest()
    old=info.get(key,{})
    if token!=old.get('token') or not f.exists() or f.stat().st_size!=old['bytes']:
        reserve(total+len(sources)*300)
        tmp=root/(f.name+'.partial')
        if raw:
            shutil.copyfile(sources[0][1],tmp)
        else:
            with zipfile.ZipFile(tmp,'w',zipfile.ZIP_STORED,allowZip64=False) as z:
                for name,path in sources:z.write(path,name)
            with zipfile.ZipFile(tmp) as z:
                if z.testzip():raise ValueError(key)
        check=digest(tmp)
        if raw and digest(sources[0][1])!=check:raise ValueError(key)
        tmp.replace(f)
        info[key]=dict(token=token,bytes=f.stat().st_size,sha256=check,files=len(sources))
        if len(inventory)%10==0:
            print(key,len(inventory),flush=True)
            save()
    inventory[key]={k:v for k,v in info[key].items() if k!='token'}
def save():
    tmp=state.with_suffix('.tmp')
    tmp.write_text(json.dumps(info));tmp.replace(state)
groups=defaultdict(list)
def sector(lat,lon):
    return f'n{math.ceil(lat):02}w{math.ceil(-lon):03}'
def add(layer,f):
    z,x,y=int(f.parent.parent.name),int(f.parent.name),int(f.stem)
    pair=(f.relative_to(root if layer!='cultural' else app).as_posix(),f)
    if layer=='dem' or z<=(8 if layer=='sectional' else 9):
        groups['Starter'].append(pair);return
    n=2**z
    def lat(v):return math.degrees(math.atan(math.sinh(math.pi*(1-2*v/n))))
    for i in range(max(25,math.floor(lat(y+1))+1),min(50,math.ceil(lat(y)))+1):
        for j in range(max(-125,math.floor(360*x/n-180)),min(-66,math.ceil(360*(x+1)/n-180))):
            groups[sector(i,j)].append(pair)
for family in ['dem','sectional','imagery']:
    for f in sorted((root/'data'/family).glob('*/*/*')):
        if f.suffix in ('.webp','.png','.jpg'):add(family,f)
for f in sorted((app/'data/osm').glob('*/*/*.pbf')):groups['Starter'].append((f.relative_to(app).as_posix(),f))
for f in sorted((root/'3dep').glob('USGS_1_*.tif')):
    groups[f.stem[7:]].append(('3dep/'+f.name,f))
for code,(x,y,a,b) in json.loads((app/'data/cultural/windows.json').read_text()).items():
    folder=app/'data/cultural'
    files=[folder/(code+'.geojson')]+[folder/'16'/str(i)/(str(j)+'.jpg') for i in range(x,a+1) for j in range(y,b+1)]
    for key in ['n33w098','n34w098']:
        groups[key].extend((f.relative_to(app).as_posix(),f) for f in files)
for key in sorted(groups,key=lambda k:(k not in ['Starter','n33w098','n34w098'],k)):
    pack(('' if key=='Starter' else 'tiles/'+key[:3]+'/')+key+'.zip',groups[key])
save()
reserve(1048576)
(dest/'manifest.json').write_text(json.dumps(dict(version=1,edition='2026-10-29',files=inventory),indent=2))
print('Done',len(inventory),sum(x['bytes'] for x in inventory.values()))
