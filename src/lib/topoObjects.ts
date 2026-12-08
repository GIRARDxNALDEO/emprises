import {defaultCode, minVertices, type TopoCoding} from './topoCodes'
import type {TopoPoint} from './topoOffline'

export type TopoObject = {points:TopoPoint[]; coding:TopoCoding}
export function codingFor(point: TopoPoint): TopoCoding {
 return point.coding ?? {definition:defaultCode(point.code) ?? {
  code:point.code,label:point.code,family:'Topo',geometry:point.group_id?'line':'point',
  color:'#478f99',layer:'TOPO_'+point.code.replace(/[^A-Z0-9_]/gi,'_')
 },dn:null,rotation:0}
}
export function topoObjects(points: TopoPoint[]): TopoObject[] {
 const groups = new Map<string,TopoPoint[]>()
 for(const point of points){
  const key=point.group_id??point.id
  const group=groups.get(key)
  if(group) group.push(point)
  else groups.set(key,[point])
 }
 return [...groups.values()].map(group=>{
  group.sort((a,b)=>(a.vertex_no??1)-(b.vertex_no??1))
  return {points:group,coding:codingFor(group[0])}
 })
}
export function hasGeometry(object: TopoObject) {
 const {points,coding:{definition:{geometry}}}=object
 const count=points.length
 return count>=minVertices(geometry) && (geometry!=='pair'||count===2) &&
  points.every((p,i)=>!p.group_id || p.vertex_no===i+1)
}

/** The two diagonal corners define an axis-aligned enclosure in the displayed grid. */
export function oppositeCorners<T extends {x:number;y:number}>(a:T,b:T){
 return [{x:a.x,y:a.y},{x:b.x,y:a.y},{x:b.x,y:b.y},{x:a.x,y:b.y}]
}
