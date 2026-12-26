// Operator-only bulk import. No part of the web server invokes this program.
const fs=require('node:fs'),path=require('node:path')
const {pipeline}=require('node:stream/promises')
const root=process.argv[2]
if(!root)throw Error('Usage: node import-world.cjs LIBRARY')
const dir=path.resolve(root,'data'),file=path.join(dir,'world.mbtiles')
const note=msg=>fs.appendFileSync(file+'.log',new Date().toISOString()+' '+msg+'\n')
async function main(){
 if(fs.existsSync(file))return
 const prefix='https://btrfs.openfreemap.com/'
 if(!fs.existsSync(file+'.source')){
  const index=await (await fetch(prefix+'files.txt')).text()
  const release=index.trim().split(/\r?\n/).filter(s=>/^areas\/planet\/\d+_\d+_pt\/tiles\.mbtiles$/.test(s)).sort().pop()
  if(!release)throw Error('No release')
  fs.writeFileSync(file+'.source',release,{flag:'wx'})
 }
 const url=prefix+fs.readFileSync(file+'.source','utf8'),partial=file+'.part'
 let failures=0,total,last=-1
 note(url)
 while(true){
  const pos=fs.existsSync(partial)?fs.statSync(partial).size:0
  if(pos===total)break
  const disk=fs.statfsSync(dir)
  if(disk.bavail*disk.bsize<3*1024**3)throw Error('Free space reserve reached')
  try{
   const r=await fetch(url,{headers:{Range:'bytes='+pos+'-'+Math.min(pos+64*1024**2-1,(total||Infinity)-1)},signal:AbortSignal.timeout(600000)})
   const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range'))
   if(r.status!==206||!m||+m[1]!==pos||+m[2]-pos>=64*1024**2||total&&total!==+m[3]){
    await r.body?.cancel()
    throw Error('Invalid range '+r.status)
   }
   total=+m[3]
   if(Math.floor(pos/1024**3)!==last){last=Math.floor(pos/1024**3);note(pos+' / '+total)}
   await pipeline(r.body,fs.createWriteStream(partial,{flags:'a'}))
   if(fs.statSync(partial).size!==+m[2]+1)throw Error('Incomplete block')
   failures=0
  }catch(e){
   note(e.message)
   if(++failures>=6)throw e
   await new Promise(resolve=>setTimeout(resolve,30000*failures))
  }
 }
 const fd=fs.openSync(partial,'r'),header=Buffer.alloc(16)
 fs.readSync(fd,header,0,16,0);fs.closeSync(fd)
 if(header.toString()!=='SQLite format 3\0')throw Error('Invalid SQLite header')
 fs.renameSync(partial,file);note('Complete')
}
main().catch(e=>{note(e.message);process.exitCode=1})