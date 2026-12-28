// Distance along the connecting segment, in NM. Airport patterns retain their
// own geometry. Cruise rates and wind are estimates for the planned leg.
import {crossings,profile} from './profile.js?v=toc'

// Cessna 172S NAV III, 172SPHBUS-00 figure 5-7. Standard temperature,
// maximum weight. Pressure altitude, KIAS, fpm, cumulative US gallons.
const climbTable=[
 [0,74,730,0],[1000,73,695,.4],[2000,73,655,.8],[3000,73,620,1.2],
 [4000,73,600,1.5],[5000,73,550,1.9],[6000,73,505,2.2],[7000,73,455,2.6],
 [8000,72,410,3],[9000,72,360,3.4],[10000,72,315,3.9],[11000,72,265,4.4],[12000,72,220,5]]
function performance(ft){
 const i=Math.min(11,Math.floor(ft/1000)),a=climbTable[i],b=climbTable[i+1]
 return a.map((v,k)=>v+(b[k]-v)*(ft-a[0])/1000)
}
export function bravoExit(a,b,target,records){
 if(!records)return null
 const spans=crossings(profile([a,b],[target])[0],records)
  .filter(({p})=>p.kind==='B'&&(p.base==='SFC'||p.lo<=target)&&p.hi>=target)
  .sort((x,y)=>x.from-y.from)
 let end=0
 for(const s of spans){
  if(s.from>end+1e-7)break
  end=Math.max(end,s.to)
 }
 return end
}

// Propagate the descent constraint through overflight fixes. Pattern arrival
// heights and departures bound independent en route sections.
export function descentLimits(paths,list,destination,route=[]){
 const caps=[]
 let limit=destination
 for(let i=paths.length-1;i>=0;i--){
  const path=paths[i],gs=list[i].phase?.gs
  if(!(gs>0)||path.local){limit=null;continue}
  const start=path.shape?.[path.cruise],end=path.shape?.[path.cruise+1]
  if(route[i+1]?.crossFt!=null)limit=route[i+1].crossFt
  if(end?.ft!=null)limit=end.ft
  if(limit==null)continue
  if(i<paths.length-1&&end?.ft==null)caps[i]=limit
  const nm=path.parts?.[path.cruise].nm??path.nm
  limit=start?.ft!=null?null:limit+nm*60*500/gs
 }
 return caps
}

