"""Build local airport layers from the OurAirports CSV pair and OpenFreeMap planet MBTiles."""

import argparse
import csv
import gzip
import json
import math
import re
import shutil
import sqlite3
import time
import traceback
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

from mapbox_vector_tile.decoder import TileData
from shapely import prepare
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Point, box, mapping, shape
from shapely.ops import linemerge, transform, unary_union


def configure(library, csv_folder):
    global root, data, inputs
    root = library.resolve()
    data = root / "viewer/data/cultural"
    inputs = csv_folder


@lru_cache(maxsize=1)
def database():
    return sqlite3.connect((root / "data/world.mbtiles").as_uri() + "?mode=ro&immutable=1", uri=True)


@lru_cache(maxsize=64)
def tilebytes(x, y):
    # XYZ counts downward from the north. MBTiles rows count upward from the south.
    row = (
        database()
        .execute(
            "SELECT tile_data FROM tiles WHERE zoom_level=14 AND tile_column=? AND tile_row=?",
            (x % 16384, 16383 - y),
        )
        .fetchone()
    )
    if row:
        return gzip.decompress(row[0])


def save(p, d):
    if shutil.disk_usage(root).free < 2 * 1024**3:
        raise RuntimeError("G reserve")
    t = p.with_suffix(p.suffix + ".tmp")
    t.write_text(json.dumps(d, separators=(",", ":"), allow_nan=False))
    for _ in range(10):
        try:
            t.replace(p)
            return
        except PermissionError:
            time.sleep(0.15)
    t.replace(p)


def pieces(g):
    if g.is_empty:
        return
    if hasattr(g, "geoms"):
        for sub in g.geoms:
            yield from pieces(sub)
    else:
        yield g


