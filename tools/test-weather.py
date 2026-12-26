"""No live requests. Exercise the METAR boundary and shared throttling."""
import io,json,unittest,os
from unittest.mock import patch,Mock
from urllib.error import HTTPError
import references as refs

@patch.dict(os.environ,{'AEROATLAS_LIVE_METAR':'1'})
@patch.object(refs.http,'urlopen')
class WeatherTests(unittest.TestCase):
    def setUp(self):
        refs.weather.clear()
        refs.next_weather=0
    def test_navigation(self,upstream):
        handler=Mock()
        for path in ['/xyz/dem/3/1/3','/airport/KDFW/info','/airport/KDFW/metar']:
            refs.serve(handler,path)
        handler.send_error.assert_called_with(405,'Click METAR to request a report')
        upstream.assert_not_called()
    def test_click(self,upstream):
        lat,lon=refs.locations['KDFW']
        upstream.return_value=io.BytesIO(json.dumps([dict(icaoId='KDFW',lat=lat,lon=lon,obsTime=1,rawOb='TEST')]).encode())
        handler=Mock()
        self.assertTrue(refs.metar('KDFW')['fresh'])
        for i in range(10):
            refs.weather_post(handler,'/airport/KDFW/metar')
        self.assertIn('Wait',refs.metar('KDFW')['message'])
        self.assertIn('paused',refs.metar('KDAL')['message'])
        self.assertEqual(upstream.call_count,1)
    def test_rejected(self,upstream):
        upstream.side_effect=HTTPError('',429,'rate limit',{'Retry-After':'1200'},None)
        with patch.object(refs.time,'monotonic',return_value=1234):
            self.assertIn('429',refs.metar('KDFW')['message'])
            self.assertEqual(refs.next_weather,2434)
            self.assertIn('paused',refs.metar('KDAL')['message'])
        self.assertEqual(upstream.call_count,1)
if __name__=='__main__':unittest.main()
