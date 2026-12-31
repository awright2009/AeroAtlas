import assert from 'node:assert/strict'
import {Traffic,Demodulator} from '../adsb.js'
const hex=s=>Uint8Array.from(Buffer.from(s,'hex'))
const even=hex('8D40621D58C382D690C8AC2863A7'),odd=hex('8D40621D58C386435CC412692AD6')
const status=new Traffic()
assert(status.accept(hex('8d40621de1009900000000f65738'),0))
assert.equal(status.snapshot(100)[0].squawk,'4205')
assert.equal(status.snapshot(30000)[0].squawk,undefined)
const traffic=new Traffic()
assert(traffic.accept(odd,0))
assert(!traffic.snapshot(1)[0].pos)
assert(traffic.accept(even,1000))
const [t]=traffic.snapshot(1000)
assert.equal(t.ft,38000)
assert(Math.abs(t.pos[0]-3.919373)<.00001&&Math.abs(t.pos[1]-52.257202)<.00001)
assert(!traffic.snapshot(16000)[0].pos)
assert(!traffic.snapshot(61000).length)
traffic.accept(odd,70000)
traffic.accept(even,80000)
assert(!traffic.snapshot(80000)[0].pos)
assert(traffic.accept(hex('8D4840D6202CC371C32CE0576098'),80000))
assert(traffic.accept(hex('8D485020994409940838175B284F'),80000))
const [,callsign,velocity]=traffic.snapshot(80000)
assert.equal(callsign.name,'KLM1023')
assert.equal(velocity.kt,159)
assert.equal(velocity.fpm,-832)
assert(Math.abs(velocity.track-182.88)<.02)
const bad=even.slice()
bad[7]^=1
assert(!traffic.accept(bad,80000))

// Synthetic 2 MS/s unsigned IQ, deterministic noise and varying phase.
function samples(f){
 const bytes=new Uint8Array(480)
 for(let k=0;k<240;k++){
  const bit=(k-16)>>1
  const high=k<16?[0,2,7,9].includes(k):((f[bit>>3]>>(7-(bit&7)))&1)!==(k&1)
  const amp=high?82:3
  bytes[2*k]=127+Math.cos(k)*amp+k%5
  bytes[2*k+1]=127+Math.sin(k)*amp-k%3
 }
 return bytes
}
const data=new Uint8Array([...samples(bad),...samples(odd),...samples(even)])
for(const size of [1,17,239,479,480,481,data.length]){
 const d=new Demodulator(),rx=new Traffic()
 for(let i=0;i<data.length;i+=size)d.push(data.subarray(i,i+size),f=>rx.accept(f,i))
 assert.equal(rx.frames,2)
 assert.deepEqual(rx.snapshot(data.length)[0].pos,t.pos)
}
console.log('ADS-B IQ, CRC, CPR, track, identity and expiry passed')

import {aircraftType,silhouette} from '../aircraft.js'
import registry from '../vendor/aircraft-types.js'
assert.equal(registry.length,524288)
const lookup=String.fromCharCode(0x21,0x43,0x65,0x07)
for(const [i,key] of ['single','twin','jet','jets','rotor','glider','balloon','plane'].entries()){
 assert.equal(aircraftType({id:'A0000'+i},lookup),key)
 assert(silhouette(key).startsWith('<svg'))
}
assert.equal(aircraftType({id:'40621D',emitter:39},registry),'rotor')
assert.equal(aircraftType({id:'A00000',emitter:33}),'light')
assert.equal(aircraftType({id:'40621D'},registry),'plane')
assert.equal(callsign.emitter,32)
console.log('Aircraft class, address packing and fallbacks passed')

import {record,loadRegister,registration,aircraftLabel} from '../tracking.js'
const histories=new Map()
record(histories,t)
record(histories,t)
assert.equal(histories.get(t.id).points.length,1)
record(histories,{...t,fix:22000,seen:22000})
assert.equal(histories.get(t.id).points.length,2)
await loadRegister()
assert.equal(aircraftLabel({id:'a00002',name:'TEST123'}),'N1A')
assert.equal(aircraftLabel({id:'40621D',name:'TEST123'}),'TEST123')
assert.equal(aircraftLabel({id:'40621D'}),'40621D')
assert.equal(registration('40621D'),undefined)
assert.equal(registration('A00002')?.tail,'N1A')
console.log('Local registration and session track checks passed')
