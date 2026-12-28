// Tangent paths in a locally scaled Mercator plane. Angles run CCW from east.
// Each primitive is evaluated analytically. The map and nav log share samples.
const pi=Math.PI,rad=pi/180,tau=2*pi,eps=1e-8
const {sin,cos,atan2,hypot}=Math
const mod=(a,b)=>(a%b+b)%b
const mix=(a,b,t)=>a+(b-a)*t
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
const north=lat=>Math.asinh(Math.tan(lat*rad))/rad
const axis=(a,b)=>atan2(north(b.lat)-north(a.lat),mod(b.lon-a.lon+180,360)-180)
function plane(origin){
 const k=60.04*cos(origin.lat*rad),y=north(origin.lat)
 return {
  xy:p=>[k*(mod(p.lon-origin.lon+180,360)-180),k*(north(p.lat)-y)],
  geo:(x,v,angle,ft)=>({lon:mod(origin.lon+x/k+180,360)-180,lat:Math.atan(Math.sinh((y+v/k)*rad))/rad,angle,ft})
 }
}
const total=parts=>parts.reduce((d,p)=>d+p.length,0)
function slice(parts,from,to){
 let d=0
 const result=[]
 for(const p of parts){
  const start=Math.max(d,from),end=Math.min(d+p.length,to),offset=start-d
  if(end-start>eps)result.push({length:end-start,sweep:p.sweep*(end-start)/p.length,at:t=>p.at((offset+t*(end-start))/p.length)})
  d+=p.length
 }
 return result
}
// A signed radius produces either turn direction without approximating the
// tangent with a chord. start and finish are horizontal at altitude anchors.
function builder(project,x,y,theta){
 const parts=[]
 function add(length,sweep=0){
  if(length<eps)return
  const a=theta,u=x,v=y
  function at(t){
   const angle=a+sweep*t
   if(!sweep)return [u+length*t*cos(a),v+length*t*sin(a),a]
   const r=length/sweep
   return [u+r*(sin(angle)-sin(a)),v+r*(cos(a)-cos(angle)),angle]
  }
  parts.push({length,sweep,at:t=>project(...at(t))})
  ;[x,y,theta]=at(1)
 }
 return {parts,line:d=>add(d),turn:(r,angle)=>add(r*Math.abs(angle),angle)}
}
function height(parts,start,end){
 const length=total(parts)
 let d=0
 return parts.map(p=>{
  const offset=d
  d+=p.length
  return {...p,at:t=>({...p.at(t),ft:mix(start,end,smooth((offset+p.length*t)/length))})}
 })
}
const pos=([lon,lat])=>({lon,lat})
export function circuit(end,field,options){
 const a=pos(end.a),b=pos(end.b),grid=plane(a),[dx,dy]=grid.xy(b)
 const h=hypot(dx,dy)/2,heading=atan2(dy,dx)
 const {right,width:w,tpa,entry,exit,join,leave}=options
 const side=right?-1:1,alt=field+tpa
 // Nominal still-air ground track for a light airplane, limited by spacing.
 const r=Math.min(.45*w,(85*1852/3600)**2/(9.80665*Math.tan(25*rad))/1852)
 const X=h+w+r
 const project=(x,y,angle)=>grid.geo((x+h)*cos(heading)-side*y*sin(heading),(x+h)*sin(heading)+side*y*cos(heading),heading+side*angle)
 const start=(x,y,angle)=>builder(project,x,y,angle)
 // Begin base when the threshold is 45 degrees behind the wing. Hold TPA
 // through the abeam point, then descend continuously onto runway heading.
 const landing=start(-h,w,pi)
 landing.line(w)
 landing.turn(r,pi/2)
 landing.line(w-2*r)
 landing.turn(r,pi/2)
 landing.line(w)
 const final=height(landing.parts,alt,field)
 const climb=start(-h,0,0)
 climb.line(2*h+w)
 const cross=start(X-r,0,0)
 cross.turn(r,pi/2)
 cross.line(w-2*r)
 cross.turn(r,pi/2)
 const down=start(X-r,w,pi)
 down.line(2*h+w)
 const turnAltitude=alt-Math.min(250,tpa*.25)
 const roll=height(climb.parts,field,turnAltitude)
 const loop=[...height(cross.parts,turnAltitude,alt),...height(down.parts,alt,alt),...final]
 const full=[...roll,...loop]
 const span=total(loop),selectable=span-w
 let departure,arrival
 if(exit==='custom'){
  // Leave at pattern altitude even for a late break. Do not start a landing
  // descent on an outbound circuit.
  const prefix=slice(loop,0,selectable*leave)
  departure=[...height(climb.parts,field,alt),...height(prefix,alt,alt)]
 }
 else{
  const up=start(-h,0,0)
  up.line(2*h+w*(.6+2*leave))
  departure=height(up.parts,field,alt)
  if(exit==='away'){
   const bend=start(h+w*(.6+2*leave),0,0)
   bend.turn(r,pi/4)
   bend.line(w)
   departure.push(...height(bend.parts,alt,alt))
  }
 }
 if(entry==='custom'){
  // Limit custom joins to the start of final so the approach stays aligned.
  const distance=selectable*join,abeam=span-total(final)
  if(distance<=abeam)arrival=[...height(slice(loop,distance,abeam),alt,alt),...final]
  else{
   const tail=slice(loop,distance,span)
   arrival=height(tail,tail[0].at(0).ft,field)
  }
 }else{
  const x=(1-2*join)*Math.min(h*.9,1.3)
  const direct=entry==='direct',angle=direct?pi/2:pi*1.25
  const sweep=pi-angle,trim=r*Math.tan(Math.abs(sweep)/2)
  const lead=Math.max(1,w)
  let approach
  arrival=[]
  if(entry==='overhead'){
   // Cross midfield high, descend clear of the downwind, then reverse
   // outside the circuit to meet the 45-degree entry tangent at TPA.
   const clear=w+2,turn=clear+1
   const high=start(0,-lead,pi/2)
   high.line(lead+clear)
   const descend=start(0,clear,pi/2)
   descend.line(turn-clear)
   arrival.push(...height(high.parts,alt+500,alt+500),...height(descend.parts,alt+500,alt))
   const radius=(turn-w+x)/(1+Math.SQRT2)
   approach=start(0,turn,pi/2)
   approach.turn(radius,-pi*1.25)
   approach.line((radius*(1+Math.SQRT1_2)-x)*Math.SQRT2-trim)
  }else{
   approach=start(direct?x:x+lead,direct?-lead:w+lead,angle)
   approach.line((direct?w+lead:lead*Math.SQRT2)-trim)
  }
  approach.turn(r,sweep)
  // Late joins on very short runways can finish just past abeam.
  const remaining=h+x-trim
  approach.line(Math.max(0,remaining))
  arrival.push(...height(approach.parts,alt,alt))
  if(remaining<0){
   const short=start(x-trim,w,pi)
   short.line(w+remaining)
   arrival.push(...height([...short.parts,...landing.parts.slice(1)],alt,field))
  }else arrival.push(...final)
 }
 return {arrival,departure,full,radius:r,end,field,options}
}

