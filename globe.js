// Same axes as MapLibre's globe camera (+Y north, +Z Greenwich).
// Project a uniform grid on each cube face onto the unit sphere. Cyclic
// axis permutations preserve winding. No latitude rings or polar fans.
export function cubeSphere(n=64){
 const vertices=[],indices=[]
 for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
  const start=vertices.length/3
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
   const v=[]
   v[axis]=sign
   v[(axis+1)%3]=sign*(2*i/n-1)
   v[(axis+2)%3]=2*j/n-1
   const r=Math.hypot(...v)
   vertices.push(...v.map(x=>x/r))
   if(i<n&&j<n){
    const a=start+j*(n+1)+i,b=a+n+1
    indices.push(a,a+1,b,b,a+1,b+1)
   }
  }
 }
 return {vertices:new Float32Array(vertices),indices:new Uint32Array(indices)}
}

function prepare(gl,images){
 const program=gl.createProgram()
 function shader(type,source){
  const sh=gl.createShader(type)
  gl.shaderSource(sh,'#version 300 es\n'+source)
  gl.compileShader(sh)
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
  gl.attachShader(program,sh)
  gl.deleteShader(sh)
 }
 shader(gl.VERTEX_SHADER,`
  layout(location=0) in vec3 position;
  uniform mat4 camera;
  out vec3 direction;
  void main(){direction=position;gl_Position=camera*vec4(position,1.0);}
 `)
 shader(gl.FRAGMENT_SHADER,`
  precision highp float;
  in vec3 direction;
  uniform samplerCube atlas;
  uniform float opacity;
  out vec4 color;
  void main(){color=texture(atlas,direction)*opacity;}
 `)
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 const vao=gl.createVertexArray(),texture=gl.createTexture()
 const {vertices,indices}=cubeSphere()
 gl.bindVertexArray(vao)
 function upload(target,data){
  const buf=gl.createBuffer()
  gl.bindBuffer(target,buf)
  gl.bufferData(target,data,gl.STATIC_DRAW)
  return buf
 }
 const vb=upload(gl.ARRAY_BUFFER,vertices),ib=upload(gl.ELEMENT_ARRAY_BUFFER,indices)
 gl.enableVertexAttribArray(0)
 gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0)
 gl.bindVertexArray(null)
 const target=gl.TEXTURE_CUBE_MAP
 gl.activeTexture(gl.TEXTURE0)
 gl.bindTexture(target,texture)
 images.forEach((image,i)=>gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image))
 gl.generateMipmap(target)
 gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
 const camera=gl.getUniformLocation(program,'camera'),opacity=gl.getUniformLocation(program,'opacity')
 return {
  programHandle:program,
  draw(matrix,alpha){
   gl.useProgram(program)
   gl.uniformMatrix4fv(camera,false,matrix)
   gl.uniform1f(opacity,alpha)
   gl.activeTexture(gl.TEXTURE0)
   gl.bindTexture(target,texture)
   gl.bindVertexArray(vao)
   gl.enable(gl.CULL_FACE)
   gl.cullFace(gl.BACK)
   gl.frontFace(gl.CCW)
   gl.disable(gl.DEPTH_TEST)
   gl.disable(gl.STENCIL_TEST)
   gl.enable(gl.BLEND)
   gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
   gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_INT,0)
   gl.bindVertexArray(null)
   gl.bindTexture(target,null)
  },
  dispose(){
   gl.deleteVertexArray(vao)
   gl.deleteBuffer(vb)
   gl.deleteBuffer(ib)
   gl.deleteTexture(texture)
   gl.deleteProgram(program)
  }
 }
}

// Leave detailed XYZ tiles, terrain and navigation overlays in their native
// layers. Fade into the regional tiles before the camera changes projection.
export function installGlobe(map,base,imagery){
 for(const name of ['world','earth'])installSurface(map,base,imagery,name)
}

function installSurface(map,base,imagery,name){
 let active=true
 const sets=new Map()
 map.addLayer({
  id:'cube-'+name,type:'custom',renderingMode:'2d',
  render(gl,{defaultProjectionData:projection}){
   const zoom=map.getZoom()
   if(zoom>=4.5||projection.projectionTransition<.999)return
   if((name==='earth')!==imagery())return
   if(!sets.has(name)){
    const state={}
    sets.set(name,state)
    Promise.all(Array.from({length:6},async(_,i)=>{
     const res=await fetch(base+'data/globe/'+name+'/'+i+'.jpg')
     if(!res.ok)throw Error('Missing '+name+' globe face '+i)
     return createImageBitmap(await res.blob())
    })).then(images=>{
     if(!active){images.forEach(img=>img.close());return}
     state.images=images
     map.triggerRepaint()
    }).catch(err=>console.warn('Using overview tiles',err))
   }
   const state=sets.get(name)
   if(!state.images)return
   try{
    if(!state.gpu||!gl.isProgram(state.gpu.programHandle)){
     state.gpu=prepare(gl,state.images)
    }
    state.gpu.draw(projection.mainMatrix,Math.min(1,4.5-zoom))
   }catch(err){
    console.warn('Using overview tiles',err)
    state.images.forEach(img=>img.close())
    state.images=null
   }
  },
  onRemove(){
   active=false
   for(const state of sets.values()){
    state.images?.forEach(img=>img.close())
    state.gpu?.dispose()
   }
  }
 },name==='earth'?'countries':'relief')
}
