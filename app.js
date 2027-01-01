import { localTraffic } from './traffic.js?v=trail3'
import {obstacles} from './obstacles.js?v=coords'
import {installGlobe} from './globe.js'
import {patterns} from './patterns.js?v=wp2'
import {track} from './track.js?v=air4'
import {procedures} from './procedures.js'
import {geometry,runways} from './runways.js?v=pairs'
import {base as dataBase,getData} from './endpoints.js'
import {airspace} from './airspace.js?v=shelves2'
import {references} from './references.js?v=charts2613'
import {culture,hasCulture,closedSites} from './cultural.js?v=points1'
import {planner} from './flight.js?v=nav6'
import {orthos,sheets,products,sentinelTiles,detailed,rasterLevel,layers,style,demSource,tile,sample,offline,origin} from './tiles.js?v=ifr48'
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)]
const icon=(name,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+icons[name].map(([tag,attr])=>'<'+tag+' '+Object.entries(attr).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')+'</svg>'
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
$$('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i,el.closest('footer')?14:19))
$$('[aria-label]').forEach(el=>el.title=el.getAttribute('aria-label'))
$('#planToggle').title='Flight plan';$('#maps').title='Map layers'
let timer,readTimer
function toast(s){$('#toast').textContent=s;$('#toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('#toast').hidden=true,3800)}
const db=await (await getData('data/airports.json?v=3')).json()
// NASR heliports with Class D airspace omitted from the fixed-wing airport index.
for(const site of [
 ['KJSD','Sikorsky',41.24733333,-73.09776111,20.5,'s','','Stratford','','JSD','CT','PR'],
 ['KMUI','Muir AHP (Fort Indiantown Gap)',40.43523025,-76.56863144,487.1,'s','','Fort Indiantown Gap','','MUI','PA','PR']
])if(!db.some(a=>a[0]===site[0]))db.push(site)
const normalize=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
// FAA rows include state and usage. The international supplement has eight columns.
const airports=db.map(([code,name,lat,lon,ft,type,iata,city,old,lid,state,use,runways=[],other,keywords])=>{
 const paved=runways.some(w=>/ASPH|CONC|BITUM|PAVED|MACADAM|CEMENT/.test(w[3]))
 const turf=runways.some(w=>/TURF|GRASS/.test(w[3]))
 const search=normalize([code,name,iata,city,lid,state,other,keywords,turf?'grass turf':''].join(' '))
 return {code,name,lat,lon,ft,type,iata,city,lid,state,use,runways,turf,paved,search}
})
const airInfo=a=>[a.city,a.state,a.use==='PR'?'Private use':a.use==='PU'?'Public use':'',a.turf?'Grass':''].filter(Boolean).join(' · ')
function runwayInfo(a){
 if(a?.rnav)return '<p>'+esc(a.status)+'</p><p class="caption">FAA NASR · '+esc(a.cycle)+' · Static data</p>'
 if(a?.aid)return '<p><strong>'+esc(aidInfo(a))+'</strong></p><p>'+esc(a.status)+'</p><p class="caption">FAA NASR · '+esc(a.cycle)+' · Static data</p>'
 if(!a?.use)return ''
 return '<p>'+esc(airInfo(a))+'</p><details class="runwayList"><summary>Runways ('+a.runways.length+')</summary>'+a.runways.map(([id,len,width,surface])=>'<p class="rwy">'+esc(id)+' · '+esc(len||'?')+' × '+esc(width||'?')+' ft · '+esc(surface.replace('TURF','Turf'))+'</p>').join('')+'<p class="caption">FAA NASR · 26 Nov 2026</p></details>'
}
const aliases=new Map(db.filter(a=>a[8]).map(a=>[a[8],a[0]]))
const lookup=new Map(airports.map(a=>[a.code,a]))
for(const a of closedSites){
 a.iata='';a.lid=a.ident
 a.search=normalize([a.code,a.name,a.keywords,a.city,a.state,'closed'].join(' '))
 lookup.set(a.code,a)
}
const searchable=[...airports,...closedSites]
let closedOn=false,selectedClosed=''
const pos=a=>[a.lon,a.lat]
const dec=x=>x.toFixed(5)
const coords=a=>dec(a.lat)+', '+dec(a.lon)
const current=()=>{let {lat,lng}=map.getCenter().wrap();return {lat,lon:lng}}
const byCodes=codes=>codes.map(id=>({...lookup.get(id)}))
const tahoe=()=>byCodes(['KTRK','KCXP','KTVL'])
const texas=()=>byCodes(['KFTW','KDTO','KADS'])
const mobile=()=>innerWidth<=740
let grassOn=true,privateOn=true,route=[],mode='terrain',airOn=true,flightOn=true,grid=false,labels=true,tool='',measured=[],popup,markers=[],navs=[],readAt,known=[],saved=[],panelName='',is3d=false,lastView,custom=1,exag=1
try{saved=JSON.parse(localStorage.getItem('atlas-routes')||'[]')}catch{}
const rad=Math.PI/180
function leg(a,b){
 let x=a.lat*rad,y=b.lat*rad,d=(b.lon-a.lon)*rad
 return {nm:2*3440.065*Math.asin(Math.sqrt(Math.min(1,Math.sin((x-y)/2)**2+Math.cos(x)*Math.cos(y)*Math.sin(d/2)**2))),dir:(Math.atan2(Math.sin(d)*Math.cos(y),Math.cos(x)*Math.sin(y)-Math.sin(x)*Math.cos(y)*Math.cos(d))/rad+360)%360}
}
const lengths=arr=>arr.slice(1).map((b,i)=>leg(arr[i],b))
const total=arr=>lengths(arr).reduce((d,v)=>v.nm+d,0)
const circuits=patterns(()=>route,lookup,leg,render,()=>getData('data/patterns.json').then(r=>r.json()),esc)
const planned=circuits.paths
const nav=planner(()=>route,planned,render,esc,append,getData)
const minutes=h=>{if(!Number.isFinite(h))return '—';let t=Math.round(h*60);return (t>=60?Math.floor(t/60)+'h ':'')+(t%60)+' min'}
const bearing=n=>String(Math.round(n)%360).padStart(3,'0')+'°'
const initialZoom=()=>Math.min(10.22,Math.max(7.5,Math.log2(Math.min((innerHeight-105)*.65*360*.775/.425,(innerWidth-(mobile()?70:420))*.78*360/.5)/512)))
const start=()=>({center:pos(lookup.get('KDFW')),zoom:initialZoom(),pitch:0,bearing:0,padding:{left:0,top:0,right:0,bottom:0}})
const map=new maplibregl.Map({container:'map',style,...start(),maxPitch:75,maxZoom:19,minZoom:0,attributionControl:false,dragRotate:false,pitchWithRotate:false,renderWorldCopies:true,canvasContextAttributes:{antialias:true}})
map.setPadding(start().padding)
const showCulture=culture(map,closeCulture)
const cultureHistory=[]
map.on('cultureupdate',()=>{if(mode==='cultural')refreshMarkers()})
map.touchZoomRotate.disableRotation()
map.on('error',e=>{console.warn(e.error?.message);if(e.sourceId==='imagery'&&mode==='imagery')toast('Imagery unavailable here. Try Terrain.')})
if(offline){document.title='AeroAtlas · Offline world';$('#quick').insertAdjacentHTML('afterbegin','<button id="usa">Lower 48</button>');$('#usa').onclick=()=>{plan(false);mode3(false);map.stop();map.setPitch(0);map.setPadding({left:0,top:0,bottom:0,right:0});map.fitBounds([[-125,24],[-66,50]],{padding:{top:38,bottom:122,left:38,right:86},bearing:0,pitch:0,duration:750})}}
function plan(open){if(open)plates.clear();$('#plan').hidden=!open;$('#planToggle').classList.toggle('on',open);$('#options').hidden=true;if(open&&mobile())panel('')}
plan(false)
const geo=features=>({type:'FeatureCollection',features})
const line=(coordinates)=>({type:'Feature',geometry:{type:'LineString',coordinates},properties:{}})
function path(id,arr){map.getSource(id)?.setData(geo(arr.length>1?[line(arr.map(pos))]:[]))}
function drawGrid(){
 if(!map.getSource('graticule'))return
 const lines=[]
 if(grid){
  const b=map.getBounds(),step=[.001,.002,.005,.01,.02,.05,.1,.25,.5,1,2,5,10,20,30,60].find(k=>k>(b.getEast()-b.getWest())/14)||60
  for(let x=Math.ceil(b.getWest()/step)*step;x<b.getEast();x+=step)lines.push(line([[x,-85],[x,85]]))
  for(let y=Math.ceil(b.getSouth()/step)*step;y<b.getNorth();y+=step)lines.push(line([[-179.999,y],[179.999,y]]))
 }
 map.getSource('graticule').setData(geo(lines))
}
const dof=obstacles(map,esc)
function startLayers(){
 dof.install()
 if(offline)installGlobe(map,dataBase,()=>mode==='imagery'||mode==='cultural')
 for(const id of ['graticule','flight','measureLine'])map.addSource(id,{type:'geojson',data:geo([])})
 for(const [id,source,color,width,dash] of [['grid','graticule','#264662',1,[4,5]],['outline','flight','#fff',7],['course','flight','#9927df',4],['measure-line','measureLine','#182442',3,[3,2]]])
 map.addLayer({id,type:'line',source,layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':color,'line-width':width,'line-opacity':id==='grid'?.55:.96,...(dash?{'line-dasharray':dash}:{})}})
}
function marker(a,selected,index){
 const el=document.createElement('button')
 el.className=selected?(index===route.length-1?'way end':'way'):'air'
 if(!selected){el.classList.toggle('turf',!!a.turf);el.classList.toggle('restricted',a.use==='PR')}
 el.title=a.code+' · '+a.name+' · '+airInfo(a)
 el.setAttribute('aria-label',el.title)
 el.innerHTML=(selected?'':icon('Plane',14))+'<span>'+esc(a.code)+'</span>'
 if(a.closed){
  el.className='air retired'
  el.title='CLOSED · '+a.name
  el.setAttribute('aria-label',el.title)
  el.innerHTML='×<span>CLOSED</span>'
 }
 el.onclick=e=>{e.stopPropagation();choose(a,index)}
 return new maplibregl.Marker({element:el}).setLngLat(pos(a)).addTo(map)
}
const navaids={id:'navaids',label:'NavAids',on:false}
const rnav={id:'rnav',label:'RNAV waypoints',on:false}
function decodeWaypoints({cycle,points}){
 const kinds={WP:'RNAV waypoint',NRS:'NRS waypoint',MW:'Military waypoint'}
 return points.map(([code,lat,lon,kind,charts,state])=>({
  code,lat,lon,cycle,rnav:true,aid:kinds[kind],name:[kinds[kind],state].filter(Boolean).join(' · '),
  status:charts&&charts!=='NOT REQUIRED'?charts.split(',').join(' · '):'',
  enroute:charts.includes('ENROUTE'),search:normalize(code),iata:'',city:''
 }))
}
async function toggleStations(layer,enabled){
 layer.on=enabled
 closePop()
 refreshMarkers()
 if(!enabled||layer.data)return
 try{
  layer.load??=getData('data/'+layer.id+'.json').then(async r=>{
   if(!r.ok)throw Error('Index unavailable')
   const data=await r.json()
   return layer===rnav?decodeWaypoints(data):data
  })
  layer.data=await layer.load
  if(layer.on)refreshMarkers()
 }catch{
  layer.load=null
  if(!layer.on)return
  layer.on=false
  const input=document.getElementById(layer.id)
  if(input)input.checked=false
  toast(layer.label+' unavailable in this local library.')
 }
}
function aidInfo(a){
 return [a.aid,a.frequency,a.channel&&'CH '+a.channel].filter(Boolean).join(' · ')
}
function aidMarker(a){
 const el=document.createElement('button')
 el.className=a.rnav?'air rnav':'air navaid'
 el.title=[a.code,a.name,aidInfo(a),a.status].join(' · ')
 el.setAttribute('aria-label',el.title)
 const shape=a.rnav?'<path d="M12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9Z"/>':a.aid.includes('NDB')?'<circle cx="12" cy="12" r="9" stroke-dasharray="2 2"/>':
  '<path d="M3 12 7.5 4h9l4.5 8-4.5 8h-9Z"/>'
 el.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" stroke="currentColor" stroke-width="2" fill="none">'+shape+'<circle cx="12" cy="12" r="2" fill="currentColor"/></svg><span>'+esc(a.code)+'</span>'
 el.onclick=e=>{e.stopPropagation();choose(a)}
 return new maplibregl.Marker({element:el}).setLngLat(pos(a)).addTo(map)
}
function refreshMarkers(){
 navs.forEach(m=>m.remove());navs=[]
 const b=map.getBounds(),z=map.getZoom(),used=flightOn?route.map(a=>map.project(pos(a))):[]
 const c=map.getCenter()
 if(navaids.on&&navaids.data&&z>=4){
  for(const a of navaids.data){
   if(!b.contains(pos(a))||flightOn&&route.some(r=>r.aid&&leg(r,a).nm<.001))continue
   const p=map.project(pos(a))
   if(used.some(q=>Math.abs(p.x-q.x)<46&&Math.abs(p.y-q.y)<43))continue
   used.push(p);navs.push(aidMarker(a))
   if(navs.length>=120)break
  }
 }
 const aidCount=navs.length
 if((closedOn||selectedClosed)&&z>=8.5){
  for(const a of closedSites){
   if(!closedOn&&selectedClosed!==a.code)continue
   if(!b.contains(pos(a)))continue
   const p=map.project(pos(a))
   if(used.some(q=>Math.abs(p.x-q.x)<60&&Math.abs(p.y-q.y)<45))continue
   used.push(p);navs.push(marker(a,false))
   if(navs.length-aidCount>=65)break
  }
 }
 if(airOn&&z>=4&&!(mode==='cultural'&&z>=12))placeAirports()
 if(!rnav.on||!rnav.data||z<4)return
 const nearby=rnav.data.filter(a=>(z>=7||a.enroute)&&b.contains(pos(a)))
 const distance=a=>(a.lat-c.lat)**2+(a.lon-c.lng)**2
 nearby.sort((a,b)=>distance(a)-distance(b))
 let placed=0
 for(const a of nearby){
  const p=map.project(pos(a))
  if(used.some(q=>Math.abs(p.x-q.x)<52&&Math.abs(p.y-q.y)<42))continue
  used.push(p);navs.push(aidMarker(a))
  if(++placed>=120)break
 }
 function placeAirports(){
  const candidates=airports.filter(a=>(mode!=='cultural'||hasCulture(a.code))&&b.contains(pos(a))&&(grassOn||!a.turf||a.paved)&&(privateOn||a.use!=='PR')&&(z>=7.5||a.type!=='s')&&(z>=6||a.type==='l')&&(!flightOn||!route.some(r=>r.code===a.code)))
  const rank=a=>(a.use==='PR'?3:a.type==='l'?0:a.type==='m'?1:2)
  const dist=a=>(a.lat-c.lat)**2+(a.lon-c.lng)**2
  candidates.sort((a,b)=>(z<10?rank(a)-rank(b):0)||dist(a)-dist(b))
  for(const a of candidates){
   const p=map.project(pos(a))
   if(used.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<(z<8?105:z<10?53:38)))continue
   used.push(p);navs.push(marker(a,false))
   if(navs.length-aidCount>=140)break
  }
 }
}
function draw(){
 if(!map.getSource('flight'))return
 markers.forEach(m=>m.remove());markers=[]
 const paths=flightOn?planned(route):[]
 map.getSource('flight').setData(geo(paths.map((l,i)=>line((l.shape||route.slice(i,i+2)).map(pos)))))
 const elevated=is3d&&map.getZoom()>=6
 map.setPaintProperty('course','line-opacity',elevated?.23:1)
 map.setPaintProperty('outline','line-opacity',elevated?.32:1)
 if(flightOn){
  const pins=new Map()
  route.forEach((a,i)=>pins.set(a.lat+'/'+a.lon,i))
  for(const i of pins.values())markers.push(marker(route[i],true,i))
  if(!is3d){
   const groups=[]
   for(const event of airborne.events()){
    const pt=map.project(pos(event))
    const group=groups.find(g=>Math.abs(g.pt.x-pt.x)<60&&Math.abs(g.pt.y-pt.y)<27)
    if(group)group.labels.add(event.label)
    else groups.push({pt,event,labels:new Set([event.label])})
   }
   for(const {event,labels} of groups){
    const el=document.createElement('div')
    el.className='routeEvent'
    el.textContent=[...labels].join(' / ')
    markers.push(new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,-12]}).setLngLat(pos(event)).addTo(map))
   }
  }
  if(!is3d)paths.forEach((l,i)=>{
   const points=l.shape||route.slice(i,i+2)
   // Place direction arrows on long straight runs, including downwind and
   // final at airfield scale. Do not infer course from an airport-to-airport chord.
   for(let j=1;j<points.length;j++){
    const A=map.project(pos(points[j-1])),B=map.project(pos(points[j]))
    if(Math.hypot(A.x-B.x,A.y-B.y)<105)continue
    const x=A.x*.38+B.x*.62,y=A.y*.38+B.y*.62
    if(x<0||y<0||x>innerWidth||y>innerHeight)continue
    const el=document.createElement('div');el.style.pointerEvents='none'
    el.innerHTML='<svg viewBox="0 0 20 22" width="19" height="21"><path fill="#9927df" stroke="white" stroke-width="1.5" d="M10 1 19 20 10 16 1 20Z"/></svg>'
    markers.push(new maplibregl.Marker({element:el,rotation:Math.atan2(B.x-A.x,A.y-B.y)/rad}).setLngLat(map.unproject([x,y])).addTo(map))
   }
  })
 }
 refreshMarkers()
}
// A map pin has no published airport elevation. Only endpoints need a
// ground height. Intermediate GPS fixes are through fixes.
const sampledEndpoints=new WeakSet()
function groundAt(point){
 if(!point||Number.isFinite(point.ft)||sampledEndpoints.has(point))return
 sampledEndpoints.add(point)
 sample(point.lat,point.lon,11).catch(()=>null).then(m=>{
  if(Number.isFinite(m))point.ft=Math.round(m/.3048)
  else point.noHeight=true
  if(route.includes(point))render()
 })
}
function render(sliding=false){
 if(route.length){groundAt(route[0]);groundAt(route.at(-1))}
 $('#clearPlan').disabled=!route.length
 const paths=planned(route),nm=paths.reduce((t,l)=>t+l.nm,0),calc=nav.result(),settings=nav.export()
 $('#stats').innerHTML='<div><label>'+icon('Route',15)+'Total distance</label><strong>'+nm.toFixed(1)+' <small>NM</small></strong></div><div title="Based on navigation log"><label>'+icon('Clock3',15)+'Est. time</label><strong>'+minutes(calc.hours).replace(' min',' <small>min</small>')+'</strong></div>'
 const box=$('#waypoints'),scroll=$('#planScroll').scrollTop
 $('#plan').classList.toggle('withPatterns',circuits.active())
 const delta=nm-total(route)
 $('#patternNote').hidden=!circuits.active()
 $('#patternNote').textContent=(delta>=0?'+':'')+delta.toFixed(1)+' NM vs direct · Tangent turns · verify runway, traffic and ATC instructions.'
 if(sliding===true){
  box.querySelectorAll('.leg').forEach((el,i)=>el.innerHTML=legText(paths[i],i))
 }else box.innerHTML=route.map((a,i)=>{
  const l=i&&paths[i-1]
  return (i?'<div class="leg">'+legText(l,i-1)+'</div><button class="legAlt" data-alt="'+(i-1)+'">'+(l.patternAltitude!=null?l.patternAltitude+' ft MSL · Circuit':(calc.list[i-1].phase?.target??settings.legs[i-1].alt??settings.aircraft.alt)+' ft MSL · '+(a.crossFt!=null?'Crossing':settings.legs[i-1].alt==null?'Auto':'Leg'))+'</button>'+eventsText(i-1)+'<div class="legCheck" data-screen="'+(i-1)+'"></div>':'')+'<div class="stop '+(!i?'first':i===route.length-1?'last':'')+'"><span class="dot"></span><button class="body" data-fly="'+i+'"><strong>'+esc(a.code)+'</strong><small>'+esc(a.name)+'</small></button><button class="tiny" data-remove="'+i+'" aria-label="Remove '+esc(a.code)+'">'+icon('X',16)+'</button></div>'+waypointInfo(a,i)+circuits.controls(a,i,route.length)
 }).join('')||'<div class="empty">Search for an airport or select a location on the map to start a route.</div>'
 function waypointInfo(a,i){
  const incoming=calc.list[i-1],phase=incoming?.phase
  const ground=i===0||i===route.length-1||paths[i-1]?.shape?.at(-1).ft!=null
  const estimated=ground?a.ft:phase?.end
  const ft=a.crossFt??estimated
  const str=ft==null?'Set altitude':Math.round(ft).toLocaleString('en-US')+' ft MSL'
  return '<button class="wpAltitude" data-cross="'+i+'"><span>'+coords(a)+'</span><b>'+str+(a.crossFt==null?'':' · Set')+'</b></button>'
 }
 function eventsText(i){
  const {phase,error}=calc.list[i]
  const messages=[phase?.text,error?'Unable to calculate · '+error:'']
  if(!i&&route[0].ft==null&&route[0].crossFt==null)messages.push(route[0].noHeight?'Departure terrain unavailable':'Loading departure terrain…')
  if(i===paths.length-1&&route.at(-1).ft==null&&route.at(-1).crossFt==null)messages.push(route.at(-1).noHeight?'Arrival terrain unavailable':'Loading arrival terrain…')
  const message=messages.filter(Boolean).join(' · ')
  return message?'<div class="legEvents'+(phase?.missed||error||phase?.notes.length?' unable':'')+'">'+esc(message)+'</div>':''
 }
 function legText(l,i){return bearing(l.dir)+'T <b></b> '+l.nm.toFixed(1)+' NM <b></b> '+(calc.list[i].error?'Check log':minutes(calc.list[i].hours))}
 $('#planScroll').scrollTop=scroll
 airborne.update(route,paths,circuits.active(),sliding===true,calc.list)
 $('#save').disabled=$('#download').disabled=!route.length
 draw()
}
const closePop=()=>{popup?.remove();popup=null}
function remove(i){route.splice(i,1);closePop();render()}
$('#waypoints').onclick=e=>{
 const btn=e.target.closest('button');if(!btn)return
 if('zoom' in btn.dataset){
  const i=+btn.dataset.zoom,paths=planned(route),bounds=new maplibregl.LngLatBounds()
  const incoming=paths[i-1],outgoing=paths[i]
  const points=[route[i],...(incoming?.local?incoming.shape:incoming?.shape?.slice(incoming.cruise+1)||[]),...(outgoing?.local?outgoing.shape:outgoing?.shape?.slice(0,outgoing.cruise+1)||[])]
  for(const p of points)bounds.extend(pos(p))
  if(mobile())plan(false)
  map.fitBounds(bounds,{padding:{left:mobile()?40:Math.min(385,innerWidth*.48),right:Math.min(95,innerWidth*.2),top:Math.min(75,innerHeight*.15),bottom:Math.min(125,innerHeight*.2)},maxZoom:14,duration:500,pitch:is3d?+$('#angle').value:0})
  return
 }
 if('cross' in btn.dataset){editCrossing(+btn.dataset.cross);return}
 if('alt' in btn.dataset){
  nav.open()
  const input=document.querySelector('#logbook input[data-key="alt"][data-row="'+btn.dataset.alt+'"]')
  input?.focus();input?.select();return
 }
 if('remove' in btn.dataset)remove(+btn.dataset.remove)
 else{let i=+btn.dataset.fly;go(route[i],i)}
}
function focusClosed(a){
 selectedClosed=a?.closed&&!closedOn?a.code:''
 showCulture.closed(closedOn,selectedClosed)
}
function go(a,i){
 focusClosed(a)
 endTool();closeSearch();panel('')
 if(mobile())plan(false)
 if(mode==='sectional'&&!inChart(a))switchMap('terrain',false)
 map.easeTo({center:pos(a),zoom:Math.max(mode==='cultural'&&hasCulture(a.code)?14:9,map.getZoom()),padding:{left:!mobile()&&!$('#plan').hidden?315:0,right:0,bottom:0,top:0},duration:550})
 details(a,i)
}
function choose(a,i){
 if(tool==='measure'){measured.push(a);measurePins.push(new maplibregl.Marker({color:'#17243b',scale:.62}).setLngLat(pos(a)).addTo(map));path('measureLine',measured);toolTip();return}
 if(tool==='add'){append(a);return}
 details(a,i)
}
function append(a){
 if(a.closed)return toast('This airfield is closed.')
 if(route.length>=50){toast('Limit of 50 waypoints');return}
 if(route.length&&leg(route.at(-1),a).nm<.001&&(!lookup.has(a.code)||a.aid)){toast('Already the last waypoint');return}
 if(!a.code){let code;do{code='WP'+String(custom++).padStart(2,'0')}while(route.some(r=>r.code===code));a={...a,code,name:'GPS waypoint'}}
 route.push({...a});flightOn=true;closePop();endTool();render();plan(true)
 $('#planScroll').scrollTop=$('#planScroll').scrollHeight
}
function xyz(a){
 if(mode==='cultural')return tile(a.lat,a.lon,showCulture.level(a.lat,a.lon)).join(' / ')
 const k=rasterLevel(mode==='sectional'||mode==='imagery'?mode:'relief',map.getZoom())
 return tile(a.lat,a.lon,k).join(' / ')
}
function details(a,i){
 closePop()
 const entry=!a.aid&&lookup.get(a.code)
 if(entry&&leg(a,entry).nm<.5)a={...entry,...a}
 const again=i!=null&&!a.closed?'<button id="put" class="primary" style="margin-top:8px;width:100%">Add '+esc(a.code)+' again</button>':''
 const buttons=again+'<div class="actions">'+(a.closed?'':i==null?'<button class="primary" id="put">'+icon('Plus',16)+'Add to route</button>':'<button class="outlined" id="up" aria-label="Move up" '+(i===0?'disabled':'')+'>'+icon('ArrowUp',16)+'</button><button class="outlined" id="down" aria-label="Move down" '+(i===route.length-1?'disabled':'')+'>'+icon('ArrowDown',16)+'</button><button class="outlined" id="remove">Remove</button>')+'<button class="tiny" id="copy" title="Copy coordinates">'+icon('Crosshair',16)+'</button></div>'
 popup=new maplibregl.Popup({offset:15,maxWidth:'310px',focusAfterOpen:false,closeOnClick:false}).setLngLat(pos(a)).setHTML('<h2>'+esc(a.closed?'CLOSED · '+a.ident:a.code||'Map point')+'</h2><p>'+esc(a.name===coords(a)?'':a.name||'')+'</p><p>'+coords(a)+'</p><p class="caption">XYZ &nbsp;'+xyz(a)+'</p>'+(a.ft!=null?'<p>Elevation '+a.ft.toLocaleString()+' ft</p>':'')+(a.closed?'<p>Historical reference only · OurAirports</p>'+(a.history?'<p><a href="'+esc(a.history)+'" target="_blank" rel="noopener">Historical charts and photos ↗</a></p>':''):'')+(entry&&!a.closed&&leg(a,entry).nm<.5?'<div class="refLinks">Checking airport references…</div><div class="refLinks procLinks"></div>':'')+spaces.details(a)+runwayInfo(a)+(!a.aid&&hasCulture(a.code)?'<button class="outlined" id="exploreAir">Explore airfield</button>':'')+buttons).addTo(map)
 const links=popup.getElement().querySelector('.refLinks')
 if(links){
  const active=popup
  const resize=()=>{if(active.isOpen())active.setLngLat(active.getLngLat())}
  references(links,a.code,products.plates).then(resize)
  plates.menu(active.getElement().querySelector('.procLinks'),a.code).then(resize)
  active.getElement().querySelector('.runwayList')?.addEventListener('toggle',resize)
 }
 if($('#exploreAir'))$('#exploreAir').onclick=()=>{
  if(mode==='cultural')rememberView()
  closePop()
  switchMap('cultural')
  map.easeTo({center:pos(a),zoom:15,padding:{left:0,right:0,top:0,bottom:0},duration:550})
 }
 $('#copy').onclick=()=>copy(a)
 if(a.closed)return
 $('#put').onclick=()=>append(a)
 if(i!=null){
  $('#remove').onclick=()=>remove(i)
  const swap=j=>{[route[j],route[i]]=[route[i],route[j]];render();details(a,j)}
  $('#up').onclick=()=>swap(i-1);$('#down').onclick=()=>swap(i+1)
 }
}
async function copy(a){try{await navigator.clipboard.writeText(coords(a));toast('Copied '+coords(a))}catch{toast(coords(a))}}
const measurePins=[]
function endTool(){measurePins.splice(0).forEach(m=>m.remove());tool='';measured=[];path('measureLine',[]);$('#tip').hidden=true;$('#measure').classList.remove('on');map.getCanvas().style.cursor=''}
function begin(t){
 const was=tool;endTool();if(was===t)return
 closePop();panel('');if(mobile())plan(false);tool=t;map.getCanvas().style.cursor='crosshair'
 $('#measure').classList.toggle('on',t==='measure');toolTip()
}
function toolTip(){
 const tip=$('#tip')
 tip.hidden=false
 tip.innerHTML=(tool==='add'?'Pick a waypoint or search above':measured.length?total(measured).toFixed(2)+' NM · '+(measured.length>1?bearing(lengths(measured).at(-1).dir)+' true':'Select next point'):'Select two or more points')+'<button id="done">'+(tool==='add'?'Cancel':'Done')+'</button>'
 $('#done').onclick=endTool
}
function fit(){
 if(!route.length)return toast('Add a waypoint first')
 if(mobile())plan(false)
 if(mode==='sectional'&&route.some(a=>!inChart(a)))switchMap('terrain',false)
 const b=new maplibregl.LngLatBounds();route.forEach(a=>b.extend(pos(a)));planned(route).forEach(l=>l.shape?.forEach(p=>b.extend(pos(p))))
 map.setPadding({top:0,bottom:0,left:0,right:0})
 map.fitBounds(b,{padding:{left:mobile()||$('#plan').hidden?50:Math.min(390,innerWidth/2),right:mobile()?76:125,top:Math.min(110,innerHeight*.18),bottom:Math.min(140,innerHeight*.22)},maxZoom:12,duration:650,pitch:is3d?+$('#angle').value:0})
}

const menuBtn=(k,i,title)=>'<button class="item" data-action="'+k+'">'+icon(i,17)+title+'</button>'
const menu=$('#options')
menu.innerHTML=menuBtn('reverse','ArrowUpDown','Reverse route')+menuBtn('fit','Focus','Fit route')+menuBtn('files','FolderOpen','Saved routes')+menuBtn('load','Upload','Import JSON')+menuBtn('settings','Settings','Settings')+menuBtn('new','Trash2','Clear flight plan')
$('#more').onclick=()=>menu.hidden=!menu.hidden
menu.onclick=e=>{
 const k=e.target.closest('button')?.dataset.action
 menu.hidden=true
 if(k==='reverse'){route.reverse();closePop();render()}
 else if(k==='fit')fit()
 else if(k==='load')$('#import').click()
 else if(k==='new')clearFlightPlan()
 else if(k)panel(k)
}
const crossing=$('#crossDialog'),crossFt=$('#crossFt')
let editing
function editCrossing(i){
 editing=route[i]
 $('#crossTitle').textContent=editing.code+' · Waypoint altitude'
 $('#crossLocation').textContent=coords(editing)
 crossFt.value=editing.crossFt??''
 crossing.showModal();crossFt.focus();crossFt.select()
}
$('#crossClose').onclick=()=>crossing.close()
$('#autoFt').onclick=()=>{crossFt.value='';$('#crossForm').requestSubmit()}
$('#crossForm').onsubmit=e=>{
 e.preventDefault()
 if(crossFt.value==='')delete editing.crossFt
 else editing.crossFt=crossFt.valueAsNumber
 crossing.close();render()
}
function clearFlightPlan(){
  route=[];custom=1;nav.reset();circuits.restore();closePop();endTool()
  menu.hidden=true;render()
}
$('#clearPlan').onclick=clearFlightPlan
const gps=$('#gpsDialog'),pairField=$('#gpsCoords'),place=$('#gpsPosition'),level=$('#gpsAltitude')
function gpsChange(){
 level.disabled=false
 pairField.setCustomValidity('')
}
$('#gpsOpen').onclick=()=>{
 if(route.length>=50)return toast('Limit of 50 waypoints')
 $('#gpsForm').reset()
 place.replaceChildren(...route.map((a,i)=>new Option('Before '+(i+1)+' · '+a.code,i)),new Option('End of flight plan',route.length))
 place.value=route.length
 gpsChange();gps.showModal();pairField.focus()
}
place.onchange=pairField.oninput=gpsChange
$('#gpsClose').onclick=()=>gps.close()
$('#gpsForm').onsubmit=e=>{
 e.preventDefault()
 const m=pairField.value.trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:\s*,\s*|\s+)([+-]?(?:\d+(?:\.\d*)?|\.\d+))$/)
 const a=m&&{lat:Number(m[1]),lon:Number(m[2])},i=+place.value
 if(!valid(a))pairField.setCustomValidity('Enter latitude within ±85.0511287 and longitude within ±180.')
 else if([route[i-1],route[i]].some(p=>p&&leg(a,p).nm<.001))pairField.setCustomValidity('This point is already an adjacent fix.')
 if(!pairField.reportValidity())return
 const old=nav.export().legs
 do{a.code='WP'+String(custom++).padStart(2,'0')}while(route.some(r=>r.code===a.code)||lookup.has(a.code))
 a.name='GPS waypoint'
 route.splice(i,0,a)
 if(level.value!=='')a.crossFt=level.valueAsNumber
 nav.splitLeg(i,old)
 gps.close();flightOn=true;closePop();endTool();render();plan(true)
 $('#waypoints [data-fly="'+i+'"]')?.scrollIntoView({block:'nearest'})
}
const routeName=()=>route.map(r=>r.code).join(' → ')
function routeDoc(){
 const paths=planned(route),{list}=nav.result()
 const waypoints=route.map(({lat,lon,name,code,crossFt,ft},i)=>{
  const ground=!i||i===route.length-1||paths[i-1]?.shape?.at(-1).ft!=null
  const estimate=ground?ft:list[i-1]?.phase?.end
  return {lat,lon,name,code,crossFt,altitudeFtMSL:crossFt??(estimate==null?null:Math.round(estimate))}
 })
 return {version:4,patterns:circuits.save(),distance:paths.reduce((t,l)=>t+l.nm,0),datum:'WGS84',...nav.export(),waypoints}
}
function download(){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(routeDoc(),null,2)],{type:'application/json'}));a.download='AeroAtlas-route.json';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
function valid(a){return Number.isFinite(a?.lat)&&Math.abs(a.lat)<=85.0511287&&Number.isFinite(a.lon)&&Math.abs(a.lon)<=180}
function use(r){
 if(!Array.isArray(r.waypoints)||!r.waypoints.length||r.waypoints.length>50||!r.waypoints.every(valid))throw Error('Invalid route')
 route=r.waypoints.map((a,i)=>({lat:a.lat,lon:a.lon,crossFt:Number.isInteger(a.crossFt)&&a.crossFt>=-1500&&a.crossFt<=35000?a.crossFt:undefined,code:String(aliases.get(a.code)||a.code||'WP'+(i+1)).slice(0,12),name:String(a.name||coords(a)).slice(0,80)}))
 for(const point of route){
  const site=lookup.get(point.code)
  if(site&&Math.abs(point.lat-site.lat)<.01&&Math.abs(point.lon-site.lon)<.01)point.ft=site.ft
 }
 circuits.restore(r.patterns);nav.load(r)
 custom=route.length+1;flightOn=true;panel('');closePop();plan(true);render();fit()
}
$('#download').onclick=download
$('#import').onchange=async e=>{try{use(JSON.parse(await e.target.files[0].text()))}catch{toast('Choose an AeroAtlas route JSON with valid lat and lon values.')}e.target.value=''}
const persist=()=>localStorage.setItem('atlas-routes',JSON.stringify(saved))
$('#save').onclick=()=>{
 try{saved=[{title:routeName(),...routeDoc()},...saved.filter(s=>s.title!==routeName())].slice(0,35);persist();panel('files');toast('Route saved in this browser')}catch{toast('Storage unavailable. Download your route as JSON.')}
}
const check=(id,label,on)=>'<label class="row">'+label+'<input type="checkbox" id="'+id+'" '+(on?'checked':'')+'></label>'
const spaces=airspace(map,check,esc,toast)
const plates=procedures(map,esc,closePop,()=>{panel('');plan(false)},toast)
const airborne=track(map,nav,spaces,sample,lookup,render,()=>({three:is3d,visible:flightOn,scale:mode==='cultural'?1:exag}))
const radio=localTraffic(map,$('#traffic'),()=>{panel('');if(mobile())plan(false)},()=>({three:is3d,scale:mode==='cultural'?1:exag}))
$('#traffic').onclick=()=>panel(panelName==='traffic'?'':'traffic')
const picker=$('#panel')
let selectedSheet,followBand
const sheetName=id=>id[0]+'-'+Number(id.slice(1))
for(const [band,name,sample] of [['H','High','H06'],['L','Low','L17']]){
 if(!sheets.some(sheet=>sheet.id[0]===band))continue
 const button=document.createElement('button')
 button.dataset.band=band
 button.title='IFR '+name+' · Follow map center'
 button.setAttribute('aria-pressed','false')
 const preview=document.createElement('div')
 if(sheets.some(sheet=>sheet.id===sample)){
  preview.style.backgroundImage='url("'+dataBase+'data/charts/enroute-261224/'+sample+'/9/118/205.webp")'
 }
 button.append(preview,'IFR '+name)
 button.onclick=()=>followChart(band)
 $('#quick [data-map=cultural]').before(button)
}
function highlightBand(){
 for(const b of $$('#quick [data-band]')){
  const active=mode==='ifr'&&selectedSheet?.id[0]===b.dataset.band
  b.classList.toggle('active',active)
  b.setAttribute('aria-pressed',String(active))
 }
}
function chartPicker(){
 if(!sheets.length)return ''
 return ['H','L'].filter(k=>sheets.some(s=>s.id[0]===k)).map(k=>{
  const active=mode==='ifr'&&followBand===k
  return '<button data-ifr="'+k+'" class="item '+(active?'active':'')+'">'+icon('Map')+'<div class="body"><strong>IFR '+(k==='H'?'High':'Low')+'</strong><small>US enroute · '+(active?sheetName(selectedSheet.id)+' · ':'')+'Follows map center</small></div>'+(active?icon('Check'):'')+'</button>'
 }).join('')+'<label class="row">FAA enroute<select id="enroute"><option value="">Select a sheet</option>'+
  ['H','L'].map(k=>'<optgroup label="'+(k==='H'?'High':'Low')+' altitude · CONUS">'+sheets.filter(s=>s.id[0]===k).map(s=>'<option value="'+s.id+'" '+(mode==='ifr'&&selectedSheet===s?'selected':'')+'>'+sheetName(s.id)+'</option>').join('')+'</optgroup>').join('')+
  '</select></label><p class="caption">FAA · 24 Dec 2026 – 18 Feb 2027 · US sheets only. Check margins and insets.</p>'
}
function followChart(band){
 const {lat,lon}=current()
 // Favor the sheet with the largest relative margin to its nearest edge.
 let best,margin=-1
 for(const sheet of sheets){
  if(sheet.id[0]!==band)continue
  const [w,s,e,n]=sheet.bounds
  const score=Math.min((lon-w)/(e-w),(e-lon)/(e-w),(lat-s)/(n-s),(n-lat)/(n-s))
  if(score>=0&&score>margin){best=sheet;margin=score}
 }
 if(!best){
  if(mode==='ifr'&&followBand)switchMap('terrain',false)
  toast('No IFR sheet here · Choose a US sheet in Layers')
  return
 }
 if(mode==='ifr'&&followBand===band&&best===selectedSheet)return
 chooseSheet(best,band)
}
function chooseSheet(sheet,band){
 if(!sheet)return
 if(map.getLayer('ifr-sheet'))map.removeLayer('ifr-sheet')
 if(map.getSource('ifr-sheet'))map.removeSource('ifr-sheet')
 selectedSheet=sheet
 followBand=band
 const [w,s,e,n]=sheet.bounds
 map.addSource('ifr-sheet',{type:'raster',minzoom:3,maxzoom:sheet.maxzoom,tileSize:512,
  bounds:[w+1e-8,s+1e-8,e-1e-8,n-1e-8],tiles:[dataBase+'data/charts/enroute-261224/'+sheet.id+'/{z}/{x}/{y}.webp']})
 map.addLayer({id:'ifr-sheet',source:'ifr-sheet',type:'raster',paint:{'raster-fade-duration':0}},'sectional')
 switchMap('ifr',false)
 highlightBand()
 credits()
 if(panelName==='layers')panel('layers')
 if(!band)map.fitBounds([[w,s],[e,n]],{padding:45,duration:450})
}
function panel(kind){
 $('#traffic').setAttribute('aria-expanded',String(kind==='traffic'))
 radio.dismiss()
 picker.dataset.tool=kind;panelName=kind;picker.hidden=!kind;$('#maps').classList.toggle('on',kind==='layers');$('#settings').classList.toggle('on',kind==='settings')
 if(!kind)return
 plates.clear()
 if(mobile())plan(false)
 closePop()
 const title={traffic:'ADS-B traffic',settings:'Settings',layers:'Map layers',files:'Saved routes'}[kind]
 let b='<div class="title"><h2>'+title+'</h2><button id="exitPanel" aria-label="Close panel">'+icon('X')+'</button></div>'
 if(kind==='layers')b+='<div style="display:flex;gap:6px;margin:8px 0">'+['World','Alaska','Hawaii'].map(name=>'<button class="outlined" data-area="'+name+'">'+name+'</button>').join('')+'</div>'
 if(kind==='layers')b+=['terrain','imagery','sectional','cultural'].map((m,i)=>'<button data-base="'+m+'" class="item '+(mode===m?'active':'')+'">'+icon(['Mountain','Satellite','Map','Grid2x2'][i])+'<div class="body"><strong>'+['Terrain','Satellite','FAA sectional','Cultural'][i]+'</strong><small>'+['Elevation, roads and water',products.sentinel?'Sentinel-2 · local coverage · USGS and aerial detail':'Blue Marble · Stored USGS and NAIP imagery',offline?'US incl. AK and HI · '+layers.sectional.effective:'Dallas–Fort Worth · 29 Oct 2026','Airfields · Roofs, taxiways and diagrams'][i]+'</small></div>'+(mode===m?icon('Check'):'')+'</button>').join('')+chartPicker()+spaces.controls()+check('air','Airport markers',airOn)+check(navaids.id,navaids.label,navaids.on)+check(rnav.id,rnav.label,rnav.on)+check('obstacles','FAA obstacles',dof.on)+dof.controls()+'<p class="caption" id="dofNote">'+esc(dof.description())+'</p>'+check('retired','Show closed airports',closedOn)+check('grass','Show grass strips',grassOn)+check('private','Include private fields',privateOn)+check('flight','Flight path',flightOn)+check('names','Place names',labels)+check('lines','Latitude / longitude grid',grid)+'<p class="caption">The FAA edition is fixed. Check for gaps along sheet edges. Airport symbols and route lines are independent overlays.</p>'
 if(kind==='settings')b+=menuBtn('log','Route','Aircraft & navigation log')+'<label class="row">3D relief ×<input type="number" id="exag" min="1" max="4" step=".1" value="'+exag+'"></label>'+menuBtn('files','FolderOpen','Saved routes')+menuBtn('load','Upload','Import route')+menuBtn('home','Mountain','Lake Tahoe example')+menuBtn('dfw','Map','Dallas–Fort Worth example')+'<p class="caption">Distances use great-circle calculations. Courses are true. Times use the nav log and assume steady conditions per leg. Coordinates use WGS84 latitude, longitude.</p><p class="caption">Experimental viewer only. Never use for flight navigation. Terrain may be exaggerated.</p>'
 if(kind==='files')b+=saved.map((s,i)=>'<div class="row"><button class="item" data-open="'+i+'"><div class="body"><strong>'+esc(s.title)+'</strong><small>'+(Number.isFinite(s.distance)?s.distance:total(s.waypoints)).toFixed(1)+' NM</small></div></button><button class="tiny" data-delete="'+i+'" aria-label="Delete route">'+icon('Trash2',16)+'</button></div>').join('')+(!saved.length?'<p class="empty">No routes saved in this browser.</p>':'')+menuBtn('load','Upload','Import route')+menuBtn('home','Mountain','Lake Tahoe example')+menuBtn('dfw','Map','Dallas–Fort Worth example')
 if(offline&&kind==='layers')b+='<p id="capacity" class="caption">Checking local coverage…</p>'
 picker.innerHTML=b
 if(kind==='traffic')picker.append(radio)
 if(offline&&kind==='layers')getData('library.json',{cache:'no-store'}).then(r=>r.json()).then(info=>{
   const el=$('#capacity')
   if(el)el.textContent=(info.charts==null?'':info.charts+' FAA sheets · ')+(info.pyramid?'Overview ready':'Building overview')+' · '+info.grids+' / '+info.total+' one-arc-second grids on disk. Overview terrain fills missing areas. '+(info.planet?'World streets ready.':'World overview · local streets where available.')
 }).catch(()=>{const el=$('#capacity');if(el)el.textContent='Local coverage unavailable.'})
 $$('[data-area]').forEach(btn=>btn.onclick=()=>{
  const [lon,lat,zoom]={World:[-105,24,Math.max(0,Math.log2(Math.min(map.getContainer().clientWidth,map.getContainer().clientHeight)*.0045))],Alaska:[-151,63,3.7],Hawaii:[-157.5,20.8,6]}[btn.dataset.area]
  panel('');plan(false);mode3(false);map.easeTo({center:[lon,lat],zoom,bearing:0,pitch:0,duration:800})
 })
 $('#exitPanel').onclick=()=>panel('')
}
picker.onclick=e=>{
 const d=e.target.closest('button')?.dataset;if(!d)return
 if(d.ifr){followChart(d.ifr);return}
 if(d.base)switchMap(d.base)
 if(d.action==='log'){panel('');nav.open();return}
 if(d.open!=null)use(saved[d.open])
 if(d.delete!=null){saved.splice(+d.delete,1);persist();panel('files')}
 if(d.action==='load')$('#import').click()
 if(d.action==='files')panel('files')
 if(['home','dfw'].includes(d.action)){
  const dfw=d.action==='dfw'
  nav.reset();circuits.restore();route=dfw?texas():tahoe();flightOn=true;render();panel('');plan(!mobile());switchMap(dfw?'sectional':'terrain',false)
  if(dfw)fit();else{mode3(false);map.easeTo({...start(),center:[-119.935,39.108]})}
 }
}
picker.onchange=({target:t})=>{
 if(t.id==='enroute'){if(t.value)chooseSheet(sheets.find(s=>s.id===t.value));else switchMap('terrain');return}
 if(t.dataset.dofBand!=null){closePop();dof.band(+t.dataset.dofBand,t.checked);return}
 if(t.id==='airspace'||t.id.startsWith('space')){closePop();spaces.toggle(t);return}
 switch(t.id){
 case 'retired':selectedClosed='';closedOn=t.checked;closePop();showCulture.closed(closedOn);refreshMarkers();break
 case 'grass':grassOn=t.checked;refreshMarkers();break
 case 'private':privateOn=t.checked;refreshMarkers();break
 case 'navaids':toggleStations(navaids,t.checked);break
 case 'obstacles':closePop();dof.toggle(t.checked);break
 case 'rnav':toggleStations(rnav,t.checked);break
 case 'air':airOn=t.checked;refreshMarkers();break
 case 'flight':flightOn=t.checked;draw();break
 case 'lines':grid=t.checked;drawGrid();break
 case 'names':labels=t.checked;visibility();break
 case 'exag':exag=Math.max(1,Math.min(4,+t.value||1));t.value=exag;if(is3d&&mode!=='cultural')map.setTerrain({source:'terrain',exaggeration:exag});break
 }
}
const inChart=a=>{if(offline)return true;let [w,s,e,n]=layers.sectional.bounds;return a.lon>w&&a.lon<e&&a.lat>s&&a.lat<n}
function visibility(){
 if(map.getLayer('ifr-sheet'))map.setLayoutProperty('ifr-sheet','visibility',mode==='ifr'?'visible':'none')
 for(const layer of style.layers){
  let on=true
  if(['imagery','sectional'].includes(layer.id))on=layer.id===mode
  if(layer.type==='symbol')on=labels
  if(offline&&mode==='imagery'&&layer.type!=='symbol')on=['background','imagery'].includes(layer.id)
  if(mode==='cultural')on=['background','world','imagery'].includes(layer.id)
  if(layer.id==='earth'||layer.id==='sentinel')on=['imagery','cultural'].includes(mode)
  if(layer.id.startsWith('ortho-')||['imageryHD','naipHD'].includes(layer.id))on=offline&&(mode==='imagery'||mode==='cultural')
  if(map.getLayer(layer.id))map.setLayoutProperty(layer.id,'visibility',on?'visible':'none')
 }
}
// Save the camera before Cultural hides the plan and changes map padding.
function rememberView(){
 map.stop()
 cultureHistory.push({
  mode,is3d,lastView,planOpen:!$('#plan').hidden,
  camera:{center:map.getCenter().toArray(),zoom:map.getZoom(),bearing:map.getBearing(),
          pitch:map.getPitch(),padding:{...map.getPadding()}}
 })
}
function closeCulture(){
 const previous=cultureHistory.pop()
 if(!previous)return
 map.stop()
 closePop()
 panel('')
 if(previous.is3d!==is3d){mode3(previous.is3d);map.stop()}
 switchMap(previous.mode,false)
 lastView=previous.lastView
 plan(previous.planOpen)
 map.easeTo({...previous.camera,duration:450})
}
function switchMap(m,move=true){
 if(m!=='ifr')followBand=null
 if(m==='cultural'&&mode!=='cultural')rememberView()
 if(mode==='cultural'&&m!=='cultural')cultureHistory.length=0
 if (mobile())plan(false)
 if(m===mode&&!(m==='sectional'&&!inChart(current())))return
 const was=mode;mode=m;closePop();visibility()
 if(m==='cultural'){panel('');plan(false)}
 if(is3d&&m==='cultural')map.setTerrain(null)
 if(is3d&&was==='cultural')map.setTerrain({source:'terrain',exaggeration:exag})
 showCulture(m==='cultural',is3d)
 refreshMarkers()
 if(!offline&&m==='sectional'&&!inChart(current())&&move&&was!=='cultural'){
  lastView={center:map.getCenter(),zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()}
  map.easeTo({center:[-97.05,32.9],zoom:Math.max(8.5,initialZoom()-.07),bearing:0,duration:750})
 }else if(was==='sectional'&&m!=='cultural'&&lastView&&move&&inChart(current()))map.easeTo({...lastView,pitch:is3d?+$('#angle').value:0,duration:650})
 if(m!=='sectional')lastView=null
 if(m==='sectional')toast(offline?'FAA · US only · '+layers.sectional.effective+' – '+layers.sectional.expires:'Dallas–Fort Worth · FAA sample · 29 Oct – 24 Dec 2026')
 highlightBand()
 $$('[data-map]').forEach(b=>b.classList.toggle('active',b.dataset.map===mode))
 if(panelName==='layers')panel('layers');readout(current())
 credits()
}
let dateTimer,dateKey=''
function refreshDate(){
 const el=$('#photoDate')
 if(!el)return
 const {lat,lng}=map.getCenter()
 const area=map.getZoom()>=14&&orthos.find(({bounds:[w,s,e,n]})=>lng>=w&&lng<e&&lat>s&&lat<=n)
 if(area&&['imagery','cultural'].includes(mode)&&map.getSource('ortho-'+area.id)&&map.isSourceLoaded('ortho-'+area.id)){
  dateKey=''
  el.textContent=(area.id==='eham-2026'?'Samenwerkingsverband Beeldmateriaal · CC BY 4.0 · ':'NAIP · ')+area.date+' · '+area.resolution+' m'
  return
 }
 if(map.getZoom()<14.5||!detailed.has(tile(lat,lng,16).join('/'))){
  const level=Math.min(14,Math.max(8,Math.round(map.getZoom()+1)))
  if(products.sentinel&&map.getZoom()>=7&&sentinelTiles.has(tile(lat,lng,level).join('/'))){
   dateKey='';el.textContent='ESA WorldCover · Copernicus Sentinel-2 · 2021 composite · CC BY 4.0';return
  }
  dateKey='';el.textContent=lng>=-126&&lng<=-66&&lat>=24&&lat<=50?'USGS · Dates vary':'Blue Marble · Overview';return
 }
 const key=Math.round(lng*20037508.342789244/180)+'/'+Math.round(Math.asinh(Math.tan(lat*Math.PI/180))*6378137)
 if(dateKey===key)return
 dateKey=key
 el.textContent='NAIP · Checking date…'
 clearTimeout(dateTimer)
 dateTimer=setTimeout(async()=>{
  try{
   const {dates}=await (await getData('photo-date/'+key)).json()
   if(key!==dateKey)return
   if(!dates?.length)throw Error()
   const fmt=d=>d.length===4?d:new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'})
   el.textContent='NAIP · Center · '+dates.map(fmt).join(' / ')
  }catch{if(key===dateKey)el.textContent='NAIP · Date unavailable'}
 },900)
}
map.on('movestart',()=>{dateKey='';clearTimeout(dateTimer);if($('#photoDate'))$('#photoDate').textContent='USGS · Dates vary'})
map.on('moveend',refreshDate)
map.on('sourcedata',e=>{if(['naipHD','sentinel','ortho-eham-2026'].includes(e.sourceId)&&!map.isMoving())refreshDate()})
map.on('idle',refreshDate)
function credits(){
 dateKey='';queueMicrotask(refreshDate)
 $('#source').innerHTML=(offline?(new URL(dataBase).origin===location.origin?'Local · ':'')+'Natural Earth · NOAA ETOPO · USGS 3DEP · <span title="produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.">Copernicus GLO-30</span> · ':'')+(mode==='ifr'?'FAA '+sheetName(selectedSheet.id)+' · 24 Dec 2026 – 18 Feb 2027 · ':mode==='sectional'?(offline?'FAA · '+layers.sectional.effective+' – '+layers.sectional.expires+' · ':'FAA · DFW 29 OCT 2026 · '):['imagery','cultural'].includes(mode)?'<strong id="photoDate">USGS · Dates vary</strong> · ':'')+'<a href="https://openfreemap.org/" target="_blank">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a> · <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Mapzen</a>'
}
function mode3(on){
 is3d=on;spaces.mode(on)
 showCulture(mode==='cultural',on)
 $('#flat').classList.toggle('selected',!on);$('#tilt').classList.toggle('selected',on);$('#pitch').hidden=!on;map.stop()
 if(on){
  if(!map.getSource('terrain'))map.addSource('terrain',demSource())
  if(mode!=='cultural')map.setTerrain({source:'terrain',exaggeration:exag});map.dragRotate.enable();map.touchZoomRotate.enableRotation()
  map.easeTo({pitch:+$('#angle').value||55,bearing:-14,duration:650})
 }else{
  map.setTerrain(null);if(map.getSource('terrain'))map.removeSource('terrain')
  map.dragRotate.disable();map.touchZoomRotate.disableRotation();map.easeTo({pitch:0,bearing:0,duration:600})
 }
}
const query=$('#query'),matches=$('#matches')
function closeSearch(){matches.hidden=true;query.value='';query.blur();$('#clear').hidden=true;$('#search kbd').hidden=false}
const suggestions=()=>{
 const raw=query.value.trim()
 const q=(aliases.get(raw.toUpperCase())||raw).toLowerCase()
 $('#clear').hidden=!q;$('#search kbd').hidden=!!q
 const pair=q.split(/[\s,]+/).filter(Boolean).map(Number)
 const point={lat:pair[0],lon:pair[1]}
 if(q&&pair.length===2&&valid(point))known=[{...point,name:coords(point)}]
 else if(!q)known=[lookup.get('KDFW'),...texas(),lookup.get('KDAL')]
 else {
  const key=normalize(q),c=map.getCenter(),near=a=>(a.lat-c.lat)**2+(a.lon-c.lng)**2
  const pool=rnav.on&&rnav.data&&key.length>=2?searchable.concat(rnav.data.filter(a=>a.search.startsWith(key))):searchable
  known=key?pool.filter(a=>a.search.includes(key)).sort((a,b)=>score(b)-score(a)||near(a)-near(b)).slice(0,7):[]
 }
 function score(a){return (a.code.toLowerCase()===q?120:a.lid?.toLowerCase()===q?90:a.iata.toLowerCase()===q?50:normalize(a.name).startsWith(normalize(q))?22:0)+(a.use==='PU'?2:0)+(a.code.toLowerCase().startsWith(q)?12:0)+(a.city.toLowerCase().startsWith(q)?6:0)+(a.type==='l'?4:0)}
 matches.hidden=false
 matches.innerHTML=known.map((a,i)=>'<button class="item '+(!i?'highlight':'')+'" data-hit="'+i+'">'+icon(a.code&&!a.rnav?'Plane':'MapPin')+'<div class="body"><strong>'+esc(a.closed?'CLOSED · '+a.ident:a.code||'Coordinates')+'</strong><small>'+esc(a.name)+(a.use?' · '+esc(airInfo(a)):'')+'</small></div></button>').join('')||'<div class="empty">No match. Try KDFW or 32.885, -97.277.</div>'
}
function hint(){query.placeholder=mobile()?'Search':'Search airports, places or lat, lon'}
hint();addEventListener('resize',hint)
query.oninput=query.onfocus=suggestions
function pick(i){const a=known[i];if(!a)return;closeSearch();if(tool){choose(a);if(!map.getBounds().contains(pos(a)))map.easeTo({center:pos(a),duration:500})}else go(a)}
matches.onclick=e=>pick(e.target.closest('button')?.dataset.hit)
query.onkeydown=e=>{
 const active=$('#matches .highlight');if(!active)return
 const i=+active.dataset.hit
 if(e.key==='Enter'){e.preventDefault();pick(i)}
 else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();active.classList.remove('highlight')
  const next=matches.children[(i+(e.key==='ArrowDown'?1:-1)+known.length)%known.length];next.classList.add('highlight');next.scrollIntoView({block:'nearest'})
 }
}
$('#clear').onclick=()=>{query.value='';query.focus();suggestions()}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#search'))closeSearch();if(!e.target.closest('#options,#more'))menu.hidden=true})
addEventListener('keydown',e=>{if(e.key==='Escape'){closeSearch();panel('');endTool();closePop();menu.hidden=true}if(e.key==='/'&&e.target.tagName!=='INPUT'){e.preventDefault();query.focus()}})

