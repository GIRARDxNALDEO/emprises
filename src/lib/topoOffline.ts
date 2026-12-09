import {drtkCoordinates} from './topoDrtk'
import {codingFor} from './topoObjects'
import {defaultCode,UNCODED} from './topoCodes'
/** Persist-before-sync acquisition queue; no survey measurements are stored on GitHub.
 * IndexedDB persists on this device even when the network disconnects.
 */
import type {TopoCoding} from './topoCodes'
import {CRS_OPTIONS,projectTopo} from './topoGeodesy'
import {pointLabel,waterSurface} from './topoBathymetry'
import type {PhotoDraft} from './topoPhoto'

export type TopoPoint={
 matricule?:string|null;water_depth_cm?:number|null;deleted_at?:string|null
 id:string;affaire_id:string;surveyor_id:string;captured_at:string
 lon:number;lat:number;z_ellipsoid_m:number|null;z_orthometric_m:number|null;geoid_sep_m:number|null
 receiver_msl_m:number|null;horizontal_epsg:number;geodetic_reference_verified:boolean;vertical_datum:'ELLIPSOID_ONLY'|'NGF-IGN69_RAF20';raf20_correction_m:number|null;raf20_sha256:string|null
 h_accuracy_m:number|null;v_accuracy_m:number|null;fix_quality:number
 satellites:number|null;hdop:number|null;code:string;description:string
 x_m?:number|null;y_m?:number|null;antenna_height_m?:number|null;antenna_ellipsoid_m?:number|null;receiver_ground_msl_m?:number|null
 vdop?:number|null;pdop?:number|null;correction_age_s?:number|null;reference_station?:string|null;gnss_utc?:string|null
 observations?:number|null;observations_retained?:number|null;h_spread_m?:number|null;v_spread_m?:number|null
 coding?:TopoCoding|null
 group_id:string|null;vertex_no:number|null;source:'nmea_serial'|'device_gps';raw_sentence:string|null
}
const DB='emprises-topo-field-v1'
const STORE='unsynced'
const CACHE='local-codes'
const PHOTOS='photo-drafts'
function open():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,2)
  req.onupgradeneeded=()=>{
   const db=req.result
   if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id'})
   if(!db.objectStoreNames.contains(PHOTOS))db.createObjectStore(PHOTOS,{keyPath:'row.id'})
   if(!db.objectStoreNames.contains(CACHE))db.createObjectStore(CACHE,{keyPath:'key'})
  }
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error??Error('Stockage local inaccessible'))
 })
}
async function request<T>(storeName:string,mode:IDBTransactionMode,run:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await open()
 return new Promise<T>((resolve,reject)=>{
  const tx=db.transaction(storeName,mode)
  const req=run(tx.objectStore(storeName))
  let value:T
  req.onsuccess=()=>{value=req.result}
  req.onerror=()=>reject(req.error)
  tx.oncomplete=()=>{db.close();resolve(value)}
  tx.onerror=()=>{db.close();reject(tx.error??Error('Erreur de sauvegarde hors ligne'))}
  tx.onabort=()=>{db.close();reject(tx.error??Error('Transaction annulée'))}
 })
}
export type OpenTopoGroup = {id:string; next:number; coding:TopoCoding; description:string}
type GroupChange = {key:string; expected:OpenTopoGroup|null; value:OpenTopoGroup|null}
export async function saveTopoDraft(row:TopoPoint):Promise<void>{await request(STORE,'readwrite',s=>s.put(row))}
export async function updateTopoGroup(progress:GroupChange,row?:TopoPoint):Promise<void>{
 const db=await open()
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction([STORE,CACHE],'readwrite')
  const settings=tx.objectStore(CACHE)
  const read=settings.get(progress.key)
  let changedElsewhere=false
  read.onsuccess=()=>{
   const saved:OpenTopoGroup|null=read.result?.value??null
   if(saved?.id!==progress.expected?.id||saved?.next!==progress.expected?.next){
    changedElsewhere=true;tx.abort();return
   }
   if(row)tx.objectStore(STORE).put(row)
   settings.put({key:progress.key,value:progress.value})
  }
  tx.oncomplete=()=>{db.close();resolve()}
  tx.onabort=()=>{
   db.close()
   reject(changedElsewhere?Error('Ce tracé a changé dans un autre onglet. Rouvrir le chantier pour reprendre.'):tx.error??Error('Mesure annulée'))
  }
 })
}
export function sameTopoCoding(point:TopoPoint,anchor:TopoPoint){
 return point.affaire_id===anchor.affaire_id&&point.surveyor_id===anchor.surveyor_id&&
  (point.id===anchor.id||Boolean(anchor.group_id&&point.group_id===anchor.group_id))
}
export function clearCodingFromPoint(point:TopoPoint):TopoPoint{
 return {...point,code:UNCODED,coding:null,group_id:null,vertex_no:null}
}
export async function clearLocalTopoCoding(anchor:TopoPoint,groupKey:string){
 const db=await open()
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction([STORE,CACHE],'readwrite')
  const rows=tx.objectStore(STORE)
  const cursor=rows.openCursor()
  cursor.onsuccess=()=>{
   const entry=cursor.result
   if(!entry)return
   if(sameTopoCoding(entry.value,anchor))entry.update(clearCodingFromPoint(entry.value))
   entry.continue()
  }
  if(anchor.group_id){
   const settings=tx.objectStore(CACHE)
   const saved=settings.get(groupKey)
   saved.onsuccess=()=>{
    if(saved.result?.value?.id===anchor.group_id)settings.put({key:groupKey,value:null})
   }
  }
  tx.oncomplete=()=>{db.close();resolve()}
  tx.onabort=()=>{db.close();reject(tx.error??Error('Modification locale annulée'))}
 })
}
export async function removeTopoDraft(id:string):Promise<void>{await request(STORE,'readwrite',s=>s.delete(id))}
export async function pendingTopo():Promise<TopoPoint[]>{return request<TopoPoint[]>(STORE,'readonly',s=>s.getAll())}
export async function saveTopoSetting<T>(key:string,value:T):Promise<void>{await request(CACHE,'readwrite',s=>s.put({key,value}))}
export async function getTopoSetting<T>(key:string):Promise<T|null>{const row=await request<{key:string,value:T}|undefined>(CACHE,'readonly',s=>s.get(key));return row?.value??null}
export async function savePhotoDraft(value:PhotoDraft){await request(PHOTOS,'readwrite',s=>s.put(value))}
export async function removePhotoDraft(id:string){await request(PHOTOS,'readwrite',s=>s.delete(id))}
export async function pendingPhotos():Promise<PhotoDraft[]>{return request(PHOTOS,'readonly',s=>s.getAll())}
export function csvCell(value:unknown){
 const raw=String(value??'')
 const safe=typeof value==='string'&&/^[\s]*[=+@-]/.test(raw)?"'"+raw:raw
 return '"'+safe.replaceAll('"','""')+'"'
}
export function csvTopo(points:TopoPoint[]):string{
 const head=['id','affaire_id','operateur_id','code','description','X_m','Y_m','Z_m','reference_Z','latitude_deg','longitude_deg','altitude_corrigee_NGF_m','hauteur_ellipsoidale_corrigee_m','hauteur_antenne_m','hauteur_ellipsoidale_antenne_m','altitude_MSL_recepteur_brute_m','altitude_MSL_point_corrigee_m','separation_geoide_recepteur_m','EPSG_XY','reference_verifiee','correction_RAF20_m','RAF20_SHA256','HDOP','VDOP','PDOP','satellites','date_utc','heure_fix_NMEA','precision_H_m','precision_V_m','dispersion_H_m','dispersion_V_m','positions','positions_retenues','qualite_fix','age_corrections_s','station_reference','source','groupe','sommet','geometrie','calque_dao','DN_mm','rotation_deg','codification_json','trame_NMEA','MAT','hauteur_eau_cm','Z_surface_m','altitude_surface_NGF_m','hauteur_surface_ellipsoidale_m','code_nuwa_covadis','symbole_covadis','calque_covadis','drtk_longitude_dms','drtk_latitude_dms','drtk_hauteur_ellipsoidale_m']
 return [head.join(';'),...points.map(p=>{
  const crs=CRS_OPTIONS.find(c=>c.kind==='projected'&&c.code==='EPSG:'+p.horizontal_epsg)
  const xy=crs?projectTopo(p.lon,p.lat,crs.code):null
  const surface=waterSurface(p)
  const coding=codingFor(p)
  const cad=coding.definition.covadis??defaultCode(p.code)?.covadis
  const ngf=p.vertical_datum==='NGF-IGN69_RAF20'&&p.geodetic_reference_verified
  const rc=drtkCoordinates(p)
  return [p.id,p.affaire_id,p.surveyor_id,p.code,p.description,p.x_m??xy?.x,p.y_m??xy?.y,ngf?p.z_orthometric_m:null,p.vertical_datum,p.lat,p.lon,p.z_orthometric_m,p.z_ellipsoid_m,p.antenna_height_m,p.antenna_ellipsoid_m,p.receiver_msl_m,p.receiver_ground_msl_m,p.geoid_sep_m,p.horizontal_epsg,p.geodetic_reference_verified,p.raf20_correction_m,p.raf20_sha256,p.hdop,p.vdop,p.pdop,p.satellites,p.captured_at,p.gnss_utc,p.h_accuracy_m,p.v_accuracy_m,p.h_spread_m,p.v_spread_m,p.observations,p.observations_retained,p.fix_quality,p.correction_age_s,p.reference_station,p.source,p.group_id,p.vertex_no,coding.definition.geometry,coding.definition.layer,coding.dn,coding.rotation,p.coding?JSON.stringify(coding):'',p.raw_sentence,pointLabel(p),p.water_depth_cm,ngf?surface?.ngf:null,surface?.ngf,surface?.ellipsoid,cad?.code,cad?.asset,cad?.layer,rc?.longitude,rc?.latitude,rc?.height.toFixed(3)].map(csvCell).join(';')
 })].join('\r\n')
}
