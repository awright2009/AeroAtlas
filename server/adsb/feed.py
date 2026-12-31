"""One bounded, ephemeral traffic pool. Apache supplies the TCP peer via a private socket."""
import asyncio
import hashlib
import hmac
import ipaddress
import json
import logging
import math
import os
import re
import secrets
import threading
import time
from http import HTTPStatus

MAX_BODY, MAX_TRACKS, MAX_POINTS = 12288, 64, 8
MAX_SOURCES, MAX_TOTAL, MAX_PEERS = 64, 384, 2048
TTL, RADIUS = 20, 75


def distance(a, b):
    """Great-circle NM, including across the antimeridian."""
    x, y, u, v = map(math.radians, (*a, *b))
    h = math.sin((v-y)/2)**2 + math.cos(y)*math.cos(v)*math.sin((u-x)/2)**2
    return 6880.13 * math.asin(math.sqrt(min(1, max(0, h))))


def center(rows):
    x = sum(math.cos(math.radians(r[1])) for r in rows)
    y = sum(math.sin(math.radians(r[1])) for r in rows)
    return [math.degrees(math.atan2(y, x)), sum(r[2] for r in rows)/len(rows)]


def number(x, lo, hi):
    return type(x) in (int, float) and lo <= x <= hi


def parse(body, now):
    """One fix per ICAO per POST. Ages are relative to receipt, in milliseconds."""
    lines = body.removesuffix(b'\n').split(b'\n')
    if len(lines) > MAX_TRACKS:
        raise ValueError
    rows, seen = [], set()
    for line in lines:
        if not 1 <= len(line) <= 191:
            raise ValueError
        row = json.loads(line.decode('ascii'))
        if type(row) is not list or len(row) not in (9,10):
            raise ValueError
        key, lon, lat, ft, kt, track, age, gnss, emitter = row[:9]
        if len(row)==10 and row[9] is not None and not (type(row[9]) is str and re.fullmatch("[0-7]{4}",row[9])):
            raise ValueError
        if not (isinstance(key, str) and re.fullmatch('[A-F0-9]{6}', key)
                and key not in ('000000','FFFFFF') and key not in seen
                and number(lon,-180,180) and number(lat,-90,90) and (lon or lat)
                and (ft is None or number(ft,-2000,100000))
                and (kt is None or number(kt,0,1250))
                and (track is None or number(track,0,360))
                and type(age) is int and 0 <= age <= 10000
                and type(gnss) is bool and type(emitter) is int and 0 <= emitter <= 255):
            raise ValueError
        seen.add(key)
        row[6] = now-age/1000
        rows.append(row)
    return rows


