import * as deployment from './config.js'
import {sharing,nearby} from './sharing.js?v=live1'
import {listen,receiverURL} from './stratux.js?v=live1'
import {inspector,loadRegister,aircraftLabel} from './tracking.js?v=trail3'
import {camera,trafficPoint} from './projection.js'
import {paint} from './airmodels.js'
import {displayed,updateMotion} from './motion.js'
import {aircraftType,silhouette,typeName} from './aircraft.js'
// Only receiver callbacks may publish. Shared contacts are display-only.
export function localTraffic(map,button,open,settings){
 const box=document.createElement('div')
 box.className='receiver'
 box.innerHTML=`<strong>ADS-B traffic</strong>
 <p class="rxLocal">Local reception only</p>
 <label>Receiver<select class="rxMode"><option value="usb">RTL-SDR · WebUSB</option><option value="wifi">Stratux · Wi-Fi</option></select></label>
 <label class="rxHost" hidden>Receiver IP address<input autocomplete="off" spellcheck="false" maxlength="21" value="192.168.10.1"></label>
 <button class="usb">Connect RTL-SDR</button>
 <p class="rxStatus" role="status"></p>
 <div class="rxCount"></div><div class="rxList"></div>
 <p>Icons estimate motion for up to 5 seconds beyond a fix. Trails show reported positions. Experimental. Do not use for navigation or collision avoidance.</p>`
 const connect=box.querySelector('.usb'),status=box.querySelector('.rxStatus')
 const count=box.querySelector('.rxCount'),list=box.querySelector('.rxList')
 const markers=new Map(),rows=new Map()
 const details=inspector(map,box,open)
 box.dismiss=details.dismiss
 const available=isSecureContext&&navigator.usb&&window.Worker
 const mode=box.querySelector('.rxMode'),host=box.querySelector('.rxHost')
 if(!available)mode.value='wifi'
 function reset(){
  const wifi=mode.value==='wifi'
  mode.disabled=host.firstElementChild.disabled=false
  host.hidden=!wifi
  connect.disabled=!wifi&&!available
  connect.textContent=wifi?'Connect Stratux':'Connect RTL-SDR'
  status.textContent=wifi?'Join the Stratux Wi-Fi network, then connect.':
   available?'Disconnected. Choose one USB receiver to begin.':'WebUSB requires a supported browser on HTTPS or localhost.'
 }
 mode.onchange=reset
 reset()
 let session,registry,local=[],frameCount,remote=[],feed
 if(deployment.shareTraffic===true&&location.protocol==='https:'){
  box.querySelector('.rxLocal').outerHTML='<label class="rxChoice"><input type="checkbox" class="rxWatch" checked> Show shared traffic</label><p class="rxFeed"></p>'
  connect.insertAdjacentHTML('beforebegin','<label class="rxChoice"><input type="checkbox" class="rxShare" checked> Share aircraft when connected</label><small>Public for 20 seconds after last report. Aircraft IDs, positions and flight data may reveal your general area. Uncheck for local only.</small><p class="rxSend" role="status"></p>')
  feed=sharing(box,targets=>{
   remote=targets
   if(targets.length&&!registry)import('./vendor/aircraft-types.js').then(m=>{registry=m.default}).catch(()=>{})
   redraw()
  })
 }
 // DOM buttons retain keyboard access and stay aligned with the trail even
 // when the ground at the same coordinates is outside the viewport.
 let animation,lastFrame=0,screen
 function animate(){
  animation=null
  const now=performance.now()
  if(now-lastFrame<30){animation=requestAnimationFrame(animate);return}
  positionIcons(now,true)
 }
 function draw(data){
  const {three,scale}=settings()
  screen=three?camera(map,data,scale):null
  details.project(screen)
  positionIcons(performance.now(),false)
 }
 // Move DOM icons using the last camera without redrawing the terrain.
 function positionIcons(now,tick){
  lastFrame=now
  let moving=false
  for(const m of markers.values()){
   if(tick&&m.finished)continue
   const {el,target:t,key}=m
   m.finished=now>=m.end
   if(!m.finished)moving=true
   const icon=el.firstChild
   const pos=displayed(m,now)
   if(!nearby({pos},map.getCenter().toArray())){el.hidden=true;continue}
   const point=screen?trafficPoint(screen,{pos,ft:t.ft}):map.project(pos)
   el.hidden=!point
   if(!point)continue
   const [x,y]=screen?point:[point.x,point.y]
   el.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)'
   if(tick)continue
   const heading=t.track==null?0:t.track-map.getBearing()
   if(screen){
    icon.style.transform=''
    paint(icon,key,heading,map.getPitch())
   }else{
    if(el.dataset.type!==key||icon.dataset.mesh){
     delete icon.dataset.mesh
     icon.innerHTML=silhouette(key)
    }
    icon.style.transform='rotate('+heading+'deg)'
   }
   el.dataset.type=key
  }
  if(moving&&animation==null)animation=requestAnimationFrame(animate)
 }
 box.install=()=>map.addLayer({id:'receiver-traffic',type:'custom',renderingMode:'3d',
  render(gl,args){draw(args.defaultProjectionData)}})
 function render(targets,frames){
  local=targets;frameCount=frames
  if(session)feed?.observe(targets)
  redraw()
 }
 let registerRequested=false
 function redraw(){
  const now=performance.now(),visible=new Set()
  const ids=new Set(local.map(t=>t.id))
  const center=map.getCenter().toArray()
  const other=remote.filter(t=>!ids.has(t.id)&&now-t.fix<20000&&nearby(t,center))
  const label=box.querySelector('.rxFeed')
  if(label&&(remote.length||label.textContent.includes('within')))label.textContent=other.length+' shared within 37.5 NM · unverified'
  const targets=local.concat(other).filter(t=>!t.pos||nearby(t,center))
  if(targets.length&&!registerRequested){
   registerRequested=true
   loadRegister().then(redraw,()=>{})
  }
  const frames=frameCount
  details.pruneShared(new Set(targets.filter(t=>t.shared).map(t=>t.id)))
  const heard=new Set()
  for(const t of targets){
   if(now-t.seen>=60000)continue
   const key=aircraftType(t,registry)
   const label=aircraftLabel(t)
   const info=[t.ft!=null?t.ft.toLocaleString('en-US')+' ft':'',t.kt!=null?t.kt+' kt':''].filter(Boolean).join(' · ')
   const placed=t.pos&&now-t.fix<(t.shared?20000:15000)
   details.add(t,typeName(key))
   heard.add(t.id)
   let row=rows.get(t.id)
   if(!row){
    row=document.createElement('button')
    const id=t.id
    row.onclick=()=>details.select(id)
    list.append(row)
    rows.set(id,row)
   }
   row.classList.toggle('shared',!!t.shared)
   const text=[label,t.name!==label?t.name:'',label!==t.id?t.id:'',typeName(key),info,!placed?'No fix':!Number.isFinite(t.ft)?'Altitude unknown · 2D only':''].filter(Boolean).join(' · ')
   if(row.dataset.type!==key||row.lastChild?.textContent!==text){
    row.dataset.type=key
    row.innerHTML=silhouette(key)
    row.append(text)
   }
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
    el.style.cssText='position:absolute;left:0;top:0'
    el.hidden=true
    map.getCanvasContainer().append(el)
    marker={el}
    markers.set(t.id,marker)
   }
   updateMotion(marker,t,now)
   marker.target=t
   marker.key=key
   const {el}=marker
   el.classList.toggle('shared',!!t.shared)
   el.setAttribute('aria-label','Show aircraft '+label)
   el.lastChild.textContent=label+(t.track==null?' · TRK ?':'')+(info?'\n'+info:'')
  }
  for(const [id,row] of rows)if(!heard.has(id)){row.remove();rows.delete(id)}
  for(const [id,m] of markers)if(!visible.has(id)){m.el.remove();markers.delete(id)}
  details.refresh()
  map.triggerRepaint()
  count.textContent=frames==null?'':frames+(session?.socket?' reports · ':' frames · ')+list.childElementCount+' aircraft · '+visible.size+' fixes'
 }
 async function stop(s,message){
  if(!s||session!==s)return
  feed?.reset()
  session=null
  clearInterval(s.timer)
  clearTimeout(s.deadline)
  if(s.socket){
   s.socket.onopen=s.socket.onclose=s.socket.onerror=s.socket.onmessage=null
   s.socket.close()
  }
  s.worker?.terminate()
  s.resume?.()
  button.classList.remove('receiving')
  connect.disabled=true
  details.clear()
  render([])
  status.textContent=message
  try{await s.device?.close()}catch{}
  reset()
  status.textContent=message
 }
 navigator.usb?.addEventListener('disconnect',e=>{
  if(session?.device===e.device)stop(session,'Receiver unplugged.')
 })
 addEventListener('pagehide',()=>stop(session,'Disconnected.'))
 connect.onclick=async()=>{
  if(session)return stop(session,'Disconnected.')
  feed?.reset()
  const s=session={pending:0}
  mode.disabled=host.firstElementChild.disabled=true
  if(mode.value==='wifi'){
   let url
   try{url=receiverURL(host.firstElementChild.value)}catch(e){return stop(s,e.message)}
   const failed=()=>stop(s,'Stratux unavailable. Check Wi-Fi and the IP address. If blocked by HTTPS, open the local viewer at http://127.0.0.1/ and allow local network access.')
   try{
    const socket=s.socket=new WebSocket(url)
    connect.textContent='Disconnect'
    status.textContent='Connecting directly to Stratux…'
    s.deadline=setTimeout(failed,10000)
    socket.onerror=socket.onclose=failed
    socket.onopen=()=>{
     clearTimeout(s.deadline)
     status.textContent='Stratux connected · Waiting for traffic'
     button.classList.add('receiving')
     if(!registry)import('./vendor/aircraft-types.js').then(m=>{registry=m.default}).catch(()=>{})
    }
    s.timer=listen(socket,(targets,count)=>{
     if(session!==s)return
     if(count)status.textContent=targets.length?'Receiving · Stratux':'Connected · No recent traffic'
     render(targets,count)
    })
   }catch{failed()}
   return
  }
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
   const worker=s.worker=new Worker(new URL('./adsb-worker.js?v=live1',import.meta.url),{type:'module'})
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
 map.on('moveend',()=>{if(local.length||remote.length)redraw()})
 const expiry=setInterval(()=>{
  if(remote.some(t=>performance.now()-t.fix>=20000)){
   remote=remote.filter(t=>performance.now()-t.fix<20000)
   redraw()
  }
 },1000)
 map.once('remove',()=>clearInterval(expiry))
 return box
}
