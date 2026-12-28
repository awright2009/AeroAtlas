# AeroAtlas on an Apple silicon Mac mini

Development preview. The charts and airport references are snapshots. Do not use for navigation.

The transfer has two sibling folders. Keep the library at `/Volumes/Expansion/AeroAtlas` and the matching ZIPs in `/Volumes/Expansion/AeroAtlas-Release-v0.2.0`. Adjust the volume path if Finder mounts it under another name. Keep the library outside Apache's document root. The Windows launcher and bundled Windows Python packages in `geo` are only for Windows.

The v0.2.0 data additions are already merged into the library. DATA-SHA256SUMS covers only those additions. Use the new source ZIP for the server and the matching Apache web bundle for the website. The original Windows launcher belongs to the earlier release. The ADS-B receiver needs desktop Chrome or Edge on loopback or HTTPS and a receiver attached to the browsing computer. See TRAFFIC.md for details.

## Run the data service

Use a native arm64 Python 3.12 installation and a regular user with read access to the external volume. The initial pip install needs network access. In Terminal, run the following in a fresh release directory.

```sh
set -e
cd "/Volumes/Expansion/AeroAtlas-Release-v0.2.0"
shasum -a 256 -c SHA256SUMS
(cd "/Volumes/Expansion/AeroAtlas" && shasum -a 256 -c ../AeroAtlas-Release-v0.2.0/DATA-SHA256SUMS)
mkdir -p "$HOME/AeroAtlas"
unzip -n AeroAtlas-source-v0.2.0.zip -d "$HOME/AeroAtlas"
cd "$HOME/AeroAtlas/AeroAtlas-0.2.0"
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
unset AEROATLAS_DOF_ROOT
export AEROATLAS_ROOT="/Volumes/Expansion/AeroAtlas"
test -s "$AEROATLAS_ROOT/data/world.mbtiles"
test -s "$AEROATLAS_ROOT/viewer/data/globe/world/0.jpg"
.venv/bin/python tools/offline.py 8766
```

Leave that terminal running for the first test. Open http://127.0.0.1:8766/library.json on the Mac. Check that planet is true and the grid count is nonzero. Then check http://127.0.0.1:8766/data/tiles.json and http://127.0.0.1:8766/ in the browser. For a persistent service, run the same interpreter and script with the same environment after the volume is mounted. Stop the service before ejecting the disk.

## Connect Apache

For the existing split deployment with a separate web host, follow DEPLOY.md in the source folder. Use the data machine HTTPS proxy recipe and generate a front-end ZIP with the public HTTPS data base URL. The prebuilt Apache ZIP assumes same-origin data.

For a single Apache host, extract the contents of AeroAtlas-Apache.zip into a dedicated virtual host's document root. With mod_proxy and mod_proxy_http enabled, put these rules inside that virtual host. They assume the website is at the root of its origin.

```apache
ProxyRequests Off
ProxyPass "/data/" "http://127.0.0.1:8766/data/"
ProxyPass "/xyz/" "http://127.0.0.1:8766/xyz/"
ProxyPass "/aerial/" "http://127.0.0.1:8766/aerial/"
ProxyPass "/photo-date/" "http://127.0.0.1:8766/photo-date/"
ProxyPass "/airport/" "http://127.0.0.1:8766/airport/"
ProxyPass "/weather/winds" "http://127.0.0.1:8766/weather/winds"
ProxyPass "/library.json" "http://127.0.0.1:8766/library.json"
```

Use the serving Apache installation's config test before reloading. Verify the same JSON endpoints through Apache and test both globe views and a sectional. Keep port 8766 on loopback. Only explicit METAR and wind requests use live weather services. For fully offline operation export AEROATLAS_LIVE_METAR=0 and AEROATLAS_LIVE_WINDS=0 before starting Python.
