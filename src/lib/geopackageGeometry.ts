import type {Geometry,Position} from 'geojson'

export function readGeoPackageGeometry(bytes:Uint8Array):Geometry|null{
 if(bytes.length<13||bytes[0]!==71||bytes[1]!==80||bytes[2]!==0)throw Error('En-tête de géométrie GeoPackage invalide.')
 if(bytes[3]&16)return null
 const envelope=[0,32,48,48,64][(bytes[3]>>1)&7]
 if(envelope===undefined||bytes.length<=8+envelope)throw Error('Enveloppe GeoPackage invalide.')
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 let offset=8+envelope
 let vertices=0
 function read(depth=0):Geometry{
  if(depth>12)throw Error('Collection GeoPackage trop imbriquée.')
  const order=view.getUint8(offset++)
  if(order!==0&&order!==1)throw Error('Ordre des octets WKB invalide.')
  const little=order===1
  const u32=()=>{const n=view.getUint32(offset,little);offset+=4;return n}
  const double=()=>{const n=view.getFloat64(offset,little);offset+=8;return n}
  const type=u32(),dimension=Math.floor(type/1000),kind=type%1000
  if(dimension>3)throw Error('Type WKB GeoPackage non standard.')
  const point=():Position=>{
   if(++vertices>150000)throw Error('Géométrie GeoPackage trop volumineuse.')
   const p=[double(),double()]
   if(dimension===1||dimension===3)p.push(double())
   if(dimension>=2)double()
   return p
  }
  function many<T>(decode:()=>T){
   const count=u32()
   if(count>150000||count>view.byteLength-offset)throw Error('Longueur WKB incohérente.')
   return Array.from({length:count},decode)
  }
  switch(kind){
   case 1:return {type:'Point',coordinates:point()}
   case 2:return {type:'LineString',coordinates:many(point)}
   case 3:return {type:'Polygon',coordinates:many(()=>many(point))}
   case 4:return {type:'MultiPoint',coordinates:many(()=>{const g=read(depth+1);if(g.type!=='Point')throw Error('MultiPoint WKB invalide.');return g.coordinates})}
   case 5:return {type:'MultiLineString',coordinates:many(()=>{const g=read(depth+1);if(g.type!=='LineString')throw Error('MultiLineString WKB invalide.');return g.coordinates})}
   case 6:return {type:'MultiPolygon',coordinates:many(()=>{const g=read(depth+1);if(g.type!=='Polygon')throw Error('MultiPolygon WKB invalide.');return g.coordinates})}
   case 7:return {type:'GeometryCollection',geometries:many(()=>read(depth+1))}
   default:throw Error('Seules les géométries GeoPackage vectorielles simples sont prises en charge.')
  }
 }
 return read()
}
