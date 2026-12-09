import {DxfWriter,PolylineFlags,Units,point3d} from '@tarikjabiri/dxf'
import {downloadText} from './exports'
import {polygonMetrics} from './viewerGeometry'
import type {ViewerDrawing,ViewerPoint,ViewerUnit} from './viewerTypes'

const units=(unit:ViewerUnit)=>unit==='m'?Units.Meters:unit==='ft'?Units.Feet:Units.Unitless
const vertices=(points:ViewerPoint[])=>points.map(p=>({point:point3d(...p)}))
const layerName=(layer:string)=>layer.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/[^\w-]/g,'_').slice(0,40)||'DESSIN'
export function drawingDxf(drawings:ViewerDrawing[], origin:ViewerPoint, unit:ViewerUnit){
 const writer=new DxfWriter()
 writer.setUnits(units(unit))
 const layers=new Set<string>()
 const options=(name:string)=>{
  if(!layers.has(name)){layers.add(name);writer.addLayer(name,7,'Continuous')}
  return {layerName:name}
 }
 for(const item of drawings){
  const name=layerName(item.layer),layer=options(name)
  const world=item.vertices.map(v=>v.map((n,i)=>n+origin[i]) as ViewerPoint)
  const closed=item.kind==='polygon'
  if(item.kind==='point')writer.addPoint(...world[0],layer)
  else writer.addPolyline3D(vertices(world),{...layer,flags:PolylineFlags.Polyline3D|(closed?PolylineFlags.Closed:0)})
  const numbering=item.vertexMatricules??(item.matricule?[item.matricule]:[])
  if(item.kind==='point'||numbering.length){
   const height=unit==='ft'?.65:.2
   world.forEach(([x,y,z],i)=>{
    if(numbering[i])writer.addText(point3d(x+height*.65,y+height*.28,z),height,numbering[i].replace(/[\r\n\\]/g,' '),options('MAT'))
    writer.addText(point3d(x+height*.65,y-height*1.12,z),height,z.toFixed(3),options('ALTI'))
    if(i===0&&item.code)writer.addText(point3d(x+height*.65,y-height*2.52,z),height,item.code.replace(/[\r\n\\]/g,' '),options('CODES'))
   })
  }
  if(closed){
   const faces=polygonMetrics(item.vertices)?.faces??[]
   if(faces.length){
    const faceLayer=options(name+'_FACES')
    for(const [i,j,k] of faces){
     const a=point3d(...world[i]),b=point3d(...world[j]),c=point3d(...world[k])
     writer.add3dFace(a,b,c,c,faceLayer)
    }
   }
  }
  if(item.label){
   const text=item.label.trim().replace(/[\r\n\\]/g,' ')
   if(text)writer.addText(point3d(...world[0]),unit==='ft'?.65:.2,text,options(name+'_TEXTES'))
  }
 }
 return writer.stringify()
}
export function exportDrawingDxf(drawings:ViewerDrawing[],origin:ViewerPoint,unit:ViewerUnit){
 downloadText('digitalisation-3d.dxf',drawingDxf(drawings,origin,unit),'application/dxf')
}
export function profileDxf(entries:{distance:number;z:number}[],unit:ViewerUnit){
 const writer=new DxfWriter()
 writer.setUnits(units(unit))
 writer.setVariable('$PDMODE',{70:2})
 writer.setVariable('$PDSIZE',{40:-1})
 writer.addLayer('COUPE_POINTS',4,'Continuous')
 let low=Infinity,high=-Infinity,length=0
 for(const entry of entries){
  writer.addPoint(entry.distance,entry.z,0,{layerName:'COUPE_POINTS'})
  low=Math.min(low,entry.z);high=Math.max(high,entry.z);length=Math.max(length,entry.distance)
 }
 if(entries.length){
  const step=Math.max(.1,(high-low)*.08,length*.01),axis={layerName:'COUPE_AXES'}
  writer.addLayer(axis.layerName,8,'Continuous')
  const baseline=point3d(0,low-step,0)
  writer.addLine(baseline,point3d(length+step,low-step,0),axis)
  writer.addLine(baseline,point3d(0,high+step,0),axis)
 }
 return writer.stringify()
}

export function sectionDxf(points:Iterable<ViewerPoint>,unit:ViewerUnit,epsg:number|null){
 const writer=new DxfWriter()
 writer.setUnits(units(unit))
 writer.setVariable('$PDMODE',{70:2})
 writer.setVariable('$PDSIZE',{40:-1})
 writer.addLayer('COUPE_POINTS',4,'Continuous')
 if(epsg)writer.setVariable('$PROJECTNAME',{1:'EPSG:'+epsg})
 for(const point of points)writer.addPoint(...point,{layerName:'COUPE_POINTS'})
 return writer.stringify()
}
