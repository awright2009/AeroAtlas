# AeroAtlas

## v0.2.0

This release adds [local WebUSB ADS-B traffic and aircraft trails](TRAFFIC.md), [flight profiles and terrain detail](PROFILE.md) and [FAA obstacles](DOF.md). For the merged Expansion library, see [Mac mini deployment](MAC-APACHE.md) and [split Apache setup](DEPLOY.md).

A local 2D and 3D globe viewer with detailed US coverage, a VFR planning worksheet, airport search and experimental airport models. **For development only. Never use it for navigation, flight decisions or taxi guidance.** Charts are a fixed October 29, 2026 snapshot. Data can be incomplete, out of date or misaligned.

## Apache and unpacked libraries

See [DEPLOY.md](DEPLOY.md) to build the static website, configure a separate data origin or run from an unpacked library. The original ZIP packs still support the core viewer. The newer overlays require the corresponding unpacked datasets.

## Run locally

1. Download the source and extract it, or clone the repository. Install Python 3.11 or 3.12.
2. Obtain **Starter.zip** separately from the maintainer. Keep the data ZIPs intact. Place Starter.zip in an AeroAtlas-Data folder inside the checkout. Optional degree ZIPs can sit beside Starter.zip or in subfolders. For Dallas–Fort Worth add **n33w098.zip** and **n34w098.zip**.
3. From the checkout on Windows run

```bat
py -3 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
Start-AeroAtlas.cmd
```

