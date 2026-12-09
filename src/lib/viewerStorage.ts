import type {RasterSettings} from './viewerRaster'
import type {ViewerCut,ViewerDrawing,ViewerPoint} from './viewerTypes'

export type ViewerPano={id:string;file:File;position:ViewerPoint}
export type ViewerProject={drawings:ViewerDrawing[];raster:RasterSettings;cloudEpsg:string;panos:ViewerPano[];cuts?:ViewerCut[];topoProjectId?:string}
export type ViewerItem={id:string;ownerId:string;name:string;size:number;openedAt:number}
type CacheRow={item:ViewerItem;file:File;project?:ViewerProject}
export interface ViewerStorage {
 list(ownerId:string):Promise<ViewerItem[]>
 open(ownerId:string,id:string):Promise<File|undefined>
 save(ownerId:string,file:File):Promise<ViewerItem>
 remove(ownerId:string,id:string):Promise<void>
 readProject(ownerId:string,id:string):Promise<ViewerProject|undefined>
 saveProject(ownerId:string,id:string,project:ViewerProject):Promise<void>
}

const quota=320*1024*1024
const photoBytes=(project?:ViewerProject)=>project?.panos.reduce((sum,pano)=>sum+pano.file.size,0)??0
const bytes=(row:CacheRow)=>row.file.size+photoBytes(row.project)
function transaction<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore,done:(v:T)=>void,refuse:(message:string)=>void)=>void):Promise<T>{
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('emprises-viewer-cache',1)
  open.onupgradeneeded=()=>{
   const store=open.result.createObjectStore('files',{keyPath:['item.ownerId','item.id']})
   store.createIndex('byOwner','item.ownerId')
  }
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result
   const tx=db.transaction('files',mode)
   let result:T
   let reason=''
   tx.oncomplete=()=>{db.close();resolve(result)}
   tx.onabort=()=>{db.close();reject(tx.error??Error(reason||'Opération de cache annulée.'))}
   run(tx.objectStore('files'),v=>{result=v},message=>{reason=message;tx.abort()})
  }
 })
}
export const localViewerStorage:ViewerStorage={
 list:owner=>transaction('readonly',(store,done)=>{
  const req=store.index('byOwner').getAll(owner)
  req.onsuccess=()=>done((req.result as CacheRow[]).map(row=>row.item).sort((a,b)=>b.openedAt-a.openedAt))
 }),
 open:(owner,id)=>transaction('readonly',(store,done)=>{
  const req=store.get([owner,id]);req.onsuccess=()=>done((req.result as CacheRow|undefined)?.file)
 }),
 async save(ownerId,file){
  if(file.size>quota)throw Error('Fichier trop volumineux pour le cache local.')
  const item:ViewerItem={id:crypto.randomUUID(),ownerId,name:file.name,size:file.size,openedAt:Date.now()}
  return transaction('readwrite',(store,done)=>{
   const req=store.index('byOwner').getAll(ownerId)
   req.onsuccess=()=>{
    const old=(req.result as CacheRow[]).sort((a,b)=>a.item.openedAt-b.item.openedAt)
    let size=old.reduce((sum,row)=>sum+bytes(row),file.size)
    for(const row of old){
     if(size<=quota)break
     store.delete([ownerId,row.item.id]);size-=bytes(row)
    }
    store.put({item,file});done(item)
   }
  })
 },
 readProject:(owner,id)=>transaction('readonly',(store,done)=>{
  const req=store.get([owner,id]);req.onsuccess=()=>done((req.result as CacheRow|undefined)?.project)
 }),
 saveProject:(owner,id,project)=>transaction('readwrite',(store,done,refuse)=>{
  const req=store.index('byOwner').getAll(owner)
  req.onsuccess=()=>{
   const rows=req.result as CacheRow[]
   const row=rows.find(item=>item.item.id===id)
   if(row){
    const total=rows.reduce((sum,entry)=>sum+bytes(entry),photoBytes(project)-photoBytes(row.project))
    if(total>quota){refuse('Le cache de cet appareil est plein.');return}
    store.put({...row,project})
   }
   done(undefined)
  }
 }),
 remove:(owner,id)=>transaction('readwrite',(store,done)=>{store.delete([owner,id]);done(undefined)})
}
