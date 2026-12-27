# FAA obstacle overlay for v0.1.0

Use the [FAA Digital Obstacle File](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/) nationwide ZIP and [record layout](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/media/DOF_README_05-21-2026.pdf). The first overlay uses DOF_261122.zip, current through November 22, 2026 and published November 24. The full DOF.DAT is authoritative for each import. Coverage outside the US is limited. This is a dated visualization, unsuitable for navigation or clearance decisions.

Map layers → FAA obstacles is checked on startup. Expand Height above ground (AGL) to toggle populated 1,000 ft intervals. Heights below 1,000 ft are hidden by default. Empty bands are omitted. Markers start at zoom 9. Labels at zoom 11 show top elevation in feet MSL and height above ground in parentheses. Orange with a question mark indicates an unverified FAA record, blue indicates verified. The foot of each symbol marks its position. Short chevrons are below 1,000 ft AGL and spires start at 1,000 ft. Paired symbols indicate multiple structures. A starburst denotes high-intensity lighting (H or S). Windmills have three blades. These are an approximation of the [FAA sectional legend](https://aeronav.faa.gov/user_guide/cug-complete_20250220.pdf#page=33). Click a marker to inspect the identifier, location, heights and raw lighting and accuracy codes. A marker can represent several structures. Reload after installing a new cycle.

## Install over the tagged release

Keep the data and web archives separate. Extract the DOF data ZIP at the library root, alongside data and viewer. For a separate overlay instead, extract it in its own directory and set AEROATLAS_DOF_ROOT to this directory on the updated Python server. AEROATLAS_ROOT continues to point at the original library. The original tagged server can serve the merged data from viewer/data/dof without changing Python. The index must be installed after its tiles. Restart the service if changing environment variables.

Extract the web patch over the static Apache website. It adds obstacles.js and replaces app.js, style.css and index.html. Keep your existing config.js. Update only from v0.1.0 or an equivalent tree. Use the full new static bundle for a fresh site. No additional external requests are used.

## Build the next cycle

Use Python 3.11 or newer. Keep a separate output folder per base release. Replace the date and ZIP for each publication.

```sh
python3 tools/build-dof.py sources/DOF_261122.zip updates/v0.1.0 --release 2026-11-24
python3 tools/dof-delta.py updates/v0.1.0 DOF-from-v0.1.0.zip
python3 tools/dof-delta.py updates/v0.1.0 DOF-incremental.zip --previous updates/v0.1.0/history/PREVIOUS_VERSION/index.json
```

Without --previous the ZIP contains all current DOF tiles needed on top of v0.1.0. For an incremental patch use the exact previous index installed on the recipient. The history directory stores immutable index snapshots and a delta.json recording tile additions and orphan candidates. Keep orphan files for rollback. The current index alone determines which content is loaded. Restore an older index to roll back. Do not mirror with deletion.

The index maps zoom-8 XYZ x/y strings to SHA-256 digests. Each tiles/DIGEST.json contains sorted rows of OAS ID, longitude, latitude, obstacle type, AGL feet, MSL feet, verification code, lighting code, horizontal accuracy, vertical accuracy, quantity, city, state and country. Signed decimal degrees and signed elevations are retained. The original archive hash is in the index.
