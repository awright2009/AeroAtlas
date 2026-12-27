import assert from 'node:assert/strict'
import {signed,variationCache} from '../flight.js'
import {sheets} from '../navprint.js'
assert.deepEqual([2,-2,0,-.001,null].map(x=>signed(x)),['+2.0','-2.0','0.0','0.0','—'])
let calls=0
const factory=()=>({point:()=>({decl:++calls})})
const cache=variationCache(factory),route=[{lat:31,lon:-97}]
const read=(row={},date='2027-01-01',refresh=false)=>cache(route,[row],3500,new Date(date),refresh)[0].variation
assert.equal(read(),1)
assert.equal(read(),1)
assert.equal(read({alt:5000}),2)
assert.equal(read({},'2027-01-02'),3)
assert.equal(read({variation:0},undefined,true),0)
assert.equal(read({},undefined,true),4)
assert.equal(read({},'2030-01-01'),undefined)
const html=sheets(String,Array.from({length:10},(_,i)=>({code:'FIX'+i})),Array(9).fill({}),{}, {},null,[],{})
assert.equal(html.match(/<section>/g).length,2)
assert.equal(html.match(/>FIX8<\/th>/g).length,2)
assert.match(html,/<th rowspan="2">FIX0.*?class="cap"><\/td><\/tr><tr><td rowspan="2">/)
