import type {ReferenceStyle} from './topoLayerStyle'
import type {Feature,FeatureCollection,Geometry,Position} from 'geojson'
import type {HorizontalCrs} from './topoGeodesy'
import {readGeoPackageGeometry} from './geopackageGeometry'

export type TopoLayer={id:string;affaire_id:string;label:string;format:'geojson'|'kml'|'shp'|'gpkg'|'dxf';data:FeatureCollection;style?:ReferenceStyle|null}
export type ImportedLayer=Omit<TopoLayer,'id'|'affaire_id'>
export type StakeTarget={id:string;name:string;lon:number;lat:number;z:number|null}
type Transform=(position:Position)=>Position
const limit=150000
const validPosition:Transform=p=>{
 if(p.length<2||p.some(n=>typeof n!=='number'||!Number.isFinite(n))||Math.abs(p[0])>180||Math.abs(p[1])>90)throw Error('Coordonnées hors du domaine géographique. Vérifier la projection source.')
 return p.slice(0,3)
}
export async function sourceTransform(crs:string):Promise<Transform> {
 if(crs==='EPSG:4326'||crs==='OGC:CRS84')return validPosition
 const {default:proj4}=await import('proj4')
 const epsg=Number(crs.split(':')[1])
 const cc=epsg>=3942&&epsg<=3950?epsg-3900:epsg>=9842&&epsg<=9850?epsg-9800:null
 if(cc!==null)proj4.defs(crs,`+proj=lcc +lat_0=${cc} +lat_1=${cc-.75} +lat_2=${cc+.75} +lon_0=3 +x_0=1700000 +y_0=${(cc-41)*1000000+200000} +ellps=GRS80 +units=m +no_defs`)
 if(crs==='EPSG:2154'||crs==='EPSG:9794')proj4.defs(crs,'+proj=lcc +lat_0=46.5 +lat_1=44 +lat_2=49 +lon_0=3 +x_0=700000 +y_0=6600000 +ellps=GRS80 +units=m +no_defs')
 const proj=proj4(crs,'EPSG:4326')
 return p=>validPosition([...proj.forward([p[0],p[1]]),...p.slice(2,3)])
}
function transformGeometry(g:Geometry,t:Transform):Geometry{
 switch(g.type){
  case 'Point':return {type:g.type,coordinates:t(g.coordinates)}
  case 'MultiPoint':case 'LineString':return {type:g.type,coordinates:g.coordinates.map(t)}
  case 'MultiLineString':case 'Polygon':return {type:g.type,coordinates:g.coordinates.map(line=>line.map(t))}
  case 'MultiPolygon':return {type:g.type,coordinates:g.coordinates.map(poly=>poly.map(line=>line.map(t)))}
  case 'GeometryCollection':return {type:g.type,geometries:g.geometries.map(child=>transformGeometry(child,t))}
  default:throw Error('Type de géométrie non pris en charge.')
 }
}
function normalize(input:FeatureCollection,transform:Transform=validPosition):FeatureCollection{
 if(input.type!=='FeatureCollection'||!Array.isArray(input.features))throw Error('Collection GeoJSON attendue.')
 let vertices=0
 const features:Feature[]=[]
 for(const f of input.features){
  if(f.type!=='Feature'||!f.geometry)continue
  const geometry=transformGeometry(f.geometry,p=>{
   if(++vertices>limit)throw Error('Le calque dépasse 150 000 sommets. Découper le fichier.')
   return transform(p)
  })
  const name=f.properties?.name??f.properties?.Name??f.properties?.label
  features.push({type:'Feature',geometry,properties:typeof name==='string'?{name:name.slice(0,180)}:{}})
 }
 return {type:'FeatureCollection',features}
}
const collection=(features:Feature[]):FeatureCollection=>({type:'FeatureCollection',features})
const feature=(geometry:Geometry,name?:string):Feature=>({type:'Feature',geometry,properties:name?{name}:{}})
const filename=(f:File)=>f.name.replace(/\.[^.]+$/,'').slice(0,130)
const unquoted=(s:string)=>'"'+s.replaceAll('"','""')+'"'

