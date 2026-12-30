// Letter landscape, in points. Each sheet shares its last fix with the next.
const columns=[
 ['ALT',36,'IAS'],['WIND °T / kt',49,'OAT °C'],['TAS',32,'CAS'],
 ['TC',30],['WCA',33],['TH',30],['VAR',33],['MH',30],['DEV',28],['CH',30],
 ['NM',33,'Left'],['GS',29,'Actual'],['ETE',32,'ATE'],['ETA Z',40,'ATA'],['GAL',33,'Left']
]
const navy='#123052',blue='#145ca5',teal='#006d70',ink='#142b41',muted='#44627e'
const pale='#e5effa',mint='#dff4ef',rule='#9bb3ca',white='#fff'
const left=84,pitch=42,fixY=j=>133+pitch*j
const right=left+columns.reduce((x,c)=>x+c[1],0)

export function sheets(esc,route,lines,p,departure,utc,issues,total){
 const pages=Math.max(1,Math.ceil(lines.length/8))
 const start=route[0]?.code,end=route.at(-1)?.code
 return Array.from({length:pages},(_,page)=>{
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 744 562" font-family="Arial, sans-serif">'
  function rect(x,y,w,h,color){
   svg+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+color+'"/>'
  }
  function line(x,y,x2,y2,color=rule,width=.55){
   svg+='<path d="M'+x+' '+y+'L'+x2+' '+y2+'" stroke="'+color+'" stroke-width="'+width+'"/>'
  }
  function text(x,y,value,size=8,color=ink,bold=false,anchor='middle',width=0){
   if(value==null||value==='')return
   const s=String(value)
   const fit=width&&s.length*size*.6>width?' textLength="'+width+'" lengthAdjust="spacingAndGlyphs"':''
   svg+='<text x="'+x+'" y="'+y+'" dominant-baseline="central" text-anchor="'+anchor+'" font-size="'+size+'" fill="'+color+'" font-weight="'+(bold?700:400)+'"'+fit+'>'+esc(s)+'</text>'
  }
  rect(0,0,744,28,navy)
  rect(0,0,5,28,'#27c9af')
  text(14,14,'AEROATLAS',11,'#7ce5d5',true,'start')
  text(100,14,'VFR NAVIGATION LOG',13,white,true,'start')
  text(646,14,(start||'')+'  →  '+(end||''),12,white,true,'end',295)
  text(700,14,'SHEET  '+(page+1)+' / '+pages,9,white,true)
  rect(0,28,744,30,pale)
  const fields=[[8,'AIRCRAFT',p.name,155],[175,'REGISTRATION','',100],[290,'LOCAL DEPARTURE',[departure.date,departure.time,departure.zone].filter(Boolean).join(' '),248],[550,'TIME OFF  /  UTC',utc==null?'':new Date(utc).toISOString().slice(11,16)+' Z',80],[650,'BLOCK OUT / IN','',86]]
  for(const [x,k,v,w] of fields){
   text(x,36,k,7,muted,true,'start')
   if(v)text(x,48,v,10,navy,true,'start',w)
   else line(x,53,x+w,53,muted)
  }
  text(6,69,'NOTES',7,muted,true,'start')
  line(42,75,744,75)
  rect(0,82,left,30,navy)
  text(42,92,'CHECKPOINT',8,white,true)
  text(42,103,'Fix / VOR MHz',7,white)
  let x=left
  for(const [key,w,sub] of columns){
   const color=['WCA','VAR','DEV'].includes(key)?teal:blue
   rect(x,82,w,30,color)
   text(x+w/2,sub?92:97,key,8,white,true)
   text(x+w/2,104,sub,7,white)
   line(x,82,x,112,'#bad5e8')
   x+=w
  }
  rect(left,112,right-left,21,pale)
  rect(left,469,right-left,21,pale)
  text(left+7,122,'FROM   /   '+(route[8*page]?.code||''),8,blue,true,'start',200)
  text(right-7,479,'TO   /   '+(route[Math.min(8*page+8,route.length-1)]?.code||''),8,blue,true,'end',200)
  for(let j=0;j<=8;j++){
   const i=page*8+j,y=fixY(j),fix=route[i]
   rect(0,y-21,left,42,fix?pale:'#f5f8fc')
   line(0,y-21,left,y-21,navy)
   line(9,y+16,left-9,y+16)
   text(left/2,y,fix?.code,11,navy,true,'middle',72)
   if(j===8)break
   // All primary values share the exact midpoint ordinate, independent of font metrics.
   const mid=(y+fixY(j+1))/2,l=lines[i]
   const main=l?[l.alt,l.wind>0?(l.from??'—')+' / '+l.wind:'Calm',l.tas,l.dir,l.wca,l.th,l.variation,l.mh,l.dev,l.ch,l.nm,l.gs,l.ete,l.eta,l.burn]:[]
   const aux=l?[l.ias,l.temp+' '+l.source,l.cas,,,,,,,,l.left,,,,l.remaining]:[]
   x=left
   columns.forEach(([key,w,sub],k)=>{
    const accent=['WCA','VAR','DEV'].includes(key)
    rect(x,y,w,pitch,accent?mint:j%2?'#f1f6fb':white)
    line(x,y,x,y+pitch)
    text(x+w/2,mid,main[k],9,accent?teal:ink,true,'middle',w-3)
    if(sub){
     line(x+2,mid+7,x+w-2,mid+7)
     text(x+w/2,mid+14,aux[k],7,muted,false,'middle',w-4)
    }
    x+=w
   })
   line(left,y,right,y,navy,.9)
   svg+='<path d="M'+left+' '+(mid-4)+'l5 4 -5 4Z" fill="'+blue+'"/>'
  }
  line(left,469,right,469,navy)
  line(left,112,left,490,navy)
  line(right,112,right,490,navy)
  const side=right+7,w=744-side,c=side+w/2
  function panel(top,title,items){
   rect(side,top,w,18,navy)
   text(c,top+9,title,8,white,true)
   rect(side,top+18,w,18,mint)
   text(side+24,top+27,start,8,teal,true,'middle',45)
   text(c,top+27,'DEP / ARR',7,teal,true)
   text(side+w-24,top+27,end,8,teal,true,'middle',45)
   const bottom=top+36+items.length*21
   rect(side+48,top+36,w-96,bottom-top-36,pale)
   for(const offset of [0,48,w-48,w])line(side+offset,top+36,side+offset,bottom)
   items.forEach((label,i)=>{
    const y=top+36+21*i
    text(c,y+10.5,label,7.5,navy,true)
    line(side,y+21,744,y+21)
   })
  }
  panel(82,'AIRPORT  /  ATIS',['ATIS code','Ceiling / vis','Wind','Altimeter','Approach','Runway','Time check'])
  panel(286,'RADIO  /  MHz',['ATIS','Ground','Tower','Dep / App','CTAF','FSS','UNICOM','Field elev ft'])
  const totals=[['ROUTE',total.nm+' NM'],['EN ROUTE',total.ete],['TRIP',total.trip],['TAXI',p.taxi],['RESERVE',total.reserve],['REQUIRED',total.required+' gal'],['ABOARD',p.usable+' gal']]
  totals.forEach(([k,v],i)=>{
   const x=i*106
   rect(x,490,i===6?108:106,32,i===5?teal:navy)
   text(x+9,499,k,7,'#c0e5fa',true,'start')
   text(x+9,513,v,11,white,true,'start')
  })
  text(2,532,'WCA  + right / − left     •     VAR − east / + west   •   DEV + east / − west     •     Altitude ft MSL     •     Speed kt     •     Time h:mm     •     Fuel US gal',8,navy,true,'start')
  text(2,544,'Headings apply to connecting segments. Experimental estimates. Verify before flight.',8,muted,false,'start')
  text(2,556,[...new Set(issues.map(x=>x.replace(/^Leg \d+ · /,'')))].join('  •  '),8,'#a0341c',true,'start',738)
  return '<section>'+svg+'</svg></section>'
 }).join('')
}