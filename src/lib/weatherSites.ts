import type {ZoneJson} from './exports'

import {flightLineSegments,isPosition,wrapLongitude} from './flightLine'

type Site={id:string;label:string;lat:number;lon:number}

function lineMiddle(coordinates:unknown):{lat:number;lon:number}|null{
 const {segments,total}=flightLineSegments(coordinates)
 let remaining=total/2
 for(const {a,b,length} of segments){
  if(remaining<=length){
   const ratio=remaining/length
   return {lat:a[1]+(b[1]-a[1])*ratio,lon:wrapLongitude(a[0]+wrapLongitude(b[0]-a[0])*ratio)}
  }
  remaining-=length
 }
 return null
}

export function weatherSites(zones:ZoneJson[]):Site[]{
 const lines:Site[]=[]
 let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity
 for(const zone of zones){
  const g=zone.geometry
  if(g.type==='LineString'){
   const point=lineMiddle(g.coordinates)
   if(point)lines.push({id:'line:'+zone.id,label:'Milieu du tracé · '+zone.name,...point})
  }else if(g.type==='Polygon'||g.type==='MultiPolygon'){
   const polygons=(g.type==='Polygon'?[g.coordinates]:g.coordinates) as number[][][][]
   for(const polygon of polygons)for(const p of polygon[0]??[]){
    if(!isPosition(p))continue
    west=Math.min(west,p[0]);east=Math.max(east,p[0]);south=Math.min(south,p[1]);north=Math.max(north,p[1])
   }
  }
 }
 return Number.isFinite(west)?[{id:'surfaces',label:'Centre des emprises surfaciques',lon:(west+east)/2,lat:(south+north)/2},...lines]:lines
}
