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
function read(code,kind,url,info){
 const pdf=kind==='afd'||kind==='diagram'
 pane.hidden=false
 pane.classList.toggle('brief',!pdf)
 $('#refTitle').textContent=code+' · '+titles[kind]
 $('a').hidden=!pdf;$('a').href=url
 const stamp=$('#refStamp')
 const expired=Date.now()>=Date.parse(info.end)
 stamp.classList.toggle('expired',expired&&kind!=='metar')
 stamp.textContent=kind==='metar'?'NOAA · Aviation Weather Center':(expired?'EXPIRED · ':'')+'FAA · '+(kind==='diagram'?'26 Nov':'29 Oct')+' – 24 Dec 2026, 09:01 UTC · Verify before use'
 body.replaceChildren()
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
 pre.textContent='Requesting the latest observation…'
 fetch(url,{method:'POST',cache:'no-store'}).then(r=>r.json()).then(data=>{
  if(!pre.isConnected)return
  if(!data.raw){pre.textContent=data.message;return}
  const date=new Date(data.time*1000),age=Math.floor((Date.now()-date)/60000)
  stamp.classList.toggle('expired',age>90||age< -5)
  stamp.textContent='AWC · '+date.toISOString().slice(0,16).replace('T',' ')+' UTC · '+(age>90?'STALE · ':'')+(age< -5?'Check clock':Math.max(0,age)+' min ago')
  pre.textContent=data.raw
 }).catch(()=>{pre.textContent='Weather unavailable. Check your connection.'})
}
export async function references(el,code){
 const base=dataBase+'airport/'+encodeURIComponent(code)+'/'
 let info={}
 try{
  const response=await fetch(base+'info')
  if(!response.ok)throw Error()
  info=await response.json()
 }catch{el.textContent='Airport references unavailable on this server.';return}
 el.replaceChildren()
 for(const [kind,title] of Object.entries(titles)){
  const available=kind==='metar'||(kind==='radio'?info.afd:info[kind])
  const a=document.createElement(available?'a':'span')
  a.textContent=title
  if(available){
   const url=base+({afd:'afd.pdf',diagram:'diagram.pdf',radio:'info',metar:'metar'})[kind]
   // Keep network-triggering actions out of browser link prefetch.
   a.href=kind==='metar'?'#metar':url
   a.onclick=e=>{e.preventDefault();read(code,kind,url,info)}
  }else{a.title=info.installed?'No indexed publication':'Reference library unavailable';a.setAttribute('aria-disabled','true')}
  el.append(a)
 }
}
