import {Las} from 'copc'
import type {CloudData,RasterData,ViewerData,ViewerUnit,ViewerWorkerMessage} from './viewerTypes'

const progress=(message:string)=>self.postMessage({progress:message} satisfies ViewerWorkerMessage)
const rgbOffsets:Record<number,number>={2:20,3:28,5:28,7:30,8:30,10:30}
const recordLengths=[20,28,26,34,57,63,30,36,38,59,67]

async function cloud(file:File,max:number):Promise<CloudData>{
 const head=new Uint8Array(await file.slice(0,375).arrayBuffer())
 const hdr=Las.Header.parse(head)
 const compressed=(head[104]&128)!==0
 const {pointCount:count,pointDataOffset:start,pointDataRecordLength:record,pointDataRecordFormat:format}=hdr
 if(!Number.isSafeInteger(count)||count<=0||record<(recordLengths[format]??Infinity)||start<227||start>=file.size||
  !hdr.scale.every(n=>n>0&&Number.isFinite(n))||![...hdr.min,...hdr.max,...hdr.offset].every(Number.isFinite))throw Error('En-tête LAS/LAZ incomplet ou invalide.')
 if(!compressed&&count>Math.floor((file.size-start)/record))throw Error('Fichier LAS tronqué.')
 if(compressed&&(file.size>220*1024*1024||count>25_000_000))throw Error('Ce LAZ monolithique dépasse la capacité de prévisualisation. Utilise un extrait ou un LAS non compressé.')
 const step=Math.ceil(count/max),sample=Math.ceil(count/step)
 const positions=new Float32Array(sample*3)
 const colors=rgbOffsets[format]!==undefined?new Uint8Array(sample*3):null
 const origin=hdr.min.map((n,i)=>n/2+hdr.max[i]/2) as CloudData['origin']
 const scaled=hdr.offset.map((n,i)=>n-origin[i])
 let written=0
 function write(data:DataView,pos:number){
  for(let axis=0;axis<3;axis++)positions[written*3+axis]=data.getInt32(pos+axis*4,true)*hdr.scale[axis]+scaled[axis]
  if(colors){
   const color=rgbOffsets[format]
   for(let axis=0;axis<3;axis++){
    const n=data.getUint16(pos+color+axis*2,true)
    colors[written*3+axis]=n>255?n>>8:n
   }
  }
  written++
 }
 if(compressed){
  progress('Décompression LAZ…')
  const [{default:create},{default:wasm}]=await Promise.all([
   import('laz-perf/lib/web/laz-perf.js'),import('laz-perf/lib/web/laz-perf.wasm?url')
  ])
  const laz=await create({locateFile:()=>wasm})
  const bytes=new Uint8Array(await file.arrayBuffer())
  const blob=laz._malloc(bytes.length),row=laz._malloc(record)
  const reader=new laz.LASZip()
  try{
   if(!blob||!row)throw Error('Mémoire insuffisante pour ce LAZ.')
   laz.HEAPU8.set(bytes,blob)
   reader.open(blob,bytes.length)
   let view=new DataView(laz.HEAPU8.buffer)
   for(let i=0;i<count;i++){
    reader.getPoint(row)
    if(i%step===0){
     if(view.buffer!==laz.HEAPU8.buffer)view=new DataView(laz.HEAPU8.buffer)
     write(view,row)
    }
    if(i%500000===0)progress('Décompression LAZ · '+Math.floor(i*100/count)+' %')
   }
  }finally{reader.delete();laz._free(row);laz._free(blob)}
 }else{
  const chunk=Math.max(1,Math.floor(4*1024*1024/record))
  for(let i=0;i<count;i+=chunk){
   const end=Math.min(i+chunk,count)
   const data=new DataView(await file.slice(start+i*record,start+end*record).arrayBuffer())
   for(let j=Math.ceil(i/step)*step;j<end;j+=step)write(data,(j-i)*record)
   if(i% (chunk*8)===0)progress('Lecture LAS · '+Math.floor(i*100/count)+' %')
  }
 }
 return {kind:'cloud',positions,colors:colors?.some(n=>n>0)?colors:null,origin,total:count,unit:await cloudUnit(file,hdr)}
}
async function cloudUnit(file:File,hdr:ReturnType<typeof Las.Header.parse>):Promise<ViewerUnit>{
 try{
  const headerEnd=Math.min(hdr.pointDataOffset,2*1024*1024)
  const reader=new DataView(await file.slice(0,headerEnd).arrayBuffer())
  const utf8=new TextDecoder()
  let at=hdr.headerLength
  for(let i=0;i<hdr.vlrCount&&at+54<=reader.byteLength;i++){
   const vendor=utf8.decode(new Uint8Array(reader.buffer,at+2,16)).replace(/\0.*$/,'')
   const id=reader.getUint16(at+18,true),len=reader.getUint16(at+20,true)
   at+=54
   if(at+len>reader.byteLength)break
   if(vendor==='LASF_Projection'&&id===34735){
    for(let k=at+8;k+8<=at+len;k+=8){
     if(reader.getUint16(k,true)===3076&&reader.getUint16(k+2,true)===0){
      const unit=reader.getUint16(k+6,true)
      return unit===9001?'m':unit===9002?'ft':'u.'
     }
    }
   }
   if(vendor==='LASF_Projection'&&id===2112){
    const wkt=utf8.decode(new Uint8Array(reader.buffer,at,len))
    const units=[...wkt.matchAll(/(?:LENGTHUNIT|UNIT)\s*\[\s*"[^"]+"\s*,\s*([0-9.]+)/gi)]
    if(/^\s*(PROJCRS|PROJCS|COMPD_CS|COMPOUNDCRS)/.test(wkt)&&units.length&&units.every(m=>[1,0.0174532925199433].some(u=>Math.abs(Number(m[1])-u)<1e-10)))return 'm'
   }
   at+=len
  }
 }catch{/* Coordinates remain in file units if the metadata is unavailable. */}
 return 'u.'
}

async function ortho(file:File,limit:number):Promise<RasterData>{
 const {fromBlob}=await import('geotiff')
 const tiff=await fromBlob(file),image=await tiff.getImage()
 const sourceWidth=image.getWidth(),sourceHeight=image.getHeight()
 let preview=image
 for(let i=1,n=Math.min(await tiff.getImageCount(),32);i<n;i++){
  const candidate=await tiff.getImage(i),w=candidate.getWidth(),h=candidate.getHeight()
  if(Math.abs(w/h-sourceWidth/sourceHeight)<.02&&Math.max(w,h)>=limit&&Math.max(w,h)<Math.max(preview.getWidth(),preview.getHeight()))preview=candidate
 }
 if(preview.getWidth()*preview.getHeight()>(limit<=2048?36_000_000:80_000_000))throw Error('Cette orthophoto nécessite des pyramides internes ou un extrait pour être affichée ici.')
 const ratio=Math.min(1,limit/Math.max(sourceWidth,sourceHeight))
 const width=Math.max(1,Math.round(sourceWidth*ratio)),height=Math.max(1,Math.round(sourceHeight*ratio))
 let worldWidth=sourceWidth,worldHeight=sourceHeight,unit:ViewerUnit='px',note=''
 try{
  const m=image.fileDirectory.getValue('ModelTransformation') as number[]|undefined
  if(m&&(Math.abs(m[1])>1e-10||Math.abs(m[4])>1e-10))throw Error('Raster tourné')
  const [west,south,east,north]=image.getBoundingBox()
  const keys=image.getGeoKeys()
  const projection=Number(keys?.ProjectedCSTypeGeoKey)
  const linear=Number(keys?.ProjLinearUnitsGeoKey)
  if(keys?.GTModelTypeGeoKey===2&&Math.abs(north)<=90&&Math.abs(south)<=90&&east>west&&north>south){
   worldWidth=(east-west)*111195*Math.cos((north+south)*Math.PI/360)
   worldHeight=(north-south)*111195;unit='m';note='Échelle métrique estimée au centre du raster.'
  }else if(Number.isFinite(projection)&&east>west&&north>south&&(linear===9001||linear===9002||
   (!Number.isFinite(linear)&&(projection===2154||projection===9794||(projection>=3942&&projection<=3950)||(projection>=32601&&projection<=32760))))){
   worldWidth=east-west;worldHeight=north-south
   unit=linear===9002?'ft':'m';note='EPSG:'+projection
  }
 }catch{/* The preview can still be measured in pixels. */}
 progress('Préparation de l’orthophoto…')
 const rgb=await preview.readRGB({width,height,interleave:true})
 if(rgb.length!==width*height*3&&rgb.length!==width*height*4)throw Error('Bandes couleur non prises en charge pour cette orthophoto.')
 const buffer=new Uint8ClampedArray(width*height*4),bands=rgb.length/(width*height)
 for(let i=0;i<width*height;i++){
  buffer[i*4]=rgb[i*bands];buffer[i*4+1]=rgb[i*bands+1];buffer[i*4+2]=rgb[i*bands+2];buffer[i*4+3]=bands===4?rgb[i*bands+3]:255
 }
 return {kind:'raster',image:await createImageBitmap(new ImageData(buffer,width,height),{imageOrientation:'flipY'}),width:worldWidth,height:worldHeight,sourceWidth,sourceHeight,unit,note}
}

async function load(file:File,max:number,limit:number):Promise<ViewerData>{
 if(/\.la[sz]$/i.test(file.name))return cloud(file,max)
 if(/\.tiff?$/i.test(file.name))return ortho(file,limit)
 if(!/\.(jpe?g|png|webp)$/i.test(file.name))throw Error('Formats acceptés : LAS, LAZ, GeoTIFF, JPEG, PNG et WebP.')
 const raw=await createImageBitmap(file,{imageOrientation:'flipY'})
 const width=raw.width,height=raw.height,ratio=Math.min(1,limit/Math.max(width,height))
 if(ratio===1)return {kind:'raster',image:raw,width,height,sourceWidth:width,sourceHeight:height,unit:'px',note:''}
 try{
  const image=await createImageBitmap(raw,{resizeWidth:Math.max(1,Math.round(width*ratio)),resizeHeight:Math.max(1,Math.round(height*ratio))})
  return {kind:'raster',image,width,height,sourceWidth:width,sourceHeight:height,unit:'px',note:''}
 }finally{raw.close()}
}
self.onmessage=({data}:{data:{file:File;max:number;limit:number}})=>{
 void load(data.file,data.max,data.limit).then(result=>{
  if(result.kind==='cloud'){
   const transfer:Transferable[]=[result.positions.buffer as ArrayBuffer]
   if(result.colors)transfer.push(result.colors.buffer as ArrayBuffer)
   self.postMessage({data:result} satisfies ViewerWorkerMessage,{transfer})
  }else self.postMessage({data:result} satisfies ViewerWorkerMessage,{transfer:[result.image]})
 }).catch(error=>self.postMessage({error:error instanceof Error?error.message:String(error)} satisfies ViewerWorkerMessage))
}
