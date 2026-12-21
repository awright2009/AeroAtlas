"""Cache FAA airport diagrams from the published d-TPP index."""
import concurrent.futures,sys,xml.etree.ElementTree as ET,urllib.request,re,shutil,time
from pathlib import Path
root=Path(sys.argv[1])
xml=ET.parse(root/'d-TPP_Metafile.xml').getroot()
cycle=xml.get('cycle')
dest=root/cycle
dest.mkdir(exist_ok=True)
items={a.get("apt_ident"):a.findtext("record[chart_code='APD']/pdf_name") for a in xml.iter("airport_name")}
def fetch(f):
    target=dest/f
    if target.exists():return
    for attempt in range(3):
        try:
            req=urllib.request.Request('https://aeronav.faa.gov/d-tpp/'+cycle+'/'+f,headers={'User-Agent':'AeroAtlas/1.0'})
            with urllib.request.urlopen(req,timeout=20) as r:data=r.read()
            if not data.startswith(b'%PDF-') or b'%%EOF' not in data[-2048:]:raise ValueError('Invalid PDF')
            if shutil.disk_usage(root).free<2**31:raise RuntimeError('Free space reserve')
            tmp=target.with_suffix('.part')
            tmp.write_bytes(data)
            tmp.replace(target)
            return
        except (OSError,ValueError) as e:
            if attempt==2:print(f,e,flush=True)
            else:time.sleep(1+attempt)
priority='DFW ADS GPM RBD GKY DAL DTO AFW FTW LUD XBP'.split()
files=list(dict.fromkeys(items[k] for k in priority+list(items) if re.fullmatch(r'[A-Za-z0-9_-]+\.PDF',items.get(k) or '')))
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    for i,_ in enumerate(pool.map(fetch,files)):
        if i%100==0:print(i,len(files),flush=True)
print('Downloaded',len(list(dest.glob('*.PDF'))),'of',len(files))