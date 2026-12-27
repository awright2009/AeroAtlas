"""Offline NOAA adapter checks, including GRIB sample interpolation."""
import unittest
from unittest.mock import patch
import numpy as np
from rasterio.transform import from_origin
import winds

class Grids(unittest.TestCase):
    @patch.object(winds,'fetch')
    def test_dates_and_caps(self,fetch):
        now=1800000000
        for points in ([],[[33,-97,now-86400]],[[33,-97,now+17*86400]],
                       [[33,-97,now+i*10800] for i in range(5)]):
            with self.assertRaises(ValueError):
                winds.forecast(dict(points=points),now)
        fetch.assert_not_called()

    @patch.object(winds,'decode',return_value=[[],[]])
    @patch.object(winds,'fetch',return_value=b'GRIB')
    def test_shared(self,fetch,decode):
        now=1800000000
        value=winds.forecast(dict(points=[[33,-97,now],[32,-96,now+30]]),now)
        self.assertEqual(fetch.call_count,1)
        self.assertEqual(len(value['profiles']),2)

    @patch.object(winds.rasterio,'MemoryFile')
    def test_height(self,reader):
        d=reader.return_value.__enter__.return_value.open.return_value.__enter__.return_value
        d.width=d.height=4
        d.transform=from_origin(-100,35,1,1)
        d.indexes=range(5)
        def tags(i):
            return dict(GRIB_ELEMENT=['HGT','HGT','UGRD','VGRD','TMP'][i],
                        GRIB_UNIT=['[gpm]','[gpm]','[m/s]','[m/s]','[C]'][i],
                        GRIB_SHORT_NAME='0-SFC' if not i else '90000-ISBL',GRIB_VALID_TIME='123')
        d.tags.side_effect=tags
        d.read.side_effect=lambda i:np.full((4,4),[10,304.8,5,-3,12][i]) if i!=2 else np.arange(16).reshape(4,4)
        self.assertEqual(winds.decode(b'',123,[(32,-98)]),[[[1000,11.5,-3,12]]])
        with self.assertRaises(ValueError):
            winds.decode(b'',999,[(32,-98)])
if __name__=='__main__':
    unittest.main()
