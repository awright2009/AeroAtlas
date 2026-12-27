import {getData} from './endpoints.js'

const types={I:'ILS',L:'LOC',R:'RNAV (GPS)',H:'RNAV (RNP)',S:'VOR',D:'VOR/DME',N:'NDB',B:'LOC BC',V:'VOR',X:'LDA',P:'GPS',Q:'NDB/DME'}
const paths={IF:'Initial fix',TF:'Track to fix',CF:'Course to fix',DF:'Direct to fix',RF:'Radius to fix',AF:'DME arc',VI:'Heading to intercept',VM:'Vectors',VA:'Heading to altitude',CA:'Course to altitude',CI:'Course to intercept',HM:'Hold to manual exit',HF:'Hold to fix',HA:'Hold to altitude',PI:'Procedure turn',FA:'Fix to altitude',FM:'Fix to manual exit',FC:'Fix to distance',VR:'Heading to radial',VD:'Heading to DME',CD:'Course to DME'}
const name=k=>k[0]==='D'?k.slice(1):(types[k[1]]||'Approach')+' · '+k.slice(1)
const phase=k=>['1','4'].includes(k[0])?0:['2','5'].includes(k[0])?1:2
function altitude(l){
 if(!l.alt)return ''
 const ft=s=>s.startsWith('FL')?s:Number.isFinite(+s)?(+s).toLocaleString('en-US')+' ft':s
 const rule={'+':'≥ ','-':'≤ ','B':'Window '}[l.rule]||(l.rule?l.rule+' ':'')
 return rule+ft(l.alt)+(l.alt2?' / '+ft(l.alt2):'')
}
export function procedures(map,esc,closePop,hidePanels,toast){
 let index,serial=0,rows=[]
 const pane=document.createElement('section')
 pane.id='proc';pane.className='sheet';pane.hidden=true
 document.querySelector('main').append(pane)
 const $=q=>pane.querySelector(q)
 const layers=['procTrack','procPoints','procNames']
 function init(){
  if(map.getSource('procedure'))return
  map.addSource('procedure',{type:'geojson',data:{type:'FeatureCollection',features:[]},maxzoom:17})
  const common={source:'procedure'},color=['case',['get','missed'],'#c4480e','#005eae']
  map.addLayer({...common,id:layers[0],type:'line',paint:{'line-color':color,'line-width':3,'line-dasharray':[3,1]}})
  map.addLayer({...common,id:layers[1],type:'circle',filter:['==',['geometry-type'],'Point'],paint:{'circle-radius':5,'circle-color':color,'circle-stroke-width':2,'circle-stroke-color':'white'}})
  map.addLayer({...common,id:layers[2],type:'symbol',filter:['==',['geometry-type'],'Point'],layout:{'text-field':['get','label'],'text-font':['Noto Sans Bold'],'text-size':13,'text-offset':[0,-1.2],'text-allow-overlap':true},paint:{'text-color':color,'text-halo-color':'white','text-halo-width':2}})
 }
 function clear(){
  serial++;map.getContainer().classList.remove('procActive');pane.hidden=true;rows=[]
  map.getSource('procedure')?.setData({type:'FeatureCollection',features:[]})
 }
 function frame(){
  const points=rows.filter(l=>l.xy)
  if(!points.length)return
  const b=new maplibregl.LngLatBounds()
  for(const {xy} of points)b.extend(xy)
  const small=innerWidth<=740
  map.fitBounds(b,{padding:{left:small?40:390,right:small?55:100,top:55,bottom:small?Math.min(innerHeight*.43,300):120},maxZoom:13,pitch:0,bearing:0,duration:600})
 }
 function plot(segments){
  rows=[]
  const features=[],seen=new Set()
  let missed=false
  $('#procLegs').innerHTML=segments.map(([title,legs])=>{
   let prev=null
   return '<h3>'+esc(title)+'</h3>'+legs.map(l=>{
    const i=rows.push(l)-1
    const start=l.missed&&!missed
    if(start)missed=true
    const properties={missed,label:l.fix}
    if(l.xy){
     if(!seen.has(l.xy.join())){
      features.push({type:'Feature',properties,geometry:{type:'Point',coordinates:l.xy}})
      seen.add(l.xy.join())
     }
     if(prev&&['TF','CF','DF'].includes(l.path))features.push({type:'Feature',properties,geometry:{type:'LineString',coordinates:[prev,l.xy]}})
    }
    prev=l.xy||null
    const fields=[paths[l.path]||l.path,l.course&&/^\d{4}$/.test(l.course)?(+l.course/10)+'°':'',altitude(l),l.speed?l.speed+' kt':'',l.fix&&!l.xy?'Position unavailable':''].filter(Boolean)
    return (start?'<h3 class="miss">Missed approach</h3>':'')+'<button class="'+(missed?'miss':'')+'" data-leg="'+i+'" '+(l.xy?'':'disabled')+'><span>'+esc(l.seq)+'</span><div><strong>'+esc(l.fix||l.path)+'</strong><small>'+esc(fields.join(' · '))+'</small></div><b>'+esc(l.path)+'</b></button>'
   }).join('')
  }).join('')
  map.getSource('procedure').setData({type:'FeatureCollection',features})
  $('#procLegs').scrollTop=0
  frame()
 }
 function show(code,kind,data,info){
  const approach=kind==='F',keys=Object.keys(data).filter(k=>k[0]===kind).sort()
  pane.innerHTML='<div class="title"><h1>'+esc(code)+' · '+(approach?'Approaches':'Departures')+'</h1><button id="procFit">Fit</button><button id="procClose">Close</button></div><select aria-label="Procedure" id="procSelect"></select><div id="procBranches"></div><div id="procLegs"></div><p>FAA CIFP · '+esc(info.effective)+' to '+esc(info.expires)+' UTC<br>Preview only. Separate segments. Vectors, turns, arcs and holds are not traced. Lettered altitude fields retain FAA codes. Verify the published chart.</p>'
  map.getContainer().classList.add('procActive')
  pane.hidden=false
  $('#procFit').onclick=frame;$('#procClose').onclick=clear
  const select=$('#procSelect')
  for(const key of keys)select.add(new Option(name(key),key))
  function selectProc(){
   const branches=data[select.value],all=Object.keys(branches)
   const groups=approach?[['Transition',all.filter(k=>k[0]==='A')],['Final',all.filter(k=>k[0]!=='A')]]:
    ['Runway','Common','Enroute'].map((n,i)=>[n,all.filter(k=>phase(k)===i)])
   const choices=[]
   $('#procBranches').replaceChildren()
   for(const [label,keys] of groups){
    if(!keys.length)continue
    const el=document.createElement('select')
    el.setAttribute('aria-label',label)
    if(label==='Transition'||label==='Enroute'&&choices.length)el.add(new Option(label+' · None',''))
    for(const key of keys)el.add(new Option(label+' · '+(key.slice(1)||select.value.slice(1)),key))
    choices.push([label,el])
    $('#procBranches').append(el)
    el.onchange=update
   }
   function update(){plot(choices.filter(([,el])=>el.value).map(([n,el])=>[n+' · '+(el.value.slice(1)||select.value.slice(1)),branches[el.value]]))}
   update()
  }
  select.onchange=selectProc
  $('#procLegs').onclick=e=>{
   const l=rows[e.target.closest('button')?.dataset.leg]
   if(l?.xy)map.easeTo({center:l.xy,zoom:Math.max(11,map.getZoom()),offset:innerWidth>740?[155,0]:[0,-90]})
  }
  selectProc()
 }
 async function menu(el,code){
  try{
   index??=getData('data/procedures/index.json').then(r=>r.json())
   const info=await index,counts=info.airports[code]||[0,0]
   if(!el.isConnected)return
   for(const [i,title] of ['Approaches','Departures'].entries()){
    const button=document.createElement('button')
    button.textContent=title+' ('+counts[i]+')';button.disabled=!counts[i]
    button.onclick=async()=>{
     const ticket=++serial
     try{
      const data=await (await getData('data/procedures/'+encodeURIComponent(code)+'.json')).json()
      if(ticket!==serial||!el.isConnected)return
      init();closePop();hidePanels();show(code,i?'D':'F',data,info)
     }catch{toast('Local procedure file unavailable')}
    }
    el.append(button)
   }
  }catch{index=null;el.textContent='Procedure library unavailable'}
 }
 return {menu,clear}
}