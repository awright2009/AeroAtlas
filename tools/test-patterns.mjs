import {circuit,segment} from '../patterns.js'
import {profile} from '../profile.js'
import {calculatePath,calculate} from '../flight.js'
import assert from 'node:assert/strict'
const end={a:[0,-.01],b:[0,.01]}
const config={entry:'overhead',exit:'away',right:false,width:1,tpa:850,join:.5,leave:.25}
const left=circuit(end,855,config)
const right=circuit(end,855,{...config,right:true})
assert.equal(left.arrival[1].ft,2205)
assert.equal(left.arrival[2].ft,2205)
assert(left.arrival[2].lon*60 < -2)
assert.equal(left.arrival.at(-1).ft,855)
assert.equal(left.departure[0].ft,855)
for(const [i,p] of left.arrival.entries())assert(Math.abs(p.lon+right.arrival[i].lon)<1e-8)
const angle=circuit(end,855,{...config,entry:'angle'}).arrival
assert(Math.abs(Math.abs(angle[0].lon-angle[1].lon)-Math.abs(angle[0].lat-angle[1].lat))<1e-9)
const direct=circuit(end,855,{...config,entry:'direct'}).arrival
assert(direct[0].lon>0&&direct[1].lon<0&&direct[2].lat<direct[1].lat)
const leg=(a,b)=>({nm:60*Math.hypot(a.lat-b.lat,a.lon-b.lon),dir:Math.atan2(b.lon-a.lon,b.lat-a.lat)*180/Math.PI})
const a={lat:-1,lon:0},b={lat:0,lon:0}
const path=segment(a,b,null,left.arrival,leg)
assert(path.extra>5)
const levels=profile([a,b],[3500],[path])[0]
assert.equal(levels.at(0).ft,3500)
assert.equal(levels.at(1).ft,2205)
assert.equal(levels.pieces.at(-1).at(1).ft,855)
const wind={from:270,wind:20},plane={alt:3500,ias:110,correction:0,flow:8}
const result=calculatePath(path,wind,plane)
const hours=path.parts.reduce((s,v)=>s+calculate(v,wind,plane).hours,0)
assert.equal(result.hours,hours)
assert(Math.abs(result.burn-8*hours)<1e-7)
assert.deepEqual(segment(a,b,null,null,leg),leg(a,b))
for(let j=0;j<=100;j++){
 const {departure,arrival}=circuit(end,855,{...config,entry:'custom',exit:'custom',join:j/100,leave:j/100})
 assert.deepEqual(departure.at(-1),arrival[0])
 assert(Number.isFinite(arrival[0].ft))
}
console.log('Traffic pattern tests passed')
