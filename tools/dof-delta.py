"""Package only new DOF content since an optional saved index. Never remove old tiles."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import zipfile


def package(root, output, previous=None):
    index = 'viewer/data/dof/index.json'
    raw = (root/index).read_bytes()
    active = json.loads(raw)
    prior = json.loads(previous.read_bytes()) if previous else {}
    if prior and (prior['base'] != active['base'] or prior['schema'] != active['schema']):
        raise ValueError('Incompatible base')
    before = set(prior.get('tiles', {}).values())
    after = set(active['tiles'].values())
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as z:
        for key in sorted(after-before):
            if not re.fullmatch('[0-9a-f]{64}', key):
                raise ValueError('Invalid tile key')
            rel = f'viewer/data/dof/tiles/{key}.json'
            data = (root/rel).read_bytes()
            if hashlib.sha256(data).hexdigest() != key:
                raise ValueError('Tile failed validation: '+rel)
            z.writestr(rel, data)
        z.writestr(index, raw)
    print(len(after-before), 'tiles included,', len(before-after), 'orphaned, index last')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('root', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--previous', type=Path)
    args = parser.parse_args()
    package(args.root, args.output, args.previous)
