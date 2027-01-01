import {record} from '../tracking.js'
import assert from 'node:assert/strict'
const histories=new Map()
const point=i=>({pos:[-97+i*.0005,33],time:i*1000,ft:3000+i})
for(let i=1;i<=1000;i++){
 const t={shared:true,id:'A12345',trail:[point(i-1),point(i)],fix:i*1000}
 record(histories,t)
 record(histories,t)
}
const h=histories.get('A12345')
assert.equal(h.points.length,900)
assert.deepEqual(h.points.at(-1),point(1000))
assert.equal(record(histories,{id:'A12345',pos:[-97,33],fix:1001000}).points.length,1)
