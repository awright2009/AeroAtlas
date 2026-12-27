import {getData} from './endpoints.js'
// FAA Class Airspace snapshot. Heights and outlines are for visual reference only.
const blue='#0756c8',pink='#b41478'
const classes={
 B:['Class B',blue],C:['Class C',pink],D:['Class D',blue,[4,3]],
 E:['Class E surface',pink,[4,3]],T:['Class E transition',pink],X:['B exclusion',blue,[1,2]]
}
export const bounded=p=>['B','C','D','E'].includes(p.kind)&&p.top==='MSL'&&['MSL','SFC'].includes(p.base)&&p.lo>=0&&p.hi>p.lo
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
 let on=false,labels=true,solid=true,three=false
 const enabled={B:true,C:true,D:true,E:true,T:false}
 const layers=[],records=[],loading=new Map()
 // Terrain queries traverse the visible DEM tiles. Sample nearby vertices
 // together and refresh after the terrain or camera settles.
 const terrain=new Map()
 let refresh=false
 map.on('moveend',()=>{terrain.clear();refresh=true})
 map.on('sourcedata',e=>{if(e.sourceId==='terrain')refresh=true})
 map.on('idle',()=>{
  if(refresh&&on&&solid&&three){
   refresh=false
   terrain.clear()
   map.triggerRepaint()
  }
 })
 function elevation(ll,scale){
  const key=Math.round(ll[0]*250)+'/'+Math.round(ll[1]*250)
  if(!terrain.has(key))terrain.set(key,(map.queryTerrainElevation(ll)||0)/scale)
  return terrain.get(key)
 }
 const active=k=>on&&enabled[k==='X'?'B':k]
 function controls(){
  return '<section class="spaceBox">'+check('airspace','Airspace',on)+'<div id="spaceOptions" '+(on?'':'hidden')+'>'+
   Object.keys(enabled).map(k=>check('space'+k,'<i style="border-color:'+classes[k][1]+';border-top-style:'+(classes[k][2]?'dashed':'solid')+'" class="sample'+k+'"></i>'+classes[k][0],enabled[k])).join('')+
   check('spaceLabels','Altitude labels',labels)+check('spaceVolumes','3D airspace shelves',solid)+'<p>Ceiling / floor in hundreds of feet MSL. In 3D, bounded shelves appear at zoom 6+. Cyan is D. Surface floors approximate terrain. Tap the map for limits. FAA · 29 Oct 2026. Static boundaries only. No live status or special use airspace.</p></div></section>'
 }
 function add(layer,k,label=false){
  layer.layout={...layer.layout,visibility:'none'}
  map.addLayer(layer,'outline')
  layers.push([layer.id,k,label])
 }
 function display(){
  map.triggerRepaint()
  for(const [id,k,label] of layers){
   if(!label&&['B','C','D'].includes(k)){
    const min={B:4,C:5,D:6}[k]
    map.setLayerZoomRange(id,min,three&&solid?6:24)
   }
   map.setLayoutProperty(id,'visibility',active(k)&&(!label||labels&&!(three&&solid))?'visible':'none')
  }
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
  else if(t.id==='spaceVolumes')solid=t.checked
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
 // Project absolute shelf heights with the same camera and scale as the aircraft.
 // Only surface floors follow terrain. Keep polygon holes open on both caps.
 function volumes(ctx,screen,width,height,scale){
  if(!on||!solid||map.getZoom()<6)return
  const bounds=map.getBounds(),tags=[],seen=new Set(),z=map.getZoom()
  const project=(ll,m)=>screen(maplibregl.MercatorCoordinate.fromLngLat(ll,m))
  const draw=(path,color,alpha,stroke=0)=>{
   ctx.globalAlpha=alpha
   if(stroke){ctx.strokeStyle=color;ctx.lineWidth=stroke;ctx.stroke(path)}
   else{ctx.fillStyle=color;ctx.fill(path,'evenodd')}
  }
  ctx.save()
  for(const {p,poly,w,e,n,s} of records){
   if(!active(p.kind)||!bounded(p)||z<7&&p.kind==='E')continue
   if(w>bounds.getEast()||e<bounds.getWest()||s>bounds.getNorth()||n<bounds.getSouth())continue
   const color={B:'#0768e3',C:'#c20987',D:'#0585ad',E:'#a33cbe'}[p.kind]
   const bottom=new Path2D(),top=new Path2D(),sides=new Path2D(),posts=new Path2D()
   let valid=true
   for(const ring of poly){
    let prev,anchor
    for(let i=0;i<ring.length;i++){
     const ll=ring[i]
     const ground=p.base==='SFC'?elevation(ll,scale):0
     const a=project(ll,ground+p.lo*.3048),b=project(ll,p.hi*.3048)
     if(!a||!b){valid=false;break}
     if(!prev){bottom.moveTo(...a);top.moveTo(...b)}
     else{
      bottom.lineTo(...a);top.lineTo(...b)
      const forward=(a[0]-prev[0][0])*(b[1]-a[1])>(a[1]-prev[0][1])*(b[0]-a[0])
      sides.moveTo(...prev[0]);sides.lineTo(...(forward?a:prev[1]));sides.lineTo(...b)
      sides.lineTo(...(forward?prev[1]:a));sides.closePath()
     }
     if(!anchor||Math.hypot(a[0]-anchor[0],a[1]-anchor[1])>110){
      posts.moveTo(...a);posts.lineTo(...b);anchor=a
     }
     prev=[a,b]
    }
    if(!valid)break
    bottom.closePath();top.closePath()
   }
   if(!valid)continue
   draw(bottom,color,.065);draw(top,color,.085)
   ctx.globalAlpha=.19;ctx.fillStyle=color;ctx.fill(sides,'nonzero')
   draw(posts,color,.38,1)
   draw(top,color,.55,1.1)
   draw(bottom,'white',.65,3);draw(bottom,color,.94,1.65)
   if(!labels||seen.has(p.id)||z<(p.kind==='B'?7:8))continue
   const pt=project([p.x,p.y],p.hi*.3048)
   if(pt&&p.base==='SFC')pt[1]-=22
   if(!pt||pt[0]<48||pt[0]>width-48||pt[1]<12||pt[1]>height-12)continue
   seen.add(p.id)
   tags.push({pt,color,text:p.kind+'  '+ceiling(p,true)+' / '+floor(p,true)})
  }
  ctx.font='bold 12px Arial';ctx.textAlign='center';ctx.textBaseline='middle'
  const used=[]
  for(const {pt:[x,y],color,text} of tags){
   if(used.some(([u,v])=>Math.abs(x-u)<95&&Math.abs(y-v)<23))continue
   used.push([x,y])
   const w=ctx.measureText(text).width+14
   ctx.globalAlpha=.92;ctx.fillStyle='white';ctx.beginPath();ctx.roundRect(x-w/2,y-10,w,20,5);ctx.fill()
   ctx.strokeStyle=color;ctx.lineWidth=1;ctx.stroke()
   ctx.globalAlpha=1;ctx.fillStyle=color;ctx.fillText(text,x,y+1)
  }
  ctx.restore()
 }
 return {volumes,mode(value){three=value;terrain.clear();display()},controls,toggle,details,terminal:async()=>{await ensure('terminal');return records}}
}
