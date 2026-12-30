# Worldwide paved airports

Run this offline builder from the AeroAtlas source directory with Python 3.11 or later. Install the optional build dependencies with `python -m pip install mapbox-vector-tile==2.3.0 shapely==2.2.0`. They are only needed on the build computer.

The first argument is an unpacked AeroAtlas library with an existing `viewer/data/cultural/paved.json`, `viewer/data/airports.json`, `viewer/data/runways.json` and a gzip-compressed OpenFreeMap planet `data/world.mbtiles` containing zoom 14. The second is a directory with matching OurAirports `airports.csv` and `runways.csv` files.

```sh
python tools/world_paved.py /path/to/library /path/to/csv --scan
python tools/world_paved.py /path/to/library /path/to/csv --workers 4
```

Use one writer at a time. Existing airport layers are skipped. The first run copies the old index to `sources/paved-before-world-v1.json`. The builder saves one GeoJSON per site, updates the index every 32 candidates and records unresolved cases in `sources/world-paved-review.json`. Restart the command after an interruption to reindex completed files and retry missing sites. Keep more than 2 GiB free. Refresh the viewer when starting a new batch.

Only open airfields with recognized paved surface descriptions are candidates. Each airport gets available runway endpoints, widths and numbers, mapped taxiways, gates, aprons and buildings. Existing runway catalog entries use the viewer's pavement renderer. Where endpoints are missing, mapped runway lines can supply approximate geometry. A buffered study area substitutes for missing airport boundaries. Roof height is assumed to be 6 m. The builder does not add missing airports to search, infer new taxiway names or download photographs.

Source attribution must travel with the data. See [OurAirports](https://ourairports.com/data/), [OpenFreeMap](https://openfreemap.org/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The vectors are automated approximations for visualization. Do not use them for navigation.
