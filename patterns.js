// Runway coordinates in NM. Positive x follows takeoff, positive y faces downwind.
export function circuit(end,field,options){
 const {a,b}=end,lat=(a[1]+b[1])/2,lon=(b[0]+a[0])/2
 const k=60*Math.cos(lat*Math.PI/180),dx=(b[0]-a[0])*k,dy=(b[1]-a[1])*60
 const len=Math.hypot(dx,dy),u=dx/len,v=dy/len,h=len/2
 const {right,width:w,tpa,entry,exit,join,leave}=options
 const side=right?-1:1,alt=field+tpa,X=h+w
 const pt=(x,y,z=alt)=>({lon:lon+(x*u-y*v*side)/k,lat:lat+(x*v+y*u*side)/60,ft:z})
 const roll=[pt(-h,0,field),pt(h,0,field+tpa*.25)]
 const corners=[pt(X,0,field+tpa*.75),pt(X,w),pt(-X,w),pt(-X,0,field+tpa*.5),pt(-h,0,field)]
 // Interpolate the join or break along the circuit by traveled distance.
 function split(f){
  let d=f*(3*w+2*X)
  for(const [i,n] of [w,2*X,w,w].entries()){
   if(d<n||i===3){
    const p=corners[i],q=corners[i+1],t=Math.min(1,d/n)
    return [i,Object.fromEntries(['lon','lat','ft'].map(key=>[key,p[key]+t*(q[key]-p[key])]))]
   }
   d-=n
  }
 }
 const x=(1-2*join)*X*.9
 let arrival,departure
 if(entry==='custom'){
  const [i,p]=split(join)
  arrival=[p,...corners.slice(i+1)]
 }else{
  const lead=Math.max(.8,w)
  const inbound=[pt(x+lead,w+lead),pt(x,w)]
  if(entry==='direct')arrival=[pt(x,-w),pt(x,w)]
  else if(entry==='overhead'){
   const clear=Math.max(2.2,w+lead+1)
   arrival=[pt(0,-w,alt+500),pt(0,0,alt+500),pt(0,clear,alt+500),
    pt(.7,clear+.7,alt+300),pt(Math.max(1.4,x+lead+.7),clear,alt),...inbound]
  }else arrival=inbound
  arrival.push(...corners.slice(2))
 }
 if(exit==='custom'){
  const [i,p]=split(leave)
  departure=[...roll,...corners.slice(0,i+1),p]
 }else{
  const turn=h+w*(.6+leave*2)
  departure=[...roll,pt(turn,0)]
  if(exit==='away')departure.push(pt(turn+w,-w))
 }
 return {arrival,departure}
}
export function segment(a,b,out,inbound,leg){
 const direct=leg(a,b)
 if(!out&&!inbound)return direct
 const shape=[...(out||[{...a,ft:null}]),...(inbound||[{...b,ft:null}])]
 const cruise=(out?.length||1)-1
 const parts=shape.slice(1).map((p,i)=>leg(shape[i],p))
 const nm=parts.reduce((s,p)=>s+p.nm,0)
 return {dir:parts[cruise].dir,nm,extra:nm-direct.nm,parts,shape,cruise}
}

