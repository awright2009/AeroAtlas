import assert from 'node:assert/strict'
import {batch,distance,readFeed,nearby} from '../sharing.js'
const p={id:'A12345',pos:[-97,33],ft:5000,fix:8000,name:'private',host:'private'}
const {anchor,rows}=batch([p],9000)
assert.equal(JSON.stringify(rows).includes('private'),false)
assert.ok(distance([179.9,0],[-179.9,0])<13)
assert.throws(()=>batch(Array(65).fill(p),9000))
assert.throws(()=>batch([p,{...p,pos:[-97,35]}],9000,anchor))
assert.deepEqual(batch([p],20000).rows,[])
assert.equal(readFeed([[anchor,[rows]]],9000).length,1)
const bad=['ABC123',-97,35,0,10,50,100,false,1]
for(const group of [[rows,[bad]],Array(65).fill(rows),[Array(9).fill(rows[0])],[rows,rows]]){
 assert.deepEqual(readFeed([[anchor,group]],9000),[])
}
assert(nearby({pos:[0,37.49/60.04]},[0,0]))
assert(!nearby({pos:[0,37.51/60.04]},[0,0]))
assert(!nearby(p,[86.73,27.69]))
assert(nearby({pos:[179.9,0]},[-179.9,0]))
const coded=batch([{...p,squawk:'0123'}],9000)
assert.equal(readFeed([[anchor,[coded.rows]]],9000)[0].squawk,'0123')
assert.throws(()=>batch([{...p,squawk:'0183'}],9000))
console.log('Batch, radius, privacy, expiry, track length and source rejection passed')
