import {model} from './vendor/geomag.js'
const r=Math.PI/180, wrap=n=>(n%360+360)%360
export function calculate({dir,nm},a,p){
 const ias=a.ias??p.ias,cas=ias+(a.correction??p.correction)
 const pa=a.pa??a.alt??p.alt,temp=a.temp??(15-.0019812*pa)
 const pressure=(1-6.87535e-6*pa)**5.25588
 const impact=(1+.2*(cas/661.4788)**2)**3.5-1
 const mach=Math.sqrt(5*((1+impact/pressure)**(2/7)-1))
 const tas=661.4788*mach*Math.sqrt((temp+273.15)/288.15)
 const wind=a.wind??0,angle=((a.from??0)-dir)*r
 const cross=wind*Math.sin(angle)
 const error=nm<.00001?'Same fix':cas<=0||mach>=1?'Check CAS':wind&&!Number.isFinite(a.from)?'Wind direction needed':Math.abs(cross)>tas?'Crosswind exceeds TAS':''
 const wca=Math.asin(cross/tas)/r,gs=tas*Math.cos(wca*r)-wind*Math.cos(angle)
 const th=wrap(dir+wca),mh=a.variation==null?null:wrap(th-a.variation)
 const ch=mh==null||a.deviation==null?null:wrap(mh-a.deviation)
 const hours=nm/gs,burn=hours*(a.flow??p.flow)
 return {nm,dir,ias,cas,tas,gs,wca,th,mh,ch,hours,burn,error:error||(gs>.001?'':'No forward progress')}
}
const aircraft={name:'Example piston',ias:120,correction:0,alt:3500,flow:9,usable:40,taxi:1,reserve:45,off:''}
const limits={ias:[1,400],correction:[-50,50],alt:[-1500,35000],pa:[-2000,36000],flow:[.1,999],usable:[0,9999],taxi:[0,999],reserve:[0,600],from:[0,360],wind:[0,300],temp:[-90,65],variation:[-180,180],deviation:[-90,90]}
const clean=(data,base={})=>{
 const out={...base}
 for(const [k,[lo,hi]] of Object.entries(limits)){
  let v=data?.[k]
  if(Number.isFinite(v)&&v>=lo&&v<=hi)out[k]=v
 }
  if('name' in base){
  if(typeof data?.name==='string')out.name=data.name.slice(0,35)
  if(typeof data?.off==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(data.off))out.off=data.off
 }
 return out
}
const num=(v,n=1)=>Number.isFinite(v)?v.toFixed(n):'—'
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
export function planner(getRoute,legs,render,esc,append){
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
 function result(){
  const route=getRoute(),data=rows()
  const list=legs(route).map((l,i)=>calculatePath(l,data[i],p))
  const valid=list.every(l=>!l.error)
  const hours=valid?list.reduce((t,l)=>t+l.hours,0):null
  const trip=valid?list.reduce((t,l)=>t+l.burn,0):null
  return {list,hours,trip}
 }
 const d=document.createElement('dialog')
 d.id='logbook'
 document.body.appendChild(d)
 const input=(k,obj,i=-1,ph='')=>{
  const type=k==='name'?'text':k==='off'?'time':'number'
  const attrs=type==='number'?'step="any" min="'+limits[k][0]+'" max="'+limits[k][1]+'"':'maxlength="35"'
  return '<input type="'+type+'" '+attrs+' data-key="'+k+'" data-row="'+i+'" aria-label="'+(i<0?'Aircraft':'Leg '+(i+1))+' '+k+'" placeholder="'+ph+'" value="'+esc(String(obj[k]??''))+'" '+(i<0&&k!=='off'?'required':'')+'>'
 }
 const fields={name:'Aircraft',ias:'IAS · kt',correction:'CAS − IAS · kt',alt:'Cruise · ft MSL',flow:'Burn · GPH',usable:'Usable on board · gal',taxi:'Taxi · gal',reserve:'Reserve · min',off:'Takeoff · UTC'}
 const cols=['Fixes','TC','Alt ft','PA ft','From °T','Wind kt','OAT °C','IAS','Δ CAS','CAS','TAS','WCA','TH','Var','MH','Dev','CH','NM','Left','GS','ETE','ETA Z','GPH','Gal','Left gal']
 function open(){
  const route=getRoute(),data=rows()
  d.innerHTML='<div class="lognav"><div><small>AEROATLAS &nbsp; / &nbsp; FLIGHT PLAN</small><h2>VFR navigation log</h2></div>'+(route.length>1&&route.length<50&&(route[0].lat!==route.at(-1).lat||route[0].lon!==route.at(-1).lon)?'<button id="returnStart">Return to '+esc(route[0].code)+'</button>':'')+'<button id="wmm">Fill variation</button><button id="printLog">Print</button><button id="doneLog">Done</button></div>'+
   '<div class="ac">'+Object.entries(fields).map(([k,label])=>'<label>'+label+input(k,p)+'</label>').join('')+'</div>'+
   '<div class="summary"></div><div class="scroll"><table><thead><tr>'+['Route|4','Wind & air|3','Airspeed · kt|4','Heading · degrees|6','Distance · NM|2','Speed & time|3','Fuel · US gal|3'].map(v=>{const [n,c]=v.split('|');return '<th colspan="'+c+'">'+n+'</th>'}).join('')+'</tr><tr>'+cols.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+
   data.map((a,i)=>{
    const cells=['fix','dir','alt','pa','from','wind','temp','ias','correction','cas','tas','wca','th','variation','mh','deviation','ch','nm','left','gs','ete','eta','flow','burn','remaining']
    return '<tr>'+cells.map(k=>k==='fix'?'<th>'+esc(route[i].code)+' → '+esc(route[i+1].code)+'</th>':limits[k]?'<td>'+input(k,a,i)+'</td>':'<td data-out="'+k+'"></td>').join('')+'</tr>'
   }).join('')+'</tbody></table></div><p id="logIssues"></p>'+
   '<p>With traffic patterns, course and headings describe the connecting segment. Distance, average GS, time and fuel include each turn segment using the same leg airspeed, altitude, wind and flow. Blue fields are editable. Blank IAS, CAS correction, altitude and flow inherit the aircraft values. Enter the POH correction for each IAS and configuration. Pressure altitude defaults to the entered altitude and temperature defaults to ISA. Wind is from true north in knots and defaults to calm.</p>'+
   '<p>WCA is positive right. Variation and compass deviation are positive east and negative west. Fill variation estimates blank values offline with WMM2025 at each starting fix using today’s date and planned altitude. Enter deviation from the aircraft compass card. Times are h:mm. Fuel assumes steady flight per leg plus taxi and a reserve at aircraft flow. Map climbs and descents are illustrative. No performance, weather or clearance checks.</p><p>Experimental estimates only · Verify aircraft data and all inputs before use. Save route to retain leg settings.</p>'
  d.querySelector('#returnStart')?.addEventListener('click',()=>{
   append(route[0])
   open()
   d.querySelector('tbody tr:last-child')?.scrollIntoView({block:'nearest'})
  })
  d.querySelector('#wmm').onclick=()=>{
   try{
    const now=new Date()
    if(now.getUTCFullYear()<2025||now.getUTCFullYear()>2029)throw Error()
    const field=model(now)
    const values=rows(),ids=keys()
    d.querySelectorAll('input[data-key="variation"]').forEach((el,i)=>{
     if(el.value)return
     const {lat,lon}=route[i],a=values[i]
     const v=field.point([lat,lon,(a.alt??p.alt)*.0003048]).decl
     if(Number.isFinite(v)){
      a.variation=+v.toFixed(1)
      inputs.set(ids[i],a)
      el.value=a.variation
     }
    })
    update()
   }catch{d.querySelector('#logIssues').textContent='Model unavailable for this date. Enter variation manually.'}
  }
  d.querySelector('#doneLog').onclick=()=>d.close()
  d.querySelector('#printLog').onclick=()=>window.print()
  update()
  if(!d.open)d.showModal()
 }
 function update(){
  const {list,hours,trip}=result(),data=rows()
  let left=list.reduce((n,l)=>n+l.nm,0),elapsed=0,fuel=p.usable-p.taxi,valid=true
  const total=left,issues=[]
  const off=p.off?p.off.split(':').reduce((a,b)=>+a*60+ +b,0):null
  d.querySelectorAll('tbody tr').forEach((tr,i)=>{
   const l=list[i],a=data[i]
   const hints={alt:p.alt,pa:a.alt??p.alt,ias:p.ias,correction:p.correction,wind:0,temp:num(15-.0019812*(a.pa??a.alt??p.alt)),flow:p.flow}
   tr.querySelectorAll('input').forEach(el=>el.placeholder=hints[el.dataset.key]??'—')
   left-=l.nm
   if(l.nm<.00001)issues.push('Leg '+(i+1)+' · Same location, zero distance. Add a fix or enable traffic patterns to model a flight.')
   if(l.error){valid=false;issues.push('Leg '+(i+1)+' · '+l.error)}
   elapsed+=l.hours*60;fuel-=l.burn
   const eta=off==null||!valid?'—':time((Math.round(off+elapsed))%1440)+(Math.round(off+elapsed)>=1440?' +'+Math.floor(Math.round(off+elapsed)/1440):'')
   const out={dir:deg(l.dir),nm:num(l.nm),left:num(Math.max(0,left)),cas:num(l.cas),tas:l.cas>0?num(l.tas):'—',eta,remaining:valid?num(fuel,2):'—'}
   if(!l.error)Object.assign(out,{wca:num(l.wca),th:deg(l.th),mh:deg(l.mh),ch:deg(l.ch),gs:num(l.gs),ete:time(l.hours*60),burn:num(l.burn,2)})
   tr.querySelectorAll('[data-out]').forEach(td=>td.textContent=out[td.dataset.out]??'—')
  })
  const reserve=p.flow*p.reserve/60,required=trip+p.taxi+reserve
  if(!list.length)issues.push('Add two or more fixes to calculate a leg.')
  if(valid&&required>p.usable)issues.push('Fuel shortfall including reserve · '+num(required-p.usable,2)+' gal')
  const bad=d.querySelector('input:invalid')
  d.querySelector('#logIssues').textContent=bad?'Check the highlighted input. Estimates use the last valid values.':issues.join(' • ')
  d.querySelector('.summary').innerHTML=[['Distance',num(total)+' NM'],['En route',valid?time(hours*60):'—'],['Trip fuel',num(trip,2)+' gal'],['Reserve',num(reserve,2)+' gal'],['Total required',valid?num(required,2)+' gal':'—'],['Landing fuel',valid?num(fuel,2)+' gal':'—']].map(([t,v])=>'<div>'+t+'<strong>'+v+'</strong></div>').join('')
 }
 d.oninput=e=>{
  const el=e.target,k=el.dataset.key,i=+el.dataset.row
  if(el.validity.valid){
   const obj=i<0?p:rows()[i]
   if(el.type==='number'&&!el.value)delete obj[k]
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
 return {result,open,raise,export:()=>({aircraft:{...p},legs:rows().map(a=>({...a}))}),
 load(r){p=clean(r.aircraft,{...aircraft,ias:Number.isFinite(r.speedKnots)?Math.min(400,Math.max(1,r.speedKnots)):120});inputs=new Map(keys().map((k,i)=>[k,clean(r.legs?.[i])]))},
 reset(){inputs.clear()}}
}
