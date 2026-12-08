import {DxfWriter,LWPolylineFlags,PolylineFlags,Units,point2d,point3d} from '@tarikjabiri/dxf'
import {fixedAnchorScale} from './topoCodes'
import {projectTopo,type HorizontalCrs} from './topoGeodesy'
import type {TopoPoint} from './topoOffline'
import {pointLabel,waterSurface} from './topoBathymetry'
import type {Geometry,Position} from 'geojson'
import type {TopoLayer} from './topoLayers'
import {hasGeometry,oppositeCorners,topoObjects} from './topoObjects'

import {CAD_LAYERS,type CadLayer} from './topoCadOptions'

export function buildTopoDxf(points: TopoPoint[], crs: HorizontalCrs, withNgf: boolean,
 enabled:ReadonlySet<CadLayer>=new Set(CAD_LAYERS.map(([key])=>key)), references:TopoLayer[]=[]
) {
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
 if(enabled.has('raw'))addLayer(rawLayer,'#70818c')
 const xy=(p:TopoPoint)=>projectTopo(p.lon,p.lat,crs)
 const z=(point:TopoPoint)=>withNgf?(point.z_orthometric_m??0):0

 function textAt(layer:string,color:string,x:number,y:number,height:number,text:string){
  addLayer(layer,color)
  writer.addText(point3d(x,y,height),.13,text,{layerName:layer})
 }
 for(const p of points){
  const {x,y}=xy(p), height=z(p)
  if(enabled.has('raw'))writer.addPoint(x,y,height,{layerName:rawLayer})
  if(enabled.has('mat'))textAt('MAT','#d9e3eb',x+.19,y+.13,height,pointLabel(p))
  if(enabled.has('alti')){
   const altitude=p.z_orthometric_m??p.z_ellipsoid_m
   if(altitude!==null)textAt('ALTI','#aedfae',x+.19,y-.09,height,altitude.toFixed(3)+(p.z_orthometric_m===null?' h':''))
  }
  const water=enabled.has('water')?waterSurface(p):null
  if(water){
   addLayer('EAU_SURFACE','#35d4e5')
   writer.addPoint(x,y,withNgf?(water.ngf??0):0,{layerName:'EAU_SURFACE'})
   const altitude=water.ngf??water.ellipsoid
   if(altitude!==null)textAt('ALTI_SURFACE','#35d4e5',x+.19,y-.31,withNgf?(water.ngf??0):0,altitude.toFixed(3)+(water.ngf===null?' h eau':' eau'))
  }
 }
 if(enabled.has('references')){
  function drawReference(g:Geometry,layerName:string){
   const proj=([lon,lat]:Position)=>projectTopo(lon,lat,crs)
   const line=(list:Position[],closed=false)=>{
    if(list.length<2)return
    const coords=closed&&list[0][0]===list[list.length-1][0]&&list[0][1]===list[list.length-1][1]?list.slice(0,-1):list
    writer.addLWPolyline(coords.map(coord=>{const {x,y}=proj(coord);return {point:point2d(x,y)}}),
     {layerName,flags:closed?LWPolylineFlags.Closed:LWPolylineFlags.None})
   }
   const point=(position:Position)=>{const {x,y}=proj(position);writer.addPoint(x,y,0,{layerName})}
   switch(g.type){
    case 'Point':point(g.coordinates);break
    case 'MultiPoint':g.coordinates.forEach(point);break
    case 'LineString':line(g.coordinates);break
    case 'MultiLineString':g.coordinates.forEach(l=>line(l));break
    case 'Polygon':g.coordinates.forEach(r=>line(r,true));break
    case 'MultiPolygon':g.coordinates.forEach(poly=>poly.forEach(r=>line(r,true)));break
    case 'GeometryCollection':g.geometries.forEach(item=>drawReference(item,layerName));break
   }
  }
  references.forEach((reference,index)=>{
   const name='REF_'+(index+1)+'_'+reference.label.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9_-]/gi,'_').slice(0,55)
   addLayer(name,'#9babc1')
   reference.data.features.forEach(f=>{if(f.geometry)drawReference(f.geometry,name)})
  })
 }

 for(const object of enabled.has('symbols')?topoObjects(points):[]){
  const {points:p,coding}=object
  const {code,layer,shape,geometry,color}=coding.definition
  const coords=p.map(xy)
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
