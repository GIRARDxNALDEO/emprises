import {isPosition} from './flightLine'

export type ZoneJson = {id:string,name:string,type:string,surface_m2:number,geometry:GeoJSONGeometry,length_m?:number,corridor_half_width_m?:number}
type GeoJSONGeometry={type:string;coordinates:unknown}
export function downloadText(name:string,content:string,mime:string){
 const url=URL.createObjectURL(new Blob([content],{type:mime}))
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
export function exportGeojson(zones:ZoneJson[]){
 downloadText('emprises.geojson',JSON.stringify({type:'FeatureCollection',features:zones.map(z=>({type:'Feature',properties:{id:z.id,name:z.name,type:z.type,surface_m2:z.surface_m2,length_m:z.length_m,corridor_half_width_m:z.corridor_half_width_m},geometry:z.geometry}))},null,2),'application/geo+json')
}
function coordinateText(value:unknown,closed:boolean){
 if(!Array.isArray(value)||!value.every(isPosition))throw Error('Coordonnées WGS84 invalides.')
 const points=value.map(([lon,lat])=>`${lon},${lat},0`)
 if(new Set(points).size<(closed?3:2))throw Error(closed?'Polygone incomplet.':'Tracé linéaire incomplet.')
 if(closed&&points[0]!==points.at(-1))points.push(points[0])
 return points.join(' ')
}

/** Keep each geometry directly under its own placemark, as in DJI Pilot's area KML. */
export function buildKml(zones:ZoneJson[]){
 const placemarks:string[]=[]
 const ring=(coords:unknown)=>`<LinearRing><coordinates>${coordinateText(coords,true)}</coordinates></LinearRing>`
 for(const {geometry:{type,coordinates},name} of zones){
  try{
   if(type==='LineString'){
    placemarks.push(`<Placemark><LineString><coordinates>${coordinateText(coordinates,false)}</coordinates></LineString></Placemark>`)
    continue
   }
   if(type!=='Polygon'&&type!=='MultiPolygon')continue
   const polygons=type==='Polygon'?[coordinates]:coordinates
   if(!Array.isArray(polygons)||!polygons.length)throw Error('Polygone incomplet.')
   for(const polygon of polygons){
    if(!Array.isArray(polygon)||!polygon.length)throw Error('Polygone incomplet.')
    const outer=`<outerBoundaryIs>${ring(polygon[0])}</outerBoundaryIs>`
    const holes=polygon.slice(1).map(hole=>`<innerBoundaryIs>${ring(hole)}</innerBoundaryIs>`).join('')
    placemarks.push(`<Placemark><Polygon>${outer}${holes}</Polygon></Placemark>`)
   }
  }catch(error){throw Error(`${name} · ${error instanceof Error?error.message:'Géométrie invalide.'}`)}
 }
 if(!placemarks.length)throw Error('Aucun tracé ou polygone à exporter.')
 return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n${placemarks.join('\n')}\n</Document>\n</kml>\n`
}

export function exportKml(zones:ZoneJson[]){
 downloadText('emprises.kml',buildKml(zones),'application/vnd.google-earth.kml+xml')
}

/** ASCII DXF compatible AutoCAD/QGIS. WGS84 geographic coordinates (EPSG:4326).
 * Importers should explicitly reproject to project CRS; do not silently treat degrees as metres. */
export function exportDxf(zones:ZoneJson[]){
 const pieces:string[]=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1015','0','ENDSEC','0','SECTION','2','TABLES','0','TABLE','2','LAYER','70',String(zones.length)]
 const layerNames=zones.map((z,i)=>'ZONE_'+String(i+1).padStart(3,'0')+'_'+z.name.normalize('NFKD').replace(/[^\w-]/g,'_').slice(0,28))
 layerNames.forEach(name=>pieces.push('0','LAYER','2',name,'70','0','62','7','6','CONTINUOUS'))
 pieces.push('0','ENDTAB','0','ENDSEC','0','SECTION','2','ENTITIES')
 zones.forEach((z,index)=>{
  const geom=z.geometry
  if(geom.type==='LineString'){
   const pts=geom.coordinates as number[][]
   pieces.push('0','LWPOLYLINE','8',layerNames[index],'90',String(pts.length),'70','0')
   for(const pt of pts)pieces.push('10',String(pt[0]),'20',String(pt[1]))
   return
  }
  if(geom.type!=='Polygon'&&geom.type!=='MultiPolygon')return
  const polygons=(geom.type==='Polygon'?[geom.coordinates]:geom.coordinates) as number[][][][]
  for(const polygon of polygons){
   for(const ring of polygon){
    const pts=ring.length>1&&ring[0][0]===ring[ring.length-1][0]&&ring[0][1]===ring[ring.length-1][1]?ring.slice(0,-1):ring
    pieces.push('0','LWPOLYLINE','8',layerNames[index],'90',String(pts.length),'70','1')
    for(const pt of pts)pieces.push('10',String(pt[0]),'20',String(pt[1]))
   }
  }
 })
 pieces.push('0','ENDSEC','0','EOF')
 downloadText('emprises_WGS84_EPSG4326.dxf',pieces.join('\n')+'\n','application/dxf')
}
