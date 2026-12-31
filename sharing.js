// One aircraft update per NDJSON line. Never serialize a receiver object.
const endpoint='/api/adsb', maxTracks=64, maxBytes=512*1024
const within=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b
const position=p=>Array.isArray(p)&&p.length===2&&within(p[0],-180,180)&&within(p[1],-90,90)
const rad=Math.PI/180
export function distance([x,y],[u,v]){
 const h=Math.sin((y-v)*rad/2)**2+Math.cos(y*rad)*Math.cos(v*rad)*Math.sin((x-u)*rad/2)**2
 return 6880.13*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))))
}
function valid(r,maxAge){
 return Array.isArray(r)&&(r.length===9||r.length===10&&(r[9]===null||typeof r[9]==='string'&&/^[0-7]{4}$/.test(r[9])))&&typeof r[0]==='string'&&/^[0-9A-F]{6}$/.test(r[0])
  &&!['000000','FFFFFF'].includes(r[0])&&position(r.slice(1,3))&&!!(r[1]||r[2])
  &&(r[3]===null||within(r[3],-2000,100000))&&(r[4]===null||within(r[4],0,1250))
  &&(r[5]===null||within(r[5],0,360))&&Number.isInteger(r[6])&&within(r[6],0,maxAge)
  &&typeof r[7]==='boolean'&&Number.isInteger(r[8])&&within(r[8],0,255)
}
export function batch(targets,now,anchor){
 const rows=[]
 for(const t of targets){
  if(!t.pos||!within(now-t.fix,0,10000))continue
  if(rows.length>=maxTracks||!position(t.pos))throw Error('Receiver limits exceeded')
  const r=[t.id,...t.pos,t.ft??null,t.kt??null,t.track??null,Math.round(now-t.fix),!!t.gnss,t.emitter??0,t.squawk??null]
  if(!valid(r,10000))throw Error('Invalid receiver fix')
  rows.push(r)
 }
 if(!rows.length)return {rows}
 const sum=f=>rows.reduce((n,r)=>n+f(r),0)
 anchor??=[Math.atan2(sum(r=>Math.sin(r[1]*rad)),sum(r=>Math.cos(r[1]*rad)))/rad,sum(r=>r[2])/rows.length]
 if(rows.some(r=>distance(anchor,r.slice(1,3))>75))throw Error('Outside 75 NM')
 return {rows,anchor}
}