class Feed:
    def __init__(self, origin):
        self.origin = origin
        self.secret = secrets.token_bytes(32)
        self.lock = threading.Lock()
        self.sources = {}
        self.clients = {}
        self.peers = {}
        self.global_budget = {}
        self.next_gc = 0

    def peer(self, raw):
        address = ipaddress.ip_address(raw)
        if address.version == 6:
            address = address.ipv4_mapped or address
        return hmac.digest(self.secret, address.packed[:8], hashlib.sha256)

    def expire(self, now):
        if now < self.next_gc:
            return
        self.next_gc = now+1
        for key, (_, tracks, _) in list(self.sources.items()):
            for ident, points in list(tracks.items()):
                if now-points[-1][6] >= TTL:
                    del tracks[ident]
                elif now-points[0][6] >= 60:
                    tracks[ident] = [p for p in points if now-p[6] < 60]
            if not tracks:
                del self.sources[key]
        self.peers = {k:v for k,v in self.peers.items() if now-v['last'] < 90}

    @staticmethod
    def allow(bucket, method, now, rate, burst):
        tokens, last = bucket.get(method, (burst, now))
        tokens = min(burst, tokens+max(0,now-last)*rate)
        bucket[method] = (max(0,tokens-1) if tokens>=1 else tokens, now)
        return tokens >= 1

    def reject(self, key, now):
        self.sources.pop(key, None)
        self.peers[key]['blocked'] = now+60

    def accept(self, key, rows, now):
        anchor, old, confirmed = self.sources.get(key, (center(rows), {}, False))
        tracks = old.copy()
        for row in rows:
            if distance(anchor,row[1:3]) > RADIUS:
                raise ValueError
            points = tracks.get(row[0], [])
            if points:
                last = points[-1]
                dt = row[6]-last[6]
                nm = distance(row[1:3],last[1:3])
                if nm > .08 + max(0,dt)*1250/3600:
                    raise ValueError
                if dt < .5:
                    continue
                if any(row[6]-p[6]>=2 and distance(row[1:3],p[1:3])>.005 for p in points):
                    confirmed = True
            tracks[row[0]] = (points+[row])[-MAX_POINTS:]
        if len(tracks)>MAX_TRACKS:
            raise ValueError
        if ((key not in self.sources and len(self.sources)>=MAX_SOURCES)
                or sum(len(s[1]) for s in self.sources.values())+len(tracks)-len(old)>MAX_TOTAL):
            return 503
        self.sources[key] = (anchor, tracks, confirmed)
        return 204 if confirmed else 202

    def visible(self,now,exclude):
        own = self.sources.get(exclude,(None,{},False))[1]
        return tuple((key,i,p[-1][6]) for key,(_,tracks,ok) in self.sources.items()
                     if ok and key!=exclude for i,p in tracks.items()
                     if i not in own and now-p[-1][6]<TTL)

    def snapshot(self, now, exclude=None):
        own = self.sources.get(exclude,(None,{},False))[1]
        groups = []
        for key,(anchor, tracks, confirmed) in self.sources.items():
            if key==exclude:
                continue
            if not confirmed:
                continue
            series = []
            for ident,points in tracks.items():
                if ident in own:
                    continue
                if now-points[-1][6] >= TTL:
                    continue
                series.append([r[:6]+[round((now-r[6])*1000)]+r[7:]
                               for r in points if now-r[6]<60])
            if series:
                groups.append([anchor,series])
        return json.dumps(groups,separators=(',',':'),allow_nan=False).encode()

    def process(self, env, now):
        method = env['REQUEST_METHOD']
        if env['PATH_INFO']!='/api/adsb' or env.get('QUERY_STRING'):
            return 404,b''
        if method not in ('GET','POST'):
            return 405,b''
        if method=='POST' and env.get('HTTP_ORIGIN')!=self.origin:
            return 403,b''
        try:
            key=self.peer(env.get('HTTP_X_ATLAS_PEER',''))
        except ValueError:
            return 403,b''
        self.expire(now)
        if not self.allow(self.global_budget,method,now,20,40):
            return 429,b''
        if key not in self.peers and len(self.peers)>=MAX_PEERS:
            return 503,b''
        peer=self.peers.setdefault(key,{})
        peer['last']=now
        if not self.allow(peer,method,now,.5 if method=='GET' else .25,4):
            if method=='POST':
                self.reject(key,now)
            return 429,b''
        if method=='GET':
            token=env.get('HTTP_X_ATLAS_SESSION')
            if token is not None:
                if not re.fullmatch('[0-9a-f]{32}',token):
                    return 400,b''
                return 200,b'true' if self.visible(now,(key,token)) else b'false'
            return 200,self.snapshot(now)
        if peer.get('blocked',0)>now:
            return 429,b''
        if env.get('CONTENT_TYPE')!='application/x-ndjson' or env.get('HTTP_CONTENT_ENCODING'):
            return 415,b''
        try:
            length=int(env.get('CONTENT_LENGTH') or 0)
            if length>MAX_BODY or length<0:
                raise ValueError
            if not length:
                self.reject(key,now)
                return 204,b''
            body=env['wsgi.input'].read(length)
            if len(body)!=length:
                raise ValueError
            return self.accept(key,parse(body,now),now),b''
        except (ValueError,OverflowError,RecursionError):
            self.reject(key,now)
            return 422,b''

    def __call__(self, env, respond):
        with self.lock:
            code, body = self.process(env,time.monotonic())
        headers=[('Cache-Control','no-store'),('X-Content-Type-Options','nosniff'),
                 ('Cross-Origin-Resource-Policy','same-origin')]
        if code!=204:
            headers += [('Content-Type','application/json'),('Content-Length',str(len(body)))]
        if code in (429,503):
            headers.append(('Retry-After','60'))
        respond(str(code)+' '+HTTPStatus(code).phrase, headers)
        return [body]


    async def stream(self, ws):
        """Bind each socket to a trusted peer and an ephemeral publisher ID."""
        from websockets.exceptions import ConnectionClosed
        path = ws.request.path
        publish = path == '/api/adsb/upload'
        if path not in ('/api/adsb/upload','/api/adsb/watch'):
            return
        try:
            peer = self.peer(ws.request.headers.get('X-Atlas-Peer',''))
        except (ValueError, KeyError):
            return
        now = time.monotonic()
        with self.lock:
            self.expire(now)
            if peer not in self.peers and len(self.peers)>=MAX_PEERS:
                return
            state = self.peers.setdefault(peer,{})
            state['last'] = now
            if (len(self.clients)>=40 or not self.allow(state,'open',now,.25,5)
                    or not self.allow(self.global_budget,'open',now,8,16)
                    or sum(k==(peer,publish) for k in self.clients.values()) >= (1 if publish else 4)):
                return
            self.clients[ws] = (peer,publish)
        source = None
        try:
            token = await asyncio.wait_for(ws.recv(),5)
            if not isinstance(token,str) or not re.fullmatch('[0-9a-f]{32}',token):
                return
            source = (peer,token)
            if publish:
                while True:
                    body = await asyncio.wait_for(ws.recv(),25)
                    now = time.monotonic()
                    with self.lock:
                        self.expire(now)
                        state['last'] = now
                        if (state.get('blocked',0)>now or not self.allow(state,'upload',now,1.25,3)
                                or not self.allow(self.global_budget,'upload',now,32,64)):
                            state['blocked'] = now+60
                            return
                        try:
                            if not isinstance(body,str) or not body or len(body)>MAX_BODY:
                                raise ValueError
                            status = self.accept(source,parse(body.encode('ascii'),now),now)
                        except (ValueError,RecursionError,OverflowError):
                            state['blocked'] = now+60
                            return
                    await asyncio.wait_for(ws.send(str(status)),3)
                    if status==503:
                        return
            else:
                signature = None
                while True:
                    now = time.monotonic()
                    with self.lock:
                        state['last'] = now
                        self.expire(now)
                        current = self.visible(now,source)
                        if not current:
                            return
                        if current!=signature:
                            payload = self.snapshot(now,source).decode('ascii')
                    if current!=signature:
                        await asyncio.wait_for(ws.send(payload),3)
                        signature = current
                    try:
                        await asyncio.wait_for(ws.recv(),.5)
                        return  # Subscribers cannot upload.
                    except asyncio.TimeoutError:
                        pass
        except (ConnectionClosed,asyncio.TimeoutError):
            pass
        finally:
            with self.lock:
                self.clients.pop(ws,None)
                if publish and source:
                    self.sources.pop(source,None)


if __name__=='__main__':
    from waitress import create_server
    from websockets.asyncio.server import unix_serve
    logging.getLogger('websockets.server').setLevel(logging.CRITICAL)
    feed = Feed(os.environ['ATLAS_ORIGIN'])

    async def run():
        http = create_server(feed,unix_socket='/run/atlas-adsb/feed.sock',
            unix_socket_perms='660',threads=2,connection_limit=24,backlog=24,
            max_request_body_size=MAX_BODY+1,max_request_header_size=8192,
            channel_timeout=10,cleanup_interval=2,expose_tracebacks=False)
        async with unix_serve(feed.stream,path='/run/atlas-adsb/live.sock',
                origins=[feed.origin],compression=None,max_size=MAX_BODY,max_queue=2,
                open_timeout=5,close_timeout=3,ping_interval=15,ping_timeout=10,backlog=24):
            os.chmod('/run/atlas-adsb/live.sock',0o660)
            worker=threading.Thread(target=http.run,daemon=True)
            worker.start()
            while worker.is_alive():
                await asyncio.sleep(1)
                with feed.lock:
                    feed.expire(time.monotonic())
            raise RuntimeError('HTTP worker stopped')
    asyncio.run(run())
