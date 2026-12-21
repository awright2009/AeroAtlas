import {rasterLevel} from './tiles.js'
const $=id=>document.getElementById(id)
const windows=await (await fetch('data/cultural/windows.json')).json()
const lon=x=>x/65536*360-180,lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/65536)))*180/Math.PI
export const hasCulture=code=>Object.hasOwn(windows,code)
export function culture(map){
 const box=document.createElement('aside')
 box.id='culture';box.className='sheet';box.hidden=true
 box.innerHTML='<div><strong>Airfield features</strong><button id="reframe">Show all</button></div><small id="siteCount"></small><div class="ck"><label><input type="checkbox" id="roofs" checked> Roofs</label><label><input type="checkbox" id="linesT" checked> Airfield</label><label><input type="checkbox" id="pts" checked> Points</label></div><div><label for="heightT">Assumed height</label><input id="heightT" type="range" min="2" max="30" value="6"><output id="heightV">6 m</output></div><div><button id="compareT">Imagery only</button><a id="geoFile">GeoJSON ↓</a></div><small>Estimated shapes · Not for taxi guidance</small>'
 document.querySelector('main').append(box)
 let on=false,three=false,compare=false,started=false
 const chunks=new Map(),sites=new Map(),photos=new Set(),bounds=new maplibregl.LngLatBounds()
 const kinds=['airHit','boundaryT','surfaceT','roofFill','roofEdge','blocksT','pathsT','nodesT']
 function init(){
  if(map.getSource('trace'))return
  map.addSource('trace',{type:'geojson',data:{type:'FeatureCollection',features:[]},maxzoom:19,tolerance:0})
  function layer(id,type,types,paint){
   map.addLayer({id,type,minzoom:id==='nodesT'?12:0,source:'trace',filter:['in',['get','kind'],['literal',types.split(' ')]],paint})
  }
  layer('airHit','fill','boundary',{'fill-opacity':0})
  layer('boundaryT','line','boundary',{'line-color':'#fff','line-width':1.8,'line-dasharray':[3,3]})
  layer('surfaceT','fill','apron helipad',{'fill-color':'#ffcd73','fill-opacity':.24})
  layer('roofFill','fill','roof',{'fill-color':'#1adadd','fill-opacity':.45})
  layer('roofEdge','line','roof',{'line-color':'#093c57','line-width':1.2})
  layer('blocksT','fill-extrusion','roof',{'fill-extrusion-color':'#76e2ee','fill-extrusion-height':6,'fill-extrusion-opacity':.96,'fill-extrusion-vertical-gradient':true})
  layer('pathsT','line','runway taxiway',{'line-color':['match',['get','kind'],'runway','#fff','#ffce56'],'line-width':['match',['get','kind'],'runway',3,1.6]})
  layer('nodesT','circle','junction end pad gate',{'circle-color':'#ff843d','circle-stroke-color':'white','circle-stroke-width':1.3,'circle-radius':['match',['get','kind'],'junction',2.5,'gate',2,5]})
 }
 function show(){
  if(!map.getSource('trace'))return
  const roof=$('roofs').checked,air=$('linesT').checked
  const flags=[true,air,air,roof&&!three,roof&&!three,roof&&three,air,$('pts').checked]
  for(const id of photos)if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none')
  kinds.forEach((id,i)=>map.setLayoutProperty(id,'visibility',on&&!compare&&flags[i]?'visible':'none'))
  map.setPaintProperty('blocksT','fill-extrusion-height',+$('heightT').value)
  $('heightV').value=$('heightT').value+' m'
  $('compareT').textContent=compare?'Show vectors':'Imagery only'
 }
 function fit(){
  if(bounds.isEmpty()||!on)return
  const mobile=innerWidth<=740
  const padding={top:mobile?218:60,bottom:mobile?108:130,left:30,right:mobile?42:355}
  if(padding.top+padding.bottom>=map.getContainer().clientHeight-40)padding.top=30
  map.setPadding({top:0,bottom:0,left:0,right:0})
  map.fitBounds(bounds,{padding,bearing:0,pitch:three?55:0,maxZoom:17,duration:650})
 }
 async function load(){
  $('siteCount').textContent='Loading airfields…'
  $('geoFile').hidden=true
  const features=[]
  await Promise.all(Object.entries(windows).map(async ([code,[x,y,u,v]])=>{
   try{
    const response=await fetch('data/cultural/'+code+'.geojson')
    if(!response.ok)return
    const data=await response.json()
    const frame=[lon(x),lat(v+1),lon(u+1),lat(y)]
    sites.set(code,{x,y,u,v,frame})
    for(let i=x;i<=u;i+=6)for(let j=y;j<=v;j+=6){
     const right=Math.min(u,i+5),bottom=Math.min(v,j+5)
     chunks.set(code+'-'+i+'-'+j,{x:i,y:j,u:right,v:bottom,frame:[lon(i),lat(bottom+1),lon(right+1),lat(j)]})
    }
    bounds.extend([frame[0],frame[1]]);bounds.extend([frame[2],frame[3]])
    for(const f of data.features){
     f.properties.airport=code
     features.push(f)
    }
   }catch(e){console.warn(code,e)}
  }))
  if(!sites.size){
   $('siteCount').textContent='Add n33w098.zip or n34w098.zip for DFW coverage.'
   return
  }
  const collection={type:'FeatureCollection',features}
  map.getSource('trace').setData(collection)
  $('siteCount').textContent=sites.size+' airports · '+features.filter(f=>f.properties.kind==='roof').length+' roof groups'
  const a=$('geoFile')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(collection)],{type:'application/geo+json'}))
  a.download='airfields.geojson';a.hidden=false
  updatePhotos()
 }
 async function photo(id,{x,y,u,v,frame}){
  photos.add(id)
  try{
   const canvas=document.createElement('canvas')
   canvas.width=(u-x+1)*256;canvas.height=(v-y+1)*256
   const ctx=canvas.getContext('2d')
   const images=[]
   for(let i=x;i<=u;i++)for(let j=y;j<=v;j++){
    const img=new Image()
    img.src='data/cultural/16/'+i+'/'+j+'.jpg'
    images.push(img.decode().then(()=>ctx.drawImage(img,(i-x)*256,(j-y)*256)))
   }
   await Promise.all(images)
   map.addSource(id,{type:'canvas',canvas,animate:false,coordinates:[[frame[0],frame[3]],[frame[2],frame[3]],[frame[2],frame[1]],[frame[0],frame[1]]]})
   map.addLayer({id,type:'raster',source:id,minzoom:10,paint:{'raster-fade-duration':0}},'boundaryT')
   show()
  }catch(e){photos.delete(id);console.warn('Missing airport imagery',id,e)}
 }
 function updatePhotos(){
  if(!on||map.getZoom()<10)return
  const b=map.getBounds()
  for(const [code,site] of chunks){
   const [w,s,e,n]=site.frame,id='photo-'+code
   if(!photos.has(id)&&b.getWest()<e&&b.getEast()>w&&b.getNorth()>s&&b.getSouth()<n)photo(id,site)
  }
 }
 map.on('moveend',updatePhotos)
 $('reframe').onclick=fit
 box.oninput=()=>{compare=false;show()}
 $('compareT').onclick=()=>{compare=!compare;show()}
 const toggle=(visible,tilt)=>{
  on=visible;three=tilt;box.hidden=!on
  if(on&&!started){init();started=true;load()}
  show();updatePhotos()
 }
 toggle.level=(lat,lon)=>{
  if(map.getZoom()>=10)for(const [code,{frame:[w,s,e,n]}] of chunks){
   if(map.getLayer('photo-'+code)&&w<=lon&&lon<e&&s<=lat&&lat<n)return 16
  }
  return rasterLevel('imagery',map.getZoom())
 }
 return toggle
}
