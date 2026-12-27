// Eight legs per US Letter sheet. Keep actuals and radio information writable.
export function sheets(esc,route,lines,p,departure,utc,issues,total){
 const safe=x=>esc(String(x??''))
 const cell=(a,b)=>'<td rowspan="2"><div>'+safe(a)+'</div><div>'+safe(b)+'</div></td>'
 const start=route[0]?.code,end=route.at(-1)?.code
 const pages=Math.max(1,Math.ceil(lines.length/8))
 const advisory=['ATIS code','Ceiling / vis','Wind','Altimeter','Approach','Runway','Time check']
 const freq=['ATIS','Ground','Tower','Dep / App','CTAF','FSS','UNICOM','Field elev','Block out / in']
 const panel=(label,items)=>'<tr><th colspan="3">'+label+'</th></tr>'+items.map(item=>'<tr><td></td><td>'+item+'</td><td></td></tr>').join('')
 const heads=['Checkpoints|Fix','VOR|ID / MHz','Alt ft|IAS kt','Wind °T / kt|OAT °C','CAS|TAS','TC|WCA','TH|Var','MH|Dev','CH|GPH','NM|Left','GS|Act','ETE|ATE','ETA Z|ATA','Gal|Left']
 return Array.from({length:pages},(_,page)=>{
  // Each fix spans two half-rows. Start the next leg on its second half.
  // Repeat the shared checkpoint at the top of the following sheet.
  const cap='<td colspan="12" class="cap"></td>'
  const body=Array.from({length:9},(_,j)=>{
   const i=page*8+j,l=lines[i]
   const fix='<th rowspan="2">'+safe(route[i]?.code)+'</th>'+cell()
   const leg=j===8?cap:!l?cell().repeat(12):
    cell(l.alt,l.ias)+cell(l.wind>0?(l.from??'—')+' / '+l.wind:'Calm',l.temp+' '+l.source)+
    cell(l.cas,l.tas)+cell(l.dir,l.wca)+cell(l.th,l.variation)+cell(l.mh,l.dev)+cell(l.ch,l.flow)+
    cell(l.nm,l.left)+cell(l.gs)+cell(l.ete)+cell(l.eta)+cell(l.burn,l.remaining)
   return '<tr>'+fix+(j===0?cap:'')+'</tr><tr>'+leg+'</tr>'
  }).join('')
  return '<section><h1>AEROATLAS &nbsp; / &nbsp; VFR NAVIGATION LOG <span>'+safe(start)+' → '+safe(end)+' &nbsp; · &nbsp; '+(page+1)+' / '+pages+'</span></h1>'+
   '<div class="details">Aircraft &nbsp; <b>'+safe(p.name)+'</b> &nbsp; &nbsp; Registration __________________ &nbsp; &nbsp; Departure &nbsp; <b>'+safe(departure.date)+' '+safe(departure.time)+' '+safe(departure.zone)+'</b> &nbsp; Time off &nbsp; <b>'+(utc==null?'________':new Date(utc).toISOString().slice(11,16))+' Z</b></div>'+
   '<p>Notes</p><p></p><p></p><main><div><table><thead><tr>'+heads.map(h=>'<th>'+h.replace('|','<br>')+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>'+
   '<div class="totals">Route totals &nbsp; '+total.nm+' NM &nbsp; / &nbsp; '+total.ete+' ETE &nbsp; / &nbsp; '+total.trip+' gal trip &nbsp; + &nbsp; '+p.taxi+' taxi &nbsp; + &nbsp; '+total.reserve+' reserve &nbsp; = &nbsp; '+total.required+' gal required &nbsp; · &nbsp; '+p.usable+' aboard</div></div>'+
   '<table class="radio"><colgroup><col><col style="width:40%"><col></colgroup><tbody><tr><th>'+safe(start)+'</th><th>DEP / DEST</th><th>'+safe(end)+'</th></tr>'+panel('Airport & ATIS advisories',advisory)+panel('Frequencies · MHz',freq)+'</tbody></table></main>'+
   '<small>WCA + right / − left &nbsp; · &nbsp; Var and Dev + east / − west &nbsp; · &nbsp; Speeds in kt &nbsp; · &nbsp; Time h:mm &nbsp; · &nbsp; Headings apply to connecting segments. Experimental estimates. Verify before flight.</small>'+
   '<b>'+safe([...new Set(issues.map(x=>x.replace(/^Leg \d+ · /,'')))].join(' • '))+'</b></section>'
 }).join('')
}