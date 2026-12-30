"""Package Apache assets only. The configured origin lives outside the source tree."""
from pathlib import Path
import argparse,zipfile,json
from urllib.parse import urlsplit
root=Path(__file__).resolve().parents[1]
files=['motion.js','sharing.js','stratux.js','projection.js','airmodels.js','tracking.js','aircraft.js','traffic.js','adsb.js','adsb-worker.js','phases.js','vertical.js','vertical.css','planning.js','patterns.js','track.js','profile.js','procedures.js','runways.js','favicon.svg','index.html','airfields.html','config.js','endpoints.js','app.js','obstacles.js','globe.js','airspace.js',
       'cultural.js','flight.js','navprint.js','references.js','tiles.js','relief.js','style.css',
       'references.css','flight.css','data/imagery.jpg','data/terrain.jpg',
       'data/sectional/11/471/825.webp','data/cultural/16/15034/26412.jpg']
def bundle(dest,url=None):
    if url:
        u=urlsplit(url)
        if (u.scheme!='https' or not u.hostname or u.username or u.password or u.query or u.fragment) and not (url.startswith('/') and not url.startswith('//') and not u.scheme and not u.netloc and not u.query and not u.fragment):
            raise ValueError('Expected an HTTPS base or a site-relative path')
    with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED) as z:
        for name in files+sorted('vendor/'+p.name for p in (root/'vendor').iterdir() if p.is_file() and p.suffix in {'.js','.css','.txt','.woff2'}):
            if name=='config.js' and url is not None:
                z.writestr(name,'export const dataRoot = '+json.dumps(url)+'\n')
            else:z.write(root/name,name)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    p.add_argument('--data-root')
    args=p.parse_args()
    bundle(args.output,args.data_root)
