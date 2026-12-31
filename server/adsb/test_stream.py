"""Integration test with a private Unix socket and synthetic tracks only."""
import asyncio
import json
import tempfile
import unittest
import time
from websockets.asyncio.client import unix_connect
from websockets.asyncio.server import unix_serve
from websockets.exceptions import ConnectionClosed, InvalidStatus
from feed import Feed

class Streams(unittest.IsolatedAsyncioTestCase):
    async def test_live(self):
        feed = Feed('https://viewer.test')
        ip = '192.0.2.4'
        token = 'a'*32
        def connect(kind,origin=feed.origin):
            return unix_connect(path, 'ws://localhost/api/adsb/'+kind,
                                origin=origin,additional_headers={'X-Atlas-Peer':ip})
        def available(session):
            env = dict(REQUEST_METHOD='GET',PATH_INFO='/api/adsb',
                       HTTP_X_ATLAS_PEER=ip,HTTP_X_ATLAS_SESSION=session)
            return feed.process(env,time.monotonic())
        with tempfile.TemporaryDirectory() as d:
            path=d+'/test.sock'
            async with unix_serve(feed.stream,path,origins=[feed.origin],compression=None):
                with self.assertRaises(InvalidStatus):
                    async with connect('watch','https://other.test'):
                        pass
                self.assertEqual(available(token),(200,b'false'))
                async with connect('upload') as tx:
                    await tx.send(token)
                    for i in range(3):
                        row=['ABC123',-97+i*.001,33,1200,110,50,2500-i*1100,False,0,'0123']
                        await tx.send(json.dumps(row))
                        self.assertEqual(await tx.recv(),'204' if i==2 else '202')
                    self.assertEqual(available(token),(200,b'false'))
                    self.assertEqual(available('b'*32),(200,b'true'))
                    async with connect('watch') as rx:
                        await rx.send('b'*32)
                        message=await asyncio.wait_for(rx.recv(),2)
                        self.assertEqual(json.loads(message)[0][1][0][-1][-1],'0123')
                        row[-1]='8900'
                        await tx.send(json.dumps(row))
                        with self.assertRaises(ConnectionClosed):
                            await asyncio.wait_for(tx.recv(),2)
                        with self.assertRaises(ConnectionClosed):
                            await asyncio.wait_for(rx.recv(),2)
                self.assertFalse(feed.sources)

if __name__=='__main__':
    unittest.main()
