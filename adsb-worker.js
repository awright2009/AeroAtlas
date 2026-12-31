import {Demodulator,Traffic} from './adsb.js?v=live1'
const traffic=new Traffic()
let demod=new Demodulator(),last=0,report=0
self.onmessage=({data:{buffer,time}})=>{
 if(time-last>500)demod=new Demodulator()
 last=time
 demod.push(new Uint8Array(buffer),frame=>traffic.accept(frame,time))
 if(time-report>=500){
  report=time
  self.postMessage({frames:traffic.frames,targets:traffic.snapshot(time)})
 }else self.postMessage(null)
}
