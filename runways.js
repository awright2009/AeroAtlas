import {getData} from './endpoints.js'
let library
export const runways=()=>library??=getData('data/runways.json').then(r=>r.json()).catch(()=>({}))
const rad=Math.PI/180
function bearing([x,y],[u,v]){
 const d=(u-x)*rad
 return (Math.atan2(Math.sin(d)*Math.cos(v*rad),Math.cos(y*rad)*Math.sin(v*rad)-Math.sin(y*rad)*Math.cos(v*rad)*Math.cos(d))/rad+360)%360
}
function ends([name,a,b,width,headings]){
 return name.split('/').map((id,i)=>({id,from:i?b:a,to:i?a:b,heading:headings[i]??bearing(i?b:a,i?a:b)}))
}
export function favored(rows,raw,age){
 if(!Number.isFinite(age)||age>90||age< -5)return []
 const obs=raw.split(/\s(?:RMK|TEMPO|BECMG)\s/)[0]
 const wind=obs.match(/\b(\d{3})(\d{2,3})(?:G\d{2,3})?(KT|MPS)\b/)
 if(!wind||+wind[1]>360||+wind[1]===0||+wind[2]*(wind[3]==='KT'?1:1.944)<5||/\b\d{3}V\d{3}\b/.test(obs))return []
 // Compare reciprocals within each strip, including intersecting and parallel strips.
 const headwind=end=>Math.cos((end.heading-Number(wind[1]))*rad)
 return rows.flatMap(row=>{
  const [a,b]=ends(row)
  const x=headwind(a),y=headwind(b)
  if(Math.max(x,y)<=1e-8||Math.abs(x-y)<1e-8)return []
  return [x>y?a.id:b.id]
 })
}
// Build ground-scale pavement in geographic coordinates, independent of screen zoom.
export function geometry(rows,airport){
 const features=[]
 function add(kind,type,coordinates,properties){
  features.push({type:'Feature',geometry:{type,coordinates},properties:{kind,airport,...properties}})
 }
 for(const row of rows){
  const [name,a,b,width,,photo]=row
  const mx=111320*Math.cos((a[1]+b[1])*rad/2),my=111132
  const dx=(b[0]-a[0])*mx,dy=(b[1]-a[1])*my,length=Math.hypot(dx,dy)
  if(!length)continue
  const checked=photo&&Math.abs(photo-width)<=Math.max(6,width*.15)
  const feet=checked?photo:width
  const props={name,width_ft:feet,published_ft:width,image_ft:photo,width_source:checked?'Local imagery checked against NASR':'FAA NASR'}
  const offset=([x,y],sign)=>[x-sign*dy/length*feet*.1524/mx,y+sign*dx/length*feet*.1524/my]
  if(feet)add('runwaySurface','Polygon',[[offset(a,1),offset(b,1),offset(b,-1),offset(a,-1),offset(a,1)]],props)
  const inset=Math.min(.19,Math.max(65,feet*.61)/length)
  for(const {from,to,id,heading} of ends(row)){
   const at=t=>from.map((v,i)=>v+(to[i]-v)*t)
   add('runwayNumber','Point',at(inset),{name:id,heading})
   add('windEnd','LineString',[from,at(.44)],{name:id})
  }
 }
 return features
}