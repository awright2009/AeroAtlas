"""Build the local US waypoint index from the FAA NASR FIX CSV archive."""
import csv
import io
import json
from pathlib import Path
import sys
import zipfile


def build(archive, library):
    points = []
    with zipfile.ZipFile(archive) as z, z.open('FIX_BASE.csv') as data:
        for row in csv.DictReader(io.TextIOWrapper(data, encoding='latin1')):
            kind = row['FIX_USE_CODE'].strip()
            if row['COUNTRY_CODE'] != 'US' or kind not in {'WP', 'NRS', 'MW'}:
                continue
            points.append([row['FIX_ID'], float(row['LAT_DECIMAL']), float(row['LONG_DECIMAL']),
                           kind, row['CHARTS'], row['STATE_CODE']])
            cycle = row['EFF_DATE']
    if not points:
        raise ValueError('No FAA waypoints found')
    dest = Path(library)/'viewer/data/rnav.json'
    temp = dest.with_suffix('.tmp')
    temp.write_text(json.dumps(dict(cycle=cycle, points=points), separators=(',', ':')), encoding='utf8')
    temp.replace(dest)
    print(len(points), cycle, dest)


if __name__ == '__main__':
    build(*sys.argv[1:])