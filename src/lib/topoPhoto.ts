import {supabase} from './supabase'
import {csvCell} from './topoOffline'
import type {GnssFix} from './topoNmea'

export type Heading={angle:number;source:'device_absolute'|'device_compass';time:number}
export type TopoPhoto={id:string;affaire_id:string;operator_id:string;captured_at:string;lon:number;lat:number;
 heading:number|null;heading_source:Heading['source']|'exif_true'|null;h_accuracy_m:number|null;
 location_source:'nmea_serial'|'device_gps'|'exif';filename:string;point_id:string|null}
export type PhotoDraft={row:TopoPhoto;file:Blob}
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
export async function uploadTopoPhoto(draft:PhotoDraft){
 if(!supabase)throw Error('Stockage Supabase indisponible.')
 const {error}=await supabase.storage.from('topo-photos').upload(photoPath(draft.row),draft.file,{contentType:draft.file.type,upsert:false})
 if(error&&!['409','Duplicate'].includes((error as {statusCode?:string}).statusCode??'')&&!/already exists/i.test(error.message))throw error
 const insert=await supabase.from('topo_photos').insert(draft.row)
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
 const header=['fichier','date_utc','lat_deg','lon_deg','azimut_deg','source_azimut','source_position','precision_H_m','operateur']
 const rows=[header.join(';')]
 for(const row of photos){
  const file=drafts.find(d=>d.row.id===row.id)?.file??await downloadTopoPhoto(row)
  const name=row.id+'_'+row.filename.replace(/[^\p{L}\p{N}_.-]/gu,'_')
  files[name]=new Uint8Array(await file.arrayBuffer())
  rows.push([name,row.captured_at,row.lat,row.lon,row.heading,row.heading_source,row.location_source,row.h_accuracy_m,row.operator_id].map(csvCell).join(';'))
 }
 files['metadonnees.csv']=strToU8('\uFEFF'+rows.join('\r\n'))
 return new Blob([new Uint8Array(zipSync(files,{level:0}))],{type:'application/zip'})
}
