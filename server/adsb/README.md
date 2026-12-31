# Shared traffic service

Use one process per site. The pool is public and unverified. Never rely on it for navigation or separation.

## Install on a direct Apache HTTPS origin

From this directory, set ORIGIN to the viewer's exact HTTPS origin without a trailing slash. These commands assume the Apache group is apache.

```sh
python3 -m unittest test_feed
sudo python3 -m venv /opt/atlas-adsb/venv
sudo /opt/atlas-adsb/venv/bin/pip install --require-hashes -r requirements.txt
sudo install -m 644 feed.py httpd.inc /opt/atlas-adsb/
sudo install -m 644 atlas-adsb.service /etc/systemd/system/
printf 'ATLAS_ORIGIN=%s\n' "${ORIGIN:?set the viewer origin}" | sudo tee /etc/atlas-adsb.env
sudo systemctl daemon-reload
sudo systemctl enable --now atlas-adsb
```

Load proxy, proxy_http, headers, reqtimeout and setenvif. Add `Include /opt/atlas-adsb/httpd.inc` once inside the HTTPS virtual host. Apply `env=!atlas_no_access_log` to its access log directive and check any inherited logs. Review request timeouts for other endpoints on that host. Run `sudo httpd -t && sudo systemctl reload httpd`. Check `curl -fsS "$ORIGIN/api/adsb"` before adding `export const shareTraffic = true` to the deployed config.js alongside dataRoot. Preserve this setting when replacing the viewer. Remove the flag to disable both controls. Restart only atlas-adsb after changing feed.py.

## Protocol and limits

Use Apache 2.4.47+ with WebSocket upgrade support. Connect over WSS to `/api/adsb/upload` or `/api/adsb/watch`. First send a random 32-character lowercase hexadecimal session ID as a text frame. Use the same ID on both sockets. Upload one NDJSON batch per second and read the numeric status reply after each batch. Closing the upload socket withdraws the batch. The watch socket sends changed snapshots at most twice per second, excludes the same session and its ICAOs, and closes when no other tracks remain. While idle, GET /api/adsb with X-Atlas-Session set to that ID returns only a boolean. The map center stays in the browser.

Each peer can have one publisher and four watchers, with 40 active sockets overall. Uploads allow 1.25 batches per second with burst 3. Existing POST senders retain their separate limits. Run `python -m unittest test_feed test_stream` with the installed dependencies on Linux.

Legacy clients POST application/x-ndjson to /api/adsb with one array per aircraft per line. Fields are ICAO hex, longitude, latitude, feet, knots, true track degrees, age in milliseconds, GNSS altitude boolean and emitter category. A tenth optional field is a four-digit octal squawk string or null. The first batch is pending (202). A subsequent plausible movement confirms publication (204). Empty POST withdraws the group. Invalid track batches drop the group and trigger a 60-second cooldown. GET returns groups of estimated center and aircraft histories.

The center is the initial mean latitude and circular mean longitude. A source may report 64 aircraft within 75 NM. Requests are capped at 12 KiB. The pool holds 64 groups, 384 aircraft total, eight points per aircraft and up to 60 seconds of history. Tracks expire after 20 seconds without a fresh position. No feed files are written.

Apache replaces the peer header with the connection address. Each process uses a random HMAC-SHA256 key to group IPv4 addresses and IPv6 /64 prefixes. Restarting clears the key and pool. Do not put a proxy in front without revisiting source identification. Apache error logs and infrastructure may still contain addresses.

Each source can burst four requests per method, then refill one POST every four seconds and one GET every two seconds. Global buckets allow 20 requests per second per method with burst 40. Up to 2,048 source buckets are retained for 90 seconds after use. The service has an 80 MiB memory limit and 30% of one CPU. These controls cannot authenticate aircraft, prevent distributed bandwidth exhaustion or bound Apache's own logs. Monitor those separately.
