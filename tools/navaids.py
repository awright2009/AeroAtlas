"""Build the offline US NavAid index from an FAA NASR NAV CSV archive."""
import csv
import io
import json
from pathlib import Path
import sys
import zipfile

def build(archive, library):
    aids = []
    with zipfile.ZipFile(archive) as z, z.open('NAV_BASE.csv') as data:
        for row in csv.DictReader(io.TextIOWrapper(data, encoding='latin1')):
            if row['COUNTRY_CODE'] != 'US' or not row['NAV_STATUS'].startswith('OPERATIONAL'):
                continue
            kind = row['NAV_TYPE']
            freq = row['FREQ']
            if freq:
                freq += ' kHz' if 'NDB' in kind else ' MHz'
            aids.append(dict(code=row['NAV_ID'], name=row['NAME'], aid=kind,
                             lat=float(row['LAT_DECIMAL']), lon=float(row['LONG_DECIMAL']),
                             frequency=freq, channel=row['CHAN'], status=row['NAV_STATUS'],
                             cycle=row['EFF_DATE']))
    if not aids:
        raise ValueError('No operational US navaids found')
    dest = Path(library)/'viewer/data/navaids.json'
    temp = dest.with_suffix('.tmp')
    temp.write_text(json.dumps(aids, separators=(',', ':')), encoding='utf8')
    temp.replace(dest)
    print(len(aids), dest)

if __name__ == '__main__':
    build(*sys.argv[1:])