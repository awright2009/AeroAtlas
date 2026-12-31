// Resize the viewport of a tool independently of its scrolling content.
// Session-only sizing keeps narrow phone layouts independent from desktop.
const selector='#plan,#panel,#proc,#culture,.rxDetail,#airportReader,dialog,.maplibregl-popup-content,#matches'
const sizes=new Map(), windows=new Map()
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))
const keyFor=w=>w.dataset.tool||w.id||(w.matches('.rxDetail')?'aircraft':'popup')
const sizeKey=w=>(innerWidth<=740?'mobile:':'desktop:')+keyFor(w)
const px=n=>Math.round(n)+'px'
function geometry(w){
 const r=w.getBoundingClientRect(), modal=w.matches('dialog')
 const popup=w.matches('.maplibregl-popup-content')
 const host=w.offsetParent
 const area=host?.matches('main')?host.getBoundingClientRect():{left:0,top:0,right:innerWidth,bottom:innerHeight}
 const anchor=popup?w.parentElement.className.match(/maplibregl-popup-anchor-([a-z-]+)/)?.[1]||'bottom':''
 const left=anchor.includes('right')||!modal&&!popup&&w.matches('#panel,#culture,.rxDetail')&&innerWidth>740
 const up=anchor.includes('bottom')||w.id==='proc'&&innerWidth<=740
 const maxW=modal||popup?innerWidth-16:(left?r.right-area.left:area.right-r.left)-6
 const maxH=modal?innerHeight-16:popup?innerHeight*.74:(up?r.bottom-area.top:area.bottom-r.top)-6
 return {r,left,up,modal,popup,maxW,maxH,centerX:modal||popup&&!/left|right/.test(anchor),centerY:modal||popup&&!/top|bottom/.test(anchor)}
}
function size(w,value){
 if(!value){
  w.style.removeProperty('--window-w')
  w.style.removeProperty('--window-h')
  w.classList.remove('sizedTool')
  return
 }
 const {maxW,maxH}=geometry(w)
 if(maxW<1||maxH<1)return
 w.style.setProperty('--window-w',px(clamp(value.width,210,maxW)))
 w.style.setProperty('--window-h',px(clamp(value.height,112,maxH)))
 w.classList.add('sizedTool')
}
function install(w){
 const grip=document.createElement('button')
 grip.type='button'
 grip.className='sizeGrip'
 grip.title='Drag to resize · Arrow keys to adjust · Double-click or Home to reset'
 const popup=w.matches('.maplibregl-popup-content'),modal=w.matches('dialog')
 const parent=modal?w:popup?w.parentElement:document.body
 let drag,lastTap=0,activeKey
 function render(){
  if(!w.isConnected)return
  if(grip.parentNode!==parent)parent.append(grip)
  grip.hidden=!w.getClientRects().length||w.matches(':fullscreen,#airportReader.max')
  if(grip.hidden)return
  const key=sizeKey(w)
  if(activeKey!==key){
   activeKey=key
   grip.dataset.for=keyFor(w)
   grip.setAttribute('aria-label','Resize '+keyFor(w))
   size(w,sizes.get(key))
  }
  const {r,left,up}=geometry(w)
  grip.classList.toggle('leftGrip',left)
  grip.classList.toggle('upGrip',up)
  if(!popup){
   grip.style.left=px(left?r.left:r.right-grip.offsetWidth)
   grip.style.top=px(up?r.top:r.bottom-grip.offsetHeight)
   grip.style.zIndex=w.id==='airportReader'?100:w.id==='matches'?50:Math.max(4,Number(getComputedStyle(w).zIndex)||4)
  }
 }
 function update(width,height){
  const value={width,height}
  sizes.set(activeKey,value)
  size(w,value)
  render()
 }
 function reset(){
  sizes.delete(activeKey)
  size(w,null)
  render()
 }
 grip.onpointerdown=e=>{
  if(e.button!==0||drag)return
  e.preventDefault()
  grip.setPointerCapture(e.pointerId)
  drag={...geometry(w),x:e.clientX,y:e.clientY,id:e.pointerId,moved:false}
 }
 grip.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const {x,y,r,left,up,centerX,centerY}=drag
  const dx=e.clientX-x,dy=e.clientY-y
  if(!drag.moved&&Math.hypot(dx,dy)<3)return
  drag.moved=true
  update(r.width+dx*(left?-1:centerX?2:1),r.height+dy*(up?-1:centerY?2:1))
 }
 grip.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const tap=!drag.moved
  drag=null
  if(tap&&lastTap&&e.timeStamp-lastTap<400){reset();lastTap=0}
  else lastTap=tap?e.timeStamp:0
 }
 grip.onlostpointercapture=()=>{drag=null}
 grip.onkeydown=e=>{
  if(e.key==='Home'){e.preventDefault();reset();return}
  if(!e.key.startsWith('Arrow'))return
  e.preventDefault();e.stopPropagation()
  const {r,left,up}=geometry(w)
  const step=e.shiftKey?40:10
  update(r.width+step*(left?-1:1)*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),
         r.height+step*(up?-1:1)*((e.key==='ArrowDown')-(e.key==='ArrowUp')))
 }
 for(const type of ['click','dblclick','pointerdown','mousedown','touchstart'])
  grip.addEventListener(type,e=>e.stopPropagation())
 const observer=new ResizeObserver(render)
 observer.observe(w)
 const changes=new MutationObserver(render)
 changes.observe(w,{attributes:true,attributeFilter:['class','style','data-tool','open','hidden'],childList:modal})
 if(popup)changes.observe(parent,{attributes:true,attributeFilter:['class']})
 windows.set(w,{render,remove(){observer.disconnect();changes.disconnect();grip.remove()}})
 render()
}
function scan(){
 for(const [w,item] of windows)if(!w.isConnected){item.remove();windows.delete(w)}
 for(const w of document.querySelectorAll(selector))if(!windows.has(w))install(w)
}
scan()
new MutationObserver(records=>{
 for(const record of records)for(const nodes of [record.addedNodes,record.removedNodes])
  for(const node of nodes)if(node.nodeType===1&&(node.matches(selector)||node.querySelector(selector))){scan();return}
}).observe(document.body,{childList:true,subtree:true})
window.addEventListener('resize',()=>{
 for(const [w,item] of windows){
  if(w.getClientRects().length)size(w,sizes.get(sizeKey(w)))
  item.render()
 }
})