// Shortest forward arc–line–arc connection among the four common tangents.
// Even when the onward course is reciprocal, never pivot at a waypoint.
function connector(a,b){
 const grid=plane(a),[x,y]=grid.xy(b),r=.36
 const start=a.angle??axis(a,b),end=b.angle??axis(a,b)
 let best
 const sweep=(delta,sign)=>{
  const angle=mod(delta*sign,tau)
  return (tau-angle<eps?0:angle)*sign
 }
 for(const s of [1,-1])for(const t of [1,-1]){
  const dx=x-t*r*sin(end)+s*r*sin(start),dy=y+t*r*cos(end)-s*r*cos(start)
  const distance=hypot(dx,dy),offset=(t-s)*r
  if(distance<eps||distance<Math.abs(offset))continue
  const angle=atan2(dy,dx)-Math.asin(offset/distance)
  const p=builder(grid.geo,0,0,start)
  p.turn(r,sweep(angle-start,s))
  p.line(Math.sqrt(Math.max(0,distance**2-offset**2)))
  p.turn(r,sweep(end-angle,t))
  if(!best||total(p.parts)<total(best))best=p.parts
 }
 return best||[]
}
const cruiseFt=(start,end,level,t)=>t<.5?mix(start,level,smooth(4*t)):mix(end,level,smooth(4*(1-t)))
export function segment(a,b,out,inbound,leg,full){
 const direct=leg(a,b)
 if(!out&&!inbound&&a.angle==null&&b.angle==null)return direct
 const first=out?.at(-1)?.at(1)??{...a,ft:null},last=inbound?.[0]?.at(0)??{...b,ft:null}
 const link=full?[]:connector(first,last)
 const spans=full||[...(out||[]),...link,...(inbound||[])]
 if(!spans.length)return direct
 const landing=inbound?.at(-1)?.at(1)
 const straight=link.find(p=>!p.sweep)
 const anchor=straight||spans.reduce((m,p)=>p.length>m.length?p:m)
 const shape=[],parts=[],ranges=[]
 let nm=0,cruise=0
 for(const span of spans){
  const n=Math.max(1,Math.ceil(Math.abs(span.sweep)/(1.5*rad)))
  if(span===anchor)cruise=parts.length
  if(!shape.length)shape.push(span.at(0))
  const offset=nm
  for(let j=1;j<=n;j++){
   const pt=span.at(j/n),part=leg(shape.at(-1),pt)
   shape.push(pt);parts.push(part);nm+=part.nm
  }
  // Match velocity as well as direction across charts with different local
  // scales. Hermite stationing ties both endpoints to one ground NM per NM.
  const origin=link.includes(span)?first:(full||ranges.length<(out?.length||0)?shape[0]:landing)
  const scale=(nm-offset)/span.length*cos(origin.lat*rad)
  ranges.push({span,offset,end:nm,m0:scale/cos(span.at(0).lat*rad),m1:scale/cos(span.at(1).lat*rad)})
 }
 const local=!straight
 const tangent=(out?.length||0)+link.indexOf(straight)
 const evaluate=(index,t,level,previous)=>{
  const p=ranges[index].span.at(t)
  const ft=p.ft??(ranges[index].span===straight?cruiseFt(first.ft??previous,last.ft??level,level,t):
   index<tangent?first.ft??previous:last.ft??level)
  return {...p,ft,course:mod(90-p.angle/rad,360)}
 }
 // Preserve the analytic geometry for distance-based playback. The nav log
 // integrates wind on small chords, so use their cumulative NM as stationing.
 function sample(distance,level,previous=level){
  const d=Math.max(0,Math.min(distance,nm))
  const i=ranges.findIndex(p=>p.end>=d)
  const p=ranges[i]
  const t=(d-p.offset)/(p.end-p.offset||1)
  const f=t+t*(1-t)*((1-t)*(p.m0-1)-t*(p.m1-1))
  return evaluate(i,f,level,previous)
 }
 // Join arcs remain at the entry/exit height. A null height at an overflight
 // fix means the applicable cruise level, never the airport elevation.
 let distance=0
 for(let i=0;i<shape.length;i++){
  if(shape[i].ft==null)shape[i].ft=i<=cruise?first.ft:last.ft
  shape[i].distance=distance
  distance+=parts[i]?.nm||0
 }
 return {patternAltitude:full?Math.max(...shape.map(p=>p.ft)):null,dir:parts[cruise].dir,nm,extra:nm-direct.nm,parts,shape,cruise,local,sample,ranges}
}
const entries={angle:'45° to downwind',direct:'Direct to downwind',overhead:'Overhead +500 ft → 45°',custom:'Choose circuit position'}
const exits={straight:'Straight out',away:'45° to traffic side',custom:'Choose circuit position'}
const clamp=(n,f,min=0,max=1)=>Number.isFinite(n)?Math.min(max,Math.max(min,n)):f
export function patterns(getRoute,lookup,leg,render,load,esc){
 const toggle=document.querySelector('#patterns'),box=document.querySelector('#waypoints')
 let data,loading,states=new WeakMap()
 function state(a){
  if(!states.has(a))states.set(a,{})
  return states.get(a)
 }
 function field(a){
  const airport=lookup.get(a.code)
  if(!airport||a.aid||airport.closed||leg(a,airport).nm>.05)return
  const site=data?.[a.code],s=state(a)
  if(!site?.ends?.length)return {}
  const end=site.ends.find(e=>e.id===s.runway)||site.ends[0]
  return {site,end,options:{
   right:s.side==='R'||(s.side!=='L'&&end.flag==='Y'),
   tpa:clamp(s.tpa,site.tpa||1000,100,10000),width:clamp(s.width,1,.5,3),
   entry:Object.hasOwn(entries,s.entry)?s.entry:'angle',exit:Object.hasOwn(exits,s.exit)?s.exit:'straight',
   join:clamp(s.join,.5),leave:clamp(s.leave,.25)
  }}
 }
 let cachedKey='',cached
 function paths(route){
  if(!toggle.checked||!data)return route.slice(1).map((a,i)=>leg(route[i],a))
  const key=JSON.stringify(route.map(a=>[a.code,a.lat,a.lon,a.aid,a.crossFt,state(a)]))
  if(key===cachedKey)return cached
  const stops=route.map(a=>{
   if(state(a).overfly||a.crossFt!=null)return
   const f=field(a)
   if(f?.end)return circuit(f.end,f.site.ft,f.options)
  })
  // A through fix gets one shared tangent, so adjacent legs agree at the fix.
  const fixes=route.map((a,i)=>{
   if(stops[i]||!i||i===route.length-1)return a
   const before=stops[i-1]?.departure.at(-1).at(1)??route[i-1]
   const after=stops[i+1]?.arrival[0].at(0)??route[i+1]
   const incoming=axis(before,a),outgoing=axis(a,after)
   return {...a,angle:incoming+mod(outgoing-incoming+pi,tau)/2-pi/2}
  })
  const list=fixes.slice(1).map((a,i)=>{
   const out=stops[i],arr=stops[i+1]
   const same=out&&arr&&out.end===arr.end
   return segment(fixes[i],a,out?.departure,arr?.arrival,leg,same?arr.full:null)
  })
  cachedKey=key;cached=list
  return list
 }
 function controls(a,i,n){
  if(!toggle.checked)return ''
  const f=field(a)
  if(!f)return ''
  if(a.crossFt!=null)return '<small class=pattern>Crossing altitude · overfly only</small>'
  const {site,end,options:o}=f,s=state(a)
  if(!end)return '<small class="pattern">'+(loading?'Loading runway data…':'No pattern data · overfly only')+'</small>'
  const select=(label,key,choices,v)=>'<label>'+label+'<select data-p="'+key+'">'+choices.map(([k,t])=>'<option value="'+esc(k)+'" '+(k===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>'
  const slider=(label,key,v,min=0,max=1)=>'<label>'+label+'<output>'+(key==='width'?v.toFixed(2)+' NM':Math.round(100*v)+'%')+'</output><input type="range" min="'+min+'" max="'+max+'" step="any" data-p="'+key+'" value="'+v+'"></label>'
  const dir=end.flag==='Y'?'Right · FAA':end.flag==='N'?'Left · FAA':'Left · assumed'
  const text=s.overfly?'Overfly only':'RW '+esc(end.id)+' · '+(o.right?'Right':'Left')+' · '+o.tpa+' ft AGL'
  let html='<details class="pattern" data-stop="'+i+'" '+(s.open?'open':'')+'><summary>'+text+'</summary><label><input type="checkbox" data-p="overfly" '+(s.overfly?'checked':'')+'> Overfly only</label>'
  const route=getRoute()
  const shared=j=>{
   const other=route[j]
   return other&&!state(other).overfly&&field(other)?.end===end
  }
  const localIn=shared(i-1),localOut=shared(i+1)
  if(!s.overfly){
   html+='<button class="patternZoom" data-zoom="'+i+'">View pattern</button>'
   html+=select('Runway','runway',site.ends.map(e=>[e.id,'RW '+e.id]),end.id)+
    (end.estimated?'<small>Estimated axis from runway number and field center</small>':'')+
    select('Traffic', 'side',[['auto',dir],['L','Left override'],['R','Right override']],s.side||'auto')+
    '<label>Altitude · ft AGL <input data-p="tpa" type="number" min="100" max="10000" value="'+o.tpa+'"></label><small>'+(s.tpa!=null?'Override':site.tpa?'FAA':'Assumed')+' · '+(site.ft+o.tpa)+' ft MSL</small>'+
    slider('Spacing','width',o.width,.5,3)
   if(localIn||localOut)html+='<small>Same runway · full circuit using the landing visit’s spacing and traffic side.</small>'
   if(i&&!localIn)html+=select('Entry','entry',Object.entries(entries),o.entry)+slider(o.entry==='custom'?'Crosswind → final':'Downwind join · midfield at 50%','join',o.join)+
    (o.entry==='overhead'?'<small>Cross midfield at '+(site.ft+o.tpa+500)+' ft MSL · descend outside pattern</small>':'')
   if(i<n-1&&!localOut)html+=select('Exit','exit',Object.entries(exits),o.exit)+slider(o.exit==='custom'?'Crosswind → final':'Short → long upwind','leave',o.leave)
  }
  return html+'</details>'
 }
 function activate(){
  if(toggle.checked&&!data&&!loading){
   loading=true
   load().then(d=>data=d).catch(()=>{}).finally(()=>{loading=false;render()})
  }
 }
 toggle.onchange=()=>{activate();render()}
 box.addEventListener('toggle',e=>{
  const a=getRoute()[e.target.dataset.stop]
  if(a&&box.contains(e.target))state(a).open=e.target.open
 },true)
 function change(e){
  const t=e.target,key=t.dataset.p
  if(!key)return
  const a=getRoute()[t.closest('details').dataset.stop],s=state(a)
  s.open=t.closest("details").open
  if(key==='runway')delete s.side
  s[key]=t.type==='checkbox'?t.checked:t.type==='number'?(t.value?+t.value:null):t.type==='range'?+t.value:t.value
  if(e.type==='input'){
   t.previousElementSibling.textContent=key==='width'?(+t.value).toFixed(2)+' NM':Math.round(100*t.value)+'%'
   render(true)
  }else render()
 }
 box.addEventListener('input',e=>{if(e.target.type==='range')change(e)})
 box.addEventListener('change',change)
 function restore(v){
  states=new WeakMap()
  toggle.checked=v?.enabled===true
  getRoute().forEach((a,i)=>{
   const s=v?.stops?.[i]
   if(s&&typeof s==='object')states.set(a,{...s,open:false,entry:typeof s.entry==='string'?s.entry:'angle',exit:typeof s.exit==='string'?s.exit:'straight'})
  })
  activate()
 }
 return {paths,controls,restore,active:()=>toggle.checked,
  save:()=>({enabled:toggle.checked,stops:getRoute().map(a=>{const {open,...rest}=state(a);return rest})})}
}
