import {projectTopo,type HorizontalCrs} from './topoGeodesy'
import {hasGeometry,topoObjects} from './topoObjects'
import type {TopoPoint} from './topoOffline'

export function networkNote(tampon:string,fil:string,note:string){
 const number=(s:string)=>/^[+-]?\d+(?:[.,]\d+)?$/.test(s.trim())?Number(s.replace(',','.')):NaN
 const a=number(tampon),b=number(fil)
 if(!Number.isFinite(a)||!Number.isFinite(b)||a<b)return null
 const fmt=(n:number)=>n.toFixed(2).replace('.',',')
 const rest=note.split(/\r?\n/).filter(line=>!/^\s*(Z tampon|Z fil d’eau|Prof\.)\s*:/.test(line))
 return [...rest.filter(Boolean),'Z tampon : '+fmt(a)+' m','Z fil d’eau : '+fmt(b)+' m','Prof. : '+fmt(a-b)+' m'].join('\n')
}

export function topoPlanNotes(points:TopoPoint[],crs:HorizontalCrs){
 return topoObjects(points).flatMap(object=>{
  const {points:vertices,coding:{definition,dn}}=object,p=vertices[0]
  const complete=hasGeometry(object),geometry=definition.geometry
  const lines=p.description?.trim().split(/\r?\n/).map(line=>line.trim()).filter(Boolean)??[]
  if(!lines.length&&!(complete&&(geometry==='polygon'||geometry==='line')))return []
  const anchor=geometry==='polygon'&&complete?
   {lat:vertices.reduce((n,v)=>n+v.lat,0)/vertices.length,lon:vertices.reduce((n,v)=>n+v.lon,0)/vertices.length}:p
  if(complete&&geometry==='polygon'&&crs!=='EPSG:4326'){
   const projected=vertices.map(v=>projectTopo(v.lon,v.lat,crs)),origin=projected[0]
   const area=Math.abs(projected.reduce((n,a,i)=>{
    const b=projected[(i+1)%projected.length]
    return n+(a.x-origin.x)*(b.y-origin.y)-(b.x-origin.x)*(a.y-origin.y)
   },0))/2
   lines.push(area.toLocaleString('fr-FR',{maximumFractionDigits:2})+' m²')
  }
  return [{anchor,point:p,title:definition.label+(dn?' · DN '+dn:''),color:definition.color,lines,inline:geometry==='polygon'&&!p.description?.trim()}]
 })
}
