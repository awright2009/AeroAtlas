import {applyPhases} from './phases.js?v=wp2'
import {vertical} from './vertical.js?v=lukla2'
import {profile,crossings,conflicts,avoid} from './profile.js?v=toc'

// A 2D canvas follows MapLibre's custom-layer camera. Altitude is MSL, so it
// never inherits the elevation of individual terrain pixels under the route.
export function track(map,nav,spaces,sample,lookup,render,settings){
 const view=vertical(nav,spaces,sample)
 const canvas=document.createElement('canvas')
 canvas.id='airTrack'
 canvas.style.cssText='position:absolute;inset:0;pointer-events:none;width:100%;height:100%'
 map.getCanvasContainer().append(canvas)
 const ctx=canvas.getContext('2d')
 let legs=[],generation=0,route=[],screened=null,geometry=[]
 const panel=document.querySelector('#altCheck'),button=panel.querySelector('button'),note=panel.querySelector('small')
 const airport=a=>{
  const field=lookup.get(a.code)
  if(!field||a.aid||Math.abs(field.lat-a.lat)>.01||Math.abs(field.lon-a.lon)>.01)return {...a,ft:null}
  return {...a,ft:field.ft}
 }
 function projection({mainMatrix:matrix,projectionTransition}){
  const {three,visible,scale}=settings()
  const w=map.getCanvas().clientWidth,h=map.getCanvas().clientHeight,dpr=window.devicePixelRatio||1
  if(canvas.style.height!==h+'px'){canvas.style.height=h+'px'}
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
   canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h)
  if(!three||map.getZoom()<6)return
  const origin=(map.getCenter().lng+180)/360
  const screen=({x,y,z})=>{
   if(projectionTransition>0){
    // Globe projection uses Earth-centered unit vectors even at city zooms.
    const lng=(x-.5)*2*Math.PI,lat=Math.atan(Math.sinh(Math.PI*(1-2*y)))
    const radius=1+z*2*Math.PI*Math.cos(lat)*scale
    x=radius*Math.sin(lng)*Math.cos(lat)
    y=radius*Math.sin(lat)
    z=radius*Math.cos(lng)*Math.cos(lat)
   }else{
    x+=Math.round(origin-x)
    z*=scale
   }
   const value=i=>matrix[i]*x+matrix[4+i]*y+matrix[8+i]*z+matrix[12+i]
   const k=value(3)
   if(k<=0)return null
   return [(1+value(0)/k)*w/2,(1-value(1)/k)*h/2]
  }
  ctx.lineJoin='round';ctx.lineCap='round'
  spaces.volumes(ctx,screen,w,h,scale)
  if(!visible||!legs.length)return
  for(const line of geometry){
   ctx.beginPath()
   let last=null
   for(const m of line){
    const pt=screen(m)
    if(pt){
     if(last&&Math.abs(pt[0]-last[0])<w*2)ctx.lineTo(...pt)
     else ctx.moveTo(...pt)
    }
    last=pt
   }
   ctx.strokeStyle='white';ctx.lineWidth=7;ctx.stroke()
   ctx.strokeStyle='#9225dc';ctx.lineWidth=4;ctx.stroke()
  }
  for(let i=0;i<legs.length;i++){
   const leg=legs[i],mid=leg.at(.5),pt=screen(mercator(mid))
   if(!pt||pt[0]<0||pt[0]>w||pt[1]<0||pt[1]>h)continue
   const ground=map.project([mid.lon,mid.lat])
   ctx.strokeStyle='#673192';ctx.lineWidth=1.5;ctx.setLineDash([3,4])
   ctx.beginPath();ctx.moveTo(...pt);ctx.lineTo(ground.x,ground.y);ctx.stroke();ctx.setLineDash([])
   const label=Math.round(leg.phase||leg.local?mid.ft:leg.alt).toLocaleString('en-US')+' ft MSL'
   ctx.font='bold 12px Arial';ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='white';ctx.fillStyle='#65149d'
   ctx.strokeText(label,pt[0],pt[1]-9);ctx.fillText(label,pt[0],pt[1]-9)
  }
 }
 function install(){
  map.addLayer({id:'altitude-view',type:'custom',renderingMode:'3d',render(gl,args){projection(args.defaultProjectionData)}})
 }
 async function analyze(id,lengths){
  const records=await spaces.terminal()
  if(id===generation)nav.terminal(records)
  if(id!==generation)return
  const intervals=legs.map(l=>[l.a,l.b].every(p=>p.lat>=24&&p.lat<=50&&p.lon>=-125&&p.lon<=-66)?crossings(l,records):null)
  const terrain=[]
  for(let i=0;i<legs.length;i++){
   const count=Math.min(80,Math.max(8,Math.ceil(lengths[i].nm/2))),points=[]
   for(let j=1;j<count;j++){
    if(id!==generation)return
    const t=j/count,{lat,lon}=legs[i].at(t)
    const m=await sample(lat,lon,7).catch(()=>null)
    if(!Number.isFinite(m))break
    points.push({t,ft:m*3.28084})
   }
   terrain.push(points.length===count-1?points:null)
  }
  if(id!==generation)return
  const data=nav.export(),levels=legs.map(l=>l.alt)
  const proposed=avoid(route,levels,data.legs.map((l,i)=>l.alt!=null||route[i+1].crossFt!=null),intervals,terrain,lengths,alts=>applyPhases(profile(route,alts,lengths),nav.result(false,alts).list))
  let changes=0,alerts=0
  for(let i=0;i<legs.length;i++){
   const item=document.querySelector('[data-screen="'+i+'"]')
   if(!item)continue
   const flags=[]

   if(!intervals[i])flags.push('Outside airspace screen')
   else{
    const l=legs[i],hits=conflicts(l,intervals[i])
    const nearby=records.filter(r=>r.w<=Math.max(l.a.lon,l.b.lon)+1&&r.e>=Math.min(l.a.lon,l.b.lon)-1&&r.s<=Math.max(l.a.lat,l.b.lat)+1&&r.n>=Math.min(l.a.lat,l.b.lat)-1)
    for(const [j,piece] of (l.pieces||[]).entries()){
     if(j!==l.cruise)hits.push(...conflicts(piece,crossings(piece,nearby)))
    }
    if(hits.length){
     flags.push('Intersects class '+[...new Set(hits.map(h=>h.p.kind))].join('/'))
     item.title=[...new Set(hits.map(h=>h.p.name+' '+h.p.sector))].join('\n')
    }
   }
   if(!terrain[i])flags.push('Terrain unknown')
   else if(terrain[i].some(p=>p.ft>=legs[i].at(p.t).ft))flags.push('At or below sampled terrain')
   if(proposed[i]!==levels[i]){flags.push('Try '+proposed[i]+' ft');changes++}
   if(flags.length||legs[i].phase?.notes.length)alerts++
   item.textContent=flags.join(' · ')
  }
  screened={proposed,levels}
  button.disabled=!changes
  button.textContent=changes?'Apply higher cruise · '+changes+' leg'+(changes===1?'':'s'):'No higher option to apply'
  note.textContent=(alerts?alerts+' leg(s) to review. ':'No sampled conflicts. ')+'Static B/C/D only · coarse en route terrain · no obstacle, performance or clearance checks.'
 }
 button.onclick=()=>{
  if(!screened)return
  nav.raise(screened.proposed,screened.levels)
  render()
 }
 const mercator=p=>maplibregl.MercatorCoordinate.fromLngLat([p.lon,p.lat],p.ft*.3048)
 function update(points,lengths,patterns,sliding,results){
  const id=++generation
  route=patterns?points.map(a=>({...a,ft:null})):points.map(airport)
  const data=nav.export()
  legs=profile(route,data.legs.map(l=>l.alt??data.aircraft.alt),lengths)
  applyPhases(legs,results)
  view.update(route,legs,lengths)
  geometry=legs.map((l,i)=>(l.pieces||[l]).flatMap((part,j)=>{
   const n=l.pieces&&j!==l.cruise?Math.min(24,Math.max(1,Math.ceil(lengths[i].parts[j].nm*12))):32
   const ts=Array.from({length:n+1},(_,k)=>k/n)
   return ts.concat(part.breakpoints||[]).sort((a,b)=>a-b).map(t=>mercator(part.at(t)))
  }))
  map.triggerRepaint()
  panel.hidden=!legs.length;button.disabled=true;screened=null
  if(!legs.length)return
  note.textContent='Checking local terrain and B/C/D shelves…'
  button.textContent='Check cruise levels'
  if(sliding)return
  analyze(id,lengths).catch(e=>{
   if(id===generation)note.textContent='Screen unavailable. Check local airspace data.'
   console.warn(e)
  })
 }
 function events(){
  return legs.flatMap((l,i)=>(l.phase?.events||[]).filter(e=>e.label!=='Descending').map(e=>{
   const p=l.sample?l.sample(e.d):l.at(e.d/(l.phase.distance||1))
   return {...e,i,lat:p.lat,lon:p.lon}
  }))
 }
 return {install,update,events}
}