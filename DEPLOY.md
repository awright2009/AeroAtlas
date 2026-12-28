# AeroAtlas split deployment

## Copy the library

Use the unpacked library root as the source. Copy these five trees to a single directory on the data machine, preserving the relative paths and filename case.

| Relative path | Contents |
| --- | --- |
| data/ | DEM overview, sectionals, base imagery and cached NAIP photos and dates |
| 3dep/ | One-arc-second elevation grids and index |
| references/ | FAA Chart Supplement ZIP, d-TPP index and cycle PDF folder |
| viewer/data/ | Airport list, cultural features, airspace, fonts, map vectors, obstacle files, local orthophotos and tile manifest |
| terrain/ | Local high-resolution elevation grids and attribution |

Keep both data directories separate. Skip sources, geo, AeroAtlas-Data, logs and the rest of viewer. Keep the library outside the web root. The source checkout can be updated independently. The service account needs read access and write access to data/imagery and data/naip for caching. Preserve at least 2 GiB free for cache writes.

## Run the data service

From the Git checkout on the data machine, using Python 3.11 or 3.12 and an unprivileged account, run

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
export AEROATLAS_ROOT=/srv/atlas-library
.venv/bin/python tools/offline.py 8766
```

Change the library path to the common parent of the four directories. Windows PowerShell can use `$env:AEROATLAS_ROOT = 'G:\AeroAtlas'` and `.venv\Scripts\python.exe tools\offline.py 8766`. Keep the Python listener on loopback. Use one process so all visitors share the weather cache and cooldown. Set the same environment when running it as a service.

### Data machine HTTPS proxy

For Apache 2.4, enable mod_proxy, mod_proxy_http and mod_headers. Put this fragment in the data machine's existing HTTPS virtual host. Replace WEB_ORIGIN with the exact front-end origin including scheme and optional port, without a trailing slash. The example mounts only data endpoints under /atlas-data/. Test the configuration with `httpd -t` before reloading.

```apache
ProxyRequests Off
ProxyPassMatch "^/atlas-data/((?:data|xyz|aerial|photo-date|airport)/.*|weather/winds|library[.]json)$" "http://127.0.0.1:8766/$1"
ProxyPassReverse "/atlas-data/" "http://127.0.0.1:8766/"
<Location "/atlas-data/">
    Header always set Access-Control-Allow-Origin "WEB_ORIGIN"
    Header always set Access-Control-Expose-Headers "X-Atlas-Source"
    LimitRequestBody 8192
</Location>
```

See the [Apache reverse proxy](https://httpd.apache.org/docs/2.4/mod/mod_proxy.html) and [header directives](https://httpd.apache.org/docs/2.4/mod/mod_headers.html). Apply access controls and request limits at the proxy for your intended audience. CORS does not prevent direct requests. Permit the viewer to embed the PDF paths. Preserve compressed GeoJSON as raw .gz files without a Content-Encoding header. The viewer decompresses them. Allow GET for maps and documents and POST for explicit METAR and wind requests. Forward OPTIONS for the wind JSON preflight.

## Static Apache website

Generate the static ZIP from the repository with `python tools/web_bundle.py AeroAtlas-Apache.zip`. Extract the contents into the website directory. Serve JS modules with a JavaScript MIME type. The ZIP includes the viewer, vendor assets and four preview images.

Edit the deployed config.js. Set dataRoot to the absolute public HTTPS URL of the data mount including /atlas-data/. Keep this file when updating the site. Alternatively use `python tools/web_bundle.py AeroAtlas-Apache.zip --data-root "$DATA_URL"` to configure the ZIP while building. An empty string assumes a data service alongside the website. A path such as /atlas-data/ uses the website origin. No credentials belong in this browser-visible file.

Verify library.json and data/tiles.json under the configured base. Open the website, enable Airspace in Map layers, and check the airfield directory. The static app can be hosted in a subdirectory. Browser-local saved plans are specific to each origin.

## Requests and freshness

METAR and winds aloft are the two live upstream requests. A click issues a POST. The data server limits lookups to one per ten seconds and one per station per minute, with longer provider backoff. No reports are saved or replayed. Winds use a separate regional cache and at least ten seconds between uncached NOAA GFS fetches. Set both AEROATLAS_LIVE_METAR=0 and AEROATLAS_LIVE_WINDS=0 for fully offline operation. Include viewer/data/airport-zones.json in the data library and update tools/references.py, tools/winds.py and tools/offline.py on the data host. Restart that service after updating it. The static ZIP only contains the web client.

Satellite and Cultural read only installed tiles and photo dates. Exclude unfinished .part files when copying the library. Airspace is a local snapshot, excludes special use and temporary restrictions, and has no live activation information. For visualization only.
