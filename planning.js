// Civil time is always interpreted at the origin, independent of browser zone.
export function wall(utc,zone){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(utc)
 const p=Object.fromEntries(parts.map(({type,value})=>[type,value]))
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute
}
export function instants(local,zone){
 if(!zone||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local))return []
 const nominal=Date.parse(local+'Z')
 if(!Number.isFinite(nominal))return []
 const guesses=new Set()
 for(const delta of [-36,0,36]){
  const t=nominal+delta*3600000
  const candidate=nominal+t-Date.parse(wall(t,zone)+'Z')
  if(wall(candidate,zone)===local)guesses.add(candidate)
 }
 return [...guesses].sort((a,b)=>a-b)
}
export const stamp=ms=>new Date(ms).toISOString().slice(0,16).replace('T',' ')+'Z'
const blend=(a,b,t)=>a+(b-a)*t
function interpolate(rows,x){
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i]
  if(a[0]<=x&&x<=b[0]&&b[0]>a[0])return a.slice(1).map((v,k)=>blend(v,b[k+1],(x-a[0])/(b[0]-a[0])))
 }
}
export function aloft(column,feet){
 const v=interpolate(column,feet)
 if(!v)return
 const [east,north,temp]=v
 const wind=+((Math.hypot(east,north)*3600/1852).toFixed(1))
 return {wind,from:wind?(Math.round(Math.atan2(-east,-north)*180/Math.PI)+360)%360:0,temp:+temp.toFixed(1)}
}
// Cessna NAV III GFC 700, 172SPHBUS-00, fig. 5-8 at 2400 RPM.
// PA feet, KTAS and US GPH pairs at ISA -20, standard, +20 Celsius.
export const types={
 c172s:{name:'Cessna 172S',usable:53,taxi:1.4,ias:106,correction:-3,flow:8.5,
  source:'172SPHBUS-00 · NAV III · figures 5-1 and 5-8 · 2,550 lb · 2,400 RPM · recommended lean · speed fairings · flaps up · normal static. Start, taxi and takeoff allowance 1.4 gal. Verify actual fuel on board.',
  cruise:[[2000,111,9.6,110,9,109,8.5],[4000,110,9.1,109,8.5,107,8.1],
   [6000,109,8.6,108,8.2,106,7.7],[8000,108,8.2,106,7.8,104,7.4],
   [10000,106,7.9,104,7.5,102,7.1],[12000,105,7.5,102,7.1,100,6.8]],
  calibration:[[50,56],[60,62],[70,70],[80,78],[90,87],[100,97],[110,107],[120,117],[130,127],[140,137],[150,147],[160,157]]}
}
export function performance(type,pa,delta){
 const v=interpolate(type.cruise,pa)
 if(!v)return
 const pair=interpolate([[-20,...v.slice(0,2)],[0,...v.slice(2,4)],[20,...v.slice(4)]],delta)
 if(pair)return {tas:pair[0],flow:pair[1]}
}
export function calibration(type,value,reverse=false){
 return interpolate(reverse?type.calibration.map(([i,c])=>[c,i]):type.calibration,value)?.[0]
}
