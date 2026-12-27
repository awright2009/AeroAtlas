"""Build local airport procedure files from an operator-supplied FAA CIFP archive."""
from collections import defaultdict, Counter
import json
from pathlib import Path
import sys
import zipfile


def coordinate(raw):
    if not raw or raw[0] not in 'NSEW' or not raw[1:].isdigit():
        raise ValueError(raw)
    value = int(raw[1:-6])+int(raw[-6:-4])/60+int(raw[-4:])/360000
    return round(value if raw[0] in 'NE' else -value, 7)


def location(record, start=32):
    return [coordinate(record[start+9:start+19]), coordinate(record[start:start+9])]


def write(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, separators=(',', ':')), encoding='utf8')
    tmp.replace(path)


def build(source, root, effective, expires):
    base = Path(root)/'viewer/data'
    out = base/'procedures'
    out.mkdir(exist_ok=True)
    with zipfile.ZipFile(source) as z:
        records = z.read('FAACIFP18').decode('latin1').splitlines()
    stations = {}
    airports = {}
    for s in records:
        if len(s) < 132 or s[0] != 'S':
            continue
        kind = 'P'+s[12] if s[4:6] == 'P ' else s[4:6]
        if kind not in ('EA','PC','PG','PA','D ','DB','PN'):
            continue
        try:
            xy = location(s, 55 if kind == 'D ' and s[32]==' ' else 32)
        except ValueError:
            continue
        owner = s[6:10] if kind.startswith('P') else ''
        ident = s[13:18].strip()
        region = s[19:21]
        if kind == 'PA':
            airports[owner.strip()] = (ident, xy)
            ident, region = owner.strip(), s[10:12]
        if kind == 'PG':
            region = s[10:12]
        stations[owner, kind, region, ident] = xy
    groups = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    misses = Counter()
    for s in records:
        if len(s) < 132 or s[0]!='S' or s[4:6]!='P ' or s[12] not in 'DF' or s[38] not in '01':
            continue
        airport, key, branch = s[6:10], s[12]+s[13:19].strip(), s[19]+s[20:26].strip()
        fix, kind = s[29:34].strip(), s[36:38]
        owner = airport if kind.startswith('P') else ''
        xy = stations.get((owner, kind, s[34:36], fix))
        if fix and xy is None:
            misses[kind] += 1
        # Keep the two altitude fields separate. Some are glidepath data.
        leg = dict(seq=s[26:29].strip(), fix=fix, xy=xy, path=s[47:49].strip(),
                   alt=s[84:89].strip(), alt2=s[89:94].strip(), rule=s[82].strip(),
                   speed=s[99:102].strip(), course=s[70:74].strip(),
                   turn=s[43].strip(), missed=s[41]=='M')
        groups[airport.strip()][key][branch].append({k:v for k,v in leg.items() if v})
    matched = {}
    lids = {lid:code for code,(lid,xy) in airports.items() if lid}
    for a in json.loads((base/'airports.json').read_bytes()):
        if len(a)<11:
            continue
        code = a[0]
        site = code if code in airports else lids.get(a[9])
        if site not in groups:
            continue
        lon, lat = airports[site][1]
        if abs(a[2]-lat)>.05 or abs(a[3]-lon)>.06:
            continue
        procedures = groups[site]
        matched[code] = [sum(k.startswith(prefix) for k in procedures) for prefix in 'FD']
        write(out/(code+'.json'), procedures)
    write(out/'index.json', dict(effective=effective,expires=expires,airports=matched))
    print(len(matched), 'airports', list(map(sum,zip(*matched.values()))), 'unresolved',misses)


if __name__ == '__main__':
    build(*sys.argv[1:])