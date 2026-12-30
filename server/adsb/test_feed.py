import json, unittest, io
from feed import Feed, MAX_BODY, MAX_PEERS, MAX_TOTAL, MAX_SOURCES

def point(i=1,x=-97,y=33):
    return [f'{i:06X}',x,y,4200,105,165,0,False,0]

class Tests(unittest.TestCase):
    def setUp(self):
        self.feed=Feed('https://viewer.test')
    def post(self,rows,t=100,ip='192.0.2.1',**headers):
        b=rows if isinstance(rows,bytes) else b''.join(json.dumps(row).encode()+b'\n' for row in rows)
        env={'HTTP_ORIGIN':self.feed.origin,'HTTP_X_ATLAS_PEER':ip,'PATH_INFO':'/api/adsb',
             'CONTENT_TYPE':'application/x-ndjson','CONTENT_LENGTH':str(len(b)),
             'REQUEST_METHOD':'POST','wsgi.input':io.BytesIO(b),**headers}
        return self.feed.process(env,t)[0]
    def read(self,t):
        self.feed.expire(t)
        return json.loads(self.feed.snapshot(t))
    def test_gate(self):
        self.assertEqual(self.post([point()]),202)
        self.assertEqual(self.post([point()],105),202)
        self.assertFalse(self.read(105))
        for i in range(1,13):
            self.assertEqual(self.post([point(x=-97+i*.001)],105+5*i),204)
        self.assertEqual(len(self.read(165)[0][1][0]),8)
        self.assertFalse(self.read(185))
    def test_limits(self):
        for bad in [[point(),point(2,y=35)], [point(i+1) for i in range(65)],
                    [point(),point()], [point(x=float('nan'))], b'['*190,
                    b'X'*(MAX_BODY+1),b'x'*192,b'null',b'{}\n\n', [point(x=True)]]:
            self.setUp()
            for ip in ['192.0.2.1','192.0.2.2']:
                self.post([point()],100,ip)
                self.post([point(x=-97.001)],105,ip)
            self.assertEqual(len(self.read(105)),2)
            self.assertEqual(self.post(bad,110),422)
            self.assertEqual(len(self.read(110)),1)
            self.assertEqual(self.post([point()],115),429)
    def test_peer(self):
        self.assertEqual(self.post([point()],HTTP_ORIGIN='https://other.test'),403)
        self.assertEqual(self.post([point()],CONTENT_TYPE='text/plain'),415)
        self.assertEqual(self.feed.peer('2001:db8::123'),self.feed.peer('2001:db8::456'))
        for i in range(5):
            code=self.post([point()],HTTP_X_FORWARDED_FOR=f'198.51.100.{i}')
        self.assertEqual(code,429)
        self.assertEqual(len(self.feed.peers),1)
        self.assertEqual(self.post([point()],190),202)
    def test_budget(self):
        for i in range(100):
            code=self.post([point()],100,ip=f'192.0.2.{i}')
        self.assertEqual(code,429)
        for i in range(3000):
            self.post([point()],100+i/25,ip=f'198.51.{i//256}.{i%256}')
        self.assertLessEqual(len(self.feed.peers),MAX_PEERS)
        self.assertLessEqual(len(self.feed.sources),MAX_SOURCES)
        self.assertLessEqual(sum(len(s[1]) for s in self.feed.sources.values()),MAX_TOTAL)
    def test_distance_and_revoke(self):
        self.assertEqual(self.post([point(x=179.9),point(2,x=-179.9)]),202)
        self.assertEqual(self.post([point(x=179.899)],105),204)
        self.assertEqual(self.post([],110),204)
        self.assertFalse(self.read(110))

if __name__=='__main__':
    unittest.main()