async function readGeoPackage(file:File){
 const {default:init}=await import('sql.js')
 const wasm=(await import('sql.js/dist/sql-wasm.wasm?url')).default
 const SQL=await init({locateFile:()=>wasm})
 const db=new SQL.Database(new Uint8Array(await file.arrayBuffer()))
 try{
  db.run('PRAGMA trusted_schema=OFF')
  const rows=db.exec(`select g.table_name,g.column_name,s.organization,s.organization_coordsys_id,s.definition
   from gpkg_geometry_columns g join gpkg_contents c on c.table_name=g.table_name and c.data_type='features'
   join gpkg_spatial_ref_sys s on s.srs_id=g.srs_id
   join sqlite_master m on m.name=g.table_name and m.type='table'
   where m.sql not like 'CREATE VIRTUAL TABLE%'`)[0]?.values??[]
  const layers:ImportedLayer[]=[]
  for(const [table,column,org,code,definition] of rows){
   const proj=await sourceTransform(String(org).toUpperCase()==='EPSG'&&[4326,2154,9794,...Array.from({length:9},(_,i)=>3942+i),...Array.from({length:9},(_,i)=>9842+i)].includes(Number(code))
    ?'EPSG:'+code:String(definition))
   const stmt=db.prepare('select '+unquoted(String(column))+' from '+unquoted(String(table))+' where '+unquoted(String(column))+' is not null limit 50001')
   const features:Feature[]=[]
   try{
    while(stmt.step()){
     const cell=stmt.get()[0]
     if(!(cell instanceof Uint8Array))throw Error('Géométrie GeoPackage illisible.')
     const geometry=readGeoPackageGeometry(cell)
     if(geometry)features.push(feature(geometry))
     if(features.length>50000)throw Error('Calque GeoPackage trop volumineux. Découper en couches plus petites.')
    }
   }finally{stmt.free()}
   layers.push({format:'gpkg',label:(filename(file)+' · '+table).slice(0,180),data:normalize(collection(features),proj)})
  }
  return layers
 }finally{db.close()}
}

