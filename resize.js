// Resize the viewport of a tool independently of its scrolling content.
// Session-only sizing keeps narrow phone layouts independent from desktop.
const selector='#plan,#panel,#proc,#culture,.rxDetail,#airportReader,dialog,.maplibregl-popup-content,#matches'
const sizes=new Map(), windows=new Map()
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))
const keyFor=w=>w.dataset.tool||w.id||(w.matches('.rxDetail')?'aircraft':'popup')
const sizeKey=w=>(innerWidth<=740?'mobile:':'desktop:')+keyFor(w)
const px=n=>Math.round(n)+'px'
// Leave the geographic anchor intact until the user moves or resizes the card.
function placePopup(w,x,y){
 const p=w.parentElement, map=p.parentElement.getBoundingClientRect()
 if(!p.classList.contains('floatingInfo'))p.classList.add('floatingInfo')
 p.style.setProperty('--info-x',px(clamp(x-map.left,5,map.width-w.offsetWidth-5)))
 p.style.setProperty('--info-y',px(clamp(y-map.top,5,map.height-w.offsetHeight-5)))
}
function dragTitle(w){
 const title=w.querySelector('h2')
 if(!title)return
 const bar=document.createElement('div')
 bar.className='infoBar'
 title.before(bar)
 bar.append(title)
 const close=w.querySelector('.maplibregl-popup-close-button')
 if(close)bar.append(close)
 title.tabIndex=0
 title.title='Drag to move · Arrow keys to adjust · Double-click or Home to reattach'
 const restore=()=>{
  const p=w.parentElement
  p.classList.remove('floatingInfo')
  p.style.removeProperty('translate')
 }
 let move
 title.onpointerdown=e=>{
  if(e.button!==0||move)return
  e.preventDefault()
  const r=w.getBoundingClientRect()
  move={id:e.pointerId,x:e.clientX-r.left,y:e.clientY-r.top}
  title.setPointerCapture(e.pointerId)
 }
 title.onpointermove=e=>{
  if(move?.id===e.pointerId)placePopup(w,e.clientX-move.x,e.clientY-move.y)
 }
 title.onlostpointercapture=()=>{move=null}
 title.ondblclick=restore
 title.onkeydown=e=>{
  if(e.key==='Home'){e.preventDefault();restore();return}
  if(!e.key.startsWith('Arrow'))return
  e.preventDefault();e.stopPropagation()
  const r=w.getBoundingClientRect(),step=e.shiftKey?40:10
  placePopup(w,r.left+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),
               r.top+step*((e.key==='ArrowDown')-(e.key==='ArrowUp')))
 }
 for(const type of ['click','dblclick','pointerdown','mousedown','touchstart'])
  title.addEventListener(type,e=>e.stopPropagation())
}
function geometry(w){
 const r=w.getBoundingClientRect(), modal=w.matches('dialog')
 const popup=w.matches('.maplibregl-popup-content')
 const host=w.offsetParent
 const area=popup?w.parentElement.parentElement.getBoundingClientRect():host?.matches('main')?host.getBoundingClientRect():{left:0,top:0,right:innerWidth,bottom:innerHeight}
 const maxW=modal?innerWidth-16:area.right-r.left-6
 const maxH=modal?innerHeight-16:area.bottom-r.top-6
 return {r,modal,maxW,maxH}
}
function size(w,value){
 if(!value){
  w.classList.remove('pinLeft','pinTop')
  w.style.removeProperty('--grip-x')
  w.style.removeProperty('--grip-y')
  if(w.matches('.maplibregl-popup-content'))w.parentElement.style.removeProperty('translate')
  w.style.removeProperty('--window-w')
  w.style.removeProperty('--window-h')
  w.classList.remove('sizedTool')
  return
 }
 const {maxW,maxH,r}=geometry(w)
 const popup=w.matches('.maplibregl-popup-content')
 if(maxW<1||maxH<1)return
 w.style.setProperty('--window-w',px(clamp(value.width,210,maxW)))
 w.style.setProperty('--window-h',px(clamp(value.height,112,maxH)))
 w.classList.add('sizedTool')
 if(popup&&w.querySelector('.infoBar')){
  placePopup(w,r.left,r.top)
 }else if(popup){
  // Counter the map anchor's shift as the content changes size.
  const parent=w.parentElement
  parent.style.removeProperty('translate')
  const after=w.getBoundingClientRect()
  parent.style.translate=px(r.left-after.left)+' '+px(r.top-after.top)
 }
}
function install(w){
 const grip=document.createElement('button')
 grip.type='button'
 grip.className='sizeGrip'
 grip.title='Drag to resize · Arrow keys to adjust · Double-click or Home to reset'
 const popup=w.matches('.maplibregl-popup-content'),modal=w.matches('dialog')
 const parent=modal?w:popup?w.parentElement:document.body
 if(popup)dragTitle(w)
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
   size(w,null)
   if(sizes.has(key))size(w,sizes.get(key))
  }
  const r=w.getBoundingClientRect()
  if(popup){
   if(parent.classList.contains('floatingInfo'))placePopup(w,r.left,r.top)
   grip.style.right=px(parent.clientWidth-w.offsetLeft-w.offsetWidth)
   grip.style.bottom=px(parent.clientHeight-w.offsetTop-w.offsetHeight)
  }else{
   grip.style.left=px(r.right-grip.offsetWidth)
   grip.style.top=px(r.bottom-grip.offsetHeight)
   grip.style.zIndex=w.id==='airportReader'?100:w.id==='matches'?50:Math.max(4,Number(getComputedStyle(w).zIndex)||4)
  }
 }
 function update(width,height){
  // Fix the opposite corner before changing a right- or bottom-docked panel.
  if(innerWidth>740 && w.matches('#panel,#culture,.rxDetail')){
   w.style.setProperty('--grip-x',px(w.offsetLeft))
   w.classList.add('pinLeft')
  }
  if(innerWidth<=740 && w.id==='proc'){
   w.style.setProperty('--grip-y',px(w.offsetTop))
   w.classList.add('pinTop')
  }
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
  const {x,y,r,modal}=drag
  const dx=e.clientX-x,dy=e.clientY-y
  if(!drag.moved&&Math.hypot(dx,dy)<3)return
  drag.moved=true
  update(r.width+dx*(modal?2:1),r.height+dy*(modal?2:1))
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
  const {r}=geometry(w)
  const step=e.shiftKey?40:10
  update(r.width+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),
         r.height+step*((e.key==='ArrowDown')-(e.key==='ArrowUp')))
 }
 for(const type of ['click','dblclick','pointerdown','mousedown','touchstart'])
  grip.addEventListener(type,e=>e.stopPropagation())
 const observer=new ResizeObserver(render)
 observer.observe(w)
 const changes=new MutationObserver(render)
 changes.observe(w,{attributes:true,attributeFilter:['class','style','data-tool','open','hidden'],childList:modal})
 if(popup){
  changes.observe(parent,{attributes:true,attributeFilter:['class']})
  observer.observe(parent.parentElement)
 }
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
  size(w,null)
  if(w.getClientRects().length&&sizes.has(sizeKey(w)))size(w,sizes.get(sizeKey(w)))
  item.render()
 }
})
