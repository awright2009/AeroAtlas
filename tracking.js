import {nearby,distance} from './sharing.js?v=live1'
import {trafficPoint} from './projection.js'
// This index is identical for every receiver. Never send an observed address in a URL.
let index,asOf,pending
const tails=new Map()
export function aircraftLabel(t){
 const id=t.id.toUpperCase()
 if(index&&!tails.has(id)){
  if(tails.size>=2048)tails.clear()
  tails.set(id,registration(id)?.tail)
 }
 return tails.get(id)||t.name||t.id
}
export function loadRegister(){
 return pending??=readRegister().catch(error=>{pending=null;throw error})
}
async function readRegister(){
 if(index)return
 const m=await import('./vendor/aircraft-register.js')
 const bytes=Uint8Array.from(atob(m.default),c=>c.charCodeAt(0))
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
 index='\n'+await new Response(stream).text()+'\n'
 asOf=m.asOf
}
export function registration(id){
 if(!index)return
 const start=index.indexOf('\n'+id+'\t')
 if(start<0)return
 const [tail,model,year]=index.slice(start+8,index.indexOf('\n',start+1)).split('\t')
 return {tail,model,year,asOf}
}

export function record(histories,t){
 let h=histories.get(t.id)
 if(t.shared){
  // Feeds contain overlapping snapshots with arrival-time jitter. Keep a
  // bounded session trail, never mixing local and relayed reports.
  if(!h?.current?.shared)h={first:t.trail[0].time,points:[]}
  h.current=t
  for(const p of t.trail){
   const last=h.points.at(-1)
   if(last){
    const dt=p.time-last.time
    if(dt<250)continue
    const nm=distance(p.pos,last.pos)
    if(nm<.0001&&dt<5000)continue
    if(nm>.081+dt*1250/3600000){
     if(p===t.trail.at(-1)&&dt>1000){h.points=[];h.first=p.time}
     else continue
    }
   }
   h.points.push(p)
  }
  while(h.points.length>900||h.points[0].time<t.fix-900000)h.points.shift()
  histories.set(t.id,h)
  return h
 }
 if(h?.current?.shared)h=null
 if(!h){
  h={first:t.seen,points:[]}
  histories.set(t.id,h)
 }
 h.current=t
 if(t.pos&&h.points.at(-1)?.time!==t.fix)h.points.push({time:t.fix,pos:t.pos,ft:t.ft??null})
 return h
}

const utc=time=>new Date(performance.timeOrigin+time).toISOString().slice(11,19)
const number=(v,units)=>v==null?'—':v.toLocaleString('en-US')+' '+units

