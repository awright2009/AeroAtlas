# Offline chart and imagery products

Set `AEROATLAS_ROOT` to the mounted library before starting `tools/offline.py`.
For a separate product volume, set `AEROATLAS_PRODUCTS` to its absolute library
root. Keep both settings pointed at persistent storage. Check the mount and
available space before importing. The viewer reads `library.json` at page load.
Reload after adding products.

### Files under products/

Each ZIP contains its members at the archive root. Build and verify a temporary
file, compare SHA-256 after transfer, then rename it to its final name on the
same filesystem. Each enroute sheet becomes available independently. Avoid
replacing archives in use because the server caches open handles. Restart the
data service after replacing an existing archive.

* `sectional-261224.zip` contains XYZ `z/x/y.webp` tiles through zoom 10 and
  `complete.json`. Only publish the finished pyramid. The filename selects
  the December 24, 2026 FAA edition. Keep the previous library during staging.
* `enroute-261224-H06.zip`, `enroute-261224-L17.zip` and peer files contain
  `sheet.json` with id, geographic bounds [west, south, east, north] and
  maxzoom, plus XYZ `z/x/y.webp`. These are individual FAA enroute sheets.
  Legends and insets can remain visible. Coverage is regional.
* `2613.zip` contains FAA d-TPP PDFs and `index.json` mapping airport identifiers
  to arrays of [chart code, display name, PDF filename]. IAP identifies an
  approach and APD an airport diagram. This cycle expires January 21, 2027.
* `eham-2026.zip` contains `area.json` with id and geographic bounds, plus
  512 px XYZ JPEG tiles at zooms 14–17. Source is PDOK aerial photography,
  Samenwerkingsverband Beeldmateriaal, CC BY 4.0.

### Satellite imagery

Store ESA WorldCover 2021 Sentinel-2 RGBNIR composites as one-degree GeoTIFFs
such as `data/esa2021/N52/N52E004.tif` under the product root. Only rename
verified downloads to .tif. The server renders available cells at zooms 8–14
and returns transparency elsewhere so the overview remains visible. At 10 m
per pixel, this source cannot resolve the same features as airport orthophotos.

For an unpacked development library, loose charts go in
`viewer/data/charts/<product>/`, with enroute sheets grouped under
`enroute-261224/<sheet>/`. Sectionals use `data/sectional-261224/` with
`complete.json` written last. Keep the viewer edition constants and server
product names in sync when updating cycles. Verify effective dates, coverage
and current NOTAMs independently. This viewer is for development and review.