// A corrupt group is rejected as a unit, before merging any of its ICAOs.
export function readFeed(groups,now){
 if(!Array.isArray(groups)||groups.length>64)return []
 const out=new Map()
 let total=0
 for(const g of groups){
  if(!Array.isArray(g)||g.length!==2||!position(g[0])||!Array.isArray(g[1])||g[1].length>maxTracks)continue
  const accepted=new Map()
  let ok=true
  for(const points of g[1]){
   if(!Array.isArray(points)||!points.length||points.length>8){ok=false;break}
   let prev
   const trail=[]
   for(const r of points){
    if(!valid(r,60000)||distance(g[0],r.slice(1,3))>75){ok=false;break}
    const [id,x,y,ft,kt,track,age,gnss,emitter,squawk]=r
    const t={id,pos:[x,y],ft,kt,track,gnss,emitter,squawk,fix:now-age,seen:now-age,shared:true}
    if(prev&&(id!==prev.id||t.fix<=prev.fix||distance(prev.pos,t.pos)>.081+(t.fix-prev.fix)*1250/3600000)){ok=false;break}
    trail.push({time:t.fix,pos:t.pos,ft})
    prev=t
   }
   if(!ok||accepted.has(prev.id)){ok=false;break}
   if(now-prev.fix<20000)accepted.set(prev.id,{...prev,trail})
  }
  if(!ok)continue
  total+=accepted.size
  if(total>384)return []
  for(const [id,t] of accepted)if(!out.has(id)||out.get(id).fix<t.fix)out.set(id,t)
 }
 return [...out.values()]
}
// Filter before either map projection, including the back of the globe.
export function nearby(t,center){
 return t.pos&&distance(t.pos,center)<=37.5
}
export function sharing(box,update){
 const upload=box.querySelector('.rxShare'),watch=box.querySelector('.rxWatch')
 const sendState=box.querySelector('.rxSend'),feedState=box.querySelector('.rxFeed')
 const token=crypto.randomUUID().replaceAll('-','')
 const socket=path=>new WebSocket('wss://'+location.host+endpoint+'/'+path)
 let tx,rx,probe,timer,next=0,ready=false,anchor,last=new Map(),retry=0
 function reset(){
  const old=tx
  tx=null;old?.close()
  anchor=null;ready=false;next=0;last.clear()
  sendState.textContent=upload.checked?'Sharing enabled · waiting for movement':'Sharing off'
 }
 function observe(targets){
  const now=performance.now()
  if(!upload.checked||now<next)return
  let data
  try{data=batch(targets,now,anchor)}catch(e){
   reset();next=now+60000
   sendState.textContent=e.message+' · entire batch dropped for 60 s'
   return
  }
  if(!data.rows.length){
   if(tx)reset()
   return
  }
  if(!ready){
   const current=new Map()
   for(const r of data.rows){
    const old=last.get(r[0]),time=now-r[6],dt=time-old?.time
    if(old&&dt>=1500&&dt<=12000){
     const nm=distance(old.pos,r.slice(1,3))
     if(nm>.005&&nm<=.08+dt*1250/3600000)ready=true
    }
    current.set(r[0],old&&dt<1500?old:{time,pos:r.slice(1,3)})
   }
   last=current
   if(!ready)return
  }
  if(!tx){
   const s=tx=socket('upload')
   s.onopen=()=>{if(tx===s)s.send(token)}
   s.onmessage=e=>{
    if(tx!==s)return
    if(!['202','204'].includes(e.data)){s.close();return}
    sendState.textContent=e.data==='202'?'Confirming movement…':'Sharing live · 75 NM limit'
   }
   s.onclose=()=>{
    if(tx!==s)return
    reset();next=performance.now()+60000
    sendState.textContent='Sharing paused · retrying in 60 s'
   }
  }
  if(tx.readyState!==1||tx.bufferedAmount)return
  anchor=data.anchor;next=now+1000
  tx.send(data.rows.map(r=>JSON.stringify(r)).join('\n')+'\n')
 }
 function schedule(ms){
  clearTimeout(timer)
  if(watch.checked&&!document.hidden)timer=setTimeout(check,ms)
 }
 async function check(){
  if(rx||probe||!watch.checked||document.hidden)return
  const ctl=probe=new AbortController(),timeout=setTimeout(()=>ctl.abort(),6000)
  try{
   const res=await fetch(endpoint,{headers:{'X-Atlas-Session':token},credentials:'omit',
     cache:'no-store',redirect:'error',signal:ctl.signal})
   if(!res.ok)throw Error()
   const available=await res.json()
   if(probe!==ctl)return
   if(available!==true){
    feedState.textContent='Waiting for other aircraft'
    retry=0;schedule(20000);return
   }
   const s=rx=socket('watch')
   s.onopen=()=>{if(rx===s)s.send(token)}
   s.onmessage=e=>{
    if(rx!==s)return
    try{
     if(typeof e.data!=='string'||e.data.length>maxBytes)throw Error()
     const targets=readFeed(JSON.parse(e.data),performance.now())
     retry=0;update(targets)
    }catch{s.close()}
   }
   s.onclose=()=>{
    if(rx!==s)return
    rx=null;update([])
    feedState.textContent='Waiting for shared traffic'
    schedule(Math.min(60000,3000*2**retry++))
   }
  }catch{
   if(probe===ctl){update([]);feedState.textContent='Feed unavailable · retry in 60 s';schedule(60000)}
  }finally{
   clearTimeout(timeout)
   if(probe===ctl)probe=null
  }
 }
 function stop(){
  clearTimeout(timer);probe?.abort();probe=null
  const old=rx
  rx=null;old?.close();update([]);feedState.textContent=''
 }
 function change(){stop();check()}
 try{
  upload.checked=localStorage.getItem('atlas-share')!=='false'
  watch.checked=localStorage.getItem('atlas-watch')!=='false'
 }catch{}
 upload.onchange=()=>{
  try{localStorage.setItem('atlas-share',String(upload.checked))}catch{}
  reset()
 }
 watch.onchange=()=>{
  try{localStorage.setItem('atlas-watch',String(watch.checked))}catch{}
  change()
 }
 document.addEventListener('visibilitychange',change)
 addEventListener('pagehide',()=>{stop();reset()})
 addEventListener('pageshow',e=>{if(e.persisted)change()})
 reset();check()
 return {observe,reset}
}
