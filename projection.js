// Project absolute altitude through the same camera as the terrain and route.
export function camera(map,{mainMatrix:matrix,projectionTransition},scale){
  const w=map.getCanvas().clientWidth,h=map.getCanvas().clientHeight
  const origin=(map.getCenter().lng+180)/360
  const screen=({x,y,z})=>{
   if(projectionTransition>0){
    // Globe projection uses Earth-centered unit vectors even at city zooms.
    const lng=(x-.5)*2*Math.PI,lat=Math.atan(Math.sinh(Math.PI*(1-2*y)))
    const radius=1+z*2*Math.PI*Math.cos(lat)*scale
    x=radius*Math.sin(lng)*Math.cos(lat)
    y=radius*Math.sin(lat)
    z=radius*Math.cos(lng)*Math.cos(lat)
   }else{
    x+=Math.round(origin-x)
    z*=scale
   }
   const value=i=>matrix[i]*x+matrix[4+i]*y+matrix[8+i]*z+matrix[12+i]
   const k=value(3)
   if(k<=0)return null
   return [(1+value(0)/k)*w/2,(1-value(1)/k)*h/2]
  }
  return screen
}

export function trafficPoint(screen,{pos,ft}){
 if(!Number.isFinite(ft))return null
 return screen(maplibregl.MercatorCoordinate.fromLngLat(pos,ft*.3048))
}
