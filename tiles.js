import {base as dataBase,getData} from './endpoints.js'
import {render,cubic} from './relief.js?v=cubic'
const base=dataBase
export const layers=(await (await getData('data/tiles.json')).json()).layers
const warm=new Map(),origins=new Map()
export const offline=!!layers.dem.offline
export function origin(lat,lon,z){return origins.get(tile(lat,lon,Math.max(0,Math.min(layers.dem.maxzoom,Math.round(z+Math.log2(512/200))))).join('/'))||'overview'}
export const orthos=[],sheets=[]
export let products={}
const extra=path=>getData('data/charts/'+path,{cache:'no-store'}).then(r=>r.json()).catch(()=>null)
if(offline){
 delete layers.sectional.bounds
 delete layers.dem.bounds
 delete layers.osm.bounds
 // Keep the existing local street tiles overzoomed during a planet import.
 const coverage=await getData('library.json',{cache:'no-store'}).then(r=>r.json()).catch(()=>({}))
 products=coverage.products||{}
 if(products.sectional)Object.assign(layers.sectional,{effective:'2026-12-24',expires:'2027-02-18'})
 const [nl,ifr]=await Promise.all([products.eham&&extra('eham-2026/area.json'),products.enroute&&extra('enroute-261224/index.json')])
 if(nl?.id==='eham-2026'&&nl.bounds?.length===4)orthos.push(nl)
 if(Array.isArray(ifr))for(const s of ifr){
  if(/^[HL][0-9]{2}$/.test(s.id)&&s.bounds?.length===4&&s.bounds.every(Number.isFinite)&&[10,11].includes(s.maxzoom))sheets.push(s)
 }
 for(const area of coverage.orthos||[]){
  if(/^[a-z0-9-]+$/.test(area.id)&&area.bounds?.length===4)orthos.push(area)
 }
 if(coverage.planet)Object.assign(layers.osm,{minzoom:6,maxzoom:14})
}
export function tile(lat,lon,z){
 const n=2**z
 return [z,Math.min(n-1,Math.max(0,Math.floor((lon+180)/360*n))),Math.min(n-1,Math.max(0,Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n)))]
}
function local(b,x,y){return b&&x>=b[0]&&y>=b[1]&&x<=b[2]&&y<=b[3]}
function cached(layer,z,x,y){return layer.offline||local(layer.cache?.[z],x,y)||local(layer.dfw?.[z],x,y)}
async function raw(kind,z,x,y,signal){
 const url=base+layers[kind].template+(kind==='sectional'&&products.sectional?'?edition=261224':'')
 const r=await fetch(url.replace('{z}',z).replace('{x}',x).replace('{y}',y),{signal})
 if(!r.ok)throw Error('Tile unavailable '+r.status)
 if(offline&&kind==='dem'){if(origins.size>400)origins.clear();origins.set([z,x,y].join('/'),r.headers.get('X-Atlas-Source')||'overview')}
 return r.arrayBuffer()
}
async function dem(z,x,y){
 const key=[z,x,y].join('/')
 if(!warm.has(key)){
   if(warm.size>=100)warm.delete(warm.keys().next().value)
   warm.set(key,raw('dem',z,x,y).then(async buf=>{
     const bm=await createImageBitmap(new Blob([buf]),{colorSpaceConversion:'none'})
     const ctx=new OffscreenCanvas(256,256).getContext('2d')
     ctx.drawImage(bm,0,0);bm.close()
     const pixels=ctx.getImageData(0,0,256,256),p=pixels.data
     const h=new Float32Array(65536)
     for(let i=0;i<h.length;i++) h[i]=p[4*i]*256+p[4*i+1]+p[4*i+2]/256-32768
     return {buf,h,source:origins.get(key)}
   }).catch(e=>{warm.delete(key);throw e}))
 }
 return warm.get(key)
}
async function paint(z,x,y){
 if(!offline&&local(layers.relief.cache[z],x,y))return raw('relief',z,x,y)
 const {h,source}=await dem(z,x,y)
 const canvas=new OffscreenCanvas(256,256),ctx=canvas.getContext('2d'),im=ctx.createImageData(256,256),p=im.data
 if(source!=='unavailable')render(h,p,z,y)
 ctx.putImageData(im,0,0)
 return (await canvas.convertToBlob({type:'image/png'})).arrayBuffer()
}
export async function sample(lat,lon,z){
 const level=Math.max(0,Math.min(layers.dem.maxzoom,Math.round(z+Math.log2(512/200))))
 const [,x,y]=tile(lat,lon,level)
 const key=[level,x,y].join('/')
 if(!warm.has(key)&&!cached(layers.dem,level,x,y)) return null
 const {h,source}=await dem(level,x,y)
 if(source==='unavailable')return null
 const n=2**level, u=(lon+180)/360*n,v=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*.5*n
 // Heights are pixel centered. Use the adjoining tile for boundary stencils.
 const a=(u-x)*256-.5,b=(v-y)*256-.5,i=Math.floor(a),j=Math.floor(b)
 const window=new Map([[0,h]])
 for(let ty=Math.floor((j-1)/256);ty<=Math.floor((j+2)/256);ty++){
  for(let tx=Math.floor((i-1)/256);tx<=Math.floor((i+2)/256);tx++){
   if(!tx&&!ty)continue
   const xx=(x+tx+n)%n,yy=y+ty
   if(yy<0||yy>=n||!cached(layers.dem,level,xx,yy))continue
   const tile=await dem(level,xx,yy).catch(()=>null)
   if(tile&&tile.source!=='unavailable')window.set(ty*3+tx,tile.h)
  }
 }
 const read=(x,y)=>{
  const data=window.get(Math.floor(y/256)*3+Math.floor(x/256))
  if(data)return data[(y&255)*256+(x&255)]
  return h[256*Math.max(0,Math.min(y,255))+Math.max(0,Math.min(x,255))]
 }
 const row=y=>cubic(read(i-1,y),read(i,y),read(i+1,y),read(i+2,y),a-i)
 return cubic(row(j-1),row(j),row(j+1),row(j+2),b-j)
}
// Restore local contrast lost when the chart pyramid was reduced. Keep alpha intact.
async function chartDetail(buf,signal){
 const image=await createImageBitmap(new Blob([buf]))
 try{
  signal.throwIfAborted()
  const {width:w,height:h}=image
  const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true})
  ctx.drawImage(image,0,0)
  const pixels=ctx.getImageData(0,0,w,h),p=pixels.data
  ctx.filter='blur(1.35px)'
  ctx.drawImage(image,0,0)
  const soft=ctx.getImageData(0,0,w,h).data
  for(let i=0;i<p.length;i+=4){
   if(p[i+3]!==255)continue
   const diff=(p[i]-soft[i])*.3+(p[i+1]-soft[i+1])*.59+(p[i+2]-soft[i+2])*.11
   const lift=Math.max(-48,Math.min(38,diff*.95))
   p[i]+=lift;p[i+1]+=lift;p[i+2]+=lift
  }
  ctx.putImageData(pixels,0,0)
  return (await ctx.canvas.convertToBlob({type:'image/png'})).arrayBuffer()
 }finally{image.close()}
}
const transparentTile=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNgYGBgAAAABQABeqhXUAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0)).buffer
export const detailed=new Set()
export const sentinelTiles=new Set()
maplibregl.addProtocol('atlas',async ({url},abort)=>{
 const [kind,...args]=url.substring(8).split('/'),[z,x,y]=args.map(Number)
 if(kind==='sentinel'){
  const key=args.join('/')
  const r=await fetch(base+'data/charts/sentinel/'+key,{signal:abort.signal})
  if(!r.ok)throw Error('Sentinel tile unavailable')
  const data=await r.arrayBuffer()
  if(sentinelTiles.size>4096)sentinelTiles.clear()
  if(r.headers.get('content-type')?.includes('webp'))sentinelTiles.add(key)
  else sentinelTiles.delete(key)
  return {data}
 }
 if(kind==='naip'||kind==='imageryHD'){
  if(z>=15&&orthos.some(({bounds:[w,s,e,n]})=>{
   const size=2**z,lat=r=>Math.atan(Math.sinh(Math.PI*(1-2*r/size)))*180/Math.PI
   return x*360/size-180>=w&&(x+1)*360/size-180<=e&&lat(y)<=n+1e-9&&lat(y+1)>=s-1e-9
  }))return {data:transparentTile.slice(0)}
  if(kind==='imageryHD'){
   const r=await fetch(base+'aerial/imagery/'+args.join('/'),{signal:abort.signal})
   if(!r.ok)throw Error('Imagery unavailable')
   return {data:await r.arrayBuffer()}
  }
  const r=await fetch(base+'aerial/naip/'+args.join('/'),{signal:abort.signal})
  if(!r.ok)throw Error('NAIP unavailable')
  const data=await r.arrayBuffer()
  if(r.headers.get('X-Atlas-Source')==='naip')detailed.add(args.join('/'))
  else detailed.delete(args.join('/'))
  return {data}
 }
 if(kind==='relief')return {data:await paint(z,x,y)}
 if(kind==='dem')return {data:(await dem(z,x,y)).buf.slice(0)}
 const buf=await raw(kind,z,x,y,abort.signal)
 if(offline&&kind==='sectional'&&z>=8)return {data:await chartDetail(buf,abort.signal)}
 return {data:buf}
})
// Sample a finer level before reduction so fine chart strokes survive fractional zoom.
function displaySize(kind){
 const size=layers[kind].tileSize
 if(kind==='relief')return 200
 if(offline&&(kind==='sectional'||kind==='imagery'))return size/2
 return size
}
export function rasterLevel(kind,zoom){
 if(kind==='imagery'&&offline&&zoom>=10.5)return Math.min(16,Math.round(zoom+1))
 const layer=layers[kind==='relief'?'dem':kind]
 return Math.max(layer.minzoom||0,Math.min(layer.maxzoom,Math.round(zoom+Math.log2(512/displaySize(kind)))))
}
function source(kind){
 const {type,tileSize,minzoom=0,maxzoom,bounds,encoding}=layers[kind==='relief'?'dem':kind]
 return {type:kind==='relief'?'raster':type,tiles:['atlas://'+kind+'/{z}/{x}/{y}'],minzoom,maxzoom,...(bounds?{bounds}:{}),...(type!=='vector'?{tileSize:displaySize(kind)}:{}),...(kind==='dem'?{encoding}:{})}
}
export const demSource=()=>source('dem')
const cls=(...arr)=>['in',['get','class'],['literal',arr]]
const interp=(...a)=>['interpolate',['linear'],['zoom'],...a]
function vec(id,type,src,paint,filter,layout={},minzoom=0){
 return {id,type,source:'osm','source-layer':src,layout,paint,minzoom,...(filter?{filter}:{})}
}
function label(id,source,filter,size,paint={},layout={},minzoom=0){
 return vec(id,'symbol',source,{'text-color':'#344438','text-halo-color':'rgba(255,255,248,.93)','text-halo-width':1.6,...paint},filter,{
 'text-font':['Noto Sans Regular'],'text-size':size,'text-field':['coalesce',['get','name:en'],['get','name']],'text-max-width':9,...layout},minzoom)
}
const road=cls('motorway','trunk','primary','secondary','tertiary')
const width=interp(6,.8,10,2.4,14,6)
const transparent={visibility:'none'}
export const style={version:8,glyphs:base+'data/fonts/{fontstack}/{range}.pbf',sources:{osm:source('osm'),relief:source('relief'),sectional:source('sectional'),imagery:source('imagery'),...Object.fromEntries(['imagery','naip'].map(kind=>[kind+'HD',{
 type:'raster',tileSize:256,tiles:[kind==='naip'?'atlas://naip/{z}/{x}/{y}':'atlas://imageryHD/{z}/{x}/{y}'],bounds:[-126,24,-66,50],
 minzoom:kind==='naip'?16:12,maxzoom:16,attribution:'USGS · USDA NAIP'
}]))},layers:[
 {id:'background',type:'background',paint:{'background-color':'#e6ebda'}},
 {id:'relief',type:'raster',source:'relief',paint:{'raster-fade-duration':100}},
 vec('forest','fill','landcover',{'fill-color':'#6cb37c','fill-opacity':.25},cls('wood','forest')),
 vec('park','fill','landuse',{'fill-color':'#68a368','fill-opacity':.14},cls('park','forest','national_park')),
 vec('city','fill','landuse',{'fill-color':'#f4ede2','fill-opacity':.69},cls('residential','commercial','industrial','suburb')),
 vec('rivers','line','waterway',{'line-color':'#80bedb','line-width':interp(7,.6,15,3)}),
 vec('water','fill','water',{'fill-color':'#77c4e7','fill-outline-color':'#5aa7d4'}),
 vec('roads','line','transportation',{'line-color':'#fffefa','line-width':interp(9,.55,15,3),'line-opacity':.84},cls('minor','service','residential','street'),{},9),
 vec('roadEdge','line','transportation',{'line-color':'#a5937d','line-width':width,'line-opacity':.65},road),
 vec('road','line','transportation',{'line-color':['case',cls('motorway','trunk','primary'),'#fff3bb','#fffdf5'],'line-width':interp(6,.45,10,1.5,14,4.5)},road),
 vec('border','line','boundary',{'line-color':'#56646c','line-dasharray':[5,3,1,3],'line-width':1.25,'line-opacity':.75},['<=',['coalesce',['get','admin_level'],10],4]),
 {id:'imagery',type:'raster',source:'imagery',layout:transparent},
 label('waterText','water_name',cls('lake','sea','ocean'),interp(7,12,11,17),{'text-color':'#1a6c98','text-halo-color':'rgba(193,236,255,.6)','text-halo-width':1},{'text-letter-spacing':.13,'text-font':['Noto Sans Italic'],'text-max-width':6}),
 label('mountain','mountain_peak',['has','name'],11,{'text-color':'#505948','text-halo-width':1.2},{'text-field':['get','name'],'text-padding':25},10),
 label('smallplace','place',cls('village','suburb','hamlet','neighbourhood'),interp(8,10,12,13),{},{'text-padding':7},9),
 label('town','place',cls('town','city'),interp(6,12,11,17),{'text-color':'#213444'},{'text-font':['Noto Sans Bold'],'text-padding':8,'text-offset':[0,1.05]},4),
 label('big','place',cls('state','country'),14,{}, {'text-letter-spacing':.13,'text-transform':'uppercase'}),
 ...['imageryHD','naipHD'].map(id=>({id,type:'raster',source:id,minzoom:id==='naipHD'?14.5:10.5,layout:transparent,paint:{'raster-fade-duration':120}})),
 {id:'sectional',type:'raster',source:'sectional',layout:transparent,paint:{'raster-fade-duration':0}}
]}
style.layers.find(l=>l.id==='big').maxzoom=7

