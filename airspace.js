import {getData} from './endpoints.js'
// FAA Class Airspace snapshot. Heights and outlines are for visual reference only.
const blue='#0756c8',pink='#b41478'
const classes={
 B:['Class B',blue],C:['Class C',pink],D:['Class D',blue,[4,3]],
 E:['Class E surface',pink,[4,3]],T:['Class E transition',pink],X:['B exclusion',blue,[1,2]]
}
function floor(p,short=false){
 if(p.lo===0&&p.base==='SFC')return 'SFC'
 if(p.lo<0)return 'Unknown'
 return (p.above?(short?'+':'Above '):'')+(short?p.lo/100:p.lo.toLocaleString('en-US')+' ft '+(p.base==='SFC'?'AGL':p.base))
}
function ceiling(p,short=false){
 if(p.hi<0)return ''
 return (p.below?(short?'-':'Below '):'')+(short?p.hi/100:p.hi.toLocaleString('en-US')+' ft '+p.top)
}
function contains(ring,x,y){
 let inside=false
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[c,d]=ring[j]
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside
 }
 return inside
}
export function airspace(map,check,esc,toast){
 let on=false,labels=true
 const enabled={B:true,C:true,D:true,E:true,T:false}
 const layers=[],records=[],loading=new Map()
 const active=k=>on&&enabled[k==='X'?'B':k]
 function controls(){
  return '<section class="spaceBox">'+check('airspace','Airspace',on)+'<div id="spaceOptions" '+(on?'':'hidden')+'>'+
   Object.keys(enabled).map(k=>check('space'+k,'<i style="border-color:'+classes[k][1]+';border-top-style:'+(classes[k][2]?'dashed':'solid')+'" class="sample'+k+'"></i>'+classes[k][0],enabled[k])).join('')+
   check('spaceLabels','Altitude labels',labels)+'<p>Ceiling / floor in hundreds of feet MSL. Tap the map for limits. FAA · 29 Oct 2026. Static boundaries only. No live status or special use airspace.</p></div></section>'
 }
 function add(layer,k,label=false){
  layer.layout={...layer.layout,visibility:'none'}
  map.addLayer(layer,'outline')
  layers.push([layer.id,k,label])
 }
 function display(){
  for(const [id,k,label] of layers)map.setLayoutProperty(id,'visibility',active(k)&&(!label||labels)?'visible':'none')
 }
 async function load(group){
  const r=await getData('data/airspace/'+group+'.geojson.gz')
  if(!r.ok)throw Error('Missing airspace file')
  const data=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
  const source='space-'+group,points=[]
  for(const f of data.features){
   const p=f.properties,g=f.geometry
   for(const poly of g.type==='Polygon'?[g.coordinates]:g.coordinates){
    let w=180,e=-180,s=90,n=-90
    for(const [x,y] of poly[0]){w=Math.min(w,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)}
    records.push({p,poly,w,e,s,n})
   }
   if(!['B','C','D'].includes(p.kind))continue
   const text=p.kind==='D'?'['+ceiling(p,true)+']':ceiling(p,true)+'\n--\n'+floor(p,true)
   points.push({type:'Feature',geometry:{type:'Point',coordinates:[p.x,p.y]},properties:{kind:p.kind,text}})
  }
  map.addSource(source,{type:'geojson',data,maxzoom:12,tolerance:.15})
  if(points.length)map.addSource('space-labels',{type:'geojson',data:{type:'FeatureCollection',features:points}})
  for(const k of group==='terminal'?['E','D','C','B','X']:['T']){
   const [,color,dash]=classes[k],minzoom={B:4,C:5,D:6,E:7,T:7,X:7}[k]
   const base={source,minzoom,filter:['==',['get','kind'],k]}
   if(k!=='X')add({...base,id:'shade'+k,type:'fill',paint:{'fill-color':color,'fill-opacity':k==='T'?.018:.045}},k)
   const stroke={'line-color':color,'line-width':k==='T'?9:dash?2:2.6,'line-opacity':k==='T'?.45:.96,...(dash?{'line-dasharray':dash}:{})}
   if(k!=='T')add({...base,id:'halo'+k,type:'line',paint:{...stroke,'line-color':'#fff','line-opacity':.8,'line-width':stroke['line-width']+1.6}},k)
   add({...base,id:'edge'+k,type:'line',paint:{...stroke,'line-blur':k==='T'?7:0}},k)
   if(!['B','C','D'].includes(k))continue
   add({...base,source:'space-labels',minzoom:k==='D'?9:7,id:'limits'+k,type:'symbol',
    layout:{'text-font':['Noto Sans Bold'],'text-field':['get','text'],'text-size':14,'text-line-height':.83,'text-padding':5,'text-offset':[0,1.8]},
    paint:{'text-color':color,'text-halo-color':'#fff','text-halo-width':2}},k,true)
  }
  display()
 }
 function toggle(t){
  if(t.id==='airspace'){on=t.checked;document.getElementById('spaceOptions').hidden=!on}
  else if(t.id==='spaceLabels')labels=t.checked
  else enabled[t.id.slice(5)]=t.checked
  display()
  if(!on)return
  for(const group of enabled.T?['terminal','transition']:['terminal'])
   ensure(group).catch(()=>toast('Could not load '+group+' airspace'))
 }
 function ensure(group){
  if(!loading.has(group))loading.set(group,load(group).catch(e=>{loading.delete(group);throw e}))
  return loading.get(group)
 }
 function details({lat:y,lon:x}){
  if(!on)return ''
  const hits=new Map()
  for(const {p,poly,w,e,s,n} of records){
   if(!active(p.kind)||x<w||x>e||y<s||y>n)continue
   if(contains(poly[0],x,y)&&!poly.slice(1).some(r=>contains(r,x,y)))hits.set(p.id,p)
  }
  if(!hits.size)return ''
  return '<div class="spaceInfo"><strong>Airspace · FAA 29 Oct 2026</strong>'+[...hits.values()].sort((a,b)=>a.lo-b.lo).map(p=>{
   const top=ceiling(p)
   return '<p><b style="color:'+classes[p.kind][1]+'">'+esc(p.name+' '+p.sector)+'</b><br>'+esc(floor(p)+(top?' – '+top:' floor'))+(p.hours!=='H24'?' · Check hours':'')+'</p>'
  }).join('')+'<small>Static boundaries · Verify current charts and NOTAMs</small></div>'
 }
 return {controls,toggle,details,terminal:async()=>{await ensure('terminal');return records}}
}
