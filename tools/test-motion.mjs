import assert from 'node:assert/strict'
import {predict,displayed,updateMotion} from '../motion.js'
import {distance} from '../sharing.js'
for(const shared of [false,true]){
 const t=Object.freeze({pos:Object.freeze([179.999,0]),fix:1000,kt:360,track:90,shared})
 const m={}
 updateMotion(m,t,1000)
 const end=displayed(m,6000)
 assert.ok(end[0]<0)
 assert.ok(Math.abs(distance(t.pos,end)-.5)<1e-6)
 assert.deepEqual(displayed(m,15000),end)
 assert.equal(predict({...t,track:null},2000),t.pos)
 assert.equal(predict({...t,kt:0},2000),t.pos)
 const next={...t,pos:[-179.994,0],fix:6000}
 updateMotion(m,next,6100)
 assert.ok(distance(end,displayed(m,6100))<1e-6)
 assert.deepEqual(displayed(m,6500),predict(next,6500))
 assert.deepEqual(displayed(m,12000),predict(next,11000))
}
console.log('Local and shared motion, five-second stop, dateline and correction passed')
