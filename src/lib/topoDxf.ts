import {topoPlanNotes} from './topoPlanNotes'
import {DxfWriter,HatchBoundaryPaths,HatchPolylineBoundary,HatchPredefinedPatterns,pattern,LWPolylineFlags,PolylineFlags,Units,point2d,point3d} from '@tarikjabiri/dxf'
import {defaultCode,fixedAnchorScale,UNCODED} from './topoCodes'
import {projectTopo,type HorizontalCrs} from './topoGeodesy'
import type {TopoPoint} from './topoOffline'
import {pointLabel,waterSurface} from './topoBathymetry'
import type {Geometry,Position} from 'geojson'
import type {TopoLayer} from './topoLayers'
import {hasGeometry,oppositeCorners,orientPair,topoObjects} from './topoObjects'

import {CAD_LAYERS,paperMmToDrawingMetres as paper,type CadLayer} from './topoCadOptions'

export function buildTopoDxf(points: TopoPoint[], crs: HorizontalCrs, withNgf: boolean,
 enabled:ReadonlySet<CadLayer>=new Set(CAD_LAYERS.map(([key])=>key)), references:TopoLayer[]=[]
) {
 if(crs==='EPSG:4326') throw Error('Choisir une projection métrique pour le DXF.')
 if(withNgf && points.some(p=>p.vertical_datum!=='NGF-IGN69_RAF20'||p.z_orthometric_m==null)){
  throw Error('Le DXF 3D exige une altitude NGF vérifiée pour chaque point. Choisir le plan 2D pour ce levé.')
 }
 const writer=new DxfWriter()
 writer.setUnits(Units.Meters)
 writer.setVariable('$MEASUREMENT',{70:1})
 writer.setVariable('$PDMODE',{70:2})
 writer.setVariable('$PDSIZE',{40:paper(1)})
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

 function textAt(layer:string,color:string,x:number,y:number,height:number,text:string,sizeMm=2){
  addLayer(layer,color)
  writer.addText(point3d(x,y,height),paper(sizeMm),text,{layerName:layer})
 }
 for(const p of points){
  const {x,y}=xy(p), height=z(p)
  if(enabled.has('raw'))writer.addPoint(x,y,height,{layerName:rawLayer})
  if(enabled.has('mat'))textAt('MAT','#d9e3eb',x+paper(2),y+paper(1),height,pointLabel(p),2.5)
  if(enabled.has('alti')){
   const altitude=p.z_orthometric_m??p.z_ellipsoid_m
   if(altitude!==null)textAt('ALTI','#aedfae',x+paper(2),y-paper(2.5),height,altitude.toFixed(3)+(p.z_orthometric_m===null?' h':''))
  }
  const water=enabled.has('water')?waterSurface(p):null
  if(water){
   addLayer('EAU_SURFACE','#35d4e5')
   writer.addPoint(x,y,withNgf?(water.ngf??0):0,{layerName:'EAU_SURFACE'})
   const altitude=water.ngf??water.ellipsoid
   if(altitude!==null)textAt('ALTI_SURFACE','#35d4e5',x+paper(2),y-paper(5),withNgf?(water.ngf??0):0,altitude.toFixed(3)+(water.ngf===null?' h eau':' eau'))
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
   addLayer(name,reference.style?.stroke??'#9babc1')
   reference.data.features.forEach(f=>{if(f.geometry)drawReference(f.geometry,name)})
  })
 }

 for(const object of enabled.has('symbols')?topoObjects(points):[]){
  const {points:p,coding}=object
  const {code,shape,geometry,color}=coding.definition
  const covadis=coding.definition.covadis??defaultCode(code)?.covadis
  const layer=covadis?.layer??coding.definition.layer
  const coords=p.map(xy)
  if(code===UNCODED||!hasGeometry(object)) continue
  addLayer(layer,color)
  const options={layerName:layer}
  if(geometry==='point'){
   const insertion=point3d(coords[0].x,coords[0].y,z(p[0]))
   if(!shape){writer.addPoint(insertion.x,insertion.y,insertion.z,options);continue}
   const asset=covadis?.asset
   const sizeMm=code==='DRTK'||code==='GCP'||covadis?.code==='T01Z'?5:4
   const shapeKey=JSON.stringify([asset||code,sizeMm,shape.paths])
   let name=blockNames.get(shapeKey)
   if(!name){
    name=asset&&!asset.includes('.')&&![...blockNames.values()].some(n=>n.toUpperCase()===asset.toUpperCase())?asset:'TOPO_'+code+'_'+(blockNames.size+1)
    blockNames.set(shapeKey,name)
    const block=writer.addBlock(name)
    const vertices=shape.paths.flatMap(path=>path.points)
    const xs=vertices.map(([x])=>x),ys=vertices.map(([,y])=>y)
    const span=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))
    const scale=span>0?paper(sizeMm)/span:1
    for(const path of shape.paths){
     block.addLWPolyline(path.points.map(([x,y])=>({point:point2d(x*scale,y*scale)})),{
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
   writer.addText(point3d((coords[0].x+coords[1].x)/2,(coords[0].y+coords[1].y)/2,(z(p[0])+z(p[1]))/2),paper(2),`${length.toFixed(2)} m`,options)
  }
  const oriented=geometry==='pair'?orientPair(coding,coords[0],coords[1]):null
  if(oriented){
   for(const path of oriented)writer.addLWPolyline(path.points.map(({x,y})=>({point:point2d(x,y)})),
    {...options,elevation:withNgf?(z(p[0])+z(p[1]))/2:0,flags:path.closed?LWPolylineFlags.Closed:LWPolylineFlags.None})
   continue
  }
  if(code==='MUR_EMPR'&&geometry==='polygon'){
   const boundary=new HatchBoundaryPaths()
   boundary.addPolylineBoundary(new HatchPolylineBoundary(coords.map(({x,y})=>({x,y}))))
   // The library defines ANSI31 with a vertical offset of 1.25 and lines at 45 degrees.
   writer.addHatch(boundary,pattern({name:HatchPredefinedPatterns.ANSI31,scale:paper(1)*Math.SQRT2/1.25}),options)
  }
  // With two diagonal shots the remaining chamber corners have no measured elevation.
  if(geometry==='pair'&&code==='TEL_CHB'){
   const corners=oppositeCorners(coords[0],coords[1])
   const elevation=(z(p[0])+z(p[1]))/2
   writer.addLWPolyline(corners.map(({x,y})=>({point:point2d(x,y)})),{...options,elevation,flags:LWPolylineFlags.Closed})
   writer.addLine(point3d(corners[0].x,(corners[0].y+corners[2].y)/2,elevation),point3d(corners[2].x,(corners[0].y+corners[2].y)/2,elevation),options)
  }else if(withNgf){
   writer.addPolyline3D(coords.map(({x,y},i)=>({point:point3d(x,y,z(p[i]))})),{
    ...options,flags:geometry==='polygon'?PolylineFlags.Closed|PolylineFlags.Polyline3D:PolylineFlags.Polyline3D})
  }else{
   writer.addLWPolyline(coords.map(({x,y})=>({point:point2d(x,y)})),{...options,flags:geometry==='polygon'?LWPolylineFlags.Closed:LWPolylineFlags.None})
  }
 }
 if(enabled.has('notes'))for(const {anchor,point,title,lines,color,inline} of topoPlanNotes(points,crs)){
  const {x,y}=projectTopo(anchor.lon,anchor.lat,crs),height=z(point)
  const layer='TOPO_ANNOTATIONS'
  const dx=inline?0:paper(12),dy=inline?0:paper(14)
  addLayer(layer,'#455a72')
  if(!inline)writer.addLine(point3d(x,y,height),point3d(x+dx,y+dy,height),{layerName:layer})
  for(const [index,line] of [title,...lines].entries())
   textAt(layer,color,x+dx,y+dy-index*paper(3),height,line.replace(/[\r\n\\]/g,' '),2)
 }
 return writer.stringify()
}
