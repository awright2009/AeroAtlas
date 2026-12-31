import assert from 'node:assert/strict'
import {sharing} from '../sharing.js'
const fields={},sockets=[],callbacks={}
let now=0,available=false
globalThis.location={host:'atlas.test'}
globalThis.document={hidden:false,addEventListener:(k,f)=>callbacks[k]=f}
globalThis.addEventListener=document.addEventListener
globalThis.performance={now:()=>now}
globalThis.fetch=async(_,opts)=>{
 assert.match(opts.headers['X-Atlas-Session'],/^[a-f0-9]{32}$/)
 return {ok:true,json:async()=>available}
}
globalThis.WebSocket=class {
 constructor(url){this.url=url;this.sent=[];sockets.push(this)}
 open(){this.readyState=1;this.onopen()}
 send(text){this.sent.push(text)}
 close(){this.closed=true;this.onclose()}
}
const box={querySelector:k=>fields[k]??={checked:true}}
const client=sharing(box,()=>{})
await new Promise(resolve=>setImmediate(resolve))
assert.equal(sockets.length,0)
function fix(ms,x){
 now=ms
 client.observe([{id:'ABC123',fix:now,pos:[x,33],squawk:'0155'}])
}
fix(0,-97);fix(2000,-96.999)
assert.equal(sockets.length,1)
const [up]=sockets
assert(up.url.endsWith('/upload'))
up.open()
fix(2500,-96.998);fix(3000,-96.997);fix(3600,-96.996)
assert.equal(up.sent.length,3)
assert.equal(JSON.parse(up.sent[1])[9],'0155')
available=true
callbacks.visibilitychange()
await new Promise(resolve=>setImmediate(resolve))
const down=sockets[1]
assert(down.url.endsWith('/watch'))
down.open()
assert.equal(down.sent[0],up.sent[0])
fields['.rxWatch'].checked=false
fields['.rxWatch'].onchange()
assert(down.closed&&!up.closed)
fix(4800,-50)
assert(up.closed)
callbacks.pagehide()
console.log('Idle check, separate sockets, one-second upload pacing, withdrawal and invalid group passed')
