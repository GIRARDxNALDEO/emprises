import {defaultCode, minVertices, type TopoCoding} from './topoCodes'
import type {TopoPoint} from './topoOffline'

export type TopoObject = {points:TopoPoint[]; coding:TopoCoding}
export function codingFor(point: TopoPoint): TopoCoding {
 const definition=defaultCode(point.code)
 const saved=point.coding
 // The old stock T15Z snapshot reused the valve outline and DN.
 if(point.code==='T15Z'&&saved?.definition.label==='Bouche a cle Eau potable'&&saved.definition.shape?.referenceDn===125&&
  JSON.stringify(saved.definition.shape.paths.map(path=>path.points))===JSON.stringify(defaultCode('AEP_VAN')?.shape?.paths.map(path=>path.points))&&definition){
  return {...saved,definition,dn:null}
 }
 return saved ?? {definition:definition ?? {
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

export function orientPair(coding:TopoCoding, a:{x:number;y:number}, b:{x:number;y:number}){
 const shape=coding.definition.shape
 if(!shape?.anchors||shape.anchors.length!==2)return null
 const [[x,y],[u,v]]=shape.anchors
 const sx=u-x,sy=v-y,den=sx*sx+sy*sy
 const dx=b.x-a.x,dy=b.y-a.y
 if(den===0||!(dx||dy))return null
 const real=(dx*sx+dy*sy)/den,imaginary=(dy*sx-dx*sy)/den
 return shape.paths.map(path=>({...path,points:path.points.map(([px,py])=>({
  x:a.x+real*(px-x)-imaginary*(py-y),y:a.y+imaginary*(px-x)+real*(py-y)
 }))}))
}
