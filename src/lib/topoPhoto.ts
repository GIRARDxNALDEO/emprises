import {supabase} from './supabase'
import {csvCell} from './topoOffline'
import type {GnssFix} from './topoNmea'

export type Heading={angle:number;source:'device_absolute'|'device_compass';time:number}
export type TopoPhoto={id:string;affaire_id:string;operator_id:string;captured_at:string;lon:number;lat:number;
 heading:number|null;heading_source:Heading['source']|'exif_true'|null;h_accuracy_m:number|null;
 location_source:'nmea_serial'|'device_gps'|'exif';filename:string;point_id:string|null;operator_name?:string|null}
export type PhotoDraft={row:TopoPhoto;file:Blob;author?:string}
export const photoPath=(row:TopoPhoto)=>row.affaire_id+'/'+row.operator_id+'/'+row.id
export const headingAngle=(angle:number)=>(angle%360+360)%360

export async function makePhoto(file:File,affair:string,user:string,fix:GnssFix|null,heading:Heading|null):Promise<PhotoDraft>{
 if(file.size>12_000_000||!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type))throw Error('Choisir une image JPEG, PNG, WebP ou HEIC de 12 Mo maximum.')
 const {parse}=await import('exifr')
 const meta=await parse(file,{gps:true,tiff:true}).catch(()=>null)
 const gps=Number.isFinite(meta?.longitude)&&Number.isFinite(meta?.latitude)
 const live=fix&&Date.now()-Date.parse(fix.captured_at)<12000?fix:null
 const liveHeading=heading&&Date.now()-heading.time<12000?heading:null
 const exifHeading=['T','True North'].includes(meta?.GPSImgDirectionRef)&&Number.isFinite(meta?.GPSImgDirection)
 if(!gps&&!live)throw Error('Position photo absente. Activer le GPS ou reconnecter l’antenne.')
 const captured=meta?.DateTimeOriginal instanceof Date&&Number.isFinite(+meta.DateTimeOriginal)?meta.DateTimeOriginal:new Date()
 return {file,row:{
  id:crypto.randomUUID(),affaire_id:affair,operator_id:user,captured_at:captured.toISOString(),lon:gps?meta.longitude:live!.lon,lat:gps?meta.latitude:live!.lat,
  heading:exifHeading?headingAngle(meta.GPSImgDirection):liveHeading?.angle??null,heading_source:exifHeading?'exif_true':liveHeading?.source??null,
  h_accuracy_m:gps?null:live!.h_accuracy_m,location_source:gps?'exif':live!.source,filename:file.name.slice(0,250),point_id:null
 }}
}
export function photoCaption(row:TopoPhoto,author?:string){
 return [
  new Date(row.captured_at).toLocaleString('fr-FR',{timeZone:'Europe/Paris',timeZoneName:'short'}),
  row.operator_name||author||'Opérateur non renseigné',
  row.heading===null?'Azimut indisponible':`Azimut ${Math.round(row.heading)%360}°`
 ]
}
async function stampedPhoto(blob:Blob,row:TopoPhoto,author?:string){
 const bitmap=await createImageBitmap(blob)
 try{
  const canvas=document.createElement('canvas')
  const ratio=Math.min(1,3000/Math.max(bitmap.width,bitmap.height))
  canvas.width=Math.round(bitmap.width*ratio);canvas.height=Math.round(bitmap.height*ratio)
  const context=canvas.getContext('2d')
  if(!context)throw Error('Annoter la photo est impossible sur cet appareil.')
  context.drawImage(bitmap,0,0,canvas.width,canvas.height)
  const font=Math.max(9,Math.round(Math.min(canvas.width,canvas.height)*.028))
  const pad=font*.55
  const lines=photoCaption(row,author)
  context.font=font+'px sans-serif'
  const width=Math.min(canvas.width-2*pad,Math.max(...lines.map(line=>context.measureText(line).width))+pad*2)
  const height=font*lines.length*1.35+pad*2
  context.fillStyle='rgba(6,20,28,.8)'
  context.fillRect(canvas.width-width-pad,canvas.height-height-pad,width,height)
  context.fillStyle='#fff';context.textAlign='right';context.textBaseline='top'
  lines.forEach((line,i)=>context.fillText(line,canvas.width-2*pad,canvas.height-height+i*font*1.35,width-2*pad))
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('JPEG annoté indisponible.')),'image/jpeg',.91))
 }finally{bitmap.close()}
}
export async function uploadTopoPhoto(draft:PhotoDraft){
 if(!supabase)throw Error('Stockage Supabase indisponible.')
 const {error}=await supabase.storage.from('topo-photos').upload(photoPath(draft.row),draft.file,{contentType:draft.file.type,upsert:false})
 if(error&&!['409','Duplicate'].includes((error as {statusCode?:string}).statusCode??'')&&!/already exists/i.test(error.message))throw error
 let insert=await supabase.from('topo_photos').insert(draft.row)
 if(draft.row.point_id&&['23503','42501'].includes(insert.error?.code??'')){
  const linked=await supabase.from('topo_points').select('id').eq('id',draft.row.point_id).eq('affaire_id',draft.row.affaire_id).maybeSingle()
  if(!linked.error&&!linked.data)insert=await supabase.from('topo_photos').insert({...draft.row,point_id:null})
 }
 if(insert.error&&insert.error.code!=='23505')throw insert.error
}
export async function downloadTopoPhoto(row:TopoPhoto){
 if(!supabase)throw Error('Stockage Supabase indisponible.')
 const {data,error}=await supabase.storage.from('topo-photos').download(photoPath(row))
 if(error||!data)throw error??Error('Photographie indisponible.')
 return data
}
export async function photoArchive(photos:TopoPhoto[],drafts:PhotoDraft[]){
 const {zipSync,strToU8}=await import('fflate')
 const files:Record<string,Uint8Array>={}
 const header=['fichier','date_utc','lat_deg','lon_deg','azimut_deg','source_azimut','source_position','precision_H_m','operateur_id','operateur','point_id','photo_annotee','annotation']
 const rows=[header.join(';')]
 const features:GeoJSON.Feature<GeoJSON.Point>[]=[]
 for(const row of photos){
  const draft=drafts.find(d=>d.row.id===row.id)
  const file=draft?.file??await downloadTopoPhoto(row)
  const name=row.id+'_'+row.filename.replace(/[^\p{L}\p{N}_.-]/gu,'_')
  files[name]=new Uint8Array(await file.arrayBuffer())
  let annotated=''
  let status='OK'
  try{
   annotated='annotees/'+row.id+'.jpg'
   files[annotated]=new Uint8Array(await (await stampedPhoto(file,row,draft?.author)).arrayBuffer())
  }catch{annotated='';status='Format non lisible pour annotation'}
  features.push({type:'Feature',id:row.id,geometry:{type:'Point',coordinates:[row.lon,row.lat]},properties:{
   fichier:name,photo_annotee:annotated||null,date_utc:row.captured_at,operateur:row.operator_name??draft?.author??null,
   azimut_deg:row.heading,source_azimut:row.heading_source,source_position:row.location_source,precision_H_m:row.h_accuracy_m,point_id:row.point_id
  }})
  rows.push([name,row.captured_at,row.lat,row.lon,row.heading,row.heading_source,row.location_source,row.h_accuracy_m,row.operator_id,row.operator_name??draft?.author,row.point_id,annotated,status].map(csvCell).join(';'))
 }
 files['metadonnees.csv']=strToU8('\uFEFF'+rows.join('\r\n'))
 files['photos.geojson']=strToU8(JSON.stringify({type:'FeatureCollection',features},null,2))
 return new Blob([new Uint8Array(zipSync(files,{level:0}))],{type:'application/zip'})
}
