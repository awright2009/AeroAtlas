// Small orthographic meshes in icon units. +X starboard, +Y nose, +Z up.
// Discrete face colors keep the original mint/navy register at marker size.
const meshes=new Map()
function build(type){
 const faces=[]
 function loft(rings,shade){
  for(let i=1;i<rings.length;i++){
   const a=rings[i-1],b=rings[i]
   a.forEach((p,j)=>{
    const k=(j+1)%a.length
    const vertices=[p,a[k],b[k],b[j]]
    faces.push({vertices,color:shade(j,i)})
   })
  }
 }
 function body(x,z,sections,glass=false){
  loft(sections.map(([y,r,h=r])=>Array.from({length:8},(_,j)=>{
   const t=(j-.5)*Math.PI/4
   return [x+r*Math.sin(t),y,z+h*Math.cos(t)]
  })),(j,i)=>glass&&i===2&&[0,1,7].includes(j)?'#15506a':
   ['#d1fff5','#71ffdd','#29bba8','#148083','#116478','#196f78','#29ab9e','#71ffdd'][j])
 }
 function wing(x,y,z,span,sweep,chord,tip,rise=0){
  for(const side of [-1,1]){
   const ring=(dx,dy,dz,c,h)=>[[0,h*.6],[-c,h*.6],[-c,-h],[0,-h]].map(([v,w])=>[x+side*dx,y+dy+v,z+dz+w])
   loft([ring(0,0,0,chord,.65),ring(span,-sweep,rise,tip,.28)],j=>['#71ffdd','#218788','#239688','#a3ffea'][j])
  }
 }
 if(type==='balloon'){
  const rings=[[16,.1],[14,7],[8,12],[2,12],[-9,4],[-10,3]]
  loft(rings.map(([z,r])=>Array.from({length:12},(_,i)=>[r*Math.cos(i*Math.PI/6),r*Math.sin(i*Math.PI/6),z])),(j,i)=>i===1?'#c8ffea':j%2?'#71ffdd':'#28b9aa')
  body(0,-14,[[3,0],[2,3],[-2,3],[-3,0]])
 }else{
  const heli=type==='rotor',glider=type==='glider',prop=['single','twin','light'].includes(type)
  const small=type==='single',fighter=type==='jet',wide=type==='large'||type==='jets'
  const nose=heli?13:glider?14:small?12:18,r=heli?5.7:glider?1.6:wide?3.4:2.8
  body(0,0,[[nose,0],[nose-2,r*.73],[nose-5,r],[heli?0:-3,r],[heli?-5:-12,heli?1:r*.55],[-16,.65],[-17,0]],true)
  if(heli){
   body(0,5,[[5,0],[4,1.6],[2,1.6],[1,0]])
   for(const s of [-1,1])for(const t of [-1,1])
    faces.push({vertices:[[0,3,7],[s*12,3+t*10,7],[s*13,3+t*8,7],[s,3,7]],color:'#95ffeb'})
  }else{
   wing(0,prop?6:glider?5:6,small?2:-.7,glider?19:fighter?16:18,prop?1:glider?1.5:fighter?12:9,glider?3:prop?6:8,glider?1.5:prop?5:3,1)
   for(const sign of [-1,1]){
    if(type==='twin'||type==='jets'){
     body(sign*9,-1.5,[[9,0],[8,2.1],[-1,1.9],[-4,0]])
     if(prop)wing(sign*9,12,-1.5,5,0,1.4,1.4)
    }
   }
   if(small)wing(0,15,0,8,0,1.5,1.5)
  }
  wing(0,-11,1,heli?5:7,prop||glider?1:4,4,2.6,.5)
  faces.push({vertices:[[0,-9,1],[0,-14,wide?8:6],[0,-16,wide?8:6],[0,-16,0]],color:'#45d6bc'})
 }
 return faces
}
export function model(type,heading,pitch){
 if(!meshes.has(type))meshes.set(type,build(type))
 const rad=Math.PI/180,a=heading*rad,b=pitch*rad
 return meshes.get(type).map(({vertices,color})=>{
  let depth=0
  const points=vertices.map(([x,y,z])=>{
   const north=y*Math.cos(a)-x*Math.sin(a)
   depth+=z*Math.cos(b)-north*Math.sin(b)
   return [x*Math.cos(a)+y*Math.sin(a),-north*Math.cos(b)-z*Math.sin(b)]
  })
  return {points,color,depth:depth/vertices.length}
 }).sort((a,b)=>a.depth-b.depth)
}
export function paint(el,type,heading,pitch){
 const key=[type,Math.round(heading*2),Math.round(pitch*2)].join('/')
 if(el.dataset.mesh===key)return
 el.dataset.mesh=key
 let canvas=el.querySelector('canvas')
 if(!canvas){
  canvas=document.createElement('canvas')
  canvas.width=canvas.height=132
  canvas.style.cssText='width:40px;height:40px;margin:-3px;filter:drop-shadow(1px 0 #0a2037) drop-shadow(-1px 0 #0a2037) drop-shadow(0 1px #0a2037) drop-shadow(0 -1px #0a2037)'
  el.replaceChildren(canvas)
 }
 const ctx=canvas.getContext('2d')
 ctx.setTransform(3,0,0,3,66,66)
 ctx.clearRect(-22,-22,44,44)
 for(const {points,color} of model(type,heading,pitch)){
  ctx.beginPath()
  for(const p of points)ctx.lineTo(...p)
  ctx.closePath()
  ctx.fillStyle=ctx.strokeStyle=color
  ctx.lineWidth=.42
  ctx.fill();ctx.stroke()
 }
}
