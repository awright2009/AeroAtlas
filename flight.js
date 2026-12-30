import {phases,descentLimits} from './phases.js?v=wp2'
import {sheets} from './navprint.js?v=nav6'
import {wall,instants,stamp,aloft,types,performance,calibration} from './planning.js'
import {model} from './vendor/geomag.js'
const r=Math.PI/180, wrap=n=>(n%360+360)%360
export function calculate({dir,nm},a,p){
 const pa=a.pa??a.alt??p.alt,isa=15-.0019812*pa,temp=a.temp??isa
 const pressure=(1-6.87535e-6*pa)**5.25588
 const type=types[p.type],perf=type&&performance(type,pa,temp-isa)
 const speed=661.4788*Math.sqrt((temp+273.15)/288.15)
 const automatic=type&&a.ias==null
 let ias=a.ias??p.ias,cas=ias+(a.correction??p.correction)
 if(automatic&&perf){
  const impact=pressure*((1+.2*(perf.tas/speed)**2)**3.5-1)
  cas=661.4788*Math.sqrt(5*((1+impact)**(2/7)-1))
  ias=a.correction!=null?cas-a.correction:calibration(type,cas,true)
 }else if(type&&a.correction==null)cas=calibration(type,ias)
 const flow=a.flow??(type?perf?.flow:p.flow)
 const unavailable=type&&(!perf&&(automatic||a.flow==null)||!Number.isFinite(ias+cas))
 const impact=(1+.2*(cas/661.4788)**2)**3.5-1
 const mach=Math.sqrt(5*((1+impact/pressure)**(2/7)-1))
 const tas=mach*speed
 const wind=a.wind??0,angle=((a.from??0)-dir)*r
 const cross=wind*Math.sin(angle)
 const error=nm<.00001?'Same fix':unavailable?'Outside POH table · enter IAS, correction and flow':cas<=0||mach>=1?'Check CAS':wind&&!Number.isFinite(a.from)?'Wind direction needed':Math.abs(cross)>tas?'Crosswind exceeds TAS':''
 const wca=Math.asin(cross/tas)/r,gs=tas*Math.cos(wca*r)-wind*Math.cos(angle)
 const th=wrap(dir+wca),mh=a.variation==null?null:wrap(th-a.variation)
 const ch=mh==null?null:wrap(mh-(a.deviation??0))
 const hours=nm/gs,burn=hours*flow
 return {nm,dir,flow,ias,cas,tas,gs,wca,th,mh,ch,hours,burn,error:error||(gs>.001?'':'No forward progress')}
}
const aircraft={name:'Example piston',ias:120,correction:0,alt:3500,flow:9,usable:40,taxi:1,reserve:45,off:''}
const limits={initial:[-1500,35000],release:[0,22000],ias:[1,400],correction:[-50,50],alt:[-1500,35000],pa:[-2000,36000],flow:[.1,999],usable:[0,9999],taxi:[0,999],reserve:[0,600],from:[0,360],wind:[0,300],temp:[-90,65],variation:[-180,180],deviation:[-90,90]}
const clean=(data,base={})=>{
 const out={...base}
 for(const [k,[lo,hi]] of Object.entries(limits)){
  let v=data?.[k]
  if(Number.isFinite(v)&&v>=lo&&v<=hi)out[k]=v
 }
  if('name' in base){
  if(Object.hasOwn(types,data?.type))out.type=data.type
  if(typeof data?.source==='string')out.source=data.source.slice(0,240)
  if(typeof data?.name==='string')out.name=data.name.slice(0,35)
  if(typeof data?.off==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(data.off))out.off=data.off
 }
 return out
}
const num=(v,n=1)=>Number.isFinite(v)?v.toFixed(n):'—'
export const signed=(v,n=1)=>Number.isFinite(v)?(+v.toFixed(n)>0?'+':'')+(+v.toFixed(n)||0).toFixed(n):'—'
// The saved value and WMM are east-positive declinations. Display the additive TH -> MH correction.
export const variationCorrection=v=>Number.isFinite(v)?-v:null
const varText=row=>row.variation==null?'':row.modeled?signed(variationCorrection(row.variation)):(row.variation<0?'+':'')+variationCorrection(row.variation)
export function variationCache(factory=model){
 const name='atlas-wmm2025-v1'
 let entries=new Map()
 try{entries=new Map(JSON.parse(localStorage.getItem(name)||'[]').slice(-512))}catch{}
 return (route,rows,alt,date,refresh=false)=>{
  const day=date.toISOString().slice(0,10)
  if(date.getUTCFullYear()<2025||date.getUTCFullYear()>2029)return rows
  let field,changed=false
  const data=rows.map((row,i)=>{
   if(row.variation!=null)return row
   const {lat,lon}=route[i],height=row.alt??alt,key=[day,lat,lon,height].join('/')
   let v=entries.get(key)
   if(refresh||!Number.isFinite(v)||Math.abs(v)>180){
    try{
     field??=factory(new Date(day+'T12:00:00Z'))
     v=field.point([lat,lon,height*.0003048]).decl
     if(!Number.isFinite(v)||Math.abs(v)>180)return row
     entries.set(key,+v.toFixed(1))
     if(entries.size>512)entries.delete(entries.keys().next().value)
     changed=true
    }catch{return row}
   }
   return {...row,variation:entries.get(key),modeled:true}
  })
  if(changed)try{localStorage.setItem(name,JSON.stringify([...entries]))}catch{}
  return data
 }
}
const deg=v=>v==null?'—':String(Math.round(v)%360).padStart(3,'0')+'°'
function time(m){
 const t=Math.round(m)
 return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')
}
export function calculatePath(l,a,p){
 if(!l.parts&&l.nm<.00001)return {...calculate(l,a,p),error:'',dir:null,gs:null,hours:0,burn:0,wca:null,th:null,mh:null,ch:null}
 if(!l.parts)return calculate(l,a,p)
 const pieces=l.parts.filter(v=>v.nm>.00001).map(v=>calculate(v,a,p))
 const hours=pieces.reduce((t,v)=>t+v.hours,0),burn=pieces.reduce((t,v)=>t+v.burn,0)
 return {...calculate(l,a,p),hours,burn,gs:l.nm/hours,error:pieces.find(v=>v.error)?.error||''}
}
export function planner(getRoute,legs,render,esc,append,getData){
 let zones=null,departure={},wx=null,notice='',busy=false,fleet=[]
 try{fleet=JSON.parse(localStorage.getItem('atlas-fleet')||'[]').slice(0,100).map(v=>clean(v,aircraft))}catch{}
 getData('data/airport-zones.json').then(r=>r.json()).catch(()=>({})).then(z=>{
  zones=z
  if(d.open)setupTime()
 })
 function origin(){const a=getRoute()[0];return a?[a.code,a.lat,a.lon].join('/') : ''}
 function clock(){
  const a=getRoute()[0],id=origin()
  if(id!==departure.id){departure={id};wx=null;notice=''}
  if(!zones||!a)return {}
  if(departure.zone==null){
   const inferred=(!a.aid&&zones[a.code])||''
   try{wall(Date.now(),inferred);departure.zone=inferred}catch{departure.zone=''}
  }
  const zone=departure.zone
  if(!zone)return {}
  if(departure.date==null)departure.date=wall(Date.now(),zone).slice(0,10)
  const times=instants(departure.date+'T'+(departure.time||''),zone)
  return {times,utc:times[departure.late?times.length-1:0]}
 }
 function signature(){
  return JSON.stringify([clock().utc,keys()])
 }
 function setupTime(){
  clock()
  const zone=d.querySelector('#originZone')
  const options=[...new Set(['UTC',...Object.values(zones||{}),...(Intl.supportedValuesOf?.('timeZone')||[])])].sort()
  zone.innerHTML='<option value="">Choose zone</option>'+options.map(z=>'<option>'+esc(z)+'</option>').join('')
  zone.value=departure.zone||''
  d.querySelector('#offDate').value=departure.date||''
  d.querySelector('#offTime').value=departure.time||''
  d.querySelector('#fold').value=departure.late?'1':'0'
  update()
 }
 function schedule(){
  const {utc}=clock(),route=getRoute()
  if(utc==null)return []
  let t=utc/1000
  return result().list.map((l,i)=>{
   const a=route[i],b=route[i+1],dx=((b.lon-a.lon+540)%360)-180
   const mid=t+l.hours*1800
   t+=l.hours*3600
   return [(a.lat+b.lat)/2,((a.lon+dx/2+540)%360)-180,Math.round(mid)]
  })
 }
 async function winds(){
  if(busy)return
  const id=signature(),points=schedule()
  if(!points.length||points.some(pt=>!pt.every(Number.isFinite)))return
  busy=true;notice='Fetching NOAA GFS · allow time for multiple regions…';update()
  try{
   const res=await getData('weather/winds',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({points}),cache:'no-store'})
   if(!res.ok)throw Error()
   const body=await res.json()
   if(id!==signature()){notice='Plan changed. Fetch winds again.';return}
   if(!body.profiles||body.profiles.length!==points.length){wx=null;notice=body.message||'Winds unavailable.'}
   else{wx={...body,id};notice=''}
  }catch{wx=null;notice='Wind service unavailable. Enter winds manually.'}
  finally{busy=false;if(d.open)update();else render()}
 }

 let p={...aircraft},inputs=new Map()
 try{p=clean(JSON.parse(localStorage.getItem('atlas-aircraft')),aircraft)}catch{}
 function keys(){
  const route=getRoute(),seen=new Map()
  return route.slice(1).map((b,i)=>{
   const id=[route[i].lat,route[i].lon,b.lat,b.lon].join('/')
   seen.set(id,(seen.get(id)||0)+1)
   return id+'/'+seen.get(id)
  })
 }
 function rows(){return keys().map(k=>inputs.get(k)||{})}
 let terminal
 const variations=variationCache()
 function result(refresh=false,preview,caps){
  const route=getRoute(),utc=clock().utc
  const day=new Date(utc??(departure.date||Date.now()))
  const data=Number.isFinite(+day)?variations(route,rows(),p.alt,day,refresh):rows()
  const active=wx&&wx.id===signature()&&Date.now()/1000-wx.run<43200&&clock().utc>=Date.now()-900000
  let t=active?clock().utc/1000:0
  let previous,held
  const paths=legs(route)
  const list=paths.map((l,i)=>{
   let row=Array.isArray(preview)?{...data[i],alt:preview[i]}:preview?.i===i?{...data[i],alt:preview.alt}:data[i],f=active&&wx.profiles[i]
   const cross=route[i+1].crossFt
   if(cross!=null)row={...row,alt:Math.max(previous??route[i].crossFt??route[i].ft??cross,cross)}
   else if(row.alt==null&&held!=null)row={...row,alt:held}
   held=cross??row.alt
   if(l.shape?.[l.cruise+1].ft!=null)held=undefined
   const v=f&&aloft(f.column,row.alt??p.alt)
   const manual=row.wind!=null||row.from!=null
   const values=v?{...(!manual?v:{temp:v.temp}),...row}:row
   let calc=calculatePath(l,values,p)
   const usable=v&&Math.abs(t+calc.hours*1800-f.valid)<=5400
   if(v&&!usable)calc=calculatePath(l,row,p)
   if(!calc.error&&!l.local&&l.nm>0){
    const a=usable?values:row
    const gs=l.parts?calculate(l.parts[l.cruise],a,p).gs:calc.gs
    const phase=phases({a:route[i],b:route[i+1],path:l,row:a,aircraft:p,previous,cap:caps?.[i],final:i===route.length-2,
     gs,records:terminal,climbGS:(ias,pa)=>calculate(l,{...a,ias,pa,flow:1,temp:15-.0019812*pa,correction:undefined},p).gs})
    if(phase){
     calc.hours+=phase.extraHours
     calc.burn+=phase.climbFuel-phase.climbNM/gs*calc.flow
     calc.gs=l.nm/calc.hours
     calc.phase=phase
     previous=phase.end
    }
   }else previous=undefined
   t+=calc.hours*3600
   return {...calc,row,weather:usable?v:null,valid:usable?f.valid:null,manual,forecast:!!wx}
  })
  if(!caps&&paths.length>1){
   const constraints=descentLimits(paths,list,route.at(-1).crossFt??route.at(-1).ft,route)
   if(constraints.some((ft,i)=>list[i].phase?.end>ft+.01))return result(false,preview,constraints)
  }
  const valid=list.every(l=>!l.error)
  const hours=valid?list.reduce((t,l)=>t+l.hours,0):null
  const trip=valid?list.reduce((t,l)=>t+l.burn,0):null
  return {list,hours,trip}
 }
 const d=document.createElement('dialog')
 const paper=document.createElement('div')
 paper.id='navprint'
 document.body.append(paper)
 window.addEventListener('beforeprint',()=>{if(d.open)update()})
 d.id='logbook'
 document.body.appendChild(d)
 const input=(k,obj,i=-1,ph='')=>{
  const type=k==='name'||k==='variation'?'text':k==='off'?'time':'number'
  const attrs=k==='variation'?'inputmode="decimal"':type==='number'?'step="any" min="'+limits[k][0]+'" max="'+limits[k][1]+'"':'maxlength="35"'
  return '<input type="'+type+'" '+attrs+' data-key="'+k+'" data-row="'+i+'" aria-label="'+(i<0?'Aircraft':'Leg '+(i+1))+' '+k+'" placeholder="'+ph+'" value="'+esc(k==='variation'?varText(obj):String(obj[k]??''))+'" '+(i<0&&k!=='off'?'required':'')+'>'
 }
 const fields={name:'Aircraft',ias:'IAS · kt',correction:'CAS − IAS · kt',alt:'Cruise · ft MSL',flow:'Burn · GPH',usable:'Usable on board · gal',taxi:'Taxi · gal',reserve:'Reserve · min'}
 const cols=['Fixes','TC','Alt ft','PA ft','From °T','Wind kt','OAT °C','IAS','Δ CAS','CAS','TAS','WCA','TH','Var','MH','Dev','CH','NM','Left','GS','ETE','ETA Z','GPH','Gal','Left gal']
 function open(){
  const route=getRoute(),data=rows()
  d.innerHTML='<div class="lognav"><div><small>AEROATLAS &nbsp; / &nbsp; FLIGHT PLAN</small><h2>VFR navigation log</h2></div>'+(route.length>1&&route.length<50&&(route[0].lat!==route.at(-1).lat||route[0].lon!==route.at(-1).lon)?'<button id="returnStart">Return to '+esc(route[0].code)+'</button>':'')+'<button id="wmm">Fill variation</button><button id="printLog">Print</button><button id="doneLog">Done</button></div>'+
   '<div class="schedule"><label>Departure · '+esc(route[0]?.code||'No airport')+'<input id="offDate" type="date"></label><label>Takeoff · local<input id="offTime" type="time"></label><label>Airport time zone<select id="originZone"></select></label><label id="foldBox" hidden>Repeated hour<select id="fold"><option value="0">First</option><option value="1">Second</option></select></label><strong id="utc"></strong><button id="winds">Fetch winds aloft</button><button id="clearWx">Clear forecast</button></div><p id="wxStatus" role="status"></p>'+
   '<div class="fleet"><label>Aircraft type <select id="plane"><option value="">Manual aircraft</option>'+Object.entries(types).map(([id,t])=>'<option value="'+id+'">'+esc(t.name)+'</option>').join('')+fleet.map((t,i)=>'<option value="user'+i+'">'+esc(t.name)+' · saved</option>').join('')+'</select></label><button id="savePlane">Save aircraft</button><span id="planeNote"></span></div>'+
   '<div class="ac">'+Object.entries(fields).filter(([k])=>!p.type||!['name','ias','correction','flow'].includes(k)).map(([k,label])=>'<label>'+label+input(k,p)+'</label>').join('')+'</div>'+
   (p.type?'':'<label class="manualSource">POH reference or performance assumptions<input id="sourceNote" maxlength="240" value="'+esc(p.source||'')+'"></label>')+
   '<div class="summary"></div><div class="scroll"><table><thead><tr>'+['Route|4','Wind & air|3','Airspeed · kt|4','Heading · degrees|6','Distance · NM|2','Speed & time|3','Fuel · US gal|3'].map(v=>{const [n,c]=v.split('|');return '<th colspan="'+c+'">'+n+'</th>'}).join('')+'</tr><tr>'+cols.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+
   data.map((a,i)=>{
    const cells=['fix','dir','alt','pa','from','wind','temp','ias','correction','cas','tas','wca','th','variation','mh','deviation','ch','nm','left','gs','ete','eta','flow','burn','remaining']
    return '<tr>'+cells.map(k=>k==='fix'?'<th>'+esc(route[i].code)+' → '+esc(route[i+1].code)+'</th>':limits[k]?'<td>'+input(k,a,i)+'</td>':'<td data-out="'+k+'"></td>').join('')+'</tr>'
   }).join('')+'</tbody></table></div><p id="logIssues"></p>'+
   '<p>With traffic patterns, course and headings describe the connecting segment. Distance, average GS, time and fuel include each turn segment using the same leg airspeed, altitude, wind and flow. Blue fields are editable. Blank IAS, correction and flow follow the selected profile. POH mode estimates IAS from interpolated KTAS. Manual IAS does not change modeled fuel flow. Enter the POH correction for each IAS and configuration. Pressure altitude defaults to the entered altitude and temperature defaults to ISA. Wind is from true north in knots and defaults to calm.</p>'+
   '<p>WCA is positive right. Add VAR to TH for MH (east −, west +). Subtract east deviation and add west deviation to obtain CH. Blank deviation assumes 0°. WMM2025 estimates variation offline at each starting fix using the departure day (today if blank) and planned altitude. Clear a manual value to restore automatic variation. Fill variation refreshes estimates and keeps overrides. Enter deviation from the aircraft compass card. Times are h:mm. Fuel assumes steady flight per leg plus taxi and a reserve at aircraft flow (last leg flow in POH mode). Map climbs and descents are illustrative. No climb model, weather suitability or clearance checks.</p><p>Experimental estimates only · Verify aircraft data and all inputs before use. Save route to retain leg settings.</p>'
  const plane=d.querySelector('#plane')
  plane.value=p.type||''
  const note=d.querySelector('#planeNote')
  note.textContent=p.type?types[p.type].source+' Table range 2,000–12,000 ft PA, ISA ±20°C. Leg overrides take priority.':'Enter the aircraft POH values below. Save by name to reuse on this device.'
  plane.onchange=()=>{
   const key=plane.value,selected=types[key]
   if(selected)p=clean({...selected,type:key,alt:p.alt,reserve:p.reserve},aircraft)
   else if(key.startsWith('user'))p={...fleet[+key.slice(4)]}
   else p={...aircraft,alt:p.alt,reserve:p.reserve,name:'Custom aircraft'}
   open()
  }
  d.querySelector('#savePlane').onclick=()=>{
   if(!p.name.trim()||d.querySelector('.ac input:invalid')){note.textContent='Check the aircraft name and values.';return}
   const next=[{...p},...fleet.filter(t=>t.name!==p.name)].slice(0,100)
   try{localStorage.setItem('atlas-fleet',JSON.stringify(next));fleet=next;open();d.querySelector('#planeNote').textContent='Saved on this device. '+(types[p.type]?.source||'')}
   catch{note.textContent='Unable to save aircraft.'}
  }
  d.querySelector('#winds').onclick=winds
  d.querySelector('#clearWx').onclick=()=>{wx=null;notice='';update()}
  d.querySelector('#returnStart')?.addEventListener('click',()=>{
   append(route[0])
   open()
   d.querySelector('tbody tr:last-child')?.scrollIntoView({block:'nearest'})
  })
  d.querySelector('#wmm').onclick=()=>update(true)
  d.querySelector('#doneLog').onclick=()=>d.close()
  d.querySelector('#printLog').onclick=()=>{const bad=d.querySelector("input:invalid");if(bad)bad.reportValidity();else window.print()}
  setupTime()
  if(!d.open)d.showModal()
 }
 function update(refresh=false){
  const {list,hours,trip}=result(refresh),data=rows(),lines=[]
  let left=list.reduce((n,l)=>n+l.nm,0),elapsed=0,fuel=p.usable-p.taxi,valid=true
  const total=left,issues=[]
  const {utc,times}=clock(),off=utc==null?null:Math.floor(utc/60000)%1440
  d.querySelector('#foldBox').hidden=times?.length!==2
  d.querySelector('#utc').textContent=utc!=null?stamp(utc):!zones?'Loading…':!departure.zone?'Select a zone':departure.time&&departure.date?'Invalid local time':'Set takeoff time'
  d.querySelector('#winds').disabled=busy||!list.length||utc==null||!list.every(l=>!l.error)||utc<Date.now()-900000||utc>Date.now()+15*86400000
  d.querySelector('#clearWx').hidden=!wx||busy
  const count=list.filter(l=>l.weather).length
  d.querySelector('#wxStatus').textContent=notice||(wx?'NOAA GFS run '+stamp(wx.run*1000)+' · '+count+'/'+list.length+' leg profiles usable. '+(count<list.length?'Check altitude and valid time or fetch again. ':''):'Select a future departure within 15 days. ')+
   'Nearest 3-hour forecast at each estimated leg midpoint. Manual winds override the pair. Blank winds without a forecast assume calm.'
  if(p.type&&p.usable>types[p.type].usable)issues.push('Fuel on board exceeds POH usable capacity.')
  if(wx&&count<list.length)issues.push('Forecast incomplete. Check each leg before using totals.')
  d.querySelectorAll('tbody tr').forEach((tr,i)=>{
   const l=list[i],a=data[i]
   const mag=tr.querySelector('[data-key="variation"]')
   mag.title='VAR correction (− east, + west) · ';mag.title+=a.variation!=null?'Manual · clear to use WMM2025':l.row.modeled?'WMM2025 · automatic':'Enter variation manually'
   if(document.activeElement!==mag&&mag.validity.valid)mag.value=varText(l.row)
   if(l.row.variation==null&&!issues.includes('Variation unavailable. Enter manually.'))issues.push('Variation unavailable. Enter manually.')
   const hints={deviation:0,alt:l.row.alt??p.alt,pa:l.row.alt??p.alt,ias:p.ias,correction:p.correction,wind:0,temp:num(15-.0019812*(a.pa??a.alt??p.alt)),flow:p.flow}
   if(p.type&&l.error?.startsWith('Outside POH')){hints.ias=hints.flow=hints.correction='—'}
   else if(p.type){
    hints.ias=num(l.ias);hints.correction=num(l.cas-l.ias);hints.flow=num(l.flow,2)
   }
   if(l.weather){
    if(!l.manual){hints.wind=l.weather.wind;hints.from=l.weather.from}
    hints.temp=l.weather.temp
   }
   let info=tr.querySelector('small')
   if(!info){info=document.createElement('small');tr.querySelector('th').append(info)}
   info.textContent=(l.manual?'Manual wind':l.weather?'GFS':l.forecast?'No profile':'')+(l.valid?' · '+stamp(l.valid*1000):'')
   if(l.phase){
    info.textContent+=[l.phase.text,l.phase.source,'500 fpm descent'].filter(Boolean).map(v=>' · '+v).join('')
    for(const note of l.phase.notes)issues.push('Leg '+(i+1)+' · '+note)
   }
   for(const k of ['wind','from','temp'])tr.querySelector('[data-key="'+k+'"]').classList.toggle('autoWx',!!l.weather&&(k==='temp'?a.temp==null:!l.manual))
   tr.querySelectorAll('input').forEach(el=>el.placeholder=hints[el.dataset.key]??'—')
   left-=l.nm
   if(l.nm<.00001)issues.push('Leg '+(i+1)+' · Same location, zero distance. Add a fix or enable traffic patterns to model a flight.')
   if(l.error){valid=false;issues.push('Leg '+(i+1)+' · '+l.error)}
   elapsed+=l.hours*60;fuel-=l.burn
   const eta=off==null||!valid?'—':time((Math.round(off+elapsed))%1440)+(Math.round(off+elapsed)>=1440?' +'+Math.floor(Math.round(off+elapsed)/1440):'')
   const out={dir:deg(l.dir),nm:num(l.nm),left:num(Math.max(0,left)),cas:l.error?'—':num(l.cas),tas:!l.error&&l.cas>0?num(l.tas):'—',eta,remaining:valid?num(fuel,2):'—'}
   if(!l.error)Object.assign(out,{wca:signed(l.wca),th:deg(l.th),mh:deg(l.mh),ch:deg(l.ch),gs:num(l.gs),ete:time(l.hours*60),burn:num(l.burn,2)})
   const value=k=>a[k]??hints[k]
   lines.push({...out,alt:value('alt'),from:value('from'),wind:value('wind'),temp:value('temp'),ias:num(l.ias),flow:num(l.flow,2),variation:varText(l.row)||'—',dev:signed(a.deviation??0),source:l.manual?'Manual':l.weather?'GFS':'Calm'})
   tr.querySelectorAll('[data-out]').forEach(td=>td.textContent=out[td.dataset.out]??'—')
  })
  const reserve=(p.type?(list.at(-1)?.flow??p.flow):p.flow)*p.reserve/60,required=trip+p.taxi+reserve
  if(!list.length)issues.push('Add two or more fixes to calculate a leg.')
  if(valid&&required>p.usable)issues.push('Fuel shortfall including reserve · '+num(required-p.usable,2)+' gal')
  const bad=d.querySelector('input:invalid')
  d.querySelector('#logIssues').textContent=bad?'Check the highlighted input. Estimates use the last valid values.':issues.join(' • ')
  paper.innerHTML=bad?'<h2>Correct invalid flight plan inputs before printing.</h2>':sheets(esc,getRoute(),lines,p,departure,utc,issues,{nm:num(total),ete:valid?time(hours*60):'—',trip:num(trip,2),reserve:num(reserve,2),required:valid?num(required,2):'—'})
  d.querySelector('.summary').innerHTML=[['Distance',num(total)+' NM'],['En route',valid?time(hours*60):'—'],['Trip fuel',num(trip,2)+' gal'],['Reserve',num(reserve,2)+' gal'],['Total required',valid?num(required,2)+' gal':'—'],['Landing fuel',valid?num(fuel,2)+' gal':'—']].map(([t,v])=>'<div>'+t+'<strong>'+v+'</strong></div>').join('')
 }
 d.addEventListener('focusout',e=>{if(e.target.dataset.key==='variation')update()})
 d.oninput=e=>{
  const el=e.target,k=el.dataset.key,i=+el.dataset.row
  if(!k){
   if(el.id==='sourceNote'){p.source=el.value;return}
   if(!['offDate','offTime','originZone','fold'].includes(el.id))return
   departure.date=d.querySelector('#offDate').value
   departure.time=d.querySelector('#offTime').value
   departure.zone=d.querySelector('#originZone').value
   departure.late=d.querySelector('#fold').value==='1'
   wx=null;notice=''
   update();return
  }
  if(k==='variation'){
   const v=el.value.trim()
   el.setCustomValidity(!v||(/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v)&&Math.abs(+v)<=180)?'':'Enter −180 to +180 or clear for automatic.')
  }
  if(el.validity.valid){
   const obj=i<0?p:rows()[i]
   if(k==='variation'&&el.value.trim())obj[k]=-Number(el.value)
   else if(k==='variation'||el.type==='number'&&!el.value)delete obj[k]
   else obj[k]=el.type==='number'?el.valueAsNumber:el.value
   if(i>=0)inputs.set(keys()[i],obj)
  }
  update()
 }
 d.onclose=()=>{try{localStorage.setItem('atlas-aircraft',JSON.stringify(p))}catch{}render()}
 document.querySelector('#log').onclick=open
 function raise(proposed,levels){
  const ids=keys(),data=rows()
  proposed.forEach((alt,i)=>{
   if(alt>levels[i]&&data[i].alt==null)inputs.set(ids[i],{...data[i],alt})
  })
 }
 function splitLeg(index,old){
  const ids=keys(),prior=old[index-1]
  if(prior&&ids[index-1]&&ids[index]){
   inputs.set(ids[index-1],{...prior})
   const next={...prior}
   delete next.initial;delete next.release
   inputs.set(ids[index],next)
  }

 }
 function setAltitude(i,value,step){
  const key=keys()[i],row={...rows()[i]}
  if(key==null)return
  if(value===null)delete row.alt
  else if(Number.isFinite(value)&&value>=limits.alt[0]&&value<=limits.alt[1])row.alt=value
  else return
  if(step||value===null){
   delete row.initial;delete row.release
   if(step?.initial!=null){
    row.initial=step.initial
    if(step.release!=null)row.release=step.release
   }
  }
  inputs.set(key,row)
  render()
 }
 return {result,open,raise,setAltitude,splitLeg,terminal(records){
  if(terminal===records)return
  terminal=records
  if(rows().some(r=>r.initial!=null&&r.release==null)){render();if(d.open)update()}
 },export:()=>({departure:departure.id===origin()?{...departure}:{},hadForecast:!!wx,aircraft:{...p},legs:rows().map(a=>({...a}))}),
 load(r){
  wx=null;notice=''
  if(r.hadForecast)notice='Saved departure loaded. Fetch winds again or enter them manually.'
  const v=r.departure||{}
  departure={id:origin(),late:v.late===true}
  if(typeof v.zone==='string'&&v.zone)try{wall(Date.now(),v.zone);departure.zone=v.zone}catch{}
  if(/^\d{4}-\d\d-\d\d$/.test(v.date))departure.date=v.date
  if(/^\d\d:\d\d$/.test(v.time))departure.time=v.time
  if(!r.departure&&r.aircraft?.off){departure.zone='UTC';departure.time=r.aircraft.off;notice='Legacy UTC time. Confirm departure date and zone.'}
  p=clean(r.aircraft,{...aircraft,ias:Number.isFinite(r.speedKnots)?Math.min(400,Math.max(1,r.speedKnots)):120});inputs=new Map(keys().map((k,i)=>[k,clean(r.legs?.[i])]))},
 reset(){inputs.clear();departure={};wx=null;notice=''}}
}