async function readDxf(file:File,crs:HorizontalCrs){
 const {DxfParser}=await import('dxf-parser')
 const dxf=new DxfParser().parseSync(await file.text())
 if(!dxf)throw Error('DXF ASCII illisible.')
 const units=dxf.header?.$INSUNITS
 const unit=typeof units==='number'?({0:1,1:.0254,2:.3048,4:.001,5:.01,6:1,7:1000,10:.9144}[units]):1
 if(unit===undefined)throw Error('Unité DXF non prise en charge.')
 const proj=await sourceTransform(crs)
 const groups=new Map<string,Feature[]>()
 const targets:StakeTarget[]=[]
 const mapCoords=(p:Position)=>proj(p.map(n=>n*unit))
 type DxfEntity={type:string;layer?:string;name?:string;text?:string;handle?:string|number;inPaperSpace?:boolean;position?:Coord;startPoint?:Coord;vertices?:Coord[];center?:Coord;radius?:number;startAngle?:number;endAngle?:number;shape?:boolean;xScale?:number;yScale?:number;zScale?:number;rotation?:number}
 type Coord={x:number;y:number;z?:number;bulge?:number}
 const coord=(p:Coord):Position=>p.z===undefined?[p.x,p.y]:[p.x,p.y,p.z]
 const identity=(p:Position)=>p
 let expanded=0
 const draw=(items:DxfEntity[],transform:Transform=identity,parentLayer='',depth=0)=>{
  if(depth>12)throw Error('Imbrication DXF trop profonde.')
  for(const entity of items){
   if(++expanded>limit)throw Error('DXF trop volumineux après expansion des blocs.')
   if(entity.inPaperSpace)continue
   const layer=entity.layer&&entity.layer!=='0'?entity.layer:parentLayer||'0'
   const add=(g:Geometry)=>{
    const entries=groups.get(layer)??[]
    entries.push(feature(g,entity.text))
    groups.set(layer,entries)
   }
   const point=entity.position??entity.startPoint
   if((entity.type==='POINT'||entity.type==='INSERT')&&point){
    const p=transform(coord(point))
    add({type:'Point',coordinates:p})
    if(depth===0){
     const [lon,lat,z]=mapCoords(p)
     targets.push({id:String(targets.length),name:String(entity.name??entity.handle??'P'+(targets.length+1)),lon,lat,z:z??null})
    }
   }
   if(entity.type==='INSERT'&&entity.name&&point){
    const block=dxf.blocks?.[entity.name]
    if(!block?.entities)continue
    const base=block.position??{x:0,y:0,z:0},angle=(entity.rotation??0)*Math.PI/180
    draw(block.entities as DxfEntity[],p=>{
     const x=(p[0]-base.x)*(entity.xScale??1),y=(p[1]-base.y)*(entity.yScale??1)
     return transform([point.x+x*Math.cos(angle)-y*Math.sin(angle),point.y+x*Math.sin(angle)+y*Math.cos(angle),((p[2]??0)-(base.z??0))*(entity.zScale??1)+(point.z??0)])
    },layer,depth+1)
   }
   if(['LINE','POLYLINE','LWPOLYLINE'].includes(entity.type)&&entity.vertices&&entity.vertices.length>1){
    const vertices=entity.vertices
    const path:Position[]=[]
    for(let i=0;i<vertices.length;i++){
     const a=vertices[i],b=vertices[i+1]??(entity.shape?vertices[0]:null)
     path.push(transform(coord(a)))
     if(!b||!a.bulge)continue
     const dx=b.x-a.x,dy=b.y-a.y,bulge=a.bulge
     const cx=(a.x+b.x)/2-dy*(1-bulge*bulge)/(4*bulge),cy=(a.y+b.y)/2+dx*(1-bulge*bulge)/(4*bulge)
     const start=Math.atan2(a.y-cy,a.x-cx),angle=4*Math.atan(bulge),radius=Math.hypot(a.x-cx,a.y-cy)
     for(let j=1;j<16;j++)path.push(transform([cx+radius*Math.cos(start+j*angle/16),cy+radius*Math.sin(start+j*angle/16),a.z??0]))
    }
    if(entity.shape)path.push(path[0])
    add({type:'LineString',coordinates:path})
   }
   if(['CIRCLE','ARC'].includes(entity.type)&&entity.center&&entity.radius){
    const {x,y,z}=entity.center,r=entity.radius,start=entity.type==='CIRCLE'?0:entity.startAngle??0
    const sweep=entity.type==='CIRCLE'?Math.PI*2:((entity.endAngle??0)-start+Math.PI*2)%(Math.PI*2)
    add({type:'LineString',coordinates:Array.from({length:49},(_,i)=>transform([x+r*Math.cos(start+i*sweep/48),y+r*Math.sin(start+i*sweep/48),z??0]))})
   }
  }
 }
 draw(dxf.entities as DxfEntity[])
 return {targets,layers:[...groups].map(([label,data]):ImportedLayer=>({label:(filename(file)+' · '+label).slice(0,180),format:'dxf',data:normalize(collection(data),mapCoords)}))}
}

