import assert from 'node:assert/strict'
import {descentLimits,phases,bravoExit,applyPhases} from '../phases.js'
import {profile} from '../profile.js'
const a={ft:500,lat:32,lon:-97},b={ft:1000,lat:32,lon:-96}
const opt={a,b,path:{nm:40},row:{alt:4500},aircraft:{},gs:120,final:true}
const basic=phases(opt)
assert.deepEqual(basic.events.map(e=>[e.label,Math.round(e.d)]),[['TOC',16],['TOD',26]])
assert.equal(basic.height(0),500)
assert.equal(basic.height(40),1000)
const step=phases({...opt,row:{alt:4500,initial:2500,release:12}})
assert.equal(step.height(10),2500)
assert.equal(step.height(20),4500)
assert.deepEqual(step.events.map(e=>e.label),['TOC','Resume','TOC','TOD'])
const short=phases({...opt,path:{nm:14}})
assert(short.notes.some(n=>n.includes('Cannot reach')))
assert.equal(Math.round(short.height(14)),1000)
assert.equal(Math.round(short.height(8)),2500)
const leg=applyPhases(profile([a,b],[4500]),[{phase:short,nm:14}])[0]
assert.equal(Math.round(leg.at(8/14).ft),2500)
const shelf=(w,e,lo)=>({w,e,n:33,s:31,p:{kind:'B',lo,hi:11000,base:'MSL'},
 poly:[[[w,31],[e,31],[e,33],[w,33],[w,31]]]})
const shelves=[shelf(-98,-96.8,3000),shelf(-98,-96.6,4000),shelf(-96.6,-95,5000)]
assert(Math.abs(bravoExit(a,b,4500,shelves)-.4)<1e-8)
const c=phases({...opt,aircraft:{type:'c172s'},climbGS:()=>75})
assert(c.extraHours>0&&c.climbFuel>0&&c.climbNM<16)
assert.equal(c.height(30),3500)
console.log('Passed climb, descent, staged climb, short leg, Bravo and 172S cases')
const paths=[{nm:30},{nm:6}]
const caps=descentLimits(paths,[{phase:{gs:90}},{phase:{gs:120}}],1000)
assert.equal(caps[0],2500)
const first=phases({...opt,path:paths[0],final:false,cap:caps[0]})
assert.equal(first.end,2500)
assert.equal(first.events.at(-1).d,22)
const second=phases({...opt,path:paths[1],previous:first.end})
assert.equal(second.end,1000)
assert.equal(second.events[0].label,'Descending')

const limited=phases({...opt,path:{nm:4},b:{...b,crossFt:3500},final:false})
assert(limited.missed)
assert.equal(Math.round(limited.end),1500)
assert.match(limited.text,/Unable to climb/)
const down=phases({...opt,path:{nm:2},previous:4500,b:{...b,crossFt:1000}})
assert(down.missed)
assert.equal(down.end,4000)
assert.match(down.text,/Unable to descend/)
const possible=phases({...opt,b:{...b,crossFt:2500},final:false})
assert(!possible.missed)
assert.equal(possible.end,2500)
assert.equal(possible.events[0].label,'TOC')
console.log('Passed crossing constraints and unreachable climbs and descents')
