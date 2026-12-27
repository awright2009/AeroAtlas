// Geometry shared by the map and the vertical conflict preview.
// Interpolate along the displayed Mercator line, including short dateline crossings.
const rad=Math.PI/180
const smooth=t=>t>=1?1:t*t*(3-2*t)
const north=lat=>Math.asinh(Math.tan(lat*rad))/rad
export function profile(route,levels,paths=[]){
 return levels.map((alt,i)=>{
  const path=paths[i]
  if(path?.shape){
   const pieces=path.shape.slice(1).map((q,j)=>{
    const p=path.shape[j]
    const part=profile([p,q],[alt])[0]
    const point=part.at
    const previous=levels[i-1]??alt
    part.at=t=>({...point(t),ft:path.sample(p.distance+t*(q.distance-p.distance),alt,previous).ft})
    return part
   })
   return {...pieces[path.cruise],pieces,cruise:path.cruise,local:path.local,
    sample:distance=>path.sample(distance,alt,levels[i-1]??alt)}
  }
  const a=route[i],b=route[i+1],dx=((b.lon-a.lon+540)%360)-180
  const y=north(a.lat),dy=north(b.lat)-y
  const start=i?levels[i-1]:a.ft??alt,end=i===levels.length-1?b.ft??alt:alt
  const at=t=>({lon:((a.lon+dx*t+540)%360)-180,lat:Math.atan(Math.sinh((y+dy*t)*rad))/rad,
   ft:t<.5?start+(alt-start)*smooth(t*4):end+(alt-end)*smooth((1-t)*4)})
  return {a,b,alt,at,dx,y,dy}
 })
}
function inside(ring,x,y){
 let hit=false
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [u,v]=ring[i],[w,h]=ring[j]
  if((v>y)!==(h>y)&&x<(w-u)*(y-v)/(h-v)+u)hit=!hit
 }
 return hit
}
// Split at every polygon crossing, including holes, to catch narrow shelves.
export function crossings(leg,records){
 const {a,b,dx,y,dy,at}=leg,out=[]
 for(const {poly,p,w,e,s,n} of records){
  if(!['B','C','D'].includes(p.kind)||Math.max(a.lon,b.lon)<w||Math.min(a.lon,b.lon)>e||Math.max(a.lat,b.lat)<s||Math.min(a.lat,b.lat)>n)continue
  const cuts=[0,1]
  for(const ring of poly){
   for(let i=1;i<ring.length;i++){
    const [u,v]=ring[i-1],[r,h]=ring[i]
    const ax=u-a.lon,ay=north(v)-y,bx=r-u,by=north(h)-north(v)
    const det=dx*by-dy*bx
    if(Math.abs(det)<1e-15)continue
    const t=(ax*by-ay*bx)/det,k=(ax*dy-ay*dx)/det
    if(t>0&&t<1&&k>=0&&k<=1)cuts.push(t)
   }
  }
  cuts.sort((a,b)=>a-b)
  for(let i=1;i<cuts.length;i++){
   const from=cuts[i-1],to=cuts[i],m=at((from+to)/2)
   if(to>from&&inside(poly[0],m.lon,m.lat)&&!poly.slice(1).some(r=>inside(r,m.lon,m.lat)))out.push({p,from,to})
  }
 }
 return out
}
export function conflicts(leg,intervals){
 return intervals.filter(({p,from,to})=>{
  const ft=[from,to,.25,.75,...(leg.breakpoints||[])].filter(t=>t>=from&&t<=to).map(t=>leg.at(t).ft)
  const lo=p.base==='MSL'&&p.lo>=0?p.lo:-Infinity,hi=p.top==='MSL'&&p.hi>0?p.hi:Infinity
  return Math.max(...ft)>=lo&&Math.min(...ft)<=hi
 })
}
// Try higher inherited cruise levels. Never lower a leg or change a manual altitude.
export function avoid(route,levels,manual,intervals,terrain,paths=[],evaluate=alts=>profile(route,alts,paths)){
 const result=[...levels]
 for(let i=0;i<levels.length;i++){
  if(paths[i]?.local||manual[i]||!intervals[i]||!terrain[i])continue
  const legs=evaluate(result)
  if(!conflicts(legs[i],intervals[i]).length)continue
  for(let alt=levels[i]+2000;alt<=9500;alt+=2000){
   const candidate=result.slice();candidate[i]=alt
   const test=evaluate(candidate)
   if(test[i].phase?.notes.length||test[i+1]?.phase?.notes.length)continue
   if(conflicts(test[i],intervals[i]).length)continue
   if(terrain[i].some(({t,ft})=>ft>=test[i].at(t).ft))continue
   // The following leg starts at this level. Do not create a new conflict there.
   if(test[i+1]&&(!intervals[i+1]||conflicts(test[i+1],intervals[i+1]).length))continue
   result[i]=alt;break
  }
 }
 return result
}
