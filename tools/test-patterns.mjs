import {circuit,segment} from '../patterns.js'
import {profile} from '../profile.js'
import {calculatePath,calculate} from '../flight.js'
import assert from 'node:assert/strict'

const end={a:[-97,32.99],b:[-97,33.01]}
const other={a:[-97.3,33.42],b:[-97.31,33.41]}
const config={entry:'overhead',exit:'away',right:false,width:1,tpa:850,join:.5,leave:.25}
const leg=(a,b)=>{
 const x=60*(b.lon-a.lon)*Math.cos((a.lat+b.lat)*Math.PI/360),y=60*(b.lat-a.lat)
 return {nm:Math.hypot(x,y),dir:Math.atan2(x,y)*180/Math.PI}
}
const a={lat:33,lon:-97},b={lat:33.415,lon:-97.305}
const near=(x,y,tol=1e-7)=>assert(Math.abs(x-y)<tol,x+' vs '+y)
function continuous(parts){
 for(let i=1;i<parts.length;i++){
  const p=parts[i-1].at(1),q=parts[i].at(0)
  near(leg(p,q).nm,0)
  near(Math.sin(p.angle),Math.sin(q.angle))
  near(Math.cos(p.angle),Math.cos(q.angle))
 }
}
function check(path){
 continuous(path.ranges.map(v=>v.span))
 for(const {offset} of path.ranges.slice(1)){
  const u=path.sample(offset-1e-7,3500),v=path.sample(offset+1e-7,3500)
  near(u.ft,v.ft,.01)
  const mid=path.sample(offset,3500)
  near(leg(u,mid).nm,leg(mid,v).nm,1e-9)
  near(mid.ft-u.ft,v.ft-mid.ft,1e-6)
  near(Math.cos(u.angle-v.angle),1)
  near(leg(u,v).nm,0,.000001)
 }
 near(path.nm,path.parts.reduce((s,p)=>s+p.nm,0))
}
for(const right of [true,false]){
 const c=circuit(end,855,{...config,right})
 const sign=right?1:-1
 assert(sign*(c.departure.at(-1).at(1).lon-a.lon)>0)
 assert(sign*(c.arrival[0].at(1).lon-a.lon)>0)
 near(c.arrival[0].at(1).ft,2205)
 near(c.arrival[1].at(1).ft,1705)
 near(c.departure[0].at(1).ft,1705)
 near(c.arrival.at(-1).at(1).ft,855)
 near(c.departure[0].at(0).ft,855)
 const local=segment(a,a,c.departure,c.arrival,leg,c.full)
 check(local)
 assert(local.local)
 near(local.sample(local.nm,3500).ft,855)
 near(local.sample(0,3500).ft,855)
 assert(local.shape.every(p=>p.ft<=1705))
 for(const span of c.full.filter(p=>p.sweep)){
  const diff=span.at(1).angle-span.at(0).angle
  near(diff,-sign*Math.PI/2)
 }
}
for(const entry of ['angle','direct','overhead','custom']){
 for(const exit of ['straight','away','custom']){
  for(const w of [.5,1,3])for(let i=0;i<=10;i++){
   const opt={...config,entry,exit,width:w,join:i/10,leave:1-i/10,right:!!(i%2)}
   const c=circuit(end,855,opt),d=circuit(other,640,{...opt,right:!opt.right})
   continuous(c.arrival);continuous(c.departure)
   check(segment(a,b,c.departure,d.arrival,leg))
   check(segment(b,a,d.departure,c.arrival,leg))
  }
 }
}
const left=circuit(end,855,config)
const angle=circuit(end,855,{...config,entry:'angle'})
near(angle.arrival[0].at(0).angle,Math.PI/2+5*Math.PI/4)
const path=segment(b,a,null,left.arrival,leg)
check(path)
const levels=profile([b,a],[3500],[path])[0]
near(levels.sample(0).ft,3500)
near(levels.sample(path.nm).ft,855)
near(levels.at(1).ft,2205)
const wind={from:270,wind:20},plane={alt:3500,ias:110,correction:0,flow:8}
const result=calculatePath(path,wind,plane)
const hours=path.parts.reduce((s,v)=>s+calculate(v,wind,plane).hours,0)
near(result.hours,hours)
near(result.burn,8*hours)
assert.deepEqual(segment(a,b,null,null,leg),leg(a,b))
const fix={lon:-97.4,lat:32.7,angle:.4}
const p=segment(a,fix,left.departure,null,leg),q=segment(fix,b,null,angle.arrival,leg)
check(p);check(q)
near(p.sample(p.nm,3500).course,q.sample(0,5500,3500).course)
near(p.sample(p.nm,3500).ft,q.sample(0,5500,3500).ft)
console.log('Tangent continuity, mirrored patterns, altitude, overflight and log checks passed')