function readout(a){
 readAt=a
 const z=map.getZoom()
 $('#coords span').textContent=Math.abs(a.lat).toFixed(5)+'° '+(a.lat<0?'S':'N')+'   '+Math.abs(a.lon).toFixed(5)+'° '+(a.lon<0?'W':'E')
 $('#tile').textContent='XYZ   '+xyz(a)
 $('#elevation').textContent='Elev  —'
 clearTimeout(readTimer)
 readTimer=setTimeout(()=>sample(a.lat,a.lon,z).then(v=>{if(a===readAt&&v!=null)$('#elevation').textContent='Elev  '+Math.round(v*3.28084).toLocaleString()+' ft'+(offline?' · '+origin(a.lat,a.lon,z):'')}).catch(()=>{}),offline?95:0)
}
function scale(){
 const y=map.getContainer().clientHeight-25
 const l=map.unproject([0,y]),r=map.unproject([100,y]),nm=l.distanceTo(r)/1852
 const value=[.005,.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100,200,500,1000,2000].filter(v=>v<nm).pop()||.005
 $('#scale').style.width=Math.min(115,100*value/nm)+'px';$('#scale').textContent=value+' NM'
}
$('#coords').onclick=()=>copy(readAt)
$('#maps').onclick=()=>panel(panelName==='layers'?'':'layers')
$('#settings').onclick=()=>panel(panelName==='settings'?'':'settings')
$('#closePlan').onclick=()=>plan(false);$('#planToggle').onclick=()=>plan($('#plan').hidden)
$('#add').onclick=()=>begin('add');$('#measure').onclick=()=>begin('measure')
$('#plus').onclick=()=>map.zoomIn();$('#minus').onclick=()=>map.zoomOut()
$('#fit').onclick=fit;$('#north').onclick=()=>map.resetNorth()
$('#tilt').onclick=()=>mode3(true);$('#flat').onclick=()=>mode3(false)
$('#angle').oninput=e=>map.setPitch(+e.target.value)
$('#expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
document.onfullscreenchange=()=>$('#expand').innerHTML=icon(document.fullscreenElement?'Minimize':'Maximize')
$('#locate').onclick=()=>navigator.geolocation?navigator.geolocation.getCurrentPosition(({coords:c})=>go({lat:c.latitude,lon:c.longitude,name:'My location'}),()=>toast('Location unavailable. Enter latitude, longitude in search.'),{timeout:9000}):toast('Location needs HTTPS or localhost.')
$('#quick').onclick=e=>{let m=e.target.closest('button')?.dataset.map;if(m)switchMap(m)}
map.on('click',e=>{if(popup?.isOpen()){closePop();return}
 if(!tool){const obstacle=dof.pick(e.point);if(obstacle){popup=obstacle;return}}
 if(mode==='cultural'&&!tool&&map.getLayer('boundaryT')){
  const f=map.queryRenderedFeatures(e.point,{layers:['airHit','roofFill','blocksT','pathsT','runwayFill','runwayNumbers','nodesT','historicPath','historicTaxi','historicFill']})[0]
  const site=lookup.get(f?.properties.airport)
  if(site){details(site);return}
 }
 choose({lat:e.lngLat.lat,lon:e.lngLat.wrap().lng})})
map.on('mousemove',e=>readout({lat:e.lngLat.lat,lon:e.lngLat.wrap().lng}))
map.on('move',()=>{$('#north svg').style.transform='rotate('+(-map.getBearing())+'deg)';readout(current());scale()})
map.on('pitch',()=>{if(is3d){$('#angle').value=Math.round(map.getPitch());$('#pitch output').textContent=$('#angle').value+'°'}})
map.on('moveend',()=>{if(mode==='ifr'&&followBand)followChart(followBand);if(map.getSource('flight')){draw();drawGrid()}})
map.on('idle',()=>readout(readAt||current()))
map.once('style.load',()=>{startLayers();airborne.install();radio.install();visibility();render();drawGrid();scale();readout(current())})
credits();render();scale();readout(current())

const sat=new URLSearchParams(location.search).get('satellite')
const cultureSite=lookup.get((sat||new URLSearchParams(location.search).get('culture'))?.toUpperCase())
if(cultureSite)map.once('style.load',()=>{
 focusClosed(cultureSite)
 switchMap(sat?'imagery':'cultural',false)
 map.stop().jumpTo({center:pos(cultureSite),zoom:15,bearing:0,pitch:0})
})

// The reader only emits a nonempty selection for a new, successful METAR POST.
let windRequest=0
const windKey=document.createElement('button')
windKey.hidden=true
windKey.style.cssText='position:absolute;left:14px;top:14px;z-index:3;padding:8px 12px;border-radius:8px;background:#073431;color:#75ffd2;font-weight:600;max-width:75vw'
windKey.title='Clear wind estimate'
windKey.onclick=()=>document.dispatchEvent(new CustomEvent('runwaywind',{detail:{features:[]}}))
document.querySelector('main').append(windKey)
document.addEventListener('runwaywind',async({detail:{code,features}})=>{
 windKey.hidden=true
 const request=++windRequest
 const empty={type:'FeatureCollection',features:[]}
 if(map.getSource('wind'))map.getSource('wind').setData(empty)
 if(!features.length)return
 const rows=(await runways())[code]
 if(request!==windRequest||!rows)return
 const selected=geometry(rows,code).filter(f=>features.includes(f.properties.name))
 if(!map.getSource('wind')){
  map.addSource('wind',{type:'geojson',data:empty})
  for(const [id,color,width] of [['windEdge','#073d3c',9],['windLine','#52ffbd',5]])
   map.addLayer({id,type:'line',source:'wind',minzoom:10,filter:['==',['get','kind'],'windEnd'],
    paint:{'line-color':color,'line-width':width}})
  map.addLayer({id:'windLabel',type:'symbol',source:'wind',minzoom:10,filter:['==',['get','kind'],'runwayNumber'],
   layout:{'text-field':['get','name'],'text-font':['Noto Sans Bold'],'text-size':['interpolate',['linear'],['zoom'],12,11,16,19],
    'text-allow-overlap':true,'text-ignore-placement':true},
   paint:{'text-color':'#75ffd2','text-halo-color':'#073431','text-halo-width':2}})
 }
 windKey.textContent=code+' · Wind estimate · '+features.join(' / ')+'  ×'
 windKey.hidden=false
 map.getSource('wind').setData({...empty,features:selected})
})

document.addEventListener('framewind',({detail:rows})=>{
 closePop()
 const bounds=new maplibregl.LngLatBounds()
 for(const [,a,b] of rows)bounds.extend(a).extend(b)
 map.fitBounds(bounds,{maxZoom:16,padding:{left:50,right:mode==='cultural'&&!mobile()?370:70,top:80,bottom:120},duration:650})
})
