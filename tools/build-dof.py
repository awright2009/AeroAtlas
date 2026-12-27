"""Build a versioned, additive FAA DOF overlay for an unpacked library."""
import argparse
import collections
import datetime
import hashlib
import json
import math
from pathlib import Path
import shutil
import zipfile

ZOOM = 8


def coordinate(field, positive, negative):
    degrees, minutes, seconds = map(float, field[:-1].split())
    if not (0 <= minutes < 60 and 0 <= seconds < 60 and field[-1] in (positive, negative)):
        raise ValueError(field)
    return round((degrees + minutes/60 + seconds/3600) * (1 if field[-1] == positive else -1), 7)


def parse(row):
    if len(row) < 127 or row[10] not in 'OU':
        raise ValueError(row)
    lat = coordinate(row[35:47], 'N', 'S')
    lon = coordinate(row[48:61], 'E', 'W')
    if abs(lat) > 85.05112878 or abs(lon) > 180:
        raise ValueError(row)
    return [row[:9], lon, lat, row[62:80].strip(), int(row[83:88]), int(row[89:94]),
            row[10], row[95], row[97], row[99], int(row[80:82]), row[18:34].strip(),
            row[15:17].strip(), row[12:14].strip()]


def tile(lon, lat):
    n = 1 << ZOOM
    x = int((lon + 180) / 360 * n) % n
    y = math.floor((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * n/2)
    return f'{x}/{y}'


def encode(obj):
    return json.dumps(obj, separators=(',', ':'), sort_keys=True, allow_nan=False).encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def publish(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and path.read_bytes() == data:
        return
    tmp = path.with_suffix(path.suffix+'.part')
    tmp.write_bytes(data)
    tmp.replace(path)


def build(archive, output, release, base):
    output.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(output).free < 2*1024**3:
        raise RuntimeError('Insufficient space for update and reserve')
    groups = collections.defaultdict(list)
    seen = set()
    with zipfile.ZipFile(archive) as z, z.open('DOF.DAT') as f:
        date = datetime.datetime.strptime(next(f).decode().split('=')[1].strip(), '%m/%d/%y').date()
        for _ in range(3):
            next(f)
        for line in f:
            row = parse(line.decode('latin1').rstrip('\r\n'))
            if row[0] in seen:
                raise ValueError('Duplicate OAS ID '+row[0])
            seen.add(row[0])
            groups[tile(*row[1:3])].append(row)
    if not seen or date > release:
        raise ValueError('Check archive and release date')
    root = output/'viewer/data/dof'
    current = root/'index.json'
    prior = json.loads(current.read_bytes()) if current.exists() else {}
    if prior and (prior['base'] != base or prior['release'] > str(release)):
        raise ValueError('Wrong base or older release')
    index = dict(schema=1, base=base, release=str(release), currency=str(date), zoom=ZOOM,
                 count=len(seen), archive=archive.name, sha256=digest(archive.read_bytes()), tiles={}, bands=collections.Counter(), tileBands={})
    for key, rows in sorted(groups.items()):
        counts = collections.Counter(row[4] // 1000 for row in rows)
        index['bands'].update(counts)
        index['tileBands'][key] = sorted(counts)
        data = encode(sorted(rows))
        h = digest(data)
        publish(root/'tiles'/(h+'.json'), data)
        index['tiles'][key] = h
    raw = encode(index)
    version = str(release)+'-'+digest(raw)[:12]
    history = output/'history'/version
    if prior != index:
        before = set(prior.get('tiles', {}).values())
        after = set(index['tiles'].values())
        delta = dict(base=base, version=version, previous=digest(encode(prior)) if prior else None,
                     add=['viewer/data/dof/tiles/'+h+'.json' for h in sorted(after-before)],
                     overwriteLast='viewer/data/dof/index.json',
                     orphan=['viewer/data/dof/tiles/'+h+'.json' for h in sorted(before-after)])
        publish(history/'index.json', raw)
        publish(history/'delta.json', encode(delta))
        publish(current, raw)
    print(version, len(seen), 'obstacles in', len(groups), 'tiles')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('archive', type=Path)
    ap.add_argument('output', type=Path)
    ap.add_argument('--release', required=True, type=datetime.date.fromisoformat)
    ap.add_argument('--base', default='v0.1.0')
    args = ap.parse_args()
    build(args.archive, args.output, args.release, args.base)
