const mix=(a,b,k)=>a+(b-a)*k, clamp=x=>Math.max(0,Math.min(1,x))
export function render(h,p,z,y){
 const meters=40075016.686/2**(z+8)/Math.cosh(Math.PI*(1-2*(y+.5)/2**z))
 for(let i=0;i<65536;i++){
    const a=i%256,b=i>>8
    const dx=(h[i+(a<255?1:0)]-h[i-(a?1:0)])/(meters*(a&&a<255?2:1))
    const dy=(h[i+(b<255?256:0)]-h[i-(b?256:0)])/(meters*(b&&b<255?2:1))
    const gradient=Math.hypot(dx,dy)
    const l=(.74+1.22*dx+1.02*dy)/Math.sqrt(1+gradient**2*5)
    let shade=(l-.74)*78
    let pine=clamp((h[i]-1400)/430)*clamp((2850-h[i])/600)
    let rock=clamp((h[i]-2220)/700+gradient*.34)
    p[i*4]=mix(238-57*pine,228,rock)+shade
    p[i*4+1]=mix(228-25*pine,225,rock)+shade*.91
    p[i*4+2]=mix(203-34*pine,214,rock)+shade*.76
    p[i*4+3]=255
 }
}

// Uniform samples, harmonic tangent on each monotone run, zero at extrema.
export const tangent=(a,b)=>a*b>0?2*a*b/(a+b):0
export function cubic(a,b,c,d,t){
 const m=tangent(b-a,c-b),n=tangent(c-b,d-c)
 return b+t*(m+t*(3*(c-b)-2*m-n+t*(m+n-2*(c-b))))
}
