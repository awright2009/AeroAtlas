"""Local FAA reference books and on-demand Aviation Weather Center reports."""
import datetime as dt, functools, io, json, os, re, threading, time
from pathlib import Path
import urllib.request as http
import xml.etree.ElementTree as ET
import zipfile

site=Path(__file__).resolve().parents[1]
library=Path(os.environ.get("AEROATLAS_ROOT",site.parent)).resolve()
root=Path(os.environ.get("AEROATLAS_REFS",str(library/"references")))
if os.environ.get("AEROATLAS_ROOT"):site=library/"viewer"
book=root/"DCS_20261029.zip"
meta=root/"d-TPP_Metafile.xml"
rows=json.loads((site/"data/airports.json").read_text("utf8"))
catalog={a[0]:a[9] if len(a)>9 else None for a in rows}
pages={}
diagrams={}
members={}
end="2026-12-24T09:01:00Z"
if book.exists():
    archive=zipfile.ZipFile(book)
    members={n.lower():n for n in archive.namelist()}
    index=ET.fromstring(archive.read(next(n for n in members.values() if n.lower().endswith(".xml"))))
    for a in index.iter("airport"):
        for node in a.iter("pdf"):
            f=(node.text or "").lower()
            if f in members and re.fullmatch(r"[a-z]+_\d+_29oct2026\.pdf",f):
                pages.setdefault(a.findtext("aptid"),f)
if meta.exists():
    xml=ET.parse(meta).getroot()
    cycle=xml.get("cycle")
    if cycle=="2612":
        for a in xml.iter("airport_name"):
            f=a.findtext("record[chart_code='APD']/pdf_name") or ""
            if re.fullmatch(r"[A-Za-z0-9_-]+\.PDF",f):
                diagrams[a.get("apt_ident")]=f

@functools.lru_cache(160)
def texts(f):
    from pypdf import PdfReader
    return [p.extract_text() for p in PdfReader(io.BytesIO(archive.read(members[f]))).pages]

@functools.lru_cache(2048)
def entry(lid):
    f=pages.get(lid)
    if not f:return [],""
    files=[f]
    try:
        document=texts(f)
        first=document[0]
        hit=re.search(r"\("+re.escape(lid)+r"\)(?=[^\n]{0,65}UTC)",first)
        if not hit:return files,""
        section=first[hit.end():]
        # Stop at a page separator or another airport, never borrow a neighbor's radios.
        part=[]
        for _page in range(8):
            section=re.split(r"(?:[–—-]\s*){8,}|\n[^\n]{1,85}\([A-Z0-9]{3,4}\)[^\n]{0,50}UTC",section,1)[0]
            body,mark,_=section.partition("CONTINUED ON NEXT PAGE")
            part.append(body)
            if not mark:break
            if _page+1<len(document):
                _,continued,section=document[_page+1].partition("CONTINUED FROM PRECEDING PAGE")
                if not continued:break
                continue
            region,num,date=f.split("_")
            f=region+"_"+str(int(num)+1)+"_"+date
            if f not in members:break
            _,continued,section=texts(f)[0].partition("CONTINUED FROM PRECEDING PAGE")
            if not continued:break
            files.append(f)
        block="\n".join(part)
        lines=[]
        for label in ["WEATHER DATA SOURCES","COMMUNICATIONS"]:
            match=re.search(label+r":\s*(.+?)(?=\n\s*(?:CLEARANCE DELIVERY PHONE|RADIO AIDS|AIRSPACE|COMMUNICATIONS|AIRPORT|HELIPORT|NOTAM|REMARKS|SERVICE|NOISE|RUNWAY|CAUTION|ADDITIONAL|SPECIAL|RWY |WEATHER DATA|[A-Z]{2}, \d{2} [A-Z]{3})|\Z)",block,re.S)
            if match and re.search(r"\b1[123]\d\.\d",match[1]):
                lines.append(label+"\n"+re.sub(r"[ \t]+"," ",match[1]).strip())
        return files,"\n\n".join(lines)
    except Exception as exc:
        print("Chart text unavailable",lid,exc,flush=True)
        return files,""

