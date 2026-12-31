# ADS-B receivers and shared traffic

Open AeroAtlas in desktop Edge or Chrome on the computer with the receiver. Use [loopback](http://127.0.0.1/) or a trusted HTTPS site. An ordinary HTTP LAN address can display the map but cannot use WebUSB. See [WebUSB browser requirements](https://developer.mozilla.org/en-US/docs/Web/API/WebUSB_API).

1. Attach a 1090 MHz antenna and a supported RTL2832U stick. Close other apps using it, including rtl_adsb.
2. Select the radar icon in the header, then **Connect RTL-SDR**. Choose one receiver in the browser prompt. The filter accepts Realtek 0bda:2832 and 0bda:2838 with R820T family or R828D tuners. Windows needs a compatible USB driver such as WinUSB on interface 0. AeroAtlas does not install drivers.
3. Check the valid frame count. Only aircraft with a recent global airborne position appear on the map. The list also shows aircraft with partial data. Pan to the reception area yourself. Silhouettes rotate with ground track. TRK ? means the symbol is upright because track is unknown. Speed is in knots, and altitude is pressure altitude in feet when available.
4. Closing the panel keeps reception active and the radar button green. **Disconnect** clears the list, removes markers and releases USB. Leaving the page or unplugging also stops reception. The browser may remember device permission. Each new session still requires selection.

## Stratux over Wi-Fi

1. Start the local viewer and join the receiver's Wi-Fi network. Internet access is optional when the map library and viewer are installed locally.
2. Open the ADS-B panel, choose **Stratux · Wi-Fi**, and click **Connect Stratux**. The default is 192.168.10.1. Enter a different private IPv4 address with an optional port if configured. Allow local network access if prompted.
3. The tab opens one receive-only WebSocket to the receiver's [/traffic endpoint](https://github.com/cyoung/stratux/blob/master/main/managementinterface.go). It accepts text and binary JSON. A connected receiver may have no current contacts. If your HTTPS page blocks plain WebSockets, use the locally served HTTP viewer. No relay is required.
4. Disconnect before changing receiver. An interrupted connection clears the session. Reconnect manually.

In 3D, aircraft and selected trails follow each fix's reported pressure or GNSS altitude, scaled with the relief. These are display approximations. Pressure altitude can differ from geometric height. The overlay does not test terrain occlusion. Fixes without altitude appear in 2D only. A gap of 15 seconds or a missing altitude breaks the 3D trail. Aircraft orientation uses ground track when available and does not infer bank or pitch.

Run `node tools/test-stratux.mjs` for simulated reports and local endpoint checks.

## Scope and privacy

Reception runs in the current tab. USB decoding uses a dedicated worker. Only grant USB access to a trusted copy of the app.

On HTTPS sites with [sharing enabled](server/adsb/README.md), **Share aircraft when connected** defaults on. Uncheck it before connecting to keep reception local. The browser remembers your choice when local storage is available. Turning it off stops uploads. Existing public reports age out after 20 seconds without updates.

Once an aircraft moves plausibly, the tab streams fresh local aircraft positions about once per second. Reports include ICAO address, position, altitude, speed, track, fix age, altitude source, emitter category and squawk when available. Raw radio samples, receiver address, callsign and device GPS stay local. Public aircraft positions and their estimated center can reveal the approximate reception area. Other viewers can record them.

**Show shared traffic** starts on when the viewer opens, even without a receiver. Uncheck it to disconnect and hide shared aircraft. The display covers a 75 NM diameter centered on the map. The inspector shows squawk when reported. Browser uploads and subscriptions use separate persistent WebSockets. When idle, the viewer checks for other contributors every 20 seconds. Blue indicates shared traffic and purple indicates local reception. The browser remembers your choice when local storage is available. Local fixes take precedence. Shared aircraft never enter the upload path. A source is limited to 64 aircraft within 75 NM of the initial group's estimated center. A single outlier can suppress the entire group, including legitimate distant aircraft. Receivers sharing a public IP or IPv6 /64 share the same limits.

The USB receiver tunes 1090 MHz at 2 million complex samples per second and requests 40 dB gain. It checks direct DF17 frames with CRC, decodes identification, airborne barometric position (type codes 9–18 with Q-bit altitude when available) and ground velocity. Global CPR needs even and odd reports from the same address less than 10 seconds apart. Positions and motion expire after 15 seconds, aircraft after 60. Frame counts include other valid DF17 types. See [airborne position](https://mode-s.org/1090mhz/content/ads-b/3-airborne-position.html) and [velocity](https://mode-s.org/1090mhz/content/ads-b/5-airborne-velocity.html).

Experimental reception only. Frames may be missed, erroneous or spoofed. The USB decoder does not process surface positions, 978 MHz UAT or MLAT. Stratux supplies its own decoded reports. Do not use for navigation or collision avoidance.

## Implementation

Run `node tools/test-adsb.mjs` for synthetic IQ and reference frame tests. The WebUSB driver modules in `vendor/rtl-*.js` come from [@jtarrio/webrtlsdr](https://github.com/jtarrio/webrtlsdr) 3.0.7 with local imports and source map comments removed. See [Apache 2.0 license](vendor/rtl-LICENSE.txt). No npm install or remote scripts are needed for reception.

## Aircraft symbols

A static symbol index ships with the viewer. The tab loads the same file on connection regardless of the aircraft heard. The [FAA registry](https://www.faa.gov/licenses_certificates/aircraft_certification/aircraft_registry/releasable_aircraft_download) supplies the US Mode S address, aircraft type and engine class. Refresh it with `python tools/build-aircraft-types.py ReleasableAircraft.zip`. The symbol lookup uses four bits per address. A separate compressed registration index contains only hex address, N-number, model and year. Turboprops use propeller silhouettes. A multi-engine symbol represents two or more engines. These are category illustrations, not model identifications.

For unlisted addresses, [ADS-B emitter categories](https://mode-s.org/1090mhz/content/ads-b/2-identification.html) provide limited information such as light, large, rotorcraft or glider. An ordinary airplane represents unknown types. Registration changes, incorrect broadcasts and temporary addresses can lead to missing or incorrect symbols.

## Inspecting a target

Select an aircraft or a receiver list row. The gold line shows positions observed by this tab during this connection, sampled at most twice per second. Gaps of 15 seconds or longer start new segments. Closing details hides the trail. History remains in memory across temporary signal losses until disconnection, unplugging or page unload. Matching uses the reported ICAO address, which can change or be reused.

The aircraft panel reads a single static FAA index on first selection. This is the same file for every aircraft, with no per-target requests. Unknown registrations remain unavailable. Model names and year come from the registry. Callsign, vertical rate, track, pressure altitude and ground speed come from radio messages. UTC times are based on this computer's clock. Last-known coordinates and tracks can be stale.
