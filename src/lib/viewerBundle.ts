import {readCuts} from './viewerCuts'
import {rasterDefaults,type RasterSettings} from './viewerRaster'
import type {ViewerProject} from './viewerStorage'
import type {ViewerDrawing,ViewerPoint} from './viewerTypes'

const magic=new TextEncoder().encode('EMVIEW01')
const headerLength=36
const chunkSize=4*1024*1024
const maximum=320*1024*1024
const tagLength=16
type RecordInfo={name:string;type:string;size:number}
type PhotoInfo=RecordInfo&{id:string;position:ViewerPoint}
type BundleInfo={source:RecordInfo;project:Omit<ViewerProject,'panos'>;photos:PhotoInfo[]}
const info=(file:File):RecordInfo=>({name:file.name,type:file.type,size:file.size})

async function derive(password:string,salt:Uint8Array<ArrayBuffer>){
 if(password.length<10)throw Error('Choisis une phrase secrète de dix caractères ou plus.')
 const seed=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
function params(header:Uint8Array<ArrayBuffer>,part:number){
 const iv=new Uint8Array(12),aad=new Uint8Array(headerLength+4)
 iv.set(header.subarray(24,32));new DataView(iv.buffer).setUint32(8,part)
 aad.set(header);new DataView(aad.buffer).setUint32(headerLength,part)
 return {name:'AES-GCM',iv,additionalData:aad}
}
export async function sealViewerProject(source:File,project:ViewerProject,password:string){
 const {panos,...settings}=project
 const manifest:BundleInfo={source:info(source),project:settings,photos:panos.map(p=>({...info(p.file),id:p.id,position:p.position}))}
 const json=new TextEncoder().encode(JSON.stringify(manifest))
 if(json.length>4_000_000)throw Error('Le projet contient trop de données d’annotation pour un seul fichier.')
 const prefix=new ArrayBuffer(4)
 new DataView(prefix).setUint32(0,json.length)
 const plain=new Blob([prefix,json,source,...panos.map(p=>p.file)])
 if(plain.size>maximum)throw Error('Le fichier de partage local accepte jusqu’à 320 Mio. Pour ce jeu de données, exporte le DXF ou utilise un extrait.')
 const header=new Uint8Array(headerLength)
 header.set(magic);header.set(crypto.getRandomValues(new Uint8Array(24)),8)
 new DataView(header.buffer).setUint32(32,plain.size)
 const key=await derive(password,header.slice(8,24)),parts:BlobPart[]=[header]
 for(let offset=0,i=0;offset<plain.size;offset+=chunkSize,i++){
  const chunk=await plain.slice(offset,offset+chunkSize).arrayBuffer()
  parts.push(await crypto.subtle.encrypt(params(header,i),key,chunk))
 }
 return new Blob(parts,{type:'application/octet-stream'})
}
function isPoint(p:unknown):p is ViewerPoint{return Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v))}
function isRecording(o:unknown):o is RecordInfo{
 if(!o||typeof o!=='object')return false
 const a=o as RecordInfo
 return typeof a.name==='string'&&a.name.length<=260&&typeof a.type==='string'&&Number.isInteger(a.size)&&a.size>0
}
function readDrawings(o:unknown):ViewerDrawing[]{
 if(!Array.isArray(o)||o.length>5000)throw Error('Liste des dessins invalide.')
 return o.map((d:ViewerDrawing)=>{
  if(!d||typeof d.id!=='string'||typeof d.layer!=='string'||typeof d.label!=='string'||!['point','line','polygon'].includes(d.kind)||
   !Array.isArray(d.vertices)||d.vertices.length<(d.kind==='point'?1:d.kind==='line'?2:3)||d.vertices.length>500||!d.vertices.every(isPoint))
   throw Error('Géométrie de dessin invalide.')
  return {...d,matricule:typeof d.matricule==='string'?d.matricule:undefined,code:typeof d.code==='string'?d.code:undefined,
   vertexMatricules:Array.isArray(d.vertexMatricules)&&d.vertexMatricules.length===d.vertices.length&&d.vertexMatricules.every(n=>typeof n==='string')?d.vertexMatricules:undefined}
 })
}
function readRaster(o:unknown):RasterSettings{
 const r=o as Partial<RasterSettings>|undefined
 if(!r)return rasterDefaults
 const affine=r.world
 return {
  epsg:typeof r.epsg==='string'?r.epsg:'',
  gsd:typeof r.gsd==='string'?r.gsd:'',
  output:r.output==='ft'||r.output==='cm'?r.output:'m',
  native:r.native==='ft'||r.native==='us-ft'||r.native==='deg'||r.native==='m'?r.native:'',
  world:Array.isArray(affine)&&affine.length===6&&affine.every(Number.isFinite)?affine:null,
 }
}
export async function openViewerProject(file:File,password:string):Promise<{source:File;project:ViewerProject}>{
 const header=new Uint8Array(await file.slice(0,headerLength).arrayBuffer())
 if(header.length!==headerLength||magic.some((byte,i)=>header[i]!==byte))throw Error('Ce fichier ne correspond pas à un projet Viewer chiffré.')
 const size=new DataView(header.buffer).getUint32(32),count=Math.ceil(size/chunkSize)
 if(size<4||size>maximum||file.size!==headerLength+size+count*tagLength)throw Error('Le fichier est incomplet ou trop volumineux.')
 const key=await derive(password,header.slice(8,24)),chunks:ArrayBuffer[]=[]
 for(let i=0,offset=headerLength;i<count;i++){
  const end=offset+Math.min(chunkSize,size-i*chunkSize)+tagLength
  try{chunks.push(await crypto.subtle.decrypt(params(header,i),key,await file.slice(offset,end).arrayBuffer()))}
  catch{throw Error('Phrase secrète incorrecte ou fichier altéré.')}
  offset=end
 }
 const plain=new Blob(chunks),prefix=await plain.slice(0,4).arrayBuffer()
 const jsonLength=new DataView(prefix).getUint32(0)
 if(jsonLength<=0||jsonLength>4_000_000||jsonLength+4>size)throw Error('Métadonnées de projet invalides.')
 const manifest=JSON.parse(await plain.slice(4,4+jsonLength).text()) as BundleInfo
 if(!manifest||!isRecording(manifest.source)||!manifest.project||!Array.isArray(manifest.photos)||manifest.photos.length>6)
  throw Error('Métadonnées de projet incomplètes.')
 let offset=4+jsonLength
 function extract(item:RecordInfo){
  if(offset+item.size>size)throw Error('Pièce jointe incomplète.')
  const result=new File([plain.slice(offset,offset+item.size)],item.name,{type:item.type})
  offset+=item.size
  return result
 }
 const source=extract(manifest.source),project:ViewerProject={
  drawings:readDrawings(manifest.project.drawings),raster:readRaster(manifest.project.raster),
  cuts:readCuts(manifest.project.cuts),topoProjectId:typeof manifest.project.topoProjectId==='string'?manifest.project.topoProjectId:undefined,
  cloudEpsg:typeof manifest.project.cloudEpsg==='string'?manifest.project.cloudEpsg:'',
  panos:manifest.photos.map(p=>{
   if(!isRecording(p)||typeof p.id!=='string'||!isPoint(p.position)||p.size>12*1024*1024)throw Error('Panoramique invalide.')
   return {id:p.id,position:p.position,file:extract(p)}
  }),
 }
 if(offset!==size)throw Error('La taille annoncée du projet est incohérente.')
 return {source,project}
}
