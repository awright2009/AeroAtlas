import assert from 'node:assert/strict'
import {profile,crossings,conflicts,avoid} from '../profile.js'
const route=[{lon:-99,lat:33},{lon:-98,lat:33}]
const leg=profile(route,[3500])[0]
const box=(w,e)=>[[w,32],[w,34],[e,34],[e,32],[w,32]]
const sector={w:-98.6,e:-98.5999,s:32,n:34,p:{kind:'C',base:'SFC',lo:0,hi:4500,top:'MSL'},poly:[box(-98.6,-98.5999)]}
const hits=crossings(leg,[sector])
assert.equal(conflicts(leg,hits).length,1)
assert.deepEqual(avoid(route,[3500],[false],[hits],[[{t:.5,ft:500}]]),[5500])
assert.deepEqual(avoid(route,[3500],[true],[hits],[[]]),[3500])
assert.deepEqual(avoid(route,[3500],[false],[hits],[null]),[3500])
assert.deepEqual(avoid(route,[3500],[false],[hits.map(h=>({...h,p:{...h.p,hi:11000}}))],[[]]),[3500])
const hole={...sector,poly:[box(-98.9,-98.1),box(-98.8,-98.2)]}
assert.equal(crossings(leg,[hole]).length,2)
const climb=profile([{...route[0],ft:500},route[1]],[5500])[0]
assert.equal(climb.at(0).ft,500)
assert.equal(climb.at(.5).ft,5500)
assert.equal(conflicts(climb,[{p:sector.p,from:0,to:.05}]).length,1)
assert.equal(conflicts(climb,hits).length,0)
console.log('Vertical profile and shelf tests passed')