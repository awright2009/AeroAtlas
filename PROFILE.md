# Route profile and local aerial imagery

Add two or more fixes, then open **Flight plan → Profile**. Select a leg and type its cruise altitude in feet MSL or drag a purple handle in 100 ft increments. Use **Use default** to inherit the aircraft setting again. Save the route to keep the changes. A circuit with no cruise section follows its pattern altitude.

The initial horizontal axis measures cumulative navlog distance in nautical miles, including enabled traffic patterns. At 1× a nautical mile occupies the same length as 1,852 metres vertically. Detail increases horizontal and vertical scale together for scrolling. The 5× and 10× options exaggerate the vertical axis. The 3D relief control is independent and starts at 1×.

This is a planning visualization. Terrain is sampled along the centerline with 20–300 intervals per leg from local elevation tiles, which may be coarse. The chart draws static Class B/C/D shelves with known MSL limits or surface bases from the local dataset. Terrain gaps, missing coverage, changing airspace, obstacles and aircraft performance can all affect a route. The profile does not establish clearance.

## Deploy over v0.1.0

Extract the Web patch over the Apache site and the Tools patch over the server source tree. Keep config.js. Use the updated tools/offline.py server to publish the imagery manifest and tiles. Extract Local-DOF-and-NAIP.zip into a separate overlay directory and set AEROATLAS_DOF_ROOT to that directory while AEROATLAS_ROOT points at the original unpacked library. Restart the server and reload the web page. Existing tiles can remain in place. No browser imagery requests leave the configured data service.

The local mosaics use [USDA NAIP](https://planetarycomputer.microsoft.com/dataset/naip) RGB imagery, 60 cm source resolution. Fort Worth was acquired November 9, 2024, Cedar Hill and Hensley Field October 27, 2024. Coverage includes complete zoom 14 cells inside each area. Zoom levels above 17 magnify the finest local tiles. Tall structures can appear displaced from their bases in aerial photos.

To add a region use tools/build-ortho.py with overlapping, same-date, same-resolution NAIP GeoTIFFs. Run one build at a time. Use a new region identifier for revised tiles. Example with sources for the Fort Worth area:

```sh
python tools/build-ortho.py "$AEROATLAS_DOF_ROOT" fort-worth 2024-11-09 -97.3125 32.6875 -97.1875 32.8125 m_32097*_14_060_20241109.tif
```