export function phases({a,b,path,row,aircraft,previous,final,gs,records,climbGS,cap}){
 if(path.local||!(gs>0)||!path.nm)return
 const start=path.shape?.[path.cruise]??a,finish=path.shape?.[path.cruise+1]??b
 const offset=start.distance??0,nm=path.parts?.[path.cruise].nm??path.nm
 const requested=row.alt??aircraft.alt
 const from=path.shape?start.ft??previous??a.crossFt??requested:previous??a.crossFt??a.ft??requested
 const target=b.crossFt!=null?Math.max(from,b.crossFt):requested
 const required=b.crossFt??(path.shape?finish.ft:final?b.ft:null)
 const landing=required??cap
 const initial=row.initial,step=initial!=null&&initial<target
 const notes=[],events=[],points=[{d:0,ft:from}]
 const delta=(row.pa??requested)-requested
 const poh=aircraft.type==='c172s'&&from+delta>=0&&target+delta<=12000
 const descent=gs/(60*500)
 let release=0,extraHours=0,climbFuel=0,climbNM=0,peak=from
 if(step){
  if(row.release!=null)release=Math.max(0,row.release-offset)
  else{
   const exit=bravoExit(start,finish,target,records)
   if(!exit){notes.push(exit==null?'Bravo data unavailable':'No departure Bravo shelf found');release=Infinity}
   else release=exit*nm
  }
  if(release>=nm)notes.push('Initial limit held to end of segment')
 }
 if(initial!=null&&!step)notes.push('Initial limit must be below target')
 const event=(label,d,ft)=>events.push({label,d:d+offset,ft})
 function add(d,ft){points.push({d,ft});peak=Math.max(peak,ft)}
 // Integrate forward to the intersection with the backward descent envelope.
 function advance(goal,limit){
  const before=points.length
  let {d,ft}=points.at(-1)
  while(d<nm-1e-8&&ft<goal-1e-6){
   const next=Math.min(goal,ft+100),mid=(next+ft)/2
   let rate=500,speed=gs
   if(poh){
    const [,ias,fpm]=performance(mid+delta)
    rate=fpm;speed=climbGS(ias,mid+delta)
    if(!(speed>0)){notes.push('Climb groundspeed unavailable');return false}
   }
   const slope=speed/(rate*60)
   const available=landing==null?Infinity:(nm-d-(ft-landing)*descent)/(slope+descent)
   const rise=Math.min(next-ft,(limit-d)/slope,available)
   if(rise<=1e-7)break
   const distance=rise*slope
   if(poh){
    extraHours+=rise/rate/60-distance/gs
    climbNM+=distance
    climbFuel+=performance(ft+rise+delta)[3]-performance(ft+delta)[3]
   }
   ft+=rise;d+=distance;add(d,ft)
  }
  if(points.length>before&&points.at(-2)?.ft<ft&&(ft>=goal-1e-6||d<nm-1e-6||required!=null))event('TOC',d,ft)
  return ft>=goal-1e-6
 }
 if(from>target){
  event('TOD',0,from)
  add(Math.min(nm,(from-target)*descent),Math.max(target,from-nm/descent))
 }
 if(step){
  if(from>initial)notes.push('Already above initial limit')
  if(release>0)advance(initial,nm)
  const last=points.at(-1)
  const latest=landing==null?nm:nm-Math.max(0,last.ft-landing)*descent
  if(release>=latest&&release<nm)notes.push('Resume at '+(offset+release).toFixed(1)+' NM skipped · descent needed first')
  if(release>last.d&&release<latest)add(release,last.ft)
  if(release<latest&&points.at(-1).ft<target){
   if(release<=last.d&&events.at(-1)?.label==='TOC')events.pop()
   else if(release>0)event('Resume',points.at(-1).d,points.at(-1).ft)
   advance(target,nm)
  }
 }else advance(target,nm)
 const last=points.at(-1)
 if(last.ft<target-1&&b.crossFt==null&&(required!=null||last.d<nm-1e-6||row.alt!=null))notes.push('Cannot reach '+target+' ft · peak '+Math.round(peak)+' ft')
 if(landing!=null&&last.ft>landing){
  const tod=nm-(last.ft-landing)*descent
  if(tod<last.d-.001)notes.push('Insufficient descent distance')
  if(tod>last.d)add(tod,last.ft)
  if(tod>last.d+.001||!events.some(e=>e.label==='TOD'))event('TOD',Math.max(last.d,tod),last.ft)
  add(nm,Math.max(landing,last.ft-(nm-last.d)/descent))
 }else{
  if(required!=null&&last.ft<required-1)notes.push('Arrival altitude unreachable')
  add(nm,last.ft)
 }
 function height(distance){
  const d=distance-offset
  if(d< -1e-7||d>nm+1e-7)return
  const i=points.findIndex(p=>p.d>=d)
  if(i<0)return points.at(-1).ft
  if(!i)return from
  const l=points[i-1],r=points[i]
  return l.ft+(r.ft-l.ft)*(d-l.d)/(r.d-l.d||1)
 }
 if(previous!=null&&offset===0&&landing!=null&&Math.abs(from-landing-nm/descent)<.01&&events[0]?.label==='TOD'&&events[0].d<.001){
  events[0].label='Descending'
 }
 const actual=points.at(-1).ft
 const missed=required!=null&&Math.abs(actual-required)>1
 if(missed){
  notes.splice(0,notes.length,...notes.filter(n=>!['Insufficient descent distance','Arrival altitude unreachable'].includes(n)))
  notes.push('Unable to '+(actual<required?'climb':'descend')+' to '+required+' ft · estimated '+Math.round(actual)+' ft')
 }
 const text=[...events.map(e=>e.label+' '+Math.round(e.ft)+' ft @ '+e.d.toFixed(1)+' NM'),...notes].join(' · ')
 return {height,events,notes,text,missed,from,target,distance:path.nm,extraHours,climbFuel,climbNM,gs,end:points.at(-1).ft,
  source:poh?'172S POH · ISA climb':'500 fpm climb'}
}

// Use the same phase heights in the profile, terrain screen and 3D route.
export function applyPhases(model,list){
 model.forEach((leg,i)=>{
  const phase=list[i]?.phase
  if(!phase)return
  leg.phase=phase
  leg.alt=phase.target
  const part=leg.pieces?.[leg.cruise]??leg,at=part.at
  const begin=leg.pieces?part.a.distance:0,end=leg.pieces?part.b.distance:list[i].nm
  part.breakpoints=phase.events.map(e=>(e.d-begin)/(end-begin||1))
  leg.breakpoints=part.breakpoints
  part.at=t=>({...at(t),ft:phase.height(begin+t*(end-begin))??at(t).ft})
  leg.at=part.at
  if(leg.sample){
   const sample=leg.sample
   leg.sample=d=>{const p=sample(d);return {...p,ft:phase.height(d)??p.ft}}
  }
 })
 return model
}