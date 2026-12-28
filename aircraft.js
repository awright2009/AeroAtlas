// All SVG geometry is fixed. Radio data only selects an icon and never becomes markup.
const shapes={
 plane:['Aircraft','M20 2 Q23 4 23 15 L37 22 V25 L23 22 L22 32 L28 36 V38 L20 36 L12 38 V36 L18 32 L17 22 L3 25 V22 L17 15 Q17 4 20 2Z'],
 single:['Single-engine prop','M17 7 H23 L24 13 L37 14 Q39 15 37 20 L23 20 L21.5 32 L27 33 V37 L20 36 L13 37 V33 L18.5 32 L17 20 H3 Q1 15 3 14 L16 13Z M12 4 H28 V5.5 H12Z M19 3 H21 V8 H19Z'],
 twin:['Multi-engine prop','M20 4 Q23 6 23 15 L37 17 V22 L23 21 L22 32 L28 34 V37 H12 V34 L18 32 L17 21 L3 22 V17 L17 15 Q17 7 20 4Z M9 9 H13 V23 L11 26 L9 23Z M27 9 H31 V23 L29 26 L27 23Z M6 6 H16 V7.5 H6Z M24 6 H34 V7.5 H24Z'],
 jet:['Single-engine jet','M20 1 Q23 6 23 14 L36 26 V29 L23 24 L22 30 L28 35 V38 L20 35 L12 38 V35 L18 30 L17 24 L4 29 V26 L17 14 Q17 6 20 1Z M17 33 H23 V38 H17Z','M20 10 V16 M20 31 V37'],
 jets:['Multi-engine jet','M20 1 Q23 3 23 14 L38 23 V26 L23 21 L22 32 L29 36 V39 L20 37 L11 39 V36 L18 32 L17 21 L2 26 V23 L17 14 Q17 3 20 1Z M9 13 Q11 12 13 13 V22 H9Z M27 13 Q29 12 31 13 V22 H27Z','M9 15 H13 M27 15 H31'],
 rotor:['Rotorcraft','M20 5 Q27 7 25 19 L22 24 L21 35 H26 V37 H14 V35 H19 L18 24 L15 19 Q13 7 20 5Z M6 3 L34 29 L33 31 L5 5Z M34 3 L6 29 L7 31 L35 5Z','M18 16 H22'],
 glider:['Glider','M20 6 L22 14 L39 16 V18 L21 17 L20.8 32 L26 33 V35 H14 V33 L19.2 32 L19 17 L1 18 V16 L18 14Z'],
 balloon:['Balloon','M20 3 C2 3 5 20 16 28 H24 C35 20 38 3 20 3Z M17 31 H23 V36 H17Z','M20 4 Q11 13 19 27 M20 4 Q29 13 21 27'],
 light:['Light aircraft','M20 4 L23 14 L37 15 V20 H22 L21 32 L27 34 V36 H13 V34 L19 32 L18 20 H3 V15 L17 14Z'],
 large:['Large aircraft','M20 1 Q24 3 24 14 L39 22 V26 L24 22 L22 32 L30 37 V39 L20 37 L10 39 V37 L18 32 L16 22 L1 26 V22 L16 14 Q16 3 20 1Z']
}
const classes=['plane','single','twin','jet','jets','rotor','glider','balloon']
export function aircraftType(t,registry){
 if(registry&&/^A[0-9A-F]{5}$/.test(t.id)){
  const n=parseInt(t.id.slice(1),16)
  const key=classes[(registry.charCodeAt(n>>1)>>((n&1)*4))&15]
  if(key&&key!=='plane')return key
 }
 // Type code and category together identify only broad emitter classes.
 return ({25:'glider',26:'balloon',33:'light',35:'large',36:'large',37:'large',39:'rotor'})[t.emitter]||'plane'
}
export const typeName=key=>shapes[key][0]
export function silhouette(key){
 const [name,path,detail]=shapes[key]
 return `<svg viewBox="0 0 40 40" role="img" aria-label="${name}" fill="currentColor" stroke-linejoin="round"><path d="${path}" stroke="#0a2037" stroke-width="3" paint-order="stroke"/><path d="${path}"/>${detail?'<path d="'+detail+'" stroke="#10334a" stroke-width="1.6" fill="none"/>':''}</svg>`
}