if(offline){
 style.projection={type:'globe'}
 for(const [name,maxzoom] of [['world',5],['earth',4]]){
  style.sources[name]={type:'raster',tileSize:256,maxzoom,tiles:[base+'data/'+name+'/{z}/{x}/{y}.jpg']}
 }
 for(const name of ['edges','places'])style.sources[name]={type:'geojson',data:base+'data/world/'+name+'.geojson'}
 const relief=style.layers.find(l=>l.id==='relief')
 relief.minzoom=5
 relief.paint['raster-opacity']=interp(5,0,7,1)
 style.layers.splice(1,0,{id:'world',type:'raster',source:'world'})
 style.layers.splice(style.layers.indexOf(relief)+1,0,
  {id:'frontiers',type:'line',source:'edges',maxzoom:8,paint:{'line-color':'#405465','line-width':1,'line-opacity':.65}})
 style.layers.splice(style.layers.findIndex(l=>l.id==='imagery'),0,
  {id:'earth',type:'raster',source:'earth',layout:transparent},
  ...[1,0].map(nation=>({id:nation?'countries':'cities',type:'symbol',source:'places',maxzoom:nation?6:8,
   filter:['all',['==',['get','nation'],nation],['<=',['get','level'],['zoom']]],
   layout:{'text-font':[nation?'Noto Sans Bold':'Noto Sans Regular'],'text-field':['get','title'],'text-size':nation?14:12,'text-padding':8},
   paint:{'text-color':'#203949','text-halo-color':'#fffff2','text-halo-width':1.5}})))
 style.layers.find(l=>l.id==='imagery').minzoom=5
 if(products.sentinel){
  style.sources.sentinel={type:'raster',minzoom:8,maxzoom:14,tileSize:256,tiles:['atlas://sentinel/{z}/{x}/{y}']}
  style.layers.splice(style.layers.findIndex(l=>l.id==='imageryHD'),0,
   {id:'sentinel',type:'raster',source:'sentinel',minzoom:7,layout:transparent,paint:{'raster-fade-duration':100}})
 }
}

for(const {id,bounds:[w,s,e,n]} of orthos){
 const key='ortho-'+id
 // Nudge the edge inward to avoid rounding into an unavailable adjacent tile.
 style.sources[key]={type:'raster',tileSize:512,minzoom:14,maxzoom:17,
  bounds:[w+1e-9,s+1e-9,e-1e-9,n-1e-9],tiles:[base+(id==='eham-2026'?'data/charts/':'data/ortho/')+id+'/{z}/{x}/{y}.jpg'],
  attribution:id==='eham-2026'?'Samenwerkingsverband Beeldmateriaal · CC BY 4.0':'USDA NAIP'}
 style.layers.push({id:key,type:'raster',source:key,minzoom:14,layout:transparent,paint:{'raster-fade-duration':0}})
}
