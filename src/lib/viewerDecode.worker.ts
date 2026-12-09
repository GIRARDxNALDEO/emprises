import {Copc,Las,type Hierarchy} from 'copc'
import type {CloudData,RasterData,RasterGeo,ViewerData,ViewerUnit,ViewerWorkerMessage} from './viewerTypes'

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
 const signature=await file.slice(hdr.headerLength+2,hdr.headerLength+6).text()
 const indexed=compressed&&hdr.vlrCount>0&&signature==='copc'
 if(compressed&&!indexed&&(file.size>220*1024*1024||count>25_000_000))throw Error('Ce LAZ monolithique dépasse la capacité de prévisualisation. Utilise un extrait ou un fichier COPC.')
 const step=Math.ceil(count/max),sample=indexed?Math.min(max,count):Math.ceil(count/step)
 const positions=new Float32Array(sample*3),integers=new Int32Array(sample*3)
 const colors=rgbOffsets[format]!==undefined?new Uint8Array(sample*3):null
 const classes=new Uint8Array(sample),intensity=new Uint16Array(sample)
 const origin=hdr.min.map((n,i)=>n/2+hdr.max[i]/2) as CloudData['origin']
 const scaled=hdr.offset.map((n,i)=>n-origin[i])
 let written=0
 function write(data:DataView,pos:number){
  for(let axis=0;axis<3;axis++){
   const index=written*3+axis,raw=data.getInt32(pos+axis*4,true)
   integers[index]=raw
   positions[index]=raw*hdr.scale[axis]+scaled[axis]
  }
  if(colors){
   const color=rgbOffsets[format]
   for(let axis=0;axis<3;axis++){
    const n=data.getUint16(pos+color+axis*2,true)
    colors[written*3+axis]=n>255?n>>8:n
   }
  }
  intensity[written]=data.getUint16(pos+12,true)
  classes[written]=format>=6?data.getUint8(pos+16):data.getUint8(pos+15)&31
  written++
 }
 if(indexed){
  progress('Lecture de l’index COPC…')
  const get=async(start:number,end:number)=>{
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end-start>64*1024*1024)
    throw Error('Index COPC invalide.')
   return new Uint8Array(await file.slice(start,end).arrayBuffer())
  }
  const copc=await Copc.create(get),laz=await lazDecoder()
  const nodes=new Map<string,Hierarchy.Node>(),seen=new Set<number>()
  const pages:[string,Hierarchy.Page][]=[['0-0-0-0',copc.info.rootHierarchyPage]]
  function depth(key:string){return Number(key.split('-')[0])}
  let available=0
  while(pages.length&&seen.size<128&&available<sample*3&&nodes.size<30_000){
   pages.sort((a,b)=>depth(b[0])-depth(a[0]))
   const [,page]=pages.pop()!
   if(seen.has(page.pageOffset))continue
   seen.add(page.pageOffset)
   const subtree=await Copc.loadHierarchyPage(get,page)
   for(const [key,node] of Object.entries(subtree.nodes)){
    if(!node||node.pointCount<=0||node.pointCount*record>32*1024*1024||nodes.has(key))continue
    nodes.set(key,node);available+=node.pointCount
   }
   for(const [key,next] of Object.entries(subtree.pages))if(next&&!seen.has(next.pageOffset))pages.push([key,next])
  }
  const levels=new Map<number,Hierarchy.Node[]>()
  for(const [key,node] of nodes){
   const level=depth(key)
   const entries=levels.get(level)
   if(entries)entries.push(node);else levels.set(level,[node])
  }
  for(const [,entries] of [...levels].sort((a,b)=>a[0]-b[0])){
   const size=entries.reduce((sum,node)=>sum+node.pointCount,0),budget=Math.min(sample-written,size)
   if(!budget)break
   let first=0
   for(const node of entries){
    const from=Math.floor(first*budget/size),to=Math.floor((first+node.pointCount)*budget/size)
    first+=node.pointCount
    if(from===to)continue
    const bytes=await Copc.loadPointDataBuffer(get,copc.header,node,laz)
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    for(let i=0;i<to-from;i++)write(view,Math.floor(i*node.pointCount/(to-from))*record)
   }
   progress('Aperçu COPC · '+Math.floor(written*100/sample)+' %')
  }
  if(!written)throw Error('Aucun point exploitable dans les nœuds COPC.')
 }else if(compressed){
  progress('Décompression LAZ…')
  const laz=await lazDecoder()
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
 return {kind:'cloud',positions:positions.subarray(0,written*3),colors:colors?.some(n=>n>0)?colors.subarray(0,written*3):null,
  classes:classes.subarray(0,written),intensity:intensity.subarray(0,written),origin,
  grid:{integers:integers.subarray(0,written*3),scale:hdr.scale,offset:hdr.offset},bounds:{min:hdr.min,max:hdr.max},total:count,...await cloudReference(file,hdr)}
}
async function lazDecoder(){
 const [{default:create},{default:wasm}]=await Promise.all([
  import('laz-perf/lib/web/laz-perf.js'),import('laz-perf/lib/web/laz-perf.wasm?url')
 ])
 return create({locateFile:()=>wasm})
}
async function cloudReference(file:File,hdr:ReturnType<typeof Las.Header.parse>):Promise<{unit:ViewerUnit;epsg:number|null}>{
 let unit:ViewerUnit='u.',epsg:number|null=null
 const decode=new TextDecoder()
 function readWkt(wkt:string){
  const projected=wkt.search(/\b(?:PROJCRS|PROJCS|PROJECTEDCRS)\s*\[/i)
  const geographic=wkt.search(/^\s*(?:GEOGCS|GEOGCRS|GEOGRAPHICCRS)\s*\[/i)
  const start=projected>=0?projected:geographic
  if(start>=0){
   let end=start,level=0,quoted=false
   for(;end<wkt.length;end++){
    const c=wkt[end]
    if(c==='"')quoted=!quoted
    if(quoted)continue
    if(c==='[')level++
    if(c===']'&&--level===0){end++;break}
   }
   const outer=wkt.slice(start,end).trim()
   const code=outer.match(/(?:AUTHORITY|ID)\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?[^\]]*\]\s*\]\s*$/i)
   if(code)epsg=Number(code[1])
   if(projected<0)return
   const units=[...outer.matchAll(/(?:LENGTHUNIT|UNIT)\s*\[\s*"[^"]+"\s*,\s*([0-9.]+)/gi)]
   const factor=Number(units.at(-1)?.[1])
   if(factor===1)unit='m'
   if(Math.abs(factor-.3048)<1e-10||Math.abs(factor-1200/3937)<1e-10)unit='ft'
  }
 }
 try{
  const headerEnd=Math.min(hdr.pointDataOffset,2*1024*1024)
  const reader=new DataView(await file.slice(0,headerEnd).arrayBuffer())
  let at=hdr.headerLength
  for(let i=0;i<hdr.vlrCount&&at+54<=reader.byteLength;i++){
   const vendor=decode.decode(new Uint8Array(reader.buffer,at+2,16)).replace(/\0.*$/,'')
   const id=reader.getUint16(at+18,true),len=reader.getUint16(at+20,true)
   at+=54
   if(at+len>reader.byteLength)break
   if(vendor==='LASF_Projection'&&id===34735){
    let projectedCode:number|null=null,geographicCode:number|null=null,model:number|null=null
    for(let k=at+8;k+8<=at+len;k+=8){
     if(reader.getUint16(k+2,true)!==0)continue
     const key=reader.getUint16(k,true),value=reader.getUint16(k+6,true)
     if(key===1024)model=value
     if(key===3076)unit=value===9001?'m':value===9002||value===9003?'ft':'u.'
     if(key===3072&&value>0&&value!==32767)projectedCode=value
     if(key===2048&&value>0&&value!==32767)geographicCode=value
    }
    epsg=projectedCode??(model===2?geographicCode:null)??epsg
   }
   if(vendor==='LASF_Projection'&&id===2112)readWkt(decode.decode(new Uint8Array(reader.buffer,at,len)).replace(/\0.*$/,''))
   at+=len
  }
  let offset=hdr.evlrOffset
  for(let i=0;i<Math.min(hdr.evlrCount,128)&&!epsg&&offset>=hdr.pointDataOffset&&offset+60<=file.size;i++){
   const bytes=await file.slice(offset,offset+60).arrayBuffer(),record=new DataView(bytes)
   const size=Number(record.getBigUint64(20,true)),vendor=decode.decode(new Uint8Array(bytes,2,16)).replace(/\0.*$/,'')
   if(!Number.isSafeInteger(size)||offset+60+size>file.size)break
   if(vendor==='LASF_Projection'&&record.getUint16(18,true)===2112&&size<=1_000_000)
    readWkt(decode.decode(await file.slice(offset+60,offset+60+size).arrayBuffer()).replace(/\0.*$/,''))
   offset+=60+size
  }
 }catch{/* Coordinates remain in file units if the metadata is unavailable. */}
 if(unit==='u.'&&epsg!==null&&(epsg===2154||epsg===9794||(epsg>=3942&&epsg<=3950)||(epsg>=9842&&epsg<=9850)||(epsg>=32601&&epsg<=32760)))unit='m'
 return {unit,epsg}
}

async function ortho(file:File,limit:number):Promise<RasterData>{
 const {fromBlob}=await import('geotiff')
 const tiff=await fromBlob(file),image=await tiff.getImage()
 const sourceWidth=image.getWidth(),sourceHeight=image.getHeight()
 let preview=image
 const masks:typeof image[]=[]
 for(let i=1,n=Math.min(await tiff.getImageCount(),32);i<n;i++){
  const candidate=await tiff.getImage(i),w=candidate.getWidth(),h=candidate.getHeight()
  if((Number(await candidate.fileDirectory.getValue('NewSubfileType'))&4)!==0){masks.push(candidate);continue}
  if(Math.abs(w/h-sourceWidth/sourceHeight)<.02&&Math.max(w,h)>=limit&&Math.max(w,h)<Math.max(preview.getWidth(),preview.getHeight()))preview=candidate
 }
 if(preview.getWidth()*preview.getHeight()>(limit<=2048?36_000_000:80_000_000))throw Error('Cette orthophoto nécessite des pyramides internes ou un extrait pour être affichée ici.')
 const ratio=Math.min(1,limit/Math.max(sourceWidth,sourceHeight))
 const width=Math.max(1,Math.round(sourceWidth*ratio)),height=Math.max(1,Math.round(sourceHeight*ratio))
 let geo:RasterGeo|null=null
 const m=image.fileDirectory.getValue('ModelTransformation') as number[]|undefined
 const tie=(await image.getTiePoints())[0]
 const pixel=image.fileDirectory.getValue('ModelPixelScale') as number[]|undefined
 let affine:RasterGeo['affine']|null=null
 if(m?.length===16)affine=[m[0],m[1],m[3],m[4],m[5],m[7]]
 else if(tie&&pixel?.length&&pixel[0]&&pixel[1]){
  affine=[pixel[0],0,tie.x-tie.i*pixel[0],0,-pixel[1],tie.y+tie.j*pixel[1]]
 }
 if(affine?.every(Number.isFinite)&&Math.abs(affine[0]*affine[4]-affine[1]*affine[3])>1e-30){
  const keys=image.getGeoKeys()
  const geographic=keys?.GTModelTypeGeoKey===2
  const epsg=Number(geographic?keys?.GeographicTypeGeoKey:keys?.ProjectedCSTypeGeoKey)
  const linear=Number(keys?.ProjLinearUnitsGeoKey)
  const angleUnit=Number(keys?.GeogAngularUnitsGeoKey)
  const knownMetric=epsg===2154||epsg===9794||epsg===3857||(epsg>=3942&&epsg<=3950)||(epsg>=32601&&epsg<=32760)
  const native=geographic?(angleUnit===9102||(!Number.isFinite(angleUnit)&&epsg===4326)?'deg':null)
   :linear===9002?'ft':linear===9003?'us-ft':linear===9001||(!Number.isFinite(linear)&&knownMetric)?'m':null
  if(keys?.GTRasterTypeGeoKey===2){
   affine[2]-=(affine[0]+affine[1])/2
   affine[5]-=(affine[3]+affine[4])/2
  }
  geo={affine,epsg:Number.isInteger(epsg)&&epsg>0&&epsg!==32767?epsg:null,native}
 }
 progress('Préparation de l’orthophoto…')
 const rgb=await preview.readRGB({width,height,interleave:true,enableAlpha:true})
 const pixels=width*height,bands=rgb.length/pixels
 if(bands<3||!Number.isInteger(bands))throw Error('Bandes couleur non prises en charge pour cette orthophoto.')
 const maskImage=masks.find(candidate=>candidate.getWidth()===preview.getWidth()&&candidate.getHeight()===preview.getHeight())
  ??masks.find(candidate=>candidate.getWidth()*candidate.getHeight()<=(limit<=2048?36_000_000:80_000_000))
 const mask=maskImage?await maskImage.readRasters({width,height,samples:[0],interleave:true}):null
 const nodata=preview.getGDALNoData()??image.getGDALNoData()
 const pi=Number(await preview.fileDirectory.getValue('PhotometricInterpretation'))
 const extra=await preview.fileDirectory.getValue('ExtraSamples')
 const alphaSample=Array.isArray(extra)||ArrayBuffer.isView(extra)?Array.from(extra as ArrayLike<number>).findIndex(v=>v===1||v===2):-1
 const alphaBand=pi===2&&alphaSample>=0&&3+alphaSample<bands?3+alphaSample:-1
 const bits=await preview.fileDirectory.getValue('BitsPerSample') as ArrayLike<number>|undefined
 const isRgb=pi===2,associated=alphaBand>=0&&Number((extra as ArrayLike<number>)[alphaSample])===1
 const gray=pi===0||pi===1
 const grayAlpha=gray&&alphaSample>=0?await preview.readRasters({width,height,samples:[1+alphaSample],interleave:true}):null
 const rawGray=nodata!==null&&gray?await preview.readRasters({width,height,samples:[0],interleave:true}):null
 const buffer=new Uint8ClampedArray(pixels*4)
 const normalize=(raw:number,band:number)=>raw*255/(2**(isRgb?(bits?.[band]??8):8)-1)
 const same=(value:number)=>Object.is(value,nodata)||value===nodata
 for(let i=0;i<pixels;i++){
  const offset=i*bands,alpha=alphaBand>=0?normalize(rgb[offset+alphaBand],alphaBand):grayAlpha?grayAlpha[i]*255/(2**(bits?.[1+alphaSample]??8)-1):255
  const invisible=(mask&&mask[i]===0)||(nodata!==null&&(rawGray?same(rawGray[i]):isRgb&&same(rgb[offset])&&same(rgb[offset+1])&&same(rgb[offset+2])))
  if(invisible||alpha<=0)continue
  const unpremultiply=associated?255/alpha:1
  for(let c=0;c<3;c++)buffer[i*4+c]=normalize(rgb[offset+c],c)*unpremultiply
  buffer[i*4+3]=alpha
 }
 return {kind:'raster',image:await createImageBitmap(new ImageData(buffer,width,height),{imageOrientation:'flipY'}),width:sourceWidth,height:sourceHeight,sourceWidth,sourceHeight,unit:'px',geo}
}

async function load(file:File,max:number,limit:number):Promise<ViewerData>{
 if(/\.la[sz]$/i.test(file.name))return cloud(file,max)
 if(/\.tiff?$/i.test(file.name))return ortho(file,limit)
 if(!/\.(jpe?g|png|webp)$/i.test(file.name))throw Error('Formats acceptés : LAS, LAZ, GeoTIFF, JPEG, PNG et WebP.')
 const raw=await createImageBitmap(file,{imageOrientation:'flipY'})
 const width=raw.width,height=raw.height,ratio=Math.min(1,limit/Math.max(width,height))
 if(ratio===1)return {kind:'raster',image:raw,width,height,sourceWidth:width,sourceHeight:height,unit:'px',geo:null}
 try{
  const image=await createImageBitmap(raw,{resizeWidth:Math.max(1,Math.round(width*ratio)),resizeHeight:Math.max(1,Math.round(height*ratio))})
  return {kind:'raster',image,width,height,sourceWidth:width,sourceHeight:height,unit:'px',geo:null}
 }finally{raw.close()}
}
self.onmessage=({data}:{data:{file:File;max:number;limit:number}})=>{
 void load(data.file,data.max,data.limit).then(result=>{
  if(result.kind==='cloud'){
   const transfer:Transferable[]=[result.positions.buffer as ArrayBuffer,result.grid.integers.buffer as ArrayBuffer,result.classes.buffer as ArrayBuffer,result.intensity.buffer as ArrayBuffer]
   if(result.colors)transfer.push(result.colors.buffer as ArrayBuffer)
   self.postMessage({data:result} satisfies ViewerWorkerMessage,{transfer})
  }else self.postMessage({data:result} satisfies ViewerWorkerMessage,{transfer:[result.image]})
 }).catch(error=>self.postMessage({error:error instanceof Error?error.message:String(error)} satisfies ViewerWorkerMessage))
}
