import type {ViewerCut,ViewerPoint} from './viewerTypes'

export type PreparedCut={box:ViewerCut;cos:number;sin:number}
export function prepareCuts(cuts:ViewerCut[]):PreparedCut[]{
 return cuts.filter(c=>c.enabled).map(box=>({box,cos:Math.cos(box.yaw),sin:Math.sin(box.yaw)}))
}
export function inCut(x:number,y:number,z:number,{box,cos,sin}:PreparedCut){
 const dx=x-box.center[0],dy=y-box.center[1]
 return Math.abs(dx*cos+dy*sin)<=box.size[0]/2+1e-6&&Math.abs(dy*cos-dx*sin)<=box.size[1]/2+1e-6
  &&Math.abs(z-box.center[2])<=box.size[2]/2+1e-6
}
export function inCuts(x:number,y:number,z:number,cuts:PreparedCut[]){
 return cuts.length===0||cuts.some(cut=>inCut(x,y,z,cut))
}
export function cutAxis(yaw:number,axis:number):ViewerPoint{
 if(axis===2)return [0,0,1]
 const angle=yaw+axis*Math.PI/2
 return [Math.cos(angle),Math.sin(angle),0]
}
export function resizeCutFace(cut:ViewerCut,axis:number,side:number,delta:number):ViewerCut{
 const previous=cut.size[axis]
 const next=Math.max(.005,previous+side*delta)
 const movement=(next-previous)*side/2
 const vector=cutAxis(cut.yaw,axis)
 const size=[...cut.size] as ViewerPoint
 size[axis]=next
 return {...cut,size,center:cut.center.map((v,i)=>v+vector[i]*movement) as ViewerPoint}
}
export function readCuts(value:unknown):ViewerCut[]{
 if(!Array.isArray(value))return []
 const vector=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
 return value.slice(0,100).filter(c=>c&&typeof c.id==='string'&&typeof c.name==='string'&&typeof c.enabled==='boolean'&&
  vector(c.center)&&vector(c.size)&&c.size.every((x:number)=>x>0)&&Number.isFinite(c.yaw)&&
  typeof c.color==='string'&&/^#[a-f0-9]{6}$/i.test(c.color)&&c.opacity>=0&&c.opacity<=1)
}
