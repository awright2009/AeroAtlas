import {calculate,variationCorrection} from '../flight.js'
import {model} from '../vendor/geomag.js'
import assert from 'node:assert/strict'
const field=model(new Date('2025-01-01T00:00:00Z'))
for(const [lat,lon,h,d] of [[80,0,0,1.28],[0,120,0,-.16],[-80,240,0,68.78],[80,0,100,.85]]){
 const value=field.point([lat,lon,h]).decl
 console.log('WMM',lat,lon,h,value,d)
 assert.ok(Math.abs(value-d)<.02)
}
const calc=a=>calculate({dir:0,nm:100},a,{ias:100,correction:0,alt:0,flow:10})
const near=(a,b)=>assert.ok(Math.abs(a-b)<.0001,[a,b])
const calm=calc({})
near(calm.hours,1);near(calm.tas,100);near(calm.burn,10)
assert.equal(calm.mh,null)
assert.equal(calm.ch,null)
for(const [decl,mh] of [[10,350],[-10,10],[0,0]]){
 near(variationCorrection(decl),-decl)
 for(const deviation of [undefined,0]){
  const result=calc({variation:decl,deviation})
  near(result.mh,mh);near(result.ch,mh)
 }
}
const cross=calc({from:90,wind:50,variation:10,deviation:-3})
near(cross.wca,30);near(cross.gs,Math.sqrt(7500));near(cross.mh,20);near(cross.ch,23)
near(calc({wind:20,from:0}).gs,80)
near(calc({wind:20,from:180}).gs,120)
assert.ok(calc({wind:150,from:90}).error)
assert.ok(calc({wind:110,from:0}).error)
assert.ok(calc({wind:10}).error)
assert.ok(calc({alt:8000}).tas>110)
console.log('Flight calculations passed')
