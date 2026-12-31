// Direct airborne ADS-B only. The receiver supplies unsigned interleaved IQ at 2 MHz.
function valid(frame){
 let crc=0
 for(const byte of frame){
  crc^=byte<<16
  for(let i=0;i<8;i++)crc=((crc<<1)^((crc&0x800000)?0xfff409:0))&0xffffff
 }
 return crc===0
}

const mod=(x,n)=>((x%n)+n)%n
function zones(lat){
 const a=Math.abs(lat)
 if(a>=87)return a===87?2:1
 return Math.floor(2*Math.PI/Math.acos(1-(1-Math.cos(Math.PI/30))/Math.cos(a*Math.PI/180)**2))
}

// Global compact position reporting needs no receiver coordinates.
function locate(e,o,odd){
 if(!e||!o||Math.abs(e.time-o.time)>=10000)return
 const j=Math.floor(59*e.y-60*o.y+.5)
 const latitude=(n,y)=>{const v=360/n*(mod(j,n)+y);return v>=270?v-360:v}
 const a=latitude(60,e.y),b=latitude(59,o.y)
 if(Math.abs(a)>90||Math.abs(b)>90||zones(a)!==zones(b))return
 const nl=zones(a),n=Math.max(1,nl-odd)
 const m=Math.floor(e.x*(nl-1)-o.x*nl+.5)
 const lon=360/n*(mod(m,n)+(odd?o:e).x)
 return [lon>=180?lon-360:lon,odd?b:a]
}

export class Traffic {
 targets=new Map()
 frames=0
 accept(f,time){
  if(f.length!==14||f[0]>>3!==17||!valid(f))return false
  this.frames++
  const id=Array.from(f.slice(1,4),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()
  const type=f[4]>>3,sub=f[4]&7
  const old=this.targets.get(id)
  const t=old&&time-old.seen<60000?old:{id,pair:[]}
  if(type>=1&&type<=4){
   t.emitter=f[4]
   let name=''
   for(let i=5;i<11;i+=3){
    const v=(f[i]<<16)|(f[i+1]<<8)|f[i+2]
    for(const shift of [18,12,6,0]){
     const c=(v>>shift)&63
     name+=c>=1&&c<=26?String.fromCharCode(64+c):c>=48&&c<=57?String.fromCharCode(c):' '
    }
   }
   t.name=name.trim()
  }else if(type>=9&&type<=18){
   const h=f[5]*16+(f[6]>>4)
   t.ft=h&16?((h>>5)*16+(h&15))*25-1000:null
   t.altTime=time
   const odd=(f[6]>>2)&1
   t.pair[odd]={time,y:((f[6]&3)*32768+f[7]*128+(f[8]>>1))/131072,
                     x:((f[8]&1)*65536+f[9]*256+f[10])/131072}
   const pos=locate(t.pair[0],t.pair[1],odd)
   if(pos){t.pos=pos;t.fix=time}
  }else if(type===28&&sub===1){
   // Mode A identity, C1 A1 C2 A2 C4 A4 X B1 D1 B2 D2 B4 D4.
   const id13=((f[5]&31)<<8)|f[6]
   const digit=(a,b,c)=>((id13>>a)&1)+2*((id13>>b)&1)+4*((id13>>c)&1)
   t.squawk=[digit(11,9,7),digit(5,3,1),digit(12,10,8),digit(4,2,0)].join('')
   t.squawkTime=time
  }else if(type===19&&(sub===1||sub===2)){
   const x=(f[5]&3)*256+f[6],y=(f[7]&127)*8+(f[8]>>5)
   const east=(x-1)*(f[5]&4?-1:1),north=(y-1)*(f[7]&128?-1:1)
   t.kt=x&&y?Math.round(Math.hypot(east,north)*(sub===2?4:1)):null
   t.track=t.kt?mod(Math.atan2(east,north)*180/Math.PI,360):null
   const rate=((f[8]&7)<<6)|(f[9]>>2)
   t.fpm=rate?(rate-1)*64*(f[8]&8?-1:1):null
   t.velocity=time
  }else return true
  t.seen=time
  this.targets.set(id,t)
  return true
 }
 snapshot(now){
  const list=[]
  for(const [id,t] of this.targets){
   if(now-t.seen>=60000){this.targets.delete(id);continue}
   const {name,seen}=t
   const item={id,name,seen,emitter:t.emitter}
   if(now-t.squawkTime<30000)item.squawk=t.squawk
   if(now-t.fix<15000)Object.assign(item,{pos:t.pos,fix:t.fix})
   if(now-t.altTime<15000)item.ft=t.ft
   if(now-t.velocity<15000)Object.assign(item,{kt:t.kt,track:t.track,fpm:t.fpm})
   list.push(item)
  }
  return list
 }
}

export class Demodulator {
 tail=new Uint8Array()
 push(bytes,accept){
  // 16 preamble samples + two per data bit. Preserve incomplete packets and half samples.
  const raw=new Uint8Array(this.tail.length+bytes.length)
  raw.set(this.tail);raw.set(bytes,this.tail.length)
  const p=new Uint16Array(raw.length>>1)
  for(let i=0;i<p.length;i++)p[i]=Math.abs(raw[2*i]-127.5)+Math.abs(raw[2*i+1]-127.5)
  let i=0
  for(;i+240<=p.length;i++){
   if(p[i]<=p[i+1]||p[i+2]<=p[i+3]||p[i+7]<=p[i+6]||p[i+9]<=p[i+8])continue
   const peak=p[i]+p[i+2]+p[i+7]+p[i+9]
   const floor=p[i+4]+p[i+5]+p[i+11]+p[i+12]+p[i+13]+p[i+14]
   if(peak<floor+12)continue
   const f=new Uint8Array(14)
   for(let bit=0,k=i+16;bit<112;bit++,k+=2){
    if(p[k]>p[k+1])f[bit>>3]|=128>>(bit&7)
    if(bit===4&&f[0]!==136)break
   }
   if((f[0]>>3)===17&&accept(f))i+=239
  }
  this.tail=raw.slice(i*2)
 }
}
