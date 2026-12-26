import {geometry,runways} from './runways.js?v=pairs'
import {getData} from './endpoints.js'
import {rasterLevel} from './tiles.js?v=world2'
const $=id=>document.getElementById(id)
const original=await (await getData('data/cultural/windows.json')).json()
export const closedSites=await getData('data/cultural/closed.json').then(r=>r.json()).catch(()=>[])
closedSites.sort((a,b)=>Number(!!b.photo)-Number(!!a.photo)||Number(!!b.window)-Number(!!a.window))
const windows={...original}
const lon=x=>x/65536*360-180,lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/65536)))*180/Math.PI
export const hasCulture=code=>Object.hasOwn(windows,code)
const overlaps=(b,[w,s,e,n])=>b.getWest()<e&&b.getEast()>w&&b.getNorth()>s&&b.getSouth()<n
export function culture(map,closeView){
 const box=document.createElement('aside')
 box.id='culture';box.className='sheet';box.hidden=true
 box.innerHTML='<div><strong>Airfield features</strong><button id="closeCulture" title="Return to previous view">Close</button></div><small id="siteCount"></small><small id="mapNote" style="line-height:1.25" hidden></small><div class="ck"><label><input type="checkbox" id="roofs" checked> Roofs</label><label><input type="checkbox" id="linesT" checked> Airfield</label><label><input type="checkbox" id="pts" checked> Points</label></div><div class="ck"><label><input type="checkbox" id="taxiLines" checked> Taxiways</label><label><input type="checkbox" id="taxiLabels" checked> Taxiway labels</label></div><div><label><input type="checkbox" id="diagramFill" checked> Diagram pavement</label></div><div><button id="latest">Latest</button><a id="geoFile">GeoJSON ↓</a></div><div><label for="heightT">Assumed height</label><input id="heightT" type="range" min="2" max="30" value="6"><output id="heightV">6 m</output></div><div><button id="compareT">Imagery only</button><a href="airfields.html" target="_blank" rel="noopener">Site list ↗</a></div><small>Estimated shapes · Not for taxi guidance</small>'
 document.querySelector('main').append(box)
 let lastTaxi=true,on=false,three=false,compare=false,started=false
 const sites=new Map()
 const kinds=['airHit','boundaryT','surfaceT','roofFill','roofEdge','blocksT','pathsT','nodesT']
 function init(){
  if(map.getSource('trace'))return
  map.addSource('trace',{type:'geojson',data:{type:'FeatureCollection',features:[]},maxzoom:19,tolerance:0})
  function layer(id,type,types,paint){
   map.addLayer({id,type,minzoom:id==='nodesT'?12:0,source:'trace',filter:['in',['get','kind'],['literal',types.split(' ')]],paint})
  }
  layer('nodesT','circle','junction end pad gate reference',{'circle-color':'#ff843d','circle-stroke-color':'white','circle-stroke-width':1.3,'circle-radius':['match',['get','kind'],'junction',2.5,'gate',2,5]})
  layer('airHit','fill','boundary',{'fill-opacity':0})
  layer('boundaryT','line','boundary',{'line-color':'#fff','line-width':1.8,'line-dasharray':[3,3]})
  layer('surfaceT','fill','apron helipad',{'fill-color':'#ffcd73','fill-opacity':.24})
  layer('chartFill','fill','taxiSurface diagramPavement',{'fill-color':'#ffcb42','fill-opacity':['match',['get','kind'],'taxiSurface',.33,.22]})
  layer('chartOutline','line','taxiSurface diagramPavement',{'line-color':'#ffd15a','line-width':1,'line-opacity':.68})
  layer('roofFill','fill','roof',{'fill-color':'#1adadd','fill-opacity':.45})
  layer('roofEdge','line','roof',{'line-color':'#093c57','line-width':1.2})
  layer('blocksT','fill-extrusion','roof',{'fill-extrusion-color':'#76e2ee','fill-extrusion-height':6,'fill-extrusion-opacity':.96,'fill-extrusion-vertical-gradient':true})
  layer('runwayFill','fill','runwaySurface',{'fill-color':'#263447','fill-opacity':.65,'fill-outline-color':'#fafafa'})
  layer('runwayEdge','line','runwaySurface',{'line-color':'#f4f6f8','line-width':1.2})
  layer('pathsT','line','runway taxiway',{'line-color':['match',['get','kind'],'runway','#fff','#ffce56'],'line-width':['match',['get','kind'],'runway',1,1.6]})
  map.addLayer({id:'runwayNumbers',type:'symbol',source:'trace',minzoom:11.5,
   filter:['==',['get','kind'],'runwayNumber'],
   layout:{'text-field':['get','name'],'text-font':['Noto Sans Bold'],'text-size':['interpolate',['linear'],['zoom'],12,11,16,19],
    'text-allow-overlap':true,'text-ignore-placement':true},
   paint:{'text-color':'#fff','text-halo-color':'#17212f','text-halo-width':2}})
  map.addLayer({id:'taxiNames',type:'symbol',source:'trace',minzoom:13,
   filter:['all',['==',['get','kind'],'taxiway'],['has','name'],['!', ['has','label_center']]],
   layout:{'symbol-placement':'line','symbol-spacing':190,'text-field':['get','name'],'text-font':['Noto Sans Bold'],'text-size':13,'text-keep-upright':true,'text-padding':6},
   paint:{'text-color':'#ffdf58','text-halo-color':'#151c23','text-halo-width':2}})
  map.addLayer({id:'taxiCenters',type:'symbol',source:'trace',minzoom:13,
   filter:['==',['get','kind'],'taxiLabel'],
   layout:{'text-field':['get','name'],'text-font':['Noto Sans Bold'],'text-size':14,'text-padding':3},
   paint:{'text-color':'#ffdf58','text-halo-color':'#151c23','text-halo-width':2}})
  map.addLayer({id:'manualNames',type:'symbol',source:'trace',minzoom:13,
   filter:['==',['get','kind'],'manualLabel'],
   layout:{'text-field':['get','name'],'text-font':['Noto Sans Bold'],'text-size':13,'text-allow-overlap':true},
   paint:{'text-color':'#ffdf58','text-halo-color':'#151c23','text-halo-width':2}})
  for(const id of ['windEdge','windLine','windLabel'])if(map.getLayer(id))map.moveLayer(id)
  layer('historicFill','fill','historicApron',{'fill-color':'#ff8891','fill-opacity':.33})
  layer('historicEdge','line','historicBoundary',{'line-color':'#ff939c','line-width':2,'line-dasharray':[2,3]})
  layer('historicPath','line','historicRunway',{'line-color':'#ff7984','line-width':5,'line-dasharray':[3,1]})
  layer('historicTaxi','line','historicTaxiway',{'line-color':'#ffd368','line-width':3,'line-dasharray':[3,2]})
 }
 function show(){
  if(!map.getSource('trace'))return
  const roof=$('roofs').checked,air=$('linesT').checked
  const flags=[true,air,air,roof&&!three,roof&&!three,roof&&three,air,$('pts').checked]
  kinds.forEach((id,i)=>map.setLayoutProperty(id,'visibility',on&&!compare&&flags[i]?'visible':'none'))
  for(const id of ['runwayNumbers','runwayFill','runwayEdge'])map.setLayoutProperty(id,'visibility',on&&!compare&&air?'visible':'none')
  const taxi=$('taxiLines').checked
  for(const id of ['historicEdge','historicPath','historicTaxi','historicFill'])
   map.setLayoutProperty(id,'visibility',on&&(historyEnabled||focusHistory)&&!compare&&air&&(taxi||id!=='historicTaxi')?'visible':'none')
  $('diagramFill').disabled=!taxi||!air
  for(const id of ['chartFill','chartOutline'])map.setLayoutProperty(id,'visibility',on&&!compare&&air&&taxi&&$('diagramFill').checked?'visible':'none')
  $('taxiLabels').disabled=!taxi||!air
  $('taxiLines').disabled=!air
  if(lastTaxi!==taxi){
   map.setFilter('pathsT',['in',['get','kind'],['literal',taxi?['runway','taxiway']:['runway']]])
   map.setFilter('nodesT',['in',['get','kind'],['literal',taxi?['junction','end','pad','gate','reference']:['end','pad','gate','reference']]])
   lastTaxi=taxi
  }
  for(const id of ['taxiNames','taxiCenters','manualNames'])map.setLayoutProperty(id,'visibility',on&&!compare&&air&&taxi&&$('taxiLabels').checked?'visible':'none')
  map.setPaintProperty('blocksT','fill-extrusion-height',+$('heightT').value)
  $('heightV').value=$('heightT').value+' m'
  $('compareT').textContent=compare?'Show vectors':'Imagery only'
 }
 let png=new Set()
 let complete=false,revision='',visible=null,request=0,latest='',polling=false,photoRevision=''
 const link=$('geoFile')
 function register(code,[x,y,u,v],ready){
  windows[code]=[x,y,u,v]
  const frame=[lon(x),lat(v+1),lon(u+1),lat(y)]
  sites.set(code,{frame,ready})

 }
 for(const [code,win] of Object.entries(original))register(code,win,true)
 let historyEnabled=false,focusHistory='',photoCount=Object.keys(original).length
 for(const a of closedSites)if(a.window)register(a.code,a.window,!!a.photo)
 function counts(){
  $('siteCount').textContent=sites.size+' sites · '+(photoCount+closedSites.filter(a=>a.photo).length)+' with close-ups'
 }
 async function loadPaved(){
  try{
   const {sites:records,total}=await (await getData('data/cultural/paved.json',{cache:'no-store'})).json()
   for(const [code,r] of Object.entries(records))if(!sites.has(code))register(code,r.window,false)
   counts()
   if(on){map.fire('cultureupdate');drawVisible()}
   if(Object.keys(records).length<total)setTimeout(loadPaved,10000)
  }catch(e){console.warn('Paved airfields',e)}
 }
 loadPaved()
 $('latest').onclick=()=>{if(latest)map.fitBounds(sites.get(latest).frame,{padding:85,maxZoom:15})}
 async function load(){
  if(polling)return
  polling=true
  try{
   const res=await getData('data/cultural/live.json',{cache:'no-store'})
   if(!res.ok)return
   const text=await res.text()
   if(text===revision)return
   const {total,prior,sites:records,png:ext}=JSON.parse(text)
   png=new Set(ext||[])
   const active=Object.keys(records),done=active.filter(c=>records[c].photo)
   const added=active.some(c=>!sites.has(c))
   for(const c of active)if(!sites.has(c)||records[c].photo&&!sites.get(c).ready)register(c,records[c].window,records[c].photo)
   const changed=photoRevision!==done.join()
   photoRevision=done.join()
   const available=done.filter(c=>!records[c].blank||records[c].blank<records[c].tiles)
   latest=available.sort((a,b)=>records[a].time-records[b].time).at(-1)||active.at(-1)
   $('latest').textContent=latest?'Latest · '+latest:'Latest'
   photoCount=available.length+Object.keys(original).length;counts()
   complete=done.length+prior.length===total&&Array.isArray(JSON.parse(text).blank)
   revision=text
   if(on){
    if(added)map.fire('cultureupdate')

    if(changed)show()
   }
  }catch(e){console.warn('Airfield progress',e)}
  finally{polling=false;if(on)drawVisible()}
 }
 async function drawVisible(){
  if(!on||!map.getSource('trace'))return
  const b=map.getBounds()
  const codes=map.getZoom()<9?[]:[...sites].filter(([c,s])=>(historyEnabled||focusHistory===c||!c.startsWith('HIST-'))&&overlaps(b,s.frame)).map(([c])=>c)
  const key=codes.join()
  if(key===visible)return
  visible=key
  const ticket=++request
  const features=[],anchors=[],notes=[],display=[]
  let failed=false
  const catalog=codes.length?await runways():{}
  await Promise.all(codes.map(async code=>{
   try{
    const r=await getData('data/cultural/'+code+'.geojson?v=2612r1')
    if(!r.ok)throw Error(r.status)
    const site=await r.json()
    if(catalog[code]&&!site.closed)site.features.push(...geometry(catalog[code],code).filter(f=>f.properties.kind!=='windEnd'))
    if(site.mapNote&&(codes.length===1||site.closed&&map.getZoom()>=12))notes.push(site.mapNote)
    const named=new Set(site.features.filter(f=>f.properties.kind==='taxiLabel').map(f=>f.properties.name))
    for(const f of site.features){
     f.properties.airport=code
     features.push(f)
     if(f.properties.kind==='taxiway'&&(named.has(f.properties.name)||f.properties.label_disputed))
      display.push({...f,properties:{...f.properties,label_center:true}})
     else display.push(f)
     if(f.properties.label_center&&f.properties.kind==='taxiway'){
      const a=f.geometry.coordinates[0],b=f.geometry.coordinates.at(-1)
      anchors.push({type:'Feature',properties:{kind:'manualLabel',name:f.properties.name,airport:code},
       geometry:{type:'Point',coordinates:[(a[0]+b[0])/2,(a[1]+b[1])/2]}})
     }
    }
   }catch(e){failed=true;console.warn(code,e)}
  }))
  if(ticket!==request)return
  if(failed)visible=null
  const collection={type:'FeatureCollection',features}
  $('mapNote').textContent=[...new Set(notes)].join(' ')
  $('mapNote').hidden=!notes.length
  map.getSource('trace').setData({...collection,features:display.concat(anchors)})
  if(link.href.startsWith('blob:'))URL.revokeObjectURL(link.href)
  link.hidden=!features.length
  if(features.length){
   link.href=URL.createObjectURL(new Blob([JSON.stringify(collection)],{type:'application/geo+json'}))
   link.download='airfields.geojson'
  }
 }
 $('siteCount').textContent=sites.size+' local airfields'
 link.hidden=true
 load()
 setInterval(()=>{if(on&&!document.hidden&&!complete)load()},5000)
 map.on('moveend',()=>{drawVisible()})
 $('closeCulture').onclick=closeView
 box.oninput=()=>{compare=false;show()}
 $('compareT').onclick=()=>{compare=!compare;show()}
 const toggle=(visible,tilt)=>{
  on=visible;three=tilt;box.hidden=!on
  if(on&&!started){init();started=true}
  if(on){load();drawVisible()}
  show();
 }
 toggle.closed=(enabled,focus='')=>{historyEnabled=enabled;focusHistory=focus;visible=null;show();drawVisible()}
 toggle.level=()=>rasterLevel('imagery',map.getZoom())
 return toggle
}