export function inspector(map,box,open){
 const histories=new Map()
 const card=document.createElement('section')
 card.className='sheet rxCard rxDetail'
 card.setAttribute('aria-label','Aircraft details')
 card.hidden=true
 card.innerHTML=`<button class="rxBack" aria-label="Close aircraft details">Close ×</button>
 <h3></h3><p></p><dl></dl><small></small>`
 document.querySelector('#panel').after(card)
 const canvas=document.createElement('canvas')
 canvas.className='rxTrail'
 canvas.setAttribute('aria-hidden','true')
 const ctx=canvas.getContext('2d')
 let selected,reg,loading,screen
 function draw(){
  const points=histories.get(selected)?.points
  if(!points)return
  const w=map.getCanvas().clientWidth,h=map.getCanvas().clientHeight
  const scale=Math.min(devicePixelRatio,2)
  if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
   canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
  }
  ctx.setTransform(scale,0,0,scale,0,0)
  ctx.clearRect(0,0,w,h)
  ctx.beginPath()
  let last,prev
  const center=map.getCenter().toArray()
  for(const p of points){
   if(!nearby(p,center)){last=prev=null;continue}
   const projected=screen&&trafficPoint(screen,p)
   if(screen&&!projected){last=prev=null;continue}
   const xy=screen?{x:projected[0],y:projected[1]}:map.project(p.pos)
   if(!last||p.time-last.time>=15000||Math.abs(p.pos[0]-last.pos[0])>180)ctx.moveTo(xy.x,xy.y)
   else ctx.lineTo(xy.x,xy.y)
   last=p;prev=xy
  }
  ctx.lineJoin=ctx.lineCap='round'
  ctx.strokeStyle='#08233c';ctx.lineWidth=5;ctx.stroke()
  ctx.strokeStyle='#ffcc56';ctx.lineWidth=2.5;ctx.stroke()
  if(prev){
   ctx.beginPath();ctx.arc(prev.x,prev.y,4,0,Math.PI*2)
   ctx.fillStyle='#ffcc56';ctx.fill()
  }
 }
 function refresh(){
  const h=histories.get(selected)
  if(!h)return
  const t=h.current,last=h.points.at(-1),now=performance.now()
  const fresh=now-t.seen<15000
  card.querySelector('h3').textContent=[reg?.tail,t.name!==reg?.tail?t.name:''].filter(Boolean).join(' · ')||t.id
  card.querySelector('p').textContent=reg?[reg.year,reg.model||h.kind].filter(Boolean).join(' '):loading?'Reading local registry…':h.kind
  const rows=[
   ['Source',t.shared?'Shared · unverified':'Local receiver'],
   ['Registration',reg?.tail||(loading?'…':'Unavailable')],
   ['Callsign',t.name||'—'],['ICAO hex',t.id],
   ['Squawk',fresh&&t.squawk?t.squawk:'—'],
   [t.gnss?'GNSS altitude':'Pressure altitude',number(fresh?t.ft:null,'ft')],
   ['Ground speed',number(fresh?t.kt:null,'kt')],
   ['True track',fresh&&t.track!=null?(Math.round(t.track)%360)+'°':'—'],
   ['Vertical rate',number(fresh?t.fpm:null,'ft/min')],
   [last&&now-last.time<15000?'Lat / lon':'Last lat / lon',last?last.pos.slice().reverse().map(n=>n.toFixed(5)).join(', '):'—'],
   ['First heard',utc(h.first)+' UTC'],['Last heard',utc(t.seen)+' UTC'],
   ['Track points',String(h.points.length)]
  ]
  const dl=card.querySelector('dl')
  dl.replaceChildren()
  for(const [key,value] of rows){
   const dt=document.createElement('dt'),dd=document.createElement('dd')
   dt.textContent=key;dd.textContent=value
   dl.append(dt,dd)
  }
  card.querySelector('small').textContent=(reg?'FAA registry '+reg.asOf+' · ':'')+
   (!last?'Waiting for a position':now-last.time>=15000?'Last known trail · No current fix':t.shared?'Gold trail · Up to 15 minutes of recent reports in this tab':'Gold trail · Current session · 3D uses reported altitude. Gaps indicate missing fixes or altitudes.')
  draw()
 }
 function select(id){
  if(!histories.has(id))return
  open()
  selected=id
  card.scrollTop=0
  card.hidden=false
  reg=registration(id)
  loading=!index
  if(loading)loadRegister().catch(()=>{}).finally(()=>{
   if(selected===id){loading=false;reg=registration(id);refresh()}
  })
  if(!canvas.isConnected){
   map.getCanvas().after(canvas)

  }
  refresh()
 }
 function dismiss(){
  if(!selected)return
  selected=reg=null

  canvas.remove()
  canvas.width=0
  card.querySelector('dl').replaceChildren()
  for(const node of card.querySelectorAll('h3,p,small'))node.textContent=''
  card.hidden=true
 }
 card.querySelector('button').onclick=dismiss
 document.addEventListener('keydown',e=>{if(e.key==='Escape')dismiss()})
 return {select,refresh,dismiss,project(fn){screen=fn;draw()},add(t,kind){record(histories,t).kind=kind},
  pruneShared(active){
   for(const [id,h] of histories)if(h.current.shared&&!active.has(id)){
    if(selected===id)dismiss()
    histories.delete(id)
   }
  },
  clear(){dismiss();histories.clear()}}
}
