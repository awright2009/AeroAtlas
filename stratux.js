// Direct, receive-only Stratux /traffic. Numeric addresses avoid DNS lookups.
export function receiverURL(input){
 const parts=input.trim().split(':')
 const ip=parts[0].split('.')
 const byte=x=>/^(0|[1-9][0-9]{0,2})$/.test(x)&&+x<=255
 const [a,b]=ip.map(Number)
 if(parts.length>2||ip.length!==4||!ip.every(byte)||
    !(a===10||a===192&&b===168||a===172&&b>=16&&b<=31||a===127)||
    parts.length===2&&(!/^[1-9][0-9]{0,4}$/.test(parts[1])||+parts[1]>65535))
  throw Error('Enter a private IPv4 address, optionally followed by a port.')
 return 'ws://'+parts.join(':')+'/traffic'
}

const within=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max
export function decodeTraffic(data,now,previous){
 const t=data
 if(!Number.isInteger(t?.Icao_addr)||!within(t.Icao_addr,1,0xffffff))return
 const id=t.Icao_addr.toString(16).padStart(6,'0').toUpperCase()
 if(!within(t.Age??0,0,60))return
 const age=(t.Age??0)*1000
 const name=[t.Tail,t.Reg].find(v=>typeof v==='string'&&v.trim())?.trim().slice(0,16)
 const emitter=({1:33,3:35,4:36,5:37,7:39,9:25,10:26})[t.Emitter_category]
 const item={id,name,emitter,seen:now-age,gnss:t.AltIsGNSS===true}
 if(Number.isInteger(t.Squawk)&&t.Squawk>0&&/^[0-7]{1,4}$/.test(String(t.Squawk)))
  item.squawk=String(t.Squawk).padStart(4,'0')
 if(t.Speed_valid===true&&within(t.Speed,0,2500)){
  item.kt=t.Speed
  if(t.Speed>0&&within(t.Track,0,360))item.track=t.Track%360
 }
 if(within(t.Vvel,-32000,32000))item.fpm=t.Vvel
 if(within(t.Alt,-2000,100000)&&within(t.AgeLastAlt??t.Age??0,0,15)){
  item.ft=t.Alt
  item.altTime=now-1000*(t.AgeLastAlt??t.Age??0)
 }
 if(t.Position_valid===true&&age<15000&&within(t.Lat,-90,90)&&within(t.Lng,-180,180)){
  item.pos=[t.Lng,t.Lat]
  item.stamp=typeof t.Last_seen==='string'?t.Last_seen:null
  const same=previous?.id===id&&previous.pos&&previous.pos[0]===t.Lng&&previous.pos[1]===t.Lat
  item.fix=same&&(item.stamp?item.stamp===previous.stamp:previous.ft===item.ft)?previous.fix:item.seen
 }
 return item
}

export function listen(socket,render){
 const targets=new Map(),decoder=new TextDecoder()
 let count=0
 socket.binaryType='arraybuffer'
 socket.onmessage=({data})=>{
  if((data.byteLength??data.length)>65536)return
  let report
  try{report=JSON.parse(typeof data==='string'?data:decoder.decode(data))}catch{return}
  const now=performance.now()
  for(const t of Array.isArray(report)?report:[report]){
   if(!Number.isInteger(t?.Icao_addr))continue
   const item=decodeTraffic(t,now,targets.get(t.Icao_addr))
   if(!item||targets.size>=2048&&!targets.has(t.Icao_addr))continue
   targets.set(t.Icao_addr,item)
   count++
  }
 }
 // Bound redraws and expire reports even when the receiver goes quiet.
 return setInterval(()=>{
  const now=performance.now(),snapshot=[]
  for(const [id,item] of targets){
   if(now-item.seen>=60000){targets.delete(id);continue}
   const target={...item}
   if(now-item.fix>=15000)delete target.pos
   if(now-item.altTime>=15000)delete target.ft
   snapshot.push(target)
  }
  render(snapshot,count)
 },500)
}
