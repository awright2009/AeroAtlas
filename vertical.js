import {tangent} from './relief.js?v=cubic'
import {applyPhases} from './phases.js?v=wp2'
import {crossings,profile} from './profile.js?v=toc'

const feetPerNM=1852/.3048
const colors={B:'#3181ce',C:'#b23f85',D:'#16868b'}
const el=id=>document.getElementById(id)
const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const point=(leg,path,t)=>leg.sample?leg.sample(path.nm*t):leg.at(t)

export function vertical(nav,spaces,sample){
 const box=el('vertical'),chart=el('vpChart'),plot=el('vpPlot'),select=el('vpLeg'),input=el('vpFt')
 let legs=[],paths=[],route=[],offset=[],selected=0,epoch=0,ground=[],bands=[],status='',drag,scale
 function update(points,model,lengths){
  route=points;legs=model;paths=lengths
  offset=[0]
  for(const l of lengths)offset.push(offset.at(-1)+l.nm)
  el('showProfile').disabled=!model.length||!offset.at(-1)
  if(el('showProfile').disabled)box.close()
  if(box.open)open()
 }
 function controls(){
  const fixed=!!legs[selected].local||route[selected+1].crossFt!=null
  const row=nav.export().legs[selected]
  select.value=selected
  input.value=legs[selected].local?Math.round(paths[selected].patternAltitude??legs[selected].at(.5).ft):legs[selected].alt
  input.disabled=el('vpSet').disabled=fixed
  el('vpInitial').value=row.initial??''
  el('vpRelease').value=row.release??''
  el('vpInitial').disabled=el('vpRelease').disabled=fixed
  const phase=legs[selected].phase
  el('vpPhases').textContent=phase?[phase.text,phase.source,'500 fpm descent'].filter(Boolean).join(' · '):fixed?'Pattern altitude':'Check leg performance in Nav log'
  el('vpPhases').classList.toggle('vpWarn',!!phase?.notes.length)
  el('vpDefault').disabled=fixed||row.alt==null
  el('vpRead').textContent=paths[selected].nm.toFixed(1)+' NM · '+(fixed?(legs[selected].local?'Pattern controlled':'Waypoint controlled'):row.alt==null?'Default cruise':'Leg override')
 }
 function open(){
  if(!box.open){el('vpDetail').checked=false;el('vpScale').value='1';box.showModal();plot.scrollLeft=0}
  selected=Math.min(selected,legs.length-1)
  select.replaceChildren(...legs.map((l,i)=>new Option((i+1)+' · '+route[i].code+' → '+route[i+1].code,i)))
  controls()
  ground=[];bands=[];status='Loading local terrain and airspace…'
  draw()
  analyze(++epoch)
 }
 async function analyze(id){
  let missing=0,unknown=0
  const records=await spaces.terminal().catch(()=>null)
  if(epoch!==id)return
  const surfaces=[],shelves=[]
  for(const [i,leg] of legs.entries()){
   const path=paths[i],n=Math.min(300,Math.max(20,Math.ceil(path.nm*2)))
   const pts=[]
   for(let j=0;j<=n;j++){
    if(epoch!==id)return
    const {lat,lon}=point(leg,path,j/n)
    const m=await sample(lat,lon,path.nm<60?10:8).catch(()=>null)
    if(!Number.isFinite(m)){missing++;pts.push(null)}
    else pts.push([offset[i]+path.nm*j/n,m/.3048])
   }
   if(epoch!==id)return
   surfaces.push(pts)
   if(!records)continue
   for(const [k,piece] of (leg.pieces||[leg]).entries()){
    if([piece.a,piece.b].some(p=>p.lat<24||p.lat>50||p.lon< -125||p.lon> -66)){unknown++;continue}
    const a=offset[i]+(path.shape?.[k].distance??0),d=path.parts?.[k].nm??path.nm
    for(const {from,to,p} of crossings(piece,records)){
     if(p.top!=='MSL'||!(p.hi>0)||!(p.base==='MSL'||p.base==='SFC'&&p.lo===0)){unknown++;continue}
     shelves.push({a:a+from*d,b:a+to*d,low:p.base==='SFC'?null:p.lo,high:p.hi,kind:p.kind,name:p.name})
    }
   }
  }
  if(id!==epoch)return
  // Rejoin contiguous shelf slices split by the pattern's turns.
  const lastByShelf=new Map()
  bands=[]
  for(const p of shelves){
   const key=JSON.stringify([p.kind,p.name,p.low,p.high])
   const prev=lastByShelf.get(key)
   if(prev&&Math.abs(prev.b-p.a)<1e-6)prev.b=p.b
   else{bands.push(p);lastByShelf.set(key,p)}
  }
  ground=surfaces
  status=(missing?'Terrain gaps. ':'')+(!records||unknown?'Some airspace unavailable. ':'')+'Sampled terrain and static B/C/D only. No obstacle or clearance check.'
  if(!drag)draw()
 }
 function draw(model=legs){
  if(!box.open)return
  const total=offset.at(-1),factor=+el('vpScale').value
  const maxH=Math.max(225,Math.min(400,innerHeight*.44)),left=70
  const heights=ground.flat().filter(Boolean).map(p=>p[1])
  let low=Math.floor(heights.reduce((v,p)=>Math.min(v,p),Math.min(0,...model.map(l=>l.alt)))/1000)*1000
  const high=Math.max(5000,...route.map(p=>p.crossFt??p.ft??0),heights.reduce((v,p)=>Math.max(v,p),0),...model.map(l=>l.alt),...paths.map(p=>p.patternAltitude||0))+1200
  // SVG units are CSS pixels on both axes. One horizontal NM equals 1852 m.
  const fit=(plot.clientWidth-left-55)/total
  const target=el('vpDetail').checked?Math.max(fit,Math.min(145,10000/total)):fit
  const perNM=Math.min(target,(maxH-85)*feetPerNM/(high-low)/factor)
  if(!drag){
   const perFt=perNM*factor/feetPerNM
   scale={perNM,perFt,low,bottom:Math.min(maxH-38,Math.max(152,45+(Math.max(high,10500)-low)*perFt))}
  }
  const bottom=scale.bottom,h=bottom+38
  const x=nm=>left+nm*scale.perNM,y=ft=>bottom-(ft-scale.low)*scale.perFt
  const width=Math.max(plot.clientWidth,Math.ceil(x(total)+52))
  chart.setAttribute('width',width);chart.setAttribute('height',h)
  const ceiling=scale.low+(bottom-30)/scale.perFt
  let svg='<rect x="'+x(offset[selected])+'" y="28" width="'+paths[selected].nm*scale.perNM+'" height="'+(bottom-28)+'" fill="#dfedff"/>'
  const text=(u,v,t,anchor='middle',c='#405675')=>'<text x="'+u+'" y="'+v+'" text-anchor="'+anchor+'" fill="'+c+'">'+safe(t)+'</text>'
  const line=(a,b,c,d)=>'<path d="M'+a+' '+b+'L'+c+' '+d+'" stroke="#b9cde0" stroke-dasharray="3 4"/>'
  const tick=[100,200,500,1000,2000,5000,10000,20000,50000].find(n=>n*scale.perFt>=30)||100000
  for(let ft=scale.low;ft<=Math.min(ceiling,50000);ft+=tick)svg+=line(left,y(ft),x(total),y(ft))+text(left-8,y(ft)+4,ft.toLocaleString('en-US'),'end')
  svg+=text(6,17,'MSL ft','start')
  for(const p of bands){
   const top=Math.max(28,y(p.high)),end=Math.min(bottom,y(p.low??scale.low))
   if(end<=top)continue
   svg+='<rect x="'+x(p.a)+'" y="'+top+'" width="'+(p.b-p.a)*scale.perNM+'" height="'+(end-top)+'" fill="'+colors[p.kind]+'" fill-opacity=".21" stroke="'+colors[p.kind]+'" stroke-width=".6"><title>'+safe(p.name)+' · '+p.kind+' · '+(p.low??'SFC')+' – '+p.high+'</title></rect>'
  }
  for(const pts of ground){
   let path='',start,last
   for(const [k,p] of [...pts,null].entries()){
    if(!p){
     if(path)svg+='<path fill="#708e63" d="'+path+'L'+last+' '+bottom+'H'+start+'Z"/>'
     path='';continue
    }
    last=x(p[0])
    if(!path){start=last;path='M'+last+' '+y(p[1]);continue}
    const prev=pts[k-1],u=x(prev[0]),v=y(prev[1]),end=y(p[1]),dx=(last-u)/3
    const m=pts[k-2]?tangent(v-y(pts[k-2][1]),end-v):0
    const n=pts[k+1]?tangent(end-v,y(pts[k+1][1])-end):0
    path+='C'+(u+dx)+' '+(v+m/3)+' '+(last-dx)+' '+(end-n/3)+' '+last+' '+end
   }
  }
  const step=[.1,.25,.5,1,2,5,10,20,50,100,200,500,1000,2000].find(n=>n*scale.perNM>=90)||5000
  for(let m=step;m<total;m+=step){
   if(offset.some(v=>Math.abs(m-v)*scale.perNM<70))continue
   svg+=line(x(m),29,x(m),bottom)+text(x(m),bottom+15,+m.toFixed(2))
  }
  let prev=-100
  offset.forEach((nm,i)=>{
   const u=x(nm)
   svg+=line(u,27,u,bottom)
   if(i===selected||i===selected+1||u-prev>85&&Math.abs(u-x(offset[selected]))>70&&Math.abs(u-x(offset[selected+1]))>70){
    const row=i===selected+1&&u-prev<75?14:0
    svg+=text(u,15+row,route[i].code)+text(u,bottom+15+row,nm.toFixed(1)+' NM')
    prev=u
   }
  })
  const handles=[]
  model.forEach((l,i)=>{
   const p=paths[i],positions=p.shape?p.shape.map(q=>q.distance/p.nm):[]
   const events=l.phase?.events||[]
   const ts=[...events.map(e=>e.d/p.nm),...positions,...Array.from({length:65},(_,j)=>j/64)].filter(Number.isFinite).sort((a,b)=>a-b)
   const d=ts.map(t=>x(offset[i]+t*p.nm)+','+y(point(l,p,t).ft)).join(' ')
   svg+='<polyline data-leg="'+i+'" fill="none" stroke="#a121c5" stroke-width="3" points="'+d+'"/>'
   {
    let previous=-100
    for(const e of events){
     const at=x(offset[i]+e.d)
     svg+='<path d="M'+at+' 31V'+bottom+'" stroke="#5c3789" stroke-dasharray="4 3"><title>'+e.label+' · '+e.d.toFixed(2)+' NM</title></path>'
     if(at-previous>55){svg+=text(at,29,e.label,'middle','#672579');previous=at}
    }
   }
   if(l.local||route[i+1].crossFt!=null)return
   const mid=p.shape?p.shape[p.cruise].distance+p.parts[p.cruise].nm/2:p.nm/2
   const u=x(offset[i]+mid),v=y(l.alt)
   const actual=l.phase?.height(mid)
   if(actual!=null&&Math.abs(actual-l.alt)>1)svg+='<path d="M'+u+' '+v+'V'+y(actual)+'" stroke="#a121c5" stroke-dasharray="2 3"/>'
   handles.push('<circle data-knob="'+i+'" cx="'+u+'" cy="'+v+'" r="9" fill="'+(i===selected?'#a121c5':'white')+'" stroke="#a121c5" stroke-width="3"/>')
   if(i===selected)svg+=text(u,v-16,l.alt.toLocaleString('en-US')+(actual!=null&&Math.abs(actual-l.alt)>1?' ft target':' ft'),'middle','#80159f')
  })
  route.forEach((p,i)=>{
   if(p.crossFt==null)return
   const missed=model[i-1]?.phase?.missed,c=missed?'#ac351a':'#552392'
   const u=x(offset[i]),v=y(p.crossFt)
   svg+='<path d="M'+u+' '+(v-6)+'l6 6-6 6-6-6Z" fill="'+c+'"/>'
   svg+=text(u,v-10,(missed?'Unable · ':'')+p.crossFt+' ft','middle',c)
  })
  chart.innerHTML=svg+handles.join('')
  el('vpNote').textContent='Drag a cruise point in 100 ft steps or type an altitude. '+(width>plot.clientWidth?'Scroll along the route. ':'')+status
 }
 function choose(i){
  selected=i;controls();draw()
  plot.scrollLeft=64+(offset[i]+paths[i].nm/2)*scale.perNM-plot.clientWidth/2
 }
 chart.onpointerdown=e=>{
  if(e.target.dataset.leg!=null)return choose(+e.target.dataset.leg)
  if(e.target.dataset.knob==null||e.button!==0)return
  selected=+e.target.dataset.knob
  controls()
  drag={y:e.clientY,start:legs[selected].alt,id:e.pointerId}
  chart.setPointerCapture(e.pointerId)
  draw()
 }
 chart.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const alt=Math.max(-1500,Math.min(35000,Math.round((drag.start+(drag.y-e.clientY)/scale.perFt)/100)*100))
  input.value=alt
  const preview=profile(route,legs.map((l,i)=>i===selected?alt:l.alt),paths)
  draw(applyPhases(preview,nav.result(false,{i:selected,alt}).list))
 }
 chart.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return
  const changed=drag.start!==input.valueAsNumber
  drag=null
  if(changed)nav.setAltitude(selected,input.valueAsNumber)
  else draw()
 }
 chart.onlostpointercapture=()=>{if(drag){drag=null;controls();draw()}}
 el('showProfile').onclick=open
 select.onchange=()=>choose(+select.value)
 el('vpSet').onclick=()=>{
  const limit=el('vpInitial'),resume=el('vpRelease')
  if(![input,limit,resume].every(field=>field.reportValidity()))return
  if(resume.value&&!limit.value){limit.focus();el('vpPhases').textContent='Enter an initial altitude limit first.';return}
  if(limit.value&&limit.valueAsNumber>=input.valueAsNumber){limit.focus();el('vpPhases').textContent='Initial limit must be below cruise altitude.';return}
  nav.setAltitude(selected,input.valueAsNumber,{initial:limit.value?limit.valueAsNumber:null,release:resume.value?resume.valueAsNumber:null})
 }
 input.onkeydown=e=>{if(e.key==='Enter')el('vpSet').click()}
 el('vpDefault').onclick=()=>nav.setAltitude(selected,null)
 el('vpDetail').onchange=()=>choose(selected)
 el('vpScale').onchange=()=>choose(selected)
 el('vpClose').onclick=()=>box.close()
 box.onclose=()=>{epoch++;drag=null}
 new ResizeObserver(()=>{if(box.open&&!drag)draw()}).observe(plot)
 return {update}
}