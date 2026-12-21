const $=id=>document.getElementById(id)
const windows=await (await fetch('data/cultural/windows.json')).json()
const names={T67:'Hicks Airfield',KFTW:'Meacham',KAFW:'Alliance','52F':'Aero Valley',KLUD:'Decatur',KXBP:'Bridgeport'}
const lon=x=>x/65536*360-180,lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/65536)))*180/Math.PI
export const hasCulture=code=>Object.hasOwn(windows,code)
export function culture(map){
 const box=document.createElement('aside')
 box.id='culture';box.className='sheet';box.hidden=true
 box.innerHTML='<div><select aria-label="Cultural airport" id="airSite">'+Object.keys(windows).map(k=>'<option value="'+k+'">'+k+' · '+names[k]+'</option>').join('')+'</select><button id="reframe">Recenter</button></div><small id="siteCount"></small><div class="ck"><label><input type="checkbox" id="roofs" checked> Roofs</label><label><input type="checkbox" id="linesT" checked> Airfield</label><label><input type="checkbox" id="pts" checked> Points</label></div><div><label for="heightT">Assumed height</label><input id="heightT" type="range" min="2" max="30" value="6"><output id="heightV">6 m</output></div><div><button id="compareT">Imagery only</button><a id="geoFile">GeoJSON ↓</a></div><small>Estimated shapes · Not for taxi guidance</small>'
 document.querySelector('main').append(box)
 let on=false,three=false,compare=false,selected='',bounds,serial=0
 const kinds=['boundaryT','surfaceT','roofFill','roofEdge','blocksT','pathsT','nodesT']
 function init(){
  if(map.getSource('trace'))return
  map.addSource('trace',{type:'geojson',data:{type:'FeatureCollection',features:[]},maxzoom:19,tolerance:0})
  function layer(id,type,types,paint){
   map.addLayer({id,type,source:'trace',filter:['in',['get','kind'],['literal',types.split(' ')]],paint})
  }
  layer('boundaryT','line','boundary',{'line-color':'#fff','line-width':1.8,'line-dasharray':[3,3]})
  layer('surfaceT','fill','apron helipad',{'fill-color':'#ffcd73','fill-opacity':.24})
  layer('roofFill','fill','roof',{'fill-color':'#1adadd','fill-opacity':.45})
  layer('roofEdge','line','roof',{'line-color':'#093c57','line-width':1.2})
  layer('blocksT','fill-extrusion','roof',{'fill-extrusion-color':'#76e2ee','fill-extrusion-height':6,'fill-extrusion-opacity':.96,'fill-extrusion-vertical-gradient':true})
  layer('pathsT','line','runway taxiway',{'line-color':['match',['get','kind'],'runway','#fff','#ffce56'],'line-width':['match',['get','kind'],'runway',3,1.6]})
  layer('nodesT','circle','junction end pad',{'circle-color':'#ff843d','circle-stroke-color':'white','circle-stroke-width':1.3,'circle-radius':['match',['get','kind'],'junction',2.5,5]})
 }
 function show(){
  if(!map.getSource('trace'))return
  const roof=$('roofs').checked,air=$('linesT').checked
  const flags=[air,air,roof&&!three,roof&&!three,roof&&three,air,$('pts').checked]
  if(map.getLayer('photoT'))map.setLayoutProperty('photoT','visibility',on?'visible':'none')
  kinds.forEach((id,i)=>map.setLayoutProperty(id,'visibility',on&&!compare&&flags[i]?'visible':'none'))
  map.setPaintProperty('blocksT','fill-extrusion-height',+$('heightT').value)
  $('heightV').value=$('heightT').value+' m'
  $('compareT').textContent=compare?'Show vectors':'Imagery only'
 }
 function fit(){
  if(!bounds||!on)return
  const mobile=innerWidth<=740
  const padding={top:mobile?218:60,bottom:mobile?108:130,left:30,right:mobile?42:355}
  if(padding.top+padding.bottom>=map.getContainer().clientHeight-40)padding.top=30
  map.setPadding({top:0,bottom:0,left:0,right:0})
  map.fitBounds(bounds,{padding,bearing:0,pitch:three?55:0,maxZoom:17,duration:650})
 }
 async function select(id){
  const request=++serial
  selected=id;$('airSite').value=id
  const [x,y,u,v]=windows[id]
  const frame=[lon(x)+1e-9,lat(v+1)+1e-9,lon(u+1)-1e-9,lat(y)-1e-9]
  if(map.getLayer('photoT')){map.removeLayer('photoT');map.removeSource('airportArea')}
  map.getSource('trace').setData({type:'FeatureCollection',features:[]})
  $('siteCount').textContent='Loading '+id+'…'
  $('geoFile').hidden=true;compare=false;show()
  bounds=[[frame[0],frame[1]],[frame[2],frame[3]]]
  try{
   const url='data/cultural/'+id+'.geojson'
   const data=await (await fetch(url)).json()
   if(request!==serial)return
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
   if(request!==serial)return
   map.addSource('airportArea',{type:'canvas',canvas,animate:false,coordinates:[[frame[0],frame[3]],[frame[2],frame[3]],[frame[2],frame[1]],[frame[0],frame[1]]]})
   map.addLayer({id:'photoT',type:'raster',source:'airportArea',paint:{'raster-fade-duration':0}},'boundaryT')
   show()
   const b=new maplibregl.LngLatBounds()
   function extend(a){if(typeof a[0]==='number')b.extend(a);else a.forEach(extend)}
   for(const f of data.features)extend(f.geometry.coordinates)
   bounds=b
   map.getSource('trace').setData(data)
   $('siteCount').textContent=data.features.filter(f=>f.properties.kind==='roof').length+' roof groups · USGS / OSM / FAA'
   const a=$('geoFile')
   if(a.href.startsWith('blob:'))URL.revokeObjectURL(a.href)
   a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/geo+json'}))
   a.download=id+'.geojson';a.hidden=false
  }catch{$('siteCount').textContent='Load n33w098.zip or n34w098.zip for this airport.'}
  fit()
 }
 $('airSite').onchange=e=>select(e.target.value)
 $('reframe').onclick=fit
 box.oninput=()=>{compare=false;show()}
 $('compareT').onclick=()=>{compare=!compare;show()}
 return (visible,tilt,recenter=false,code)=>{
  on=visible;three=tilt;box.hidden=!on
  if(on)init()
  if(on&&(!selected||code&&code!==selected)){select(code||'T67');return}
  show()
  if(on&&recenter)fit()
 }
}
