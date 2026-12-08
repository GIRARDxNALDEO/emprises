/** Persist-before-sync acquisition queue; no survey measurements are stored on GitHub.
 * IndexedDB persists on this device even when the network disconnects.
 */
import type {TopoCoding} from './topoCodes'

export type TopoPoint={
 id:string;affaire_id:string;surveyor_id:string;captured_at:string
 lon:number;lat:number;z_ellipsoid_m:number|null;z_orthometric_m:number|null;geoid_sep_m:number|null
 receiver_msl_m:number|null;horizontal_epsg:number;geodetic_reference_verified:boolean;vertical_datum:'ELLIPSOID_ONLY'|'NGF-IGN69_RAF20';raf20_correction_m:number|null;raf20_sha256:string|null
 h_accuracy_m:number|null;v_accuracy_m:number|null;fix_quality:number
 satellites:number|null;hdop:number|null;code:string;description:string
 coding?:TopoCoding|null
 group_id:string|null;vertex_no:number|null;source:'nmea_serial'|'device_gps';raw_sentence:string|null
}
const DB='emprises-topo-field-v1'
const STORE='unsynced'
const CACHE='local-codes'
function open():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,1)
  req.onupgradeneeded=()=>{
   const db=req.result
   if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id'})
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
export async function removeTopoDraft(id:string):Promise<void>{await request(STORE,'readwrite',s=>s.delete(id))}
export async function pendingTopo():Promise<TopoPoint[]>{return request<TopoPoint[]>(STORE,'readonly',s=>s.getAll())}
export async function saveTopoSetting<T>(key:string,value:T):Promise<void>{await request(CACHE,'readwrite',s=>s.put({key,value}))}
export async function getTopoSetting<T>(key:string):Promise<T|null>{const row=await request<{key:string,value:T}|undefined>(CACHE,'readonly',s=>s.get(key));return row?.value??null}
export function csvTopo(points:TopoPoint[]):string{
 const head=['id','affaire_id','code','description','longitude_WGS84','latitude_WGS84','z_ellipsoid_m','z_NGF_IGN69_m','geoid_sep_receiver_m','receiver_MSL_m','horizontal_epsg','reference_verified','vertical_datum','raf20_correction_m','raf20_sha256','h_accuracy_m','v_accuracy_m','fix','satellites','hdop','date_utc','source','group_id','vertex_no','geometrie','calque_dao','DN_mm','rotation_deg','codification_json']
 const value=(s:unknown)=>{const a=String(s??'');return '"'+a.replaceAll('"','""')+'"'}
 return [head.join(';'),...points.map(p=>[p.id,p.affaire_id,p.code,p.description,p.lon,p.lat,p.z_ellipsoid_m,p.z_orthometric_m,p.geoid_sep_m,p.receiver_msl_m,p.horizontal_epsg,p.geodetic_reference_verified,p.vertical_datum,p.raf20_correction_m,p.raf20_sha256,p.h_accuracy_m,p.v_accuracy_m,p.fix_quality,p.satellites,p.hdop,p.captured_at,p.source,p.group_id,p.vertex_no,p.coding?.definition.geometry,p.coding?.definition.layer,p.coding?.dn,p.coding?.rotation,p.coding?JSON.stringify(p.coding):''].map(value).join(';'))].join('\r\n')
}
