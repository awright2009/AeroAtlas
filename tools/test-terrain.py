"""Check interpolation at grid posts, extrema and adjacent tile borders."""
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
import numpy as np
from world import surface, cubic, axes

rng=np.random.default_rng(52)
v=rng.uniform(-500,8500,(4,1000))
for t in np.linspace(0,1,51):
    y=cubic(*v,t)
    assert np.all(y>=np.minimum(v[1],v[2])-1e-8)
    assert np.all(y<=np.maximum(v[1],v[2])+1e-8)
eps=1e-5
a,b,c,d,e=np.array([1.,2.,4.,5.,1.])
assert abs((c-cubic(a,b,c,d,1-eps))-(cubic(b,c,d,e,eps)-c))<1e-8
with MemoryFile() as mem:
    with mem.open(driver='GTiff',width=360,height=180,count=1,dtype='float32',transform=from_origin(-180,90,1,1)) as ds:
        values=rng.uniform(-300,5000,(180,360)).astype('float32')
        ds.write(values,1)
        assert np.allclose(surface(ds,np.arange(-179.5,180),np.arange(89.5,-90,-1)),values)
        for x in [0,15,30]:
            u,v=axes(5,x,11)
            w,z=axes(5,x+1,11)
            assert np.array_equal(np.hstack((surface(ds,u,v),surface(ds,w,z))),surface(ds,np.r_[u,w],v))
print('Passed cubic bounds, tangents, original samples, adjacent XYZ tiles and dateline halos')