def build(code, j):
    """Clip local vector tiles to the airfield and write one self-contained GeoJSON layer."""
    x, y, u, v = j["window"]
    m = j["scale"] / 256

    def pt(lon, lat):
        return ((lon + 180) / 360 * 65536 - x) * 256, (
            (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 32768 - y
        ) * 256

    def ll(a, b):
        return round((x + a / 256) * 360 / 65536 - 180, 8), round(
            math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + b / 256) / 65536)))), 8
        )

    center = Point([(j["center"][0] - x) * 256, (j["center"][1] - y) * 256])
    clip = box(0, 0, (u - x + 1) * 256, (v - y + 1) * 256)
    layers = defaultdict(list)
    tiles = []
    for a in range(x // 4, u // 4 + 1):
        for b in range(y // 4, v // 4 + 1):
            raw = tilebytes(a, b)
            if not raw:
                continue
            tile = TileData(raw, default_options={"y_coord_down": True})
            for i in reversed(range(len(tile.tile.layers))):
                if tile.tile.layers[i].name not in ("building", "aeroway"):
                    del tile.tile.layers[i]
            for layer in tile.tile.layers:
                if layer.name == "building":
                    tiles.append((a, b, layer))
            for i in reversed(range(len(tile.tile.layers))):
                if tile.tile.layers[i].name != "aeroway":
                    del tile.tile.layers[i]
            layer = tile.get_message().get("aeroway", {})
            for f in layer.get("features", []):
                scale = 1024 / layer["extent"]
                g = affine_transform(
                    shape(f["geometry"]), [scale, 0, 0, scale, (4 * a - x) * 256, (4 * b - y) * 256]
                )
                if not g.is_valid:
                    g = g.buffer(0)
                p = f["properties"]
                for sub in pieces(g.intersection(clip)):
                    layers[p["class"]].append((sub, str(p.get("ref", "")).strip()))
    features = []
    runway_source = "OurAirports"
    osm = "OpenStreetMap via OpenFreeMap"

    def add(kind, g, src=osm, **props):
        for sub in pieces(g):
            if sub.geom_type not in ("Point", "Polygon", "LineString"):
                continue
            feat = transform(ll, sub.simplify(0.25, preserve_topology=True))
            if feat.is_valid and not feat.is_empty:
                features.append(
                    {
                        "type": "Feature",
                        "id": len(features) + 1,
                        "geometry": mapping(feat),
                        "properties": dict(kind=kind, source=src, **props),
                    }
                )

    by = defaultdict(list)
    for rw, end, lon, lat in j["ends"]:
        by[rw].append((end, pt(lon, lat)))
    paths = []
    for rw, ends in by.items():
        if len(ends) < 2:
            add("pad", Point(ends[0][1]), runway_source, name=rw)
            continue
        line = LineString([p for _, p in ends])
        paths.append(line)
        add("runway", line, runway_source, name=rw)
        for label, p in ends:
            add("end", Point(p), runway_source, name=label)
        if not j["catalog"]:
            a, b = line.coords[0], line.coords[-1]
            dx, dy = (b[0] - a[0]) / line.length, (b[1] - a[1]) / line.length
            width = j["widths"].get(rw, 0)
            if width:
                from shapely.geometry import Polygon

                def side(q, k, dx=dx, dy=dy):
                    return q[0] - dy * k, q[1] + dx * k

                h = width * 0.1524 / m
                add(
                    "runwaySurface",
                    Polygon([side(a, h), side(b, h), side(b, -h), side(a, -h)]),
                    runway_source,
                    name=rw,
                    width_ft=width,
                )
            inset = min(0.19 * line.length, max(65, width * 0.61) / m)
            for i, (label, _) in enumerate(ends):
                if label:
                    add(
                        "runwayNumber",
                        line.interpolate(inset if i == 0 else line.length - inset),
                        runway_source,
                        name=label,
                        heading=(math.degrees(math.atan2(dx, -dy)) + 180 * i) % 360,
                    )
    mapped = [g for g, _ in layers["aerodrome"] if g.geom_type == "Polygon"]
    if not paths and j.get("category") == "Paved":
        near = [
            g
            for g, _ in layers["runway"]
            if g.geom_type == "LineString" and g.distance(center) < 260 / m
        ]
    else:
        near = []
    footprint = unary_union(paths + near + [center])
    candidates = [
        g
        for g in pieces(unary_union(mapped))
        if g.distance(footprint) < 120 / m and g.area > 3000 / m**2
    ]
    if candidates:
        boundary = unary_union(candidates)
        add("boundary", boundary)
    else:
        boundary = footprint.convex_hull.buffer(440 / m).intersection(clip)
        add(
            "boundary",
            boundary,
            "Estimated study area around OurAirports position and runway ends",
            estimated=True,
        )
    area = boundary.buffer(4 / m)
    prepare(area)
    for g, ref in layers["runway"]:
        if g.geom_type == "LineString" and not paths and area.intersects(g):
            add("runway", g.intersection(area), name=ref)
    for kind in ["helipad", "apron", "gate"]:
        for g, ref in layers[kind]:
            if area.intersects(g) and g.geom_type in ("Polygon", "Point"):
                add(kind if g.geom_type == "Polygon" or kind == "gate" else "pad", g, name=ref)
    taxi = defaultdict(list)
    for g, ref in layers["taxiway"]:
        if g.geom_type == "LineString" and area.intersects(g):
            for seg in pieces(g.intersection(area)):
                if seg.geom_type == "LineString":
                    taxi[ref].append(seg)
    nodes = Counter()
    for ref, lines in taxi.items():
        merged = unary_union(lines)
        if merged.geom_type == "MultiLineString":
            merged = linemerge(merged)
        for seg in pieces(merged):
            if seg.length > 1:
                add("taxiway", seg, **({"name": ref} if ref else {}))
    for seg in pieces(unary_union([p for ls in taxi.values() for p in ls])):
        if seg.geom_type == "LineString" and seg.length > 1:
            nodes.update([seg.coords[0], seg.coords[-1]])
    for p, n in nodes.items():
        if n >= 3:
            add("junction", Point(p), "Derived from mapped taxiways")
    from shapely import contains_xy

    near = area.buffer(350 / m)
    prepare(near)
    roofs = []
    for a, b, layer in tiles:
        scale = 1024 / layer.extent
        dx = (4 * a - x) * 256
        dy = (4 * b - y) * 256
        if not area.intersects(box(dx, dy, dx + 1024, dy + 1024)):
            continue
        tile = TileData(b"", default_options={"y_coord_down": True})
        tile.tile.layers.add().CopyFrom(layer)
        for f in tile.get_message()["building"]["features"]:
            geo = f["geometry"]
            if geo["type"] not in ("Polygon", "MultiPolygon"):
                continue
            for rings in [geo["coordinates"]] if geo["type"] == "Polygon" else geo["coordinates"]:
                if not rings or not rings[0]:
                    continue
                i, k = rings[0][0]
                if not contains_xy(near, dx + i * scale, dy + k * scale):
                    continue
                g = affine_transform(
                    shape({"type": "Polygon", "coordinates": rings}), [scale, 0, 0, scale, dx, dy]
                )
                if not g.is_valid:
                    g = g.buffer(0)
                if area.contains(g.representative_point()):
                    roofs.append(g)
    for g in pieces(unary_union(roofs)):
        if g.geom_type == "Polygon" and g.area > 4:
            add("roof", g, height_m=6, height_source="assumed")
    counts = Counter(f["properties"]["kind"] for f in features)
    if not counts["runway"]:
        return None
    fc = {
        "type": "FeatureCollection",
        "airport": code,
        "attribution": "© OpenStreetMap contributors ODbL, OpenFreeMap, OurAirports. Automated extraction, approximate, not for navigation.",
        "state": j["state"],
        "category": j["category"],
        "features": features,
    }
    fc["dataset"] = "world-paved-v1"
    fc["window"] = j["window"]
    fc["name"] = j["name"]
    fc["country"] = j["country"]
    save(data / (code + ".geojson"), fc)
    return {
        "window": j["window"],
        "state": j["state"],
        "category": j["category"],
        "counts": counts,
        "named": sum(
            bool(f["properties"].get("name")) and f["properties"]["kind"] == "taxiway" for f in features
        ),
        "estimated": not candidates,
    }


def xy(lon, lat):
    return ((lon + 180) / 360 * 65536, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 32768)


def records(name):
    with open(inputs / (name + ".csv"), encoding="utf-8-sig") as f:
        yield from csv.DictReader(f)


def jobs():
    """Match open paved runways to viewer codes, then bound each site in XYZ zoom 16 tiles."""
    airports = {
        a["ident"]: a
        for a in records("airports")
        if a["type"] in ("small_airport", "medium_airport", "large_airport")
    }
    index = json.loads((data.parent / "airports.json").read_bytes())
    positions = {k: (lat, lon) for k, _, lat, lon, *_ in index}
    us = {a[9]: a[0] for a in index if len(a) > 9 and a[9]}
    catalog = json.loads((data.parent / "runways.json").read_bytes())
    grouped = defaultdict(list)
    for row in records("runways"):
        ident = row["airport_ident"]
        if ident not in airports or row["closed"] != "0":
            continue
        if not re.search(
            r"\b(ASP|ASPH|ASPHALT|ASPHALTE|ASPHALTIC|ASPHALTUM|CON|CONC|CONCRETE|CEMENT|BIT|BITUM|BITUMEN|BITUMINOUS|MACADAM|TARMAC|PAVED|PAV|PEM|PCC|BETON|AC|BLK|BRICK|COBBLESTONE|TAR)\b",
            row["surface"].upper(),
        ):
            continue
        grouped[ident].append(row)
    for ident in sorted(
        grouped,
        key=lambda i: (
            i not in ("VNLK", "EGLL", "RJTT", "YSSY", "PHNL", "PANC", "FAOR", "SBGR", "CYYZ"),
            airports[i]["type"],
            i,
        ),
    ):
        a = airports[ident]
        code = us.get(a["local_code"], ident) if a["iso_country"] == "US" else ident
        if not re.fullmatch("[A-Za-z0-9_-]{2,18}", code) or re.fullmatch(
            "AUX|CON|PRN|NUL|COM[1-9]|LPT[1-9]", code.upper()
        ):
            continue
        lat, lon = float(a["latitude_deg"]), float(a["longitude_deg"])
        if abs(lat) > 85:
            continue
        if code in positions and math.dist(positions[code], (lat, lon)) > 0.15:
            print("code conflict", code, ident)
            continue
        x, y = xy(lon, lat)
        scale = 40075016.686 * math.cos(math.radians(lat)) / 65536
        pts = [(x, y)]
        ends = []
        widths = {}
        radius = 540
        for row in grouped[ident]:
            length = float(row["length_ft"] or 0) * 0.3048
            pair = []
            for k in ("le_", "he_"):
                if not row[k + "latitude_deg"] or not row[k + "longitude_deg"]:
                    continue
                q = (float(row[k + "longitude_deg"]), float(row[k + "latitude_deg"]))
                if abs(q[1]) > 85 or abs(q[0]) > 180 or math.dist(xy(*q), (x, y)) * scale > 11000:
                    continue
                pair.append((row[k + "ident"], *q))
            if len(pair) != 2 or math.dist(xy(*pair[0][1:]), xy(*pair[1][1:])) * scale < 40:
                radius = max(radius, min(4000, length * 0.65 + 380))
                continue
            rw = "/".join(p[0] for p in pair)
            if rw in widths:
                continue
            width = float(row["width_ft"] or 0)
            widths[rw] = width if 0 < width <= 1000 else 0
            for p in pair:
                ends.append([rw, *p])
                pts.append(xy(*p[1:]))
        xs, ys = zip(*pts)
        pad = radius / scale
        win = [math.floor(v) for v in (min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad)]
        yield (
            code,
            {
                "window": win,
                "category": "Paved",
                "name": a["name"],
                "country": a["iso_country"],
                "state": a["iso_region"],
                "center": (x, y),
                "ends": ends,
                "widths": widths,
                "scale": scale,
                "catalog": code in catalog,
            },
        )


def main(options):
    configure(options.library, options.csv_folder)
    manifest = data / "paved.json"
    before = json.loads(manifest.read_bytes())
    sites = before["sites"]
    queue = {}
    for code, j in jobs():
        path = data / (code + ".geojson")
        if code in sites and path.is_file():
            continue
        if path.exists():
            item = json.loads(path.read_bytes())
            if item.get("dataset") == "world-paved-v1":
                sites[code] = {
                    "window": item["window"],
                    "counts": Counter(f["properties"]["kind"] for f in item["features"]),
                    "dataset": "world-paved-v1",
                }
            continue
        queue[code] = j
    print(
        "existing index",
        len(sites),
        "new candidates",
        len(queue),
        "with endpoints",
        sum(bool(j["ends"]) for j in queue.values()),
        flush=True,
    )
    if options.scan:
        return
    backup = root / "sources/paved-before-world-v1.json"
    backup.parent.mkdir(exist_ok=True)
    if not backup.exists():
        shutil.copyfile(manifest, backup)
    if not queue:
        save(manifest, {"total": len(sites), "sites": sites})
    review = {}
    pending = list(queue)
    start = time.time()
    with ProcessPoolExecutor(options.workers, initializer=configure, initargs=(root, inputs)) as pool:
        for k in range(0, len(pending), 32):
            batch = {c: pool.submit(build, c, queue[c]) for c in pending[k : k + 32]}
            for code, task in batch.items():
                try:
                    item = task.result()
                    if item:
                        sites[code] = {
                            "window": item["window"],
                            "counts": item["counts"],
                            "estimated": item["estimated"],
                            "dataset": "world-paved-v1",
                        }
                    else:
                        review[code] = "No mapped runway or usable endpoints"
                except Exception as e:
                    if "reserve" in str(e):
                        raise
                    review[code] = str(e)
                    traceback.print_exc()
            left = len(queue) - k - len(batch)
            save(manifest, {"total": len(sites) + left, "sites": sites})
            save(root / "sources/world-paved-review.json", review)
            print(
                "published",
                len(sites),
                "remaining",
                left,
                "review",
                len(review),
                "seconds",
                round(time.time() - start),
                flush=True,
            )
    print("complete")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("library", type=Path, help="Unpacked AeroAtlas library")
    parser.add_argument(
        "csv_folder", type=Path, help="Directory containing airports.csv and runways.csv"
    )
    parser.add_argument("--scan", action="store_true", help="Only count eligible airports")
    parser.add_argument("--workers", type=int, choices=range(1, 9), default=4)
    main(parser.parse_args())
