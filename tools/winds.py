"""Click-only GFS regional profiles. No route identifiers are sent upstream."""
import datetime as dt
import functools, json, math, os, threading, time
import urllib.request as u, urllib.parse as par
import rasterio

gate=threading.Lock()
next_fetch=0
def url(run,hour,w,e,s,n):
    params={'dir':f'/gfs.{run[:8]}/{run[8:]}/atmos','file':f'gfs.t{run[8:]}z.pgrb2.0p25.f{hour:03d}',
            'subregion':'','leftlon':w,'rightlon':e,'toplat':n,'bottomlat':s}
    for p in [1000,975,950,925,900,850,800,750,700,650,600,550,500,450,400,350,300,250,200]:
        params[f'lev_{p}_mb']='on'
    for var in ['UGRD','VGRD','HGT','TMP']:
        params['var_'+var]='on'
    params['lev_surface']='on'
    return 'https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl?'+par.urlencode(params)

@functools.lru_cache(maxsize=24)
def fetch(run,hour,w,e,s,n):
    global next_fetch
    wait=next_fetch-time.monotonic()
    if wait>12:
        raise ValueError('GFS cooling down. Try again later.')
    if wait>0:
        time.sleep(wait)
    try:
        req=u.Request(url(run,hour,w,e,s,n),headers={'User-Agent':'AeroAtlas/1.0 local navlog'})
        with u.urlopen(req,timeout=24) as r:
            raw=r.read(2000001)
        if not raw.startswith(b'GRIB') or len(raw)>2000000:
            raise OSError('Forecast grid unavailable')
    except OSError:
        next_fetch=time.monotonic()+300
        raise
    next_fetch=time.monotonic()+10
    return raw

def decode(raw,valid,points):
    """Bilinear horizontal interpolation. Leave vertical interpolation to the log."""
    with rasterio.MemoryFile(raw) as mem,mem.open() as ds:
        bands={}
        for i in ds.indexes:
            tag=ds.tags(i)
            if int(tag['GRIB_VALID_TIME'])!=valid:
                raise ValueError('Unexpected model valid time.')
            name=tag['GRIB_SHORT_NAME']
            kind=tag['GRIB_ELEMENT']
            if kind not in ('UGRD','VGRD','HGT','TMP') or not name.endswith(('-ISBL','-SFC')):
                continue
            if tag['GRIB_UNIT']!={'UGRD':'[m/s]','VGRD':'[m/s]','TMP':'[C]','HGT':'[gpm]'}[kind]:
                raise ValueError('Unknown GFS units.')
            bands.setdefault(name,{})[kind]=ds.read(i)
        result=[]
        for lat,lon in points:
            x,y=~ds.transform*(lon,lat)
            x-=.5
            y-=.5
            i,j=math.floor(x),math.floor(y)
            if not (0<=i<ds.width-1 and 0<=j<ds.height-1):
                raise ValueError('Outside the forecast grid.')
            def sample(b):
                a,c=b[j,i:i+2]
                d,e=b[j+1,i:i+2]
                return float((a+(c-a)*(x-i))*(1-(y-j))+(d+(e-d)*(x-i))*(y-j))
            ground=next((sample(v['HGT']) for k,v in bands.items() if k.endswith('-SFC') and 'HGT' in v),None)
            if ground is None:
                raise ValueError('Missing forecast terrain.')
            column=[]
            for name,v in bands.items():
                if not name.endswith('-ISBL') or len(v)!=4:
                    continue
                h,east,north,temp=[sample(v[k]) for k in ['HGT','UGRD','VGRD','TMP']]
                if ground<h<25000 and abs(east)<200 and abs(north)<200 and -120<temp<75:
                    column.append([round(h/.3048,2),round(east,3),round(north,3),round(temp,2)])
            if not column:raise ValueError('No usable winds at this point.')
            result.append(sorted(column))
        return result

def forecast(body,now):
    points=body.get('points')
    if not isinstance(points,list) or not 1<=len(points)<=49:
        raise ValueError('Choose a route first.')
    cycle=(now-6*3600)//21600*21600
    run=dt.datetime.fromtimestamp(cycle,dt.timezone.utc).strftime('%Y%m%d%H')
    groups={}
    for i,(lat,lon,t) in enumerate(points):
        if not (-85<=lat<=85 and -180<=lon<=180 and now-900<=t<=cycle+384*3600):
            raise ValueError('Leg time outside the current GFS forecast range. Choose a future flight within 15 days.')
        hour=3*int((t-cycle+5400)//10800)
        # Shared regional tiles improve cache hits and keep precise locations local.
        w=math.floor(lon/10)*10
        s=math.floor(lat/10)*10
        groups.setdefault((hour,w,s),[]).append((i,lat,lon))
    if len(groups)>4:
        raise ValueError('Route spans more than four forecast grids or times. Use shorter sections.')
    profiles=[None]*len(points)
    for (hour,w,s),group in groups.items():
        valid=cycle+hour*3600
        raw=fetch(run,hour,w-.5,w+10.5,s-.5,s+10.5)
        columns=decode(raw,valid,[(lat,lon) for _,lat,lon in group])
        for (i,_,_),column in zip(group,columns):
            profiles[i]=dict(valid=valid,column=column)
    return dict(run=cycle,profiles=profiles)

def post(handler):
    if os.getenv('AEROATLAS_LIVE_WINDS','1')!='1':
        return {'message':'Live winds are disabled.'}
    if handler.headers.get('Content-Type','').split(';')[0]!='application/json':
        return {'message':'Expected a JSON forecast request.'}
    if not gate.acquire(False):
        return {'message':'Another wind request is running. Try again shortly.'}
    try:
        size=int(handler.headers.get('Content-Length','0'))
        if not 1<=size<=8192:
            raise ValueError('Invalid request length.')
        body=json.loads(handler.rfile.read(size))
        return forecast(body,int(time.time()))
    except (TypeError,AttributeError,KeyError,OverflowError,ValueError) as err:
        return {'message':str(err) if type(err)==ValueError else 'Invalid forecast request or data.'}
    except (OSError,rasterio.errors.RasterioError):
        return {'message':'NOAA GFS unavailable. Try later or enter winds manually.'}
    finally:
        gate.release()
