import datetime
import json
from pathlib import Path
import runpy
import tempfile
import zipfile

build = runpy.run_path(str(Path(__file__).with_name('build-dof.py')))['build']
package = runpy.run_path(str(Path(__file__).with_name('dof-delta.py')))['package']
row = '01-001307 O US AL DAUPHIN ISLAND   30 10 45.00N 088 04 39.00W RIG                1 00236 00241 R 5 D M 1990ASO01578OE C 2014138 '
second = row.replace('001307','001308').replace('088','102')
with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    def cycle(rows, date):
        with zipfile.ZipFile(root/'test.zip','w') as z:
            z.writestr('DOF.DAT','  CURRENCY DATE = 11/22/26\nA\nB\nC\n'+'\n'.join(rows))
        build(root/'test.zip', root, datetime.date.fromisoformat(date), 'v0.1.0')
    index = root/'viewer/data/dof/index.json'
    cycle([row,second],'2026-11-24')
    summary = json.loads(index.read_bytes())
    assert summary['bands'] == {'0': 2}
    assert all(value == [0] for value in summary['tileBands'].values())
    initial = next(root.glob('history/*/index.json'))
    assert initial.read_bytes() == index.read_bytes()
    cycle([second,row.replace('00241','00242')],'2027-01-19')
    assert len(list(index.parent.glob('tiles/*.json'))) == 3
    package(root,root/'first.zip',initial)
    with zipfile.ZipFile(root/'first.zip') as z:
        assert len(z.namelist()) == 2
        assert json.loads(z.read(z.namelist()[0]))[0][4:6] == [236,242]
    cycle([second],'2027-03-16')
    assert json.loads(index.read_bytes())['count'] == 1
    assert len(list(index.parent.glob('tiles/*.json'))) == 3
    try:
        cycle([row,row],'2027-05-11')
        raise AssertionError('Duplicate accepted')
    except ValueError:
        assert json.loads(index.read_bytes())['count'] == 1
