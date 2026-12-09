import {Vector3,Ray} from 'three'
import type {ViewerPoint} from './viewerTypes'

export type SnapSample={point:ViewerPoint;depth:number;pixels:number}
export function snapFront(samples:SnapSample[],tolerance:number,ray:Ray){
 if(!samples.length)return null
 const ordered=samples.slice().sort((a,b)=>a.depth-b.depth)
 const gap=tolerance*.55
 let start=0,end=1
 while(end<ordered.length){
  if(ordered[end].depth-ordered[start].depth<=gap){end++;continue}
  if(end-start>=3||ordered[start].pixels<2)break
  start=end;end++
 }
 const cluster=ordered.slice(start,end)
 const best=cluster.reduce((p,n)=>n.pixels<p.pixels?n:p)
 if(cluster.length<4)return {point:best.point,surface:false}
 const anchor=new Vector3(...best.point),centroid=new Vector3()
 let weights=0
 const vectors=cluster.map(row=>{
  const vector=new Vector3(...row.point),weight=1/(1+row.pixels)
  centroid.addScaledVector(vector,weight);weights+=weight
  return vector
 })
 centroid.divideScalar(weights)
 let far=new Vector3()
 for(const vector of vectors){
  const delta=vector.clone().sub(anchor)
  if(delta.lengthSq()>far.lengthSq())far=delta
 }
 let normal=new Vector3()
 for(const vector of vectors){
  const cross=new Vector3().crossVectors(far,vector.clone().sub(anchor))
  if(cross.lengthSq()>normal.lengthSq())normal=cross
 }
 if(normal.length()<tolerance*tolerance*.008)return {point:best.point,surface:false}
 normal.normalize()
 const residuals=vectors.map(p=>Math.abs(p.clone().sub(centroid).dot(normal))).sort((a,b)=>a-b)
 const incidence=ray.direction.dot(normal)
 if(Math.abs(incidence)<.28||residuals[Math.floor(residuals.length*.75)]>tolerance*.18)return {point:best.point,surface:false}
 const distance=centroid.clone().sub(ray.origin).dot(normal)/incidence
 const snapped=ray.at(distance,new Vector3())
 if(snapped.distanceTo(anchor)>tolerance*.8)return {point:best.point,surface:false}
 return {point:snapped.toArray() as ViewerPoint,surface:true}
}
