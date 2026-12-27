import assert from 'node:assert/strict'
import {performance,types,instants,stamp,aloft,wall} from '../planning.js'
import {calculate} from '../flight.js'
const tz='America/Chicago'
assert.equal(stamp(instants('2026-07-01T21:30',tz)[0]),'2026-07-02 02:30Z')
assert.equal(stamp(instants('2026-12-31T23:30',tz)[0]),'2027-01-01 05:30Z')
assert.equal(instants('2026-03-08T02:15',tz).length,0)
assert.deepEqual(instants('2026-11-01T01:30',tz).map(stamp),['2026-11-01 06:30Z','2026-11-01 07:30Z'])
assert.equal(wall(Date.parse('2026-07-02T07:00Z'),'America/Phoenix'),'2026-07-02T00:00')
const sample=[[3000,1,-10,8],[6000,-1,-10,2]]
assert.deepEqual(aloft(sample,4500),{wind:19.4,from:0,temp:5})
assert.equal(aloft(sample,1000),undefined)
assert.equal(aloft([[10,1,0,0],[50,1,0,0]],20).from,270)
const plane={...types.c172s,type:'c172s',alt:4000}
assert.deepEqual(performance(plane,4000,0),{tas:109,flow:8.5})
assert.deepEqual(performance(plane,5000,10),{tas:107.5,flow:8.125})
const l=calculate({dir:90,nm:109},{},plane)
assert(Math.abs(l.hours-1)<1e-8&&Math.abs(l.burn-8.5)<1e-7)
assert.equal(calculate({dir:90,nm:50},{ias:100},plane).cas,97)
assert(calculate({dir:90,nm:50},{alt:13000},plane).error)
console.log('Airport clocks, vector interpolation and C172S checks passed')