const entries={angle:'45° to downwind',direct:'Direct to downwind',overhead:'Overhead +500 ft → 45°',custom:'Choose circuit position'}
const exits={straight:'Straight out',away:'45° away from pattern',custom:'Choose circuit position'}
const clamp=(n,f,min=0,max=1)=>Number.isFinite(n)?Math.min(max,Math.max(min,n)):f
export function patterns(getRoute,lookup,leg,render,load,esc){
 const toggle=document.querySelector('#patterns'),box=document.querySelector('#waypoints')
 let data,loading,states=new WeakMap()
 function state(a){
  if(!states.has(a))states.set(a,{})
  return states.get(a)
 }
 function field(a){
  const airport=lookup.get(a.code)
  if(!airport||a.aid||airport.closed||leg(a,airport).nm>.05)return
  const site=data?.[a.code],s=state(a)
  if(!site?.ends?.length)return {}
  const end=site.ends.find(e=>e.id===s.runway)||site.ends[0]
  return {site,end,options:{
   right:s.side==='R'||(s.side!=='L'&&end.flag==='Y'),
   tpa:clamp(s.tpa,site.tpa||1000,100,10000),width:clamp(s.width,1,.5,3),
   entry:Object.hasOwn(entries,s.entry)?s.entry:'angle',exit:Object.hasOwn(exits,s.exit)?s.exit:'straight',
   join:clamp(s.join,.5),leave:clamp(s.leave,.25)
  }}
 }
 function paths(route){
  const stops=route.map(a=>{
   if(!toggle.checked||state(a).overfly)return
   const f=field(a)
   if(f?.end)return circuit(f.end,f.site.ft,f.options)
  })
  return route.slice(1).map((a,i)=>segment(route[i],a,stops[i]?.departure,stops[i+1]?.arrival,leg))
 }
 function controls(a,i,n){
  if(!toggle.checked)return ''
  const f=field(a)
  if(!f)return ''
  const {site,end,options:o}=f,s=state(a)
  if(!end)return '<small class="pattern">'+(loading?'Loading runway data…':'No pattern data · overfly only')+'</small>'
  const select=(label,key,choices,v)=>'<label>'+label+'<select data-p="'+key+'">'+choices.map(([k,t])=>'<option value="'+esc(k)+'" '+(k===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>'
  const slider=(label,key,v,min=0,max=1)=>'<label>'+label+'<output>'+(key==='width'?v.toFixed(2)+' NM':Math.round(100*v)+'%')+'</output><input type="range" min="'+min+'" max="'+max+'" step="any" data-p="'+key+'" value="'+v+'"></label>'
  const dir=end.flag==='Y'?'Right · FAA':end.flag==='N'?'Left · FAA':'Left · assumed'
  const text=s.overfly?'Overfly only':'RW '+esc(end.id)+' · '+(o.right?'Right':'Left')+' · '+o.tpa+' ft AGL'
  let html='<details class="pattern" data-stop="'+i+'" '+(s.open?'open':'')+'><summary>'+text+'</summary><label><input type="checkbox" data-p="overfly" '+(s.overfly?'checked':'')+'> Overfly only</label>'
  if(!s.overfly){
   html+='<button class="patternZoom" data-zoom="'+i+'">View pattern</button>'
   html+=select('Runway','runway',site.ends.map(e=>[e.id,'RW '+e.id]),end.id)+
    (end.estimated?'<small>Estimated axis from runway number and field center</small>':'')+
    select('Traffic', 'side',[['auto',dir],['L','Left override'],['R','Right override']],s.side||'auto')+
    '<label>Altitude · ft AGL <input data-p="tpa" type="number" min="100" max="10000" value="'+o.tpa+'"></label><small>'+(s.tpa!=null?'Override':site.tpa?'FAA':'Assumed')+' · '+(site.ft+o.tpa)+' ft MSL</small>'+
    slider('Spacing','width',o.width,.5,3)
   if(i)html+=select('Entry','entry',Object.entries(entries),o.entry)+slider(o.entry==='custom'?'Crosswind → final':'Early → late downwind','join',o.join)+
    (o.entry==='overhead'?'<small>Cross midfield at '+(site.ft+o.tpa+500)+' ft MSL · descend outside pattern</small>':'')
   if(i<n-1)html+=select('Exit','exit',Object.entries(exits),o.exit)+slider(o.exit==='custom'?'Crosswind → final':'Short → long upwind','leave',o.leave)
  }
  return html+'</details>'
 }
 function activate(){
  if(toggle.checked&&!data&&!loading){
   loading=true
   load().then(d=>data=d).catch(()=>{}).finally(()=>{loading=false;render()})
  }
 }
 toggle.onchange=()=>{activate();render()}
 box.addEventListener('toggle',e=>{
  const a=getRoute()[e.target.dataset.stop]
  if(a&&box.contains(e.target))state(a).open=e.target.open
 },true)
 function change(e){
  const t=e.target,key=t.dataset.p
  if(!key)return
  const a=getRoute()[t.closest('details').dataset.stop],s=state(a)
  s.open=t.closest("details").open
  if(key==='runway')delete s.side
  s[key]=t.type==='checkbox'?t.checked:t.type==='number'?(t.value?+t.value:null):t.type==='range'?+t.value:t.value
  if(e.type==='input'){
   t.previousElementSibling.textContent=key==='width'?(+t.value).toFixed(2)+' NM':Math.round(100*t.value)+'%'
   render(true)
  }else render()
 }
 box.addEventListener('input',e=>{if(e.target.type==='range')change(e)})
 box.addEventListener('change',change)
 function restore(v){
  states=new WeakMap()
  toggle.checked=v?.enabled===true
  getRoute().forEach((a,i)=>{
   const s=v?.stops?.[i]
   if(s&&typeof s==='object')states.set(a,{...s,open:false,entry:typeof s.entry==='string'?s.entry:'angle',exit:typeof s.exit==='string'?s.exit:'straight'})
  })
  activate()
 }
 return {paths,controls,restore,active:()=>toggle.checked,
  save:()=>({enabled:toggle.checked,stops:getRoute().map(a=>{const {open,...rest}=state(a);return rest})})}
}
