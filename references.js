import {runways,favored} from './runways.js?v=pairs'
let windTimer
function updateWind(code='',features=[]){
 clearTimeout(windTimer)
 document.dispatchEvent(new CustomEvent('runwaywind',{detail:{code,features}}))
}
import {base as dataBase} from './endpoints.js'
const pane=document.createElement('section')
pane.id='airportReader'
pane.hidden=true
pane.setAttribute('role','dialog')
pane.setAttribute('aria-labelledby','refTitle')
pane.innerHTML=`<header><strong id="refTitle"></strong><a target="_blank" rel="noopener">Open PDF ↗</a><button id="expandRef">Fullscreen</button><button id="closeRef" aria-label="Close airport window">×</button></header><div id="refStamp"></div><div id="refBody"></div>`
document.body.append(pane)
const $=q=>pane.querySelector(q),body=$('#refBody'),bar=$('header')
const titles={afd:'AF/D',diagram:'Taxi diagram',radio:'Frequencies',metar:'METAR'}
function size(){
 const full=document.fullscreenElement===pane||pane.classList.contains('max')
 $('#expandRef').textContent=full?'Restore':'Fullscreen'
}
document.addEventListener('fullscreenchange',size)
$('#expandRef').onclick=async()=>{
 if(document.fullscreenElement===pane)await document.exitFullscreen()
 else if(pane.classList.contains('max'))pane.classList.remove('max')
 else try{await pane.requestFullscreen()}catch{pane.classList.add('max')}
 size()
}
function close(){
 if(document.fullscreenElement===pane)document.exitFullscreen()
 pane.classList.remove('max')
 pane.hidden=true;body.replaceChildren();pane.removeAttribute('style');size()
}
$('#closeRef').onclick=close
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!pane.hidden){
  e.stopImmediatePropagation()
  if(!document.fullscreenElement)close()
 }
},true)
bar.onpointerdown=e=>{
 if(e.target.closest('a,button')||document.fullscreenElement||pane.classList.contains('max'))return
 const box=pane.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top
 bar.setPointerCapture(e.pointerId)
 bar.onpointermove=m=>{
  pane.style.left=Math.max(0,Math.min(innerWidth-box.width,m.clientX-x))+'px'
  pane.style.top=Math.max(0,Math.min(innerHeight-46,m.clientY-y))+'px'
 }
 bar.onlostpointercapture=()=>bar.onpointermove=null
}
function read(code,kind,url,info,plate){
 const pdf=kind==='afd'||kind==='diagram'||!!plate
 pane.hidden=false
 pane.classList.toggle('brief',!pdf)
 $('#refTitle').textContent=code+' · '+(plate||titles[kind])
 $('a').hidden=!pdf;$('a').href=url
 const stamp=$('#refStamp')
 const expired=plate?Date.now()<Date.parse('2026-12-24T09:01Z')||Date.now()>=Date.parse('2027-01-21T09:01Z'):Date.now()>=Date.parse(info.end)
 stamp.classList.toggle('expired',expired&&kind!=='metar')
 stamp.textContent=kind==='metar'?'NOAA · Aviation Weather Center':(expired?'EXPIRED · ':'')+'FAA · '+(kind==='diagram'?'26 Nov':'29 Oct')+' – 24 Dec 2026, 09:01 UTC · Verify before use'
 body.replaceChildren()
 if(plate)stamp.textContent=(expired?'OUTSIDE EFFECTIVE DATES · ':'')+'FAA d-TPP 2613 · 24 Dec 2026 – 21 Jan 2027, 09:01 UTC · Check NOTAMs'
 if(pdf){
  const frame=document.createElement('iframe')
  frame.title=$('#refTitle').textContent;frame.src=url+'#view=FitH'
  body.append(frame);return
 }
 const pre=document.createElement('pre')
 body.append(pre)
 if(kind==='radio'){
  pre.textContent=info.radio||'No communications block could be verified. Check the AF/D directly.'
  const note=document.createElement('small')
  note.textContent='Extracted from the FAA Chart Supplement. Check the original for limits, hours and footnotes.'
  body.append(note);return
 }
 updateWind()
 pre.textContent='Requesting the latest observation…'
 fetch(url,{method:'POST',cache:'no-store'}).then(r=>r.json()).then(async data=>{
  if(!pre.isConnected)return
  if(!data.raw){pre.textContent=data.message;return}
  const date=new Date(data.time*1000),age=(Date.now()-date)/60000
  stamp.classList.toggle('expired',age>90||age< -5)
  stamp.textContent='AWC · '+date.toISOString().slice(0,16).replace('T',' ')+' UTC · '+(age>90?'STALE · ':'')+(age< -5?'Check clock':Math.max(0,Math.floor(age))+' min ago')
  pre.textContent=data.raw
  if(data.fresh!==true)return
  const rows=(await runways())[code]||[]
  if(!pre.isConnected)return
  const ids=favored(rows,data.raw,age)
  const message=document.createElement('p')
  message.style.cssText='margin:12px 16px;font-weight:600;color:#17614a'
  body.append(message)
  if(!ids.length){
   message.textContent='No indication · Check observation age, wind variability, wind speed and runway data.'
   return
  }
  message.textContent='Wind favors '+ids.join(', ')+' · Estimate only. Confirm runway use with ATIS or ATC.'
  const focus=document.createElement('button')
  focus.className='outlined'
  focus.textContent='Show wind-favored runways'
  focus.style.margin='0 16px'
  focus.onclick=()=>{close();document.dispatchEvent(new CustomEvent('framewind',{detail:rows.filter(([name])=>name.split('/').some(id=>ids.includes(id)))}))}
  body.append(focus)
  updateWind(code,ids)
  windTimer=setTimeout(()=>{
   updateWind()
   focus.remove()
   message.textContent='Wind indication expired. Request a new METAR.'
  },Math.min(600000,Math.max(0,date.getTime()+90*60000-Date.now())))
 }).catch(()=>{pre.textContent='Weather unavailable. Check your connection.'})
}
let plateIndex
async function publication(code){
 plateIndex??=fetch(dataBase+'data/charts/2613/index.json').then(r=>r.ok?r.json():{}).catch(()=>({}))
 const rows=(await plateIndex)[code]
 return Array.isArray(rows)?rows.filter(r=>Array.isArray(r)&&['APD','IAP'].includes(r[0])&&typeof r[1]==='string'&&/^[A-Z0-9_-]+\.PDF$/.test(r[2])):[]
}
export async function references(el,code,plates=false){
 const base=dataBase+'airport/'+encodeURIComponent(code)+'/'
 const pending=plates?publication(code):[]
 let info={}
 try{
  const response=await fetch(base+'info')
  if(!response.ok)throw Error()
  info=await response.json()
 }catch{info={}}
 const rows=await pending,diagram=rows.find(r=>r[0]==='APD')
 const plateURL=row=>dataBase+'data/charts/2613/'+row[2]
 if(diagram)info.diagram=true
 el.replaceChildren()
 for(const [kind,title] of Object.entries(titles)){
  const available=kind==='metar'||(kind==='radio'?info.afd:info[kind])
  const a=document.createElement(available?'a':'span')
  a.textContent=title
  if(available){
   const current=kind==='diagram'&&diagram
   const url=current?plateURL(current):base+({afd:'afd.pdf',diagram:'diagram.pdf',radio:'info',metar:'metar'})[kind]
   // Keep network-triggering actions out of browser link prefetch.
   a.href=kind==='metar'?'#metar':url
   a.onclick=e=>{e.preventDefault();read(code,kind,url,info,current?.[1])}
  }else{a.title=info.installed?'No indexed publication':'Reference library unavailable';a.setAttribute('aria-disabled','true')}
  el.append(a)
 }
 const approaches=rows.filter(r=>r[0]==='IAP')
 if(!approaches.length)return
 const select=document.createElement('select')
 select.setAttribute('aria-label','Approach plates')
 select.style.cssText='grid-column:1/-1;width:100%;min-width:0;max-width:245px'
 select.add(new Option('Approach plates ('+approaches.length+')',''))
 for(const [i,row] of approaches.entries())select.add(new Option(row[1],String(i)))
 select.onchange=()=>{
  if(!select.value)return
  const row=approaches[Number(select.value)]
  select.value=''
  read(code,'approach',plateURL(row),info,row[1])
 }
 el.append(select)
}
