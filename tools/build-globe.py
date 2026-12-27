"""Build two local WebGL cubemaps from full-latitude regional source files."""
from pathlib import Path
from zipfile import ZipFile
import sys
import numpy as np
from PIL import Image


def build(source, folder, size=1024):
    pixels = np.asarray(source.convert('RGB'))
    h, w = pixels.shape[:2]
    folder.mkdir(parents=True, exist_ok=True)
    # OpenGL face order and orientation. Sample texel centers with bilinear
    # interpolation, wrapping longitude and clamping the two polar pixels.
    axis = (np.arange(size) + .5) * 2 / size - 1
    u, v = np.meshgrid(axis, axis)
    one = np.ones_like(u)
    for i, (x, y, z) in enumerate(((one,-v,-u),(-one,-v,u),(u,one,v),
                                   (u,-one,-v),(u,-v,one),(-u,-v,-one))):
        s = (np.arctan2(x, z)/(2*np.pi)+.5)*w-.5
        t = np.clip((.5-np.arctan2(y, np.hypot(x,z))/np.pi)*h-.5, 0, h-1)
        a, b = np.floor(s).astype(int), np.floor(t).astype(int)
        dx, dy = (s-a)[...,None], (t-b)[...,None]
        def row(k):
            return pixels[k,a%w]*(1-dx) + pixels[k,(a+1)%w]*dx
        rgb = row(b)*(1-dy) + row(np.minimum(b+1,h-1))*dy
        Image.fromarray(np.rint(rgb).astype('uint8')).save(folder/f'{i}.jpg',quality=94,subsampling=0)


if __name__ == '__main__':
    root = Path(sys.argv[1])
    src = root/'sources/regions'
    out = root/'viewer/data/globe'
    with ZipFile(src/'NE2_50M_SR_W.zip') as archive:
        with archive.open('NE2_50M_SR_W/NE2_50M_SR_W.tif') as f:
            build(Image.open(f), out/'world')
    build(Image.open(src/'blue.jpg'), out/'earth')
