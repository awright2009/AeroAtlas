// Display only. Keep the receiver's coordinates and altitude intact.
const rad=Math.PI/180, horizon=5000
const wrap=x=>((x+540)%360)-180

export function predict(t,now){
 const ms=Math.min(horizon,now-t.fix)
 if(ms<0||!Number.isFinite(ms)||!Number.isFinite(t.kt)||t.kt<=0||t.kt>1250||
    !Number.isFinite(t.track)||t.track<0||t.track>360)return t.pos
 const d=t.kt*ms/(3600000*3440.065),bearing=t.track*rad
 const lat=t.pos[1]*rad,s=Math.sin(lat),c=Math.cos(lat)
 const y=Math.asin(Math.min(1,Math.max(-1,s*Math.cos(d)+c*Math.sin(d)*Math.cos(bearing))))
 const dx=Math.atan2(Math.sin(bearing)*Math.sin(d)*c,Math.cos(d)-s*Math.sin(y))
 return [wrap(t.pos[0]+dx/rad),y/rad]
}

export function displayed(m,now){
 const pos=predict(m.target,now)
 if(!m.correction||now>=m.until)return pos
 const weight=Math.min(1,(m.until-now)/(m.until-m.start))
 return [wrap(pos[0]+m.correction[0]*weight),pos[1]+m.correction[1]*weight]
}

export function updateMotion(m,t,now){
 const old=m.target
 if(old&&old.fix===t.fix&&old.kt===t.kt&&old.track===t.track&&
    old.pos[0]===t.pos[0]&&old.pos[1]===t.pos[1]&&old.shared===t.shared)return
 const pos=predict(t,now)
 const end=pos===t.pos?now:t.fix+horizon
 const prev=old&&old.shared===t.shared&&t.fix>old.fix&&now<end&&
            now-old.fix<10000?displayed(m,now):null
 m.target=t
 m.end=end
 m.correction=null
 if(prev){
  const dx=wrap(prev[0]-pos[0]),dy=prev[1]-pos[1]
  // Snap on discontinuities instead of animating a jump across the map.
  if(Math.hypot(dx*Math.cos(pos[1]*rad),dy)<.01){
   m.correction=[dx,dy]
   m.start=now
   m.until=Math.min(now+350,end)
  }
 }
}
