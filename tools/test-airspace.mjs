import assert from 'node:assert/strict'
globalThis.location={href:'http://localhost/'}
const {bounded}=await import('../airspace.js')
const shelf={kind:'B',base:'MSL',top:'MSL',lo:3000,hi:11000}
assert(bounded(shelf))
assert(bounded({...shelf,kind:'C',lo:0,base:'SFC'}))
assert(bounded({...shelf,kind:'D',lo:300,base:'SFC'}))
for(const change of [{kind:'X'},{kind:'T'},{kind:'E',top:''},{hi:-1},{lo:-1},{lo:12000},{top:'AGL'}]){
 assert.equal(bounded({...shelf,...change}),false)
}
console.log('Bounded airspace tests passed')
