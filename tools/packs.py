"""Index ZIP members without extracting or serving arbitrary archive paths."""
from pathlib import Path
import os,re,zipfile,sys
from functools import lru_cache

folder=Path(os.environ.get("AEROATLAS_DATA",Path(__file__).resolve().parents[1]/"AeroAtlas-Data")).expanduser().resolve()
starter=folder/"Starter.zip"
if not starter.is_file():
    sys.exit(f"Missing {starter}. Place Starter.zip there or set AEROATLAS_DATA to its folder.")
entries={}
grids={}
packs=[starter]+sorted(folder.rglob("n??w???.zip"))
for pack in packs:
    with zipfile.ZipFile(pack) as archive:
        for name in archive.namelist():
            if name.startswith('data/'):
                entries[name]=pack
            elif re.fullmatch(r'3dep/USGS_1_n\d\dw\d{3}\.tif',name):
                grids[Path(name).name]=f"/vsizip/{pack.as_posix()}/{name}"
if 'data/sectional/0/0/0.webp' not in entries:
    sys.exit("Starter.zip is missing the sectional overview.")
print(f"Loaded {len(packs)} archives, {len(grids)} elevation grids from {folder}",flush=True)

@lru_cache(maxsize=24)
def opened(path):
    return zipfile.ZipFile(path)
def read(name):
    pack=entries.get(name)
    if pack is None:return None
    return opened(pack).read(name)
