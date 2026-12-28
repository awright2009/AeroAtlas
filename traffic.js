import {inspector} from './tracking.js'
import {aircraftType,silhouette,typeName} from './aircraft.js'
// Explicit, tab-local reception. No location permission, persistence or traffic service.
export function localTraffic(map,button,open){
 const box=document.createElement('div')
 box.className='receiver'
 box.innerHTML=`<strong>RTL-SDR · 1090 MHz</strong>
 <p>Receive only · This tab only</p>
 <button class="usb">Connect RTL-SDR</button>
 <p class="rxStatus" role="status"></p>
 <div class="rxCount"></div><div class="rxList"></div>
 <p>Experimental. Coverage can be incomplete. Do not use for navigation or collision avoidance.</p>`
 const connect=box.querySelector('.usb'),status=box.querySelector('.rxStatus')
 const count=box.querySelector('.rxCount'),list=box.querySelector('.rxList')
 const markers=new Map()
 const details=inspector(map,box,open)
 box.dismiss=details.dismiss
 const available=isSecureContext&&navigator.usb&&window.Worker
 connect.disabled=!available
 status.textContent=available?'Disconnected. Choose one USB receiver to begin.':
  isSecureContext?'WebUSB unavailable. Try desktop Chrome or Edge.':'WebUSB requires HTTPS or http://127.0.0.1/ on the receiver computer.'
 let session,registry
 function orient(el){
  const track=el.dataset.track
  el.firstChild.style.transform='rotate('+(track===''?0:Number(track)-map.getBearing())+'deg)'
 }
 map.on('rotate',()=>{for(const m of markers.values())orient(m.getElement())})
 function render(targets,frames){
  const now=performance.now(),visible=new Set()
  list.replaceChildren()
  for(const t of targets){
   if(now-t.seen>=60000)continue
   const key=aircraftType(t,registry)
   const label=t.name||t.id
   const info=[t.ft!=null?t.ft.toLocaleString('en-US')+' ft':'',t.kt!=null?t.kt+' kt':''].filter(Boolean).join(' · ')
   const placed=t.pos&&now-t.fix<15000
   details.add(t,typeName(key))
   const row=document.createElement('button')
   row.onclick=()=>details.select(t.id)
   row.innerHTML=silhouette(key)
   row.append([label,t.name?t.id:'',typeName(key),info,placed?'':'No fix'].filter(Boolean).join(' · '))
   list.append(row)
   if(!placed)continue
   visible.add(t.id)
   let marker=markers.get(t.id)
   if(!marker){
    const el=document.createElement('div')
    el.className='rxTarget'
    el.setAttribute('role','button')
    el.tabIndex=0
    el.onclick=e=>{e.stopPropagation();details.select(t.id)}
    el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click()}}
    el.innerHTML='<b></b><span></span>'
    marker=new maplibregl.Marker({element:el}).setLngLat(t.pos).addTo(map)
    markers.set(t.id,marker)
   }
   marker.setLngLat(t.pos)
   const el=marker.getElement()
   if(el.dataset.type!==key){
    el.dataset.type=key
    el.firstChild.innerHTML=silhouette(key)
   }
   el.setAttribute('aria-label','Show aircraft '+label)
   el.dataset.track=t.track??''
   orient(el)
   el.lastChild.textContent=label+(t.track==null?' · TRK ?':'')+(info?'\n'+info:'')
  }
  for(const [id,m] of markers)if(!visible.has(id)){m.remove();markers.delete(id)}
  details.refresh()
  count.textContent=frames==null?'':frames+' frames · '+list.childElementCount+' aircraft · '+visible.size+' plotted'
 }
 async function stop(s,message){
  if(!s||session!==s)return
  session=null
  clearInterval(s.timer)
  s.worker?.terminate()
  s.resume?.()
  button.classList.remove('receiving')
  connect.disabled=true
  details.clear()
  render([])
  status.textContent=message
  try{await s.device?.close()}catch{}
  connect.textContent='Connect RTL-SDR'
  connect.disabled=false
 }
 navigator.usb?.addEventListener('disconnect',e=>{
  if(session?.device===e.device)stop(session,'Receiver unplugged.')
 })
 addEventListener('pagehide',()=>stop(session,'Disconnected.'))
 connect.onclick=async()=>{
  if(session)return stop(session,'Disconnected.')
  const s=session={pending:0}
  connect.disabled=true
  status.textContent='Choose an RTL-SDR in the browser.'
  try{
   const device=await navigator.usb.requestDevice({filters:[0x2832,0x2838].map(productId=>({vendorId:0x0bda,productId}))})
   if(session!==s)return
   s.device=device
   connect.disabled=false
   connect.textContent='Disconnect'
   status.textContent='Opening receiver…'
   if(!registry)import('./vendor/aircraft-types.js').then(m=>{registry=m.default}).catch(()=>{})
   const {RTL2832U}=await import('./vendor/rtl-rtl2832u.js')
   if(session!==s)return
   await device.open()
   if(session!==s)return device.close()
   if(!device.configuration)await device.selectConfiguration(1)
   const radio=await RTL2832U.open(device)
   await radio.setSampleRate(2000000)
   await radio.setCenterFrequency(1090000000)
   await radio.setGain(40)
   await radio.resetBuffer()
   if(session!==s)return
   const worker=s.worker=new Worker(new URL('./adsb-worker.js?v=3',import.meta.url),{type:'module'})
   worker.onerror=()=>stop(s,'Decoder stopped. Reload and try again.')
   worker.onmessage=({data})=>{
    if(session!==s)return
    s.pending--
    s.resume?.()
    s.resume=null
    if(data)render(data.targets,data.frames)
   }
   status.textContent='Receiving · 2 MS/s · 40 dB'
   button.classList.add('receiving')
   s.last=performance.now()
   s.timer=setInterval(()=>{
    if(performance.now()-s.last>5000)stop(s,'Sample stream stalled. Reconnect the receiver.')
   },1000)
   // Queue two reads in USB order. Bound the worker backlog on slow computers.
   const read=()=>radio.readSamples(65536).catch(()=>null)
   const queue=[read(),read()]
   while(session===s){
    const result=await queue.shift()
    if(session!==s)return
    if(!result?.data?.byteLength)throw new Error('USB read failed')
    queue.push(read())
    const time=performance.now()
    if(time-s.last>5000)return stop(s,'Sample stream interrupted. Reconnect the receiver.')
    s.last=time
    s.pending++
    worker.postMessage({buffer:result.data,time},[result.data])
    if(s.pending>=4)await new Promise(resolve=>{s.resume=resolve})
   }
  }catch(error){
   stop(s,!s.device&&error.name==='NotFoundError'?'No receiver selected.':
    'Could not read the RTL-SDR. Check browser permissions, USB driver and tuner. Close other SDR apps and reconnect.')
  }
 }
 return box
}