export async function importTopoLayers(files:File[],crs:HorizontalCrs):Promise<ImportedLayer[]> {
 if(!files.length||files.reduce((sum,f)=>sum+f.size,0)>40_000_000)throw Error('Taille totale maximale de l’import : 40 Mo.')
 const file=files.find(f=>/\.shp$/i.test(f.name))??files[0],ext=file.name.split('.').pop()?.toLowerCase()
 let layers:ImportedLayer[]
 switch(ext){
  case 'dxf':layers=(await readDxf(file,crs)).layers;break
  case 'gpkg':layers=await readGeoPackage(file);break
  case 'json':case 'geojson':{
   const json=JSON.parse(await file.text())
   if(json.crs)throw Error('Exporter le GeoJSON en WGS84 (RFC 7946).')
   layers=[{format:'geojson',label:filename(file),data:normalize(json)}];break
  }
  case 'kml':{
   const {kml}=await import('@tmcw/togeojson')
   const xml=new DOMParser().parseFromString(await file.text(),'application/xml')
   if(xml.querySelector('parsererror'))throw Error('KML invalide.')
   layers=[{format:'kml',label:filename(file),data:normalize(kml(xml) as FeatureCollection)}];break
  }
  case 'shp':case 'zip':{
   type ShpParts={shp:ArrayBuffer|Uint8Array;dbf?:ArrayBuffer|Uint8Array;prj:string;cpg?:string}
   const shp=(await import('shpjs')).default as unknown as (parts:ShpParts)=>Promise<FeatureCollection>
   let result:FeatureCollection|FeatureCollection[]
   if(ext==='zip'){
    const {unzipSync}=await import('fflate')
    let size=0
    const parts=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
     if(!/\.(shp|dbf|prj|cpg)$/i.test(entry.name))return false
     size+=entry.originalSize
     if(size>60_000_000)throw Error('Shapefile décompressé trop volumineux.')
     return true
    }})
    result=await Promise.all(Object.entries(parts).filter(([name])=>/\.shp$/i.test(name)).map(async ([name,shape])=>{
     const stem=name.slice(0,-4), find=(suffix:string)=>Object.entries(parts).find(([key])=>key.toLowerCase()===(stem+suffix).toLowerCase())?.[1]
     const prj=find('.prj')
     if(!prj)throw Error('Le ZIP doit contenir le fichier .prj de '+name)
     return await shp({shp:shape,dbf:find('.dbf'),prj:new TextDecoder().decode(prj),cpg:new TextDecoder().decode(find('.cpg'))}) as FeatureCollection
    }))
   }else{
    const stem=file.name.slice(0,-4), side=(e:string)=>files.find(f=>f.name.toLowerCase()===(stem+e).toLowerCase())
    const prj=side('.prj')
    if(!prj)throw Error('Sélectionner le .shp et son .prj en même temps, avec le .dbf si disponible.')
    result=await shp({shp:await file.arrayBuffer(),prj:await prj.text(),dbf:await side('.dbf')?.arrayBuffer(),cpg:await side('.cpg')?.text()}) as FeatureCollection
   }
   layers=(Array.isArray(result)?result:[result]).map((data,i)=>({format:'shp',label:filename(file)+(Array.isArray(result)&&result.length>1?' · '+(i+1):''),data:normalize(data)}))
   break
  }
  default:throw Error('Format attendu : SHP/ZIP, KML, GeoJSON, DXF ou GeoPackage vectoriel.')
 }
 const nonempty=layers.filter(layer=>layer.data.features.length)
 if(!nonempty.length)throw Error('Aucun objet vectoriel importable.')
 if(new Blob([JSON.stringify(nonempty)]).size>6_000_000)throw Error('Données normalisées trop volumineuses. Découper le fichier.')
 return nonempty
}
export async function importStakeTargets(file:File,crs:HorizontalCrs):Promise<StakeTarget[]>{
 if(file.size>15_000_000)throw Error('Fichier d’implantation trop volumineux.')
 if(/\.dxf$/i.test(file.name))return (await readDxf(file,crs)).targets
 const proj=await sourceTransform(crs)
 const lines=(await file.text()).replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('#'))
 return lines.flatMap((line,index)=>{
  const tokens=line.split(line.includes(';')?/\s*;\s*/:line.includes(',')?/\s*,\s*/:/\s+/).map(s=>s.trim())
  if(index===0&&tokens.some(s=>/^(x|longitude|est)$/i.test(s)))return []
  const named=tokens.length===4||tokens.length===3&&Number.isNaN(Number(tokens[0]))
  const [x,y,z]=tokens.slice(named?1:0).map(s=>s?Number(s.replace(',','.')):NaN)
  if(!Number.isFinite(x)||!Number.isFinite(y)||(z!==undefined&&!Number.isFinite(z)))throw Error('Coordonnées invalides à la ligne '+(index+1)+'. Format : nom;X;Y;Z ou X;Y;Z.')
  const [lon,lat]=proj([x,y])
  return [{id:String(index),name:named?tokens[0]:'P'+(index+1),lon,lat,z:Number.isFinite(z)?z:null}]
 })
}
