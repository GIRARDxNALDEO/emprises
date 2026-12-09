import type {ViewerPoint} from './viewerTypes'

export function distanceComponents(a:ViewerPoint,b:ViewerPoint){
 const dx=b[0]-a[0],dy=b[1]-a[1],vertical=b[2]-a[2]
 const horizontal=Math.hypot(dx,dy)
 return {real:Math.hypot(horizontal,vertical),horizontal,vertical,foot:[b[0],b[1],a[2]] as ViewerPoint}
}
export function perpendicularToLine(a:ViewerPoint,b:ViewerPoint,c:ViewerPoint){
 const u=b.map((value,i)=>value-a[i])
 const size=u.reduce((sum,value)=>sum+value*value,0)
 if(size<1e-15)return null
 const t=u.reduce((sum,value,i)=>sum+value*(c[i]-a[i]),0)/size
 const foot=a.map((value,i)=>value+t*u[i]) as ViewerPoint
 return {foot,distance:distanceComponents(c,foot).real}
}
export function angleAt(a:ViewerPoint,b:ViewerPoint,c:ViewerPoint){
 const u=a.map((value,i)=>value-b[i]),v=c.map((value,i)=>value-b[i])
 const norm=Math.hypot(...u)*Math.hypot(...v)
 if(norm<1e-15)return null
 const cosine=u.reduce((sum,value,i)=>sum+value*v[i],0)/norm
 return Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI
}
export const midpoint=(a:ViewerPoint,b:ViewerPoint)=>a.map((value,i)=>(value+b[i])/2) as ViewerPoint
