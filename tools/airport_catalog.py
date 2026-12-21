"""Build the airport catalog from OurAirports CSV and FAA NASR APT CSV ZIP."""
import re,csv,json,io,sys,zipfile,collections,math
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'data'
src=zipfile.ZipFile(sys.argv[2])
def read(k):
    return csv.DictReader(io.TextIOWrapper(src.open('APT_'+k+'.csv'),encoding='latin1'))
db={}
us={}
for a in csv.DictReader(open(sys.argv[1],encoding='utf-8-sig')):
    if a['type'] not in ('large_airport','medium_airport','small_airport'):continue
    if a['iso_country']=='US':
        key=a['local_code'] or a['ident']
        us.setdefault(key,[]).append(a)
    elif a['type']!='small_airport':
        db[a['ident']]=[a['ident'],a['name'],float(a['latitude_deg']),float(a['longitude_deg']),int(a['elevation_ft']) if a['elevation_ft'] else None,a['type'][0],a['iata_code'],a['municipality']]
rwys=collections.defaultdict(list)
for w in read('RWY'):
    rwys[w['SITE_NO']].append([w['RWY_ID'],w['RWY_LEN'],w['RWY_WIDTH'],w['SURFACE_TYPE_CODE']])
for a in read('BASE'):
    if a['SITE_TYPE_CODE'] not in ('A','G','U') or a['ARPT_STATUS']!='O' or a['COUNTRY_CODE']!='US':continue
    lid=a['ARPT_ID']
    code=a['ICAO_ID'] or lid
    lat,lon=map(float,(a['LAT_DECIMAL'],a['LONG_DECIMAL']))
    other=next((o for o in us.get(lid,[]) if math.hypot(float(o['latitude_deg'])-lat,float(o['longitude_deg'])-lon)<.08),{})
    name=re.sub(r'\b(Muni|Intl|Fld)\b',lambda m:{'Muni':'Municipal','Intl':'International','Fld':'Field'}[m[1]],a['ARPT_NAME'].title())
    old=other.get('ident','')
    alt=old if old!=code and old.startswith('K') and len(old)==4 else ''
    if code in db and not other:
        prior=db[code]
        other=dict(type=prior[5],iata_code=prior[6],name=prior[1])
    db[code]=[code,name,lat,lon,round(float(a['ELEV'])) if a['ELEV'] else None,other.get('type','small')[0],other.get('iata_code',''),a['CITY'].title(),alt,lid,a['STATE_CODE'],a['FACILITY_USE_CODE'],rwys[a['SITE_NO']],other.get('name',''),other.get('keywords','')[:120]]
for a in db.values():
    if len(a)>8 and a[8] in db:a[8]=''
for code in 'KTRK KCXP KTVL KDFW KFTW KDTO KADS KAFW KLUD KXBP 52F T67 T76 E58 64XA'.split():
    assert code in db,code
rows=sorted(db.values(),key=lambda a:a[5])
print(len(rows),sum(len(a)>8 for a in rows),sum(len(a)>8 and any('TURF' in w[3] or 'GRASS' in w[3] for w in a[12]) for a in rows))
(root/'airports.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf8')
