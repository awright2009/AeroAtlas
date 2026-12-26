import assert from 'node:assert/strict'
globalThis.location={href:'http://localhost/'}
const {geometry,favored}=await import('../runways.js')
const rows=[['17L/35R',[-97,33],[-97,32.97],150,[180,0],152],
            ['17R/35L',[-97.1,33],[-97.1,32.97],150,[180,0],93]]
assert.deepEqual(favored(rows,'KDFW 18015G21KT',1),['17L','17R'])
assert.deepEqual(favored(rows,'KDFW 36015KT',1),['35R','35L'])
for(const wind of ['VRB06KT','00000KT','18003KT','18010KT 140V220','/////KT','09012KT'])
 assert.deepEqual(favored(rows,wind,1),[])
assert.deepEqual(favored(rows,'18012KT',91),[])
const features=geometry(rows,'KDFW')
const surfaces=features.filter(f=>f.properties.kind==='runwaySurface')
assert.deepEqual(surfaces.map(f=>f.properties.width_ft),[152,150])
assert.equal(features.filter(f=>f.properties.kind==='runwayNumber').length,4)
const mixed=[...rows,['13/31',[-97,33],[-96.98,32.98],100,[135,315],null]]
assert.deepEqual(favored(mixed,'18012KT',1),['17L','17R','13'])
assert.deepEqual(favored(mixed,'36012KT',1),['35R','35L','31'])
assert.deepEqual(favored(mixed,'09012KT',1),['13'])
assert.deepEqual(favored(mixed,'22512KT',1),['17L','17R'])
console.log('Runway tests passed')