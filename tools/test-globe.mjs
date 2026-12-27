import {cubeSphere} from '../globe.js'
import assert from 'node:assert/strict'
const n=64
const {vertices,indices}=cubeSphere(n)
assert.equal(indices.length,36*n*n)
const keys=[]
for(let i=0;i<vertices.length;i+=3){
 const v=vertices.slice(i,i+3)
 assert.ok(Math.abs(Math.hypot(...v)-1)<1e-6)
 keys.push(v.join(','))
}
assert.equal(new Set(keys).size,6*n*n+2)
const edges=new Map()
for(let i=0;i<indices.length;i+=3){
 const [a,b,c]=Array.from(indices.slice(i,i+3),j=>vertices.slice(3*j,3*j+3))
 const det=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0])
 assert.ok(det>0)
 for(let j=0;j<3;j++){
  const edge=[keys[indices[i+j]],keys[indices[i+(j+1)%3]]].sort().join('/')
  edges.set(edge,(edges.get(edge)||0)+1)
 }
}
assert.ok([...edges.values()].every(count=>count===2))
console.log('Closed unit cube-sphere, all triangle normals outward')
