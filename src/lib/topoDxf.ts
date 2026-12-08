import {DxfWriter,LWPolylineFlags,PolylineFlags,Units,point2d,point3d} from '@tarikjabiri/dxf'
import {fixedAnchorScale} from './topoCodes'
import {projectTopo,type HorizontalCrs} from './topoGeodesy'
import type {TopoPoint} from './topoOffline'
import {hasGeometry,oppositeCorners,topoObjects} from './topoObjects'

export function buildTopoDxf(points: TopoPoint[], crs: HorizontalCrs, withNgf: boolean) {
 if(crs==='EPSG:4326') throw Error('Choisir une projection métrique pour le DXF.')
 if(withNgf && points.some(p=>p.vertical_datum!=='NGF-IGN69_RAF20'||p.z_orthometric_m==null)){
  throw Error('Le DXF 3D exige une altitude NGF vérifiée pour chaque point. Choisir le plan 2D pour ce levé.')
 }
 const writer=new DxfWriter()
 writer.setUnits(Units.Meters)
 const layers=new Set<string>()
 const blockNames=new Map<string,string>()
 const addLayer=(name:string,color:string)=>{
  const key=name.toUpperCase()
  if(layers.has(key))return
  const layer=writer.addLayer(name,7,'Continuous')
  layer.trueColor=parseInt(color.slice(1),16)
  layers.add(key)
 }
 const rawLayer='TOPO_POINTS_MESURES'
 addLayer(rawLayer,'#70818c')
 const xy=(p:TopoPoint)=>projectTopo(p.lon,p.lat,crs)
 const z=(point:TopoPoint)=>withNgf?(point.z_orthometric_m??0):0

 for(const object of topoObjects(points)){
  const {points:p,coding}=object
  const {code,layer,shape,geometry,color}=coding.definition
  const coords=p.map(xy)
  p.forEach((point,i)=>writer.addPoint(coords[i].x,coords[i].y,z(point),{layerName:rawLayer}))
  if(!hasGeometry(object)) continue
  addLayer(layer,color)
  const options={layerName:layer}
  if(geometry==='point'){
   const insertion=point3d(coords[0].x,coords[0].y,z(p[0]))
   if(!shape){writer.addPoint(insertion.x,insertion.y,insertion.z,options);continue}
   const shapeKey=code+JSON.stringify(shape.paths)
   let name=blockNames.get(shapeKey)
   if(!name){
    name='TOPO_'+code+'_'+(blockNames.size+1)
    blockNames.set(shapeKey,name)
    const block=writer.addBlock(name)
    for(const path of shape.paths){
     block.addLWPolyline(path.points.map(([x,y])=>({point:point2d(x,y)})),{
      layerName:'0', flags:path.closed?LWPolylineFlags.Closed:LWPolylineFlags.None,colorNumber:0
     })
    }
   }
   const scale=fixedAnchorScale(coding)
   writer.addInsert(name,insertion,{...options,scaleFactor:{x:scale,y:scale,z:1},rotationAngle:coding.rotation})
   continue
  }
  if(geometry==='pair'&&code==='MUR_LARG'){
   const length=Math.hypot(coords[1].x-coords[0].x,coords[1].y-coords[0].y)
   writer.addText(point3d((coords[0].x+coords[1].x)/2,(coords[0].y+coords[1].y)/2,(z(p[0])+z(p[1]))/2),.15,`${length.toFixed(2)} m`,options)
  }
  // With two diagonal shots the remaining chamber corners have no measured elevation.
  if(geometry==='pair'&&code==='TEL_CHB'){
   writer.addLWPolyline(oppositeCorners(coords[0],coords[1]).map(({x,y})=>({point:point2d(x,y)})),{...options,flags:LWPolylineFlags.Closed})
  }else if(withNgf){
   writer.addPolyline3D(coords.map(({x,y},i)=>({point:point3d(x,y,z(p[i]))})),{
    ...options,flags:geometry==='polygon'?PolylineFlags.Closed|PolylineFlags.Polyline3D:PolylineFlags.Polyline3D})
  }else{
   writer.addLWPolyline(coords.map(({x,y})=>({point:point2d(x,y)})),{...options,flags:geometry==='polygon'?LWPolylineFlags.Closed:LWPolylineFlags.None})
  }
 }
 return writer.stringify()
}
