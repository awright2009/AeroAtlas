import {getData} from './endpoints.js'

const minZoom=9
const empty=()=>({type:'FeatureCollection',features:[]})
const wrap=x=>((x+180)%360+360)%360-180
const yOf=lat=>(1-Math.asinh(Math.tan(Math.min(85.05112878,Math.max(-85.05112878,lat))*Math.PI/180))/Math.PI)/2
export const bandOf=agl=>Math.floor(agl/1000)
export function visibleTiles(index,b,hidden=new Set()){
 const n=2**index.zoom,keys=new Set()
 const west=Math.floor((b.getWest()+180)*n/360)
 const east=Math.floor((b.getEast()+180)*n/360)
 for(let x=west;x<=Math.min(east,west+n-1);x++){
  for(let y=Math.floor(yOf(b.getNorth())*n);y<=Math.floor(yOf(b.getSouth())*n);y++){
   const key=((x%n+n)%n)+'/'+y,h=index.tiles[key]
   if(h&&(!index.tileBands?.[key]||index.tileBands[key].some(k=>!hidden.has(k))))keys.add(h)
  }
 }
 return [...keys]
}

export function obstacles(map,esc){
 let enabled=true,index,job=0,controller,status='Zoom in to level 9 for obstacle markers.'
 const hidden=new Set([0])
 const cache=new Map()
 function bands(){
  // Older November indexes have no band summary.
  const keys=index?.bands?Object.keys(index.bands).map(Number):[0,1,2,9,10,13,14]
  const ft=n=>n.toLocaleString('en-US')
  return keys.map(k=>'<label class="row">'+ft(k*1000)+'–'+ft(k*1000+999)+' ft<input type="checkbox" data-dof-band="'+k+'" '+(hidden.has(k)?'':'checked')+'></label>').join('')
 }
 function controls(){
  return '<details id="dofBands" '+(enabled?'':'hidden')+'><summary>Height above ground (AGL)</summary><div>'+bands()+'</div></details>'
 }
 function band(k,on){
  if(on)hidden.delete(k)
  else hidden.add(k)
  refresh()
 }
 const color=['case',['==',['get','verified'],'O'],'#932451','#ad4800']
 const updateNote=()=>{
  const note=document.getElementById('dofNote')
  if(note)note.textContent=description()
 }
 function description(){
  return !enabled?'':(index?'FAA DOF · '+index.currency+' · ':'')+status
 }
 async function json(path,signal){
  const r=await getData('data/dof/'+path,{signal,cache:path==='index.json'?'no-cache':'default'})
  if(!r.ok)throw Error('DOF '+r.status)
  return r.json()
 }
 async function refresh(){
  const id=++job,src=map.getSource('dof')
  controller?.abort()
  if(!src)return
  if(!enabled){
   src.setData(empty())
   status='Zoom in to level 9 for obstacle markers.'
   updateNote()
   return
  }
  controller=new AbortController()
  const {signal}=controller
  try{
   if(!index){
    const manifest=await json('index.json',signal)
    if(signal.aborted)return
    if(manifest.schema!==1||manifest.zoom!==8)throw Error('Unknown DOF schema')
    index=manifest
    const list=document.querySelector('#dofBands div')
    if(list)list.innerHTML=bands()
   }
   if(map.getZoom()<minZoom){
    src.setData(empty())
    status='Zoom in to level 9 for obstacle markers.'
    updateNote()
    return
   }
   const b=map.getBounds(),pending=visibleTiles(index,b,hidden),data=empty()
   if(pending.length>64){
    src.setData(data)
    status='Zoom in or reduce pitch to see obstacles.'
    updateNote()
    return
   }
   const west=b.getWest(),span=b.getEast()-west
   let missing=0
   async function worker(){
    while(pending.length&&!signal.aborted){
     const key=pending.pop()
     let rows=cache.get(key)
     if(!rows){
      try{rows=await json('tiles/'+key+'.json',signal)}
      catch{missing++;continue}
      if(signal.aborted)return
      cache.set(key,rows)
      if(cache.size>64)cache.delete(cache.keys().next().value)
     }
     for(const [code,lon,lat,type,agl,msl,verified,light,h,v,count,city,state,country] of rows){
      if(hidden.has(bandOf(agl))||lat<b.getSouth()||lat>b.getNorth()||wrap(lon-west-180)+180>span)continue
      data.features.push({type:'Feature',geometry:{type:'Point',coordinates:[lon,lat]},
       properties:{code,type,agl,msl,verified,light,h,v,count,city,state,country,
        label:(verified==='U'?'? ':'')+msl+' ('+agl+')'}})
     }
    }
   }
   await Promise.all(Array.from({length:4},worker))
   if(id!==job)return
   src.setData(data)
   status=(missing?'Incomplete tiles. ':'')+'Magenta verified · orange unverified. Labels in ft MSL (AGL).'
   updateNote()
  }catch{
   if(id!==job)return
   src.setData(empty())
   status='Local obstacle data unavailable.'
   updateNote()
  }
 }
 function install(){
  map.addSource('dof',{type:'geojson',data:empty()})
  map.addLayer({id:'dof-point',source:'dof',type:'circle',minzoom:minZoom,
   paint:{'circle-radius':['interpolate',['linear'],['zoom'],9,2.4,14,5],
    'circle-color':color,'circle-stroke-width':1,'circle-stroke-color':'#fff'}})
  map.addLayer({id:'dof-height',source:'dof',type:'symbol',minzoom:11,
   layout:{'text-field':['get','label'],'text-font':['Noto Sans Bold'],'text-size':11,
    'symbol-sort-key':['-',['get','agl']],'text-anchor':'bottom','text-offset':[0,-.55],'text-padding':5},
   paint:{'text-color':color,'text-halo-color':'#fff','text-halo-width':1.6}})
  map.on('moveend',refresh)
  refresh()
 }
 function pick(point){
  if(!enabled||!index||!map.getLayer('dof-point'))return
  const f=map.queryRenderedFeatures(point,{layers:['dof-point','dof-height']})[0]
  if(!f)return
  const p=f.properties,[lon,lat]=f.geometry.coordinates
  const location=[p.city,p.state,p.country].filter(Boolean).join(', ')
  return new maplibregl.Popup({offset:10,closeOnClick:false,focusAfterOpen:false}).setLngLat([lon,lat])
   .setHTML('<h2>'+esc(p.type)+' · '+esc(p.code)+'</h2><p>'+esc(location)+'</p>'+
    '<p><strong>'+esc(p.msl)+' ft MSL · '+esc(p.agl)+' ft AGL</strong></p>'+
    '<p>'+esc(p.count)+' structure(s) · Lighting code '+esc(p.light)+'</p>'+
    '<p>'+(p.verified==='O'?'Verified':'Unverified — location and height uncertain')+' · Accuracy '+esc(p.h)+esc(p.v)+'</p>'+
    '<p class="caption">FAA DOF · '+esc(index.currency)+' · Static snapshot</p>').addTo(map)
 }
 return {install,pick,description,controls,band,get on(){return enabled},toggle(on){
  enabled=on
  const box=document.getElementById('dofBands')
  if(box)box.hidden=!on
  for(const layer of ['dof-point','dof-height'])if(map.getLayer(layer))map.setLayoutProperty(layer,'visibility',on?'visible':'none')
  refresh()
 }}
}