locations={a[0]:a[2:4] for a in rows}
from limits import cooldown
import urllib.error
weather={}
next_weather=0
def weather_post(handler,path):
    if path=='/weather/winds':
        import winds
        return handler.sendbytes(json.dumps(winds.post(handler)).encode(),'application/json','NOAA GFS')
    match=re.fullmatch(r"/airport/([A-Z0-9-]{2,12})/metar",path)
    if not match or match[1] not in catalog:
        return handler.send_error(404)
    handler.sendbytes(json.dumps(metar(match[1])).encode(),"application/json","AWC")
lock=threading.Lock()
def metar(code):
    global next_weather
    if os.environ.get("AEROATLAS_LIVE_METAR","1")!="1":
        return {"message":"Offline mode. Live METAR requests are disabled."}
    station='K'+code if catalog[code]==code and len(code)==3 and any(c.isdigit() for c in code) else code
    if not re.fullmatch("[A-Z0-9]{4}",station):
        return {"message":"No four-letter weather station identified for this field."}
    with lock:
        now=time.monotonic()
        if code in weather and now-weather[code]<60:
            return {"message":f"Wait {int(60-now+weather[code])+1} seconds before requesting another observation."}
        if now<next_weather:
            return {"message":f"Weather requests paused. Try again in {int(next_weather-now)+1} seconds."}
        next_weather=now+10
        try:
            url="https://aviationweather.gov/api/data/metar?ids="+station+"&format=json"
            with http.urlopen(http.Request(url,headers={"User-Agent":"AeroAtlas/1.0 local airport viewer"}),timeout=8) as r:
                reports=json.loads(r.read() or b"[]")
            found=[row for row in reports if row.get("icaoId")==station and abs(float(row.get("lat",999))-locations[code][0])<.05 and abs(float(row.get("lon",999))-locations[code][1])<.06 and row.get("obsTime") and row.get("rawOb")]
            result={"message":"No recent report for this station."}
            if found:
                latest=max(found,key=lambda row:int(row["obsTime"]))
                result={"fresh":True,"station":station,"raw":latest["rawOb"],"time":int(latest["obsTime"])}
        except urllib.error.HTTPError as error:
            wait=cooldown(error,600 if error.code in (403,429) else 60)
            next_weather=time.monotonic()+wait
            return {"message":f"Weather service returned HTTP {error.code}. Requests paused for {int(wait)} seconds."}
        except (OSError,ValueError,TypeError,AttributeError):
            next_weather=time.monotonic()+60
            return {"message":"Weather unavailable. Requests paused for one minute."}
        weather[code]=now
        return result

def serve(handler,path):
    if not path.startswith("/airport/"):return False
    match=re.fullmatch(r"/airport/([A-Z0-9-]{2,12})/(info|metar|afd\.pdf|diagram\.pdf)",path)
    if not match or match[1] not in catalog:
        handler.send_error(404)
        return True
    code,kind=match.groups()
    lid=catalog[code]
    diagram=diagrams.get(lid)
    if diagram and not (root/"2612"/diagram).is_file():diagram=None
    if kind=="metar":
        handler.send_error(405,"Click METAR to request a report")
        return True
    files,radio=entry(lid)
    if kind=="info":
        data=dict(afd=bool(files),radio=radio,diagram=bool(diagram),end=end,
                  installed=book.exists())
        handler.sendbytes(json.dumps(data).encode(),"application/json","FAA")
        return True
    if kind=="diagram.pdf" and diagram:
        f=root/"2612"/diagram
        data=f.read_bytes()
    elif kind=="afd.pdf" and files:
        if len(files)==1:data=archive.read(members[files[0]])
        else:
            from pypdf import PdfWriter
            writer=PdfWriter()
            for f in files:writer.append(io.BytesIO(archive.read(members[f])))
            out=io.BytesIO()
            writer.write(out)
            data=out.getvalue()
    else:
        handler.send_error(404)
        return True
    handler.sendbytes(data,"application/pdf","FAA")
    return True