For data on another drive run `Start-AeroAtlas.cmd "G:\AeroAtlas\AeroAtlas-Data"` instead. On Linux or macOS run

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python tools/offline.py
```

Set AEROATLAS_DATA to override the directory on any system. The server opens the viewer on loopback. To choose a port and skip browser launch pass a port number to tools/offline.py. Stop with Ctrl+C. Internet access is needed for initial dependency installation. The viewer then reads local assets. Use a WebGL 2 browser. Saved routes are browser-local and tied to the port. Export important routes before moving installations.

## Explore

Search T76 (Rhome Meadows), E58 (Bird Dog Airfield), or decimal latitude and longitude. Layers includes grass and private-field filters. Cultural loads visible airfields automatically. The expanded library adds paved fields and estimated historical layouts. Closed airport markers are off by default. Compare imagery and vectors, switch to 3D or export GeoJSON. Heights default to an assumed six metres. Connected roofs may form a single polygon. Some runway endpoints and buildings are estimates. Imagery dates differ from the runway records.

## Airspace and aerial imagery

Map layers → Airspace shows a static [FAA Class Airspace](https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/ArcGIS/rest/services/Class_Airspace/FeatureServer/0) snapshot with Class B, C, D and E surface areas and extensions. E5 transition areas are optional. The dataset was last edited on 29 October 2026. Labels use hundreds of feet, ceiling over floor. A plus on the floor or minus on the ceiling indicates an excluded limit. Tap a point for numeric limits. Overlapping records are listed individually. Outlines are simplified, transition edges are schematic, and the display omits other airspace types, current schedules and temporary restrictions.

The map reads only local imagery, date records, glyphs, vectors, terrain and FAA documents from the configured data server. Missing close-ups leave the overview visible. No visitor fills a map cache from an outside service.

## World library

Use the unpacked library with AEROATLAS_ROOT. Keep viewer/data/world (Natural Earth relief, borders and places), viewer/data/earth (Blue Marble overview), viewer/data/runways.json, data/world.tif (NOAA ETOPO 2022, 60 arcseconds) and data/world.mbtiles (OpenFreeMap) alongside the US library. Alaska and Hawaii use local FAA charts and available 3DEP grids. Worldwide imagery is overview resolution. Search and airport markers always include the installed worldwide airport catalogue.

Run node tools/import-world.cjs LIBRARY once per library to download the [OpenFreeMap planet](https://github.com/hyperknot/openfreemap#full-planet-downloads). Allow about 105 GB plus free space. Run a single importer. Rerun after an interruption to resume the pinned release. The server ignores unfinished files. Refresh the map after completion to enable detailed street zooms.

Run python tools/runways.py LIBRARY APT.zip with the corresponding NASR airport archive, NumPy and Pillow. Ground-scale polygons and runway numbers are added to the displayed and exported GeoJSON. Widths measured from consistent imagery transects near the FAA value are estimates. Other widths use NASR. Some airfields lack usable runway ends.

## Updating coverage

Stop the server, replace only changed ZIPs, then restart and refresh. Keep one copy per filename. For a manifest check compare the SHA-256 of each downloaded file with its entry in manifest.json from the pack publisher.

- Starter contains overview imagery and terrain through zoom 9, sectional overviews through zoom 8 and limited vector coverage.
- Each degree ZIP uses its northwest corner. n33w098 covers 32–33° N and 98–97° W. Regional packs include intersecting XYZ imagery and chart tiles and a USGS one-arc-second GeoTIFF where available. Border tiles overlap for independent use. Both DFW packs include all 14 airfield models in the updated G drive edition.
- Rasterio reads the stored GeoTIFF directly from the ZIP and generates high zoom Terrarium tiles on demand. Missing grids use lower resolution terrain. Zooming in cannot add detail outside downloaded coverage.
- The loopback interface serves /xyz/{layer}/{z}/{x}/{y} for dem, imagery, osm and sectional. See data/tiles.json and tools/atlas_tile.hpp for XYZ and C++ coordinate conversion. Run node tools/test-flight.mjs for worksheet tests.
- Maintainers can run `python tools/publish_data.py LIBRARY SOURCE_VIEWER` against a raw library with data/{dem,sectional,imagery} and 3dep, plus a full source viewer with data/osm and data/cultural. The small checkout alone does not contain those inputs. The publisher skips unchanged inputs and writes separate ZIPs and a manifest in LIBRARY/AeroAtlas-Data.

Airport data combines [FAA NASR](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/2026-11-26/) and OurAirports. Cultural geometry includes OpenStreetMap-derived features under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) and imagery-based estimates. Elevation uses [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) and Mapzen overview data.

## Sources and credits


- [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/) with © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
- [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) and [elevation source credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The viewer also uses relief derived from these elevations.
- [USGS The National Map](https://www.usgs.gov/faqs/what-are-base-map-services-or-urls-used-national-map) imagery, [OurAirports](https://ourairports.com/data/) airport subset and [FAA sectionals](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/vfr/).
- See vendor for bundled library, icon and font licenses. Retain attribution when redistributing and check provider terms before expanding caches.

## Airport documents and observations

Click an airport or select it in search. Available AF/D and taxi diagram links open a movable, resizable reader. Fullscreen and Open PDF are also available. Use a browser with its built-in PDF viewer enabled. Frequencies shows text extracted from the airport’s communications and weather blocks, with the original qualifiers. Extraction can miss symbols, formatting or entire entries. Verify against the current FAA publication.

Set AEROATLAS_REFS to your local reference directory or place references beside the checkout. On this installation it is G:\AeroAtlas\references. The supported snapshot uses the [FAA Chart Supplement](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dafd/) archive DCS_20261029.zip and the [FAA d-TPP](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dtpp/) cycle 2612 d-TPP_Metafile.xml. Keep both in the reference directory. Run python tools/diagrams.py PATH_TO_REFERENCES to populate its 2612 subdirectory before going offline. These publications expire December 24, 2026 at 09:01 UTC. There is no automatic cycle update. The map runs without this optional library.

Only clicking METAR sends a POST to the data server to request the latest station observation from the [Aviation Weather Center](https://aviationweather.gov/data/api/). Set AEROATLAS_LIVE_METAR=0 to disable it. Requests are limited to one per ten seconds globally and one per minute per station per server process, with backoff on errors. Reports are never stored for replay. A new request clears the previous indication. Only fresh responses with identifiable wind of at least 5 kt and observations no older than 90 minutes produce a temporary highlight. It expires after ten minutes or when the observation ages out. Each runway pair is evaluated independently using true wind and runway headings. Direct crosswinds have no favored end. This estimate cannot establish actual runway use, availability or suitability. Confirm with ATIS or ATC.

## Navigation aids

Layers → NavAids shows US stations from the local FAA NASR snapshot. This layer starts off and loads viewer/data/navaids.json only on first use. Click a purple marker for station details or add it to a route. Zoom in to separate nearby stations. The published status is a snapshot and does not show live outages.

Rebuild the index with `python tools/navaids.py NAV_CSV.zip LIBRARY` using the FAA 28-day NAV CSV archive.

Layers → RNAV waypoints is independent of NavAids and starts off. It loads viewer/data/rnav.json on first use. The US index includes FAA waypoint (WP), military waypoint (MW) and navigation reference system (NRS) records. Zoom levels 4–6 show enroute points. Zoom in for terminal waypoints or search by identifier while enabled. Click a teal marker to see its coordinates, chart categories and route control. Airport markers take priority where labels overlap.

Rebuild with python tools/rnav.py FIX_CSV.zip LIBRARY using the matching FAA NASR FIX CSV archive.

## Procedures and altitude previews

Obtain the [FAA coded instrument procedures](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/cifp/) directly under the FAA agreement. Follow its error notification requirements. The importer takes a downloaded archive, the library root and the two ISO cycle dates. For example, run this from the checkout for the December 2026 cycle.

    python tools/procedures.py CIFP_261224.zip LIBRARY 2026-12-24 2027-01-21

Copy viewer/data/procedures with the data library. The airport menu groups FAA-coded approaches and departures by identifier. Choose the published segments and check continuity on a current plate. Separate segments are not automatically joined. Blue shows fix connections, orange identifies the missed approach. Unsupported legs are listed without invented geometry. Lettered altitude descriptors and both altitude fields are retained as coded. This preview does not load procedure constraints into the VFR plan.

The aircraft cruise setting starts at 3,500 ft MSL for new profiles. Select a leg altitude or open the nav log to override it. The 3D overlay appears from zoom 6 and scales with terrain exaggeration. It interpolates altitude changes over the first quarter of a leg and descends to a known destination airport over the final quarter. A faint line shows the ground projection. This is a schematic path with no climb performance or terrain occlusion model.

The flight plan checks the displayed path against static B/C/D polygons independently of layer visibility. It conservatively ignores exclusions and activation schedules. It samples coarse terrain along the route and can miss peaks. It does not evaluate obstacles, required clearances, aircraft limitations, weather, TFRs or special use airspace. Use current official sources for flight decisions.

### Traffic pattern preview

Select **include traffic patterns** in Flight plan. Expand each airport to choose its runway end (initially the first in the dataset, independent of weather), traffic side, spacing in NM and altitude in feet AGL. **View pattern** zooms to that stop. Use **Overfly only** for a through fix at cruise. Plans retain these choices per visit, including repeat visits to one airport. Disable the checkbox to compare against the original direct plan.

Entry options include direct downwind, 45 degrees, overhead at TPA + 500 feet followed by an outside descent and 45-degree return, or an interpolated position from crosswind through final. The downwind slider defaults to midfield. The departure slider adjusts the upwind length or the break point along the circuit. Spacing controls both downwind offset and extensions. The overhead preview continues 2 NM beyond the modeled downwind before beginning the descent. See [FAA AC 90-66C Appendix A](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_90-66c.pdf#page=23) for non-towered pattern guidance.

The traffic pattern uses tangent lines and circular arcs following [Airplane Flying Handbook chapter 8](https://www.faa.gov/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/airplane_handbook/09_afh_ch8.pdf). Left is the fallback. The 45-degree departure turns toward the traffic side after reaching pattern altitude. A standard full circuit begins crosswind beyond the departure end within 250 ft of TPA. Level downwind continues through the approach threshold abeam point before descent. The downwind-to-base turn starts roughly 45 degrees past that threshold. The overhead option crosses high, descends outside, and reverses into a 45-degree join. Repeated stops on the same runway end use a full circuit with the landing visit’s settings.

For future playback, profile(route, levels, paths)[i].sample(distanceNM) returns latitude, longitude, MSL feet and true ground course on shaped legs. Straight and circular primitives share endpoint tangents. The log integrates chords of at most 1.5 degrees per turn step. Pattern radius uses an illustrative 85 kt and 25 degrees of bank, capped at 45% of spacing. En route connecting turns use 0.36 NM. Geometry models ground track, not bank roll-in, aircraft dynamics or wind drift. Speed and burn estimates still use the leg settings throughout. Connectors may cross other pattern legs. No traffic separation, ATC, noise procedures, performance, obstacle clearance or safe join is inferred. Custom positions are exploratory. Runway changes apply to both operations at that visit. One runway length is counted on departure, arrivals end at the runway threshold approximation, and ground movements between stops are excluded. The log sums distances, time and fuel over each segment with the leg's wind and constant airspeed and fuel settings. Heading columns refer to the connector. Only the connector receives coarse terrain sampling. Static terminal airspace screening includes the pattern, but higher cruise suggestions concern the connector only.

Build the offline lookup after airports.json and runways.json with `python tools/patterns.py path/to/apt.zip G:/AeroAtlas` using the same NASR APT cycle (local snapshot 26 Nov 2026). Copy `viewer/data/patterns.json` alongside the other airport data. Missing direction and TPA default to assumed left and 1,000 ft AGL. Where end coordinates are missing, the schematic uses the runway number as approximate heading without magnetic correction, published length and airport reference point. Missing runway data leaves a through fix. Verify with current official information. Run `node tools/test-patterns.mjs` for geometry and log checks.

### Round trips and 3D airspace

Use **Add again** on an existing stop or **Return to** in the navigation log to append the starting airport. Each visit can be edited separately. Consecutive visits to the same airport with patterns disabled contribute zero distance. Add intermediate fixes to describe the flight.

In Layers, enable Airspace and leave **3D airspace shelves** checked. Select 3D and tilt to inspect the shelf floors. At zoom 6 and above, the viewer projects bounded B (blue), C (magenta) and D (cyan) polygons, including holes, at the same vertical scale as the flight path. Bounded E volumes appear from zoom 7. Badges give ceiling over floor in hundreds of feet. Unbounded E areas and exclusions retain their map outlines. Class and label switches apply independently of flight plan visibility.

This is a translucent canvas overlay. Terrain does not occlude the volumes or track. SFC edges use approximate available terrain, falling back to zero with no DEM. The fixed local FAA airspace snapshot is dated 29 October 2026. Use current official charts for navigation.

### Departure, winds and aircraft

Open Nav log, choose the local takeoff date and time and verify the airport zone and UTC conversion. The viewer uses local IANA zone identifiers and the browser's civil time rules. A skipped hour has no valid UTC time. Choose first or second for a repeated hour. Confirm airport-specific exceptions manually. Generate viewer/data/airport-zones.json with `python tools/zones.py G:/AeroAtlas` using timezonefinder (tested with 6.0.1 and h3 3.7.7). Boundary data from [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder) under ODbL. The lookup is separate from the website.

**Fetch winds aloft** sends leg midpoints and times to the configured server only on click. The server requests regional [NOAA GFS subsets](https://nomads.ncep.noaa.gov/info.php?page=gribfilter) with no aircraft details or exact route identifiers. Each request covers up to four regional/time combinations, cached in process memory. Requires Rasterio with the GRIB driver. The UI accepts future times up to 15 days ahead. Forecast reliability varies. The service selects a six-hour model run allowing six hours for publication, and the nearest three-hour valid time for each estimated leg midpoint. Horizontal bilinear sampling uses 0.25-degree model grids. The browser interpolates east and north wind components and temperature vertically between available pressure-level geopotential heights at planned MSL altitude. It does not extrapolate or resolve changes within a leg. Re-fetch after schedule or route changes. Changing altitude reuses the profile if still valid. Manual wind fields override the pair and manual OAT overrides temperature. Missing winds assume calm. Saved plans omit live profiles.

The [172S NAV III handbook](https://news.wayman.edu/files/C172S-G1000-POH.pdf#page=174) supplies a single 2,400 RPM cruise configuration. Figures 5-1 and 5-8 provide calibration and lean cruise estimates at 2,550 lb with speed fairings. Interpolate KTAS and GPH by pressure altitude (2,000–12,000 ft) and temperature (ISA ±20°C), then invert the airspeed calculation for IAS. Enter real fuel on board. The 53 gal default is usable capacity. The 1.4 gal allowance includes start, taxi and takeoff. Reserve minutes are a user setting. No climb or descent performance model. Verify the applicable POH, aircraft configuration and current weather independently.

Choose Manual aircraft, enter the specific POH reference and values, then Save aircraft. Saving under the same name replaces that device profile. Manual profiles use fixed IAS, correction and burn with leg overrides. To add a table-driven preset, extend types in planning.js with the same units and ordering, then test against the relevant POH. Run node tools/test-planning.mjs and python tools/test-winds.py for offline tests.

### Moving the library and rendering the globe

Copy the complete AeroAtlas directory, including data, viewer, 3dep, sources,
references, geo and AeroAtlas-Data. The regional packs alone omit world.mbtiles,
world.tif and the full-latitude globe textures. Keep viewer/data/globe under
the configured data root. To regenerate its 12 JPEGs from the original
Natural Earth and Blue Marble images, use Python with NumPy and Pillow and
run `python tools/build-globe.py PATH_TO_LIBRARY`.

The offline world overview uses a normalized cube with six 64 by 64 grids.
Between zoom 3.5 and 4.5 it fades into the local XYZ layers. Vector boundaries,
labels and detailed terrain still use MapLibre. Test mesh closure and winding
with `node tools/test-globe.mjs`.

The navigation log caches up to 512 WMM2025 estimates on the device by UTC
day, starting position and altitude. Clear an override to resume automatic
estimates. Fill variation refreshes modeled entries. Print on landscape Letter
for eight staggered legs per page, with the last fix repeated on the next page.
