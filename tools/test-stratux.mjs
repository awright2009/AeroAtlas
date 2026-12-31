import assert from 'node:assert/strict'
import {receiverURL,decodeTraffic,listen} from '../stratux.js'
import {model} from '../airmodels.js'
import {trafficPoint} from '../projection.js'
import {record} from '../tracking.js'
assert.equal(receiverURL('192.168.10.1'),'ws://192.168.10.1/traffic')
assert.equal(receiverURL('10.1.2.3:8080'),'ws://10.1.2.3:8080/traffic')
for(const bad of ['site.test','8.8.8.8','192.168.10.1@site.test','172.32.0.1','127.0.0.1:65536','10.1.1.1/a','10.1.1.256','192.168.010.1'])assert.throws(()=>receiverURL(bad))
const raw={Icao_addr:1234567,Position_valid:true,Lat:33,Lng:-97,Alt:0,Age:1,Speed_valid:true,Speed:150,Track:0,Emitter_category:7}
assert.equal(decodeTraffic({...raw,Squawk:123},20000).squawk,'0123')
assert.equal(decodeTraffic({...raw,Squawk:7800},20000).squawk,undefined)
const t=decodeTraffic(raw,20000)
assert.equal(t.id,'12D687')
assert.equal(t.track,0)
assert.equal(t.emitter,39)
assert.equal(t.fix,19000)
assert.equal(t.ft,0)
assert.equal(decodeTraffic({...raw,AgeLastAlt:20},20000).ft,undefined)
assert.equal(decodeTraffic({...raw,Age:16},20000).pos,undefined)
assert.equal(decodeTraffic({...raw,Position_valid:false},20000).pos,undefined)
assert.equal(decodeTraffic({...raw,Speed_valid:false},20000).track,undefined)
assert.equal(decodeTraffic({...raw,Lat:91},20000).pos,undefined)
const h=new Map()
record(h,t)
record(h,decodeTraffic(raw,20500,t))
record(h,decodeTraffic({...raw,Alt:1500},21000,t))
assert.deepEqual(h.get(t.id).points.map(p=>p.ft),[0,1500])
globalThis.maplibregl={MercatorCoordinate:{fromLngLat:(pos,z)=>z}}
assert(Math.abs(trafficPoint(x=>x,h.get(t.id).points[1])-457.2)<1e-9)
assert.equal(trafficPoint(x=>x,{ft:null}),null)
for(const type of ['plane','single','twin','jet','jets','rotor','glider','balloon','light','large']){
 const mesh=model(type,65,50)
 assert(mesh.length>10&&mesh.every(f=>f.points.flat().every(Number.isFinite)))
}
const mock={}
const snapshot=await new Promise(resolve=>{
 const timer=listen(mock,(targets,count)=>{clearInterval(timer);resolve({targets,count})})
 mock.onmessage({data:'{'})
 mock.onmessage({data:JSON.stringify(raw)})
 mock.onmessage({data:new TextEncoder().encode(JSON.stringify({...raw,Alt:1000})).buffer})
})
assert.equal(snapshot.count,2)
assert.equal(snapshot.targets[0].ft,1000)
console.log('Stratux locality, parsing, freshness, altitude and aircraft models passed')
