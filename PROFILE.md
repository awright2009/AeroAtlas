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

## Climb and descent

Select a leg, set the cruise target and optionally enter an initial limit below it. Set altitude saves both. Leave Resume climb blank to use the end of contiguous departure Class B shelves covering the target altitude on the connecting segment. Alternatively enter a distance in NM from the starting fix. A manual value remains fixed when the route changes. If there is no matching departure shelf the initial limit stays in effect. Clear the initial and resume fields to disable the step.

Markers show top of climb (TOC), resumption and top of descent (TOD) in NM from the start of that leg. A dashed connector to the handle distinguishes a target from the estimated track. The solver intersects forward climb with a backward descent from the destination elevation or the selected arrival pattern entry. If those intersect early it warns that the target cannot be reached. Use a subsequent fix for a through flight. With traffic patterns on, mark intermediate stops for overflight as needed. Pattern turns retain their modeled altitude schedule.

The 172S estimate integrates climb speed and rate in up to 100 ft steps and differences cumulative fuel from [Cessna 172S NAV III figure 5-7](https://999tom.com/documents/pilotdocs/C172S-POH%20%281%29.pdf#page=173) for 2,550 lb and standard temperature. The pressure altitude offset is from the leg settings. A single leg wind vector is used throughout the climb. Other types and climbs outside the table use 500 ft/min and leg groundspeed. Descent uses 500 ft/min and leg groundspeed. Cruise flow is used outside the modeled POH climb. Estimates omit aircraft-specific descent speeds and power changes. Check the current chart, weather, clearances and the actual aircraft handbook. A Class B transition does not check Class D or other restrictions.

Run node tools/test-phases.mjs for the distance and performance regressions.

## Waypoint altitudes

Use GPS fix to add a signed decimal latitude and longitude before a selected waypoint or at the end. Select any waypoint's coordinate and altitude row to enter its crossing altitude in feet MSL. Automatic restores normal behavior. A manual crossing at an airport treats it as an overflight. Keep airport endpoints automatic for takeoff and landing. For GPS endpoints, the planner uses sampled terrain when available.

The first climb and final descent are automatic when elevations and performance are available. Intermediate fixes normally carry the preceding level. Explicit crossing heights define additional climbs or descents. An unreachable crossing keeps its target and reports the estimated height attainable at that fix. A subsequent leg starts from the estimated height. Clear empties the active plan and preserves saved routes. Version 4 route JSON stores the manual crossFt and resolved altitudeFtMSL separately so automatic values can be recomputed after import.

## Local terrain detail

Place the original geographic Copernicus GLO-30 COG files under terrain/ in the update directory (AEROATLAS_DOF_ROOT) alongside viewer/. The development overlay includes N27 E086, covering Lukla. Use the updated tools/world.py and tools/offline.py and restart the local service. Preserve the existing GLO-30 filenames. No external service is contacted during browsing.

At high zoom the viewer uses shape-preserving cubic Hermite interpolation in each grid direction. Lower zooms average the detailed elevations. The outer 0.035 degree border of a local patch blends into ETOPO to avoid a cliff at the coverage limit. Terrain outside the fine coverage may be much coarser. Surface elevations include vegetation and buildings and are not surveyed runway elevations. Run python tools/test-terrain.py with NumPy and rasterio to check continuity and sample preservation.

[Copernicus GLO-30 source](https://registry.opendata.aws/copernicus-dem/) and [licence](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM).

© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

Rendered terrain produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
