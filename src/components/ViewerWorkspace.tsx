import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Box,Camera,Crosshair,FolderOpen,Image as ImageIcon,Layers3,Map as MapIcon,Maximize2,Move,Pencil,Ruler,Scissors,Settings2,SlidersHorizontal,Trash2,Upload,X} from 'lucide-react'
import {ViewerCanvas} from './ViewerCanvas'
import {ViewerMap,type ViewerBackground} from './ViewerMap'
import {ViewerPanorama} from './ViewerPanorama'
import {ViewerShare} from './ViewerShare'
import {buildProfile,ViewerProfile} from './ViewerProfile'
import {localViewerStorage,type ViewerItem,type ViewerPano,type ViewerProject,type ViewerStorage} from '../lib/viewerStorage'
import {alignedSection,classNames,colorForClass,facadeDirection,polygonMetrics} from '../lib/viewerGeometry'
import {decimal,rasterDefaults,rasterMeasure,worldFile,type RasterOutput,type RasterSettings} from '../lib/viewerRaster'
import {exportDrawingDxf} from '../lib/viewerDxf'
import {matchingWorldFile,viewerSources} from '../lib/viewerImport'
import {ViewerCrsPicker} from './ViewerCrsPicker'
import {ViewerCutPanel} from './ViewerCutPanel'
import {useViewerTopoCodes,type ViewerTopoProject} from './ViewerTopoCodes'
import {TopoLibraryEditor} from './TopoLibraryEditor'
import {angleAt,distanceComponents,midpoint,perpendicularToLine} from '../lib/viewerAnnotations'
import {readCuts} from '../lib/viewerCuts'
import type {RasterNativeUnit,ViewerColor,ViewerCut,ViewerData,ViewerDrawing,ViewerLabel,ViewerPoint,ViewerProjection,ViewerUnit,ViewerWorkerMessage} from '../lib/viewerTypes'

type Drawer='tools'|'drawings'|'display'|'reference'|'map'|'files'|'cuts'|'annotations'
type Mode='navigate'|'distance'|'surface'|'section'|'drawing'|'pano'|'angle'|'perpendicular'|'cutCenter'
type Alignment='free'|'facade'|'angle'
const EMPTY:ViewerPoint[]=[]
const EMPTY_PROJECT:ViewerProject={drawings:[],raster:rasterDefaults,cloudEpsg:'',panos:[]}
const format=(n:number)=>n.toLocaleString('fr-FR',{maximumFractionDigits:2})
const size=(n:number)=>format(n/1024/1024)+' Mo'
const shapeName={point:'Point',line:'Ligne',polygon:'Polygone'}
const presets={medium:{label:'Moyenne',density:.28,shade:.22,spread:1.5,size:2.5},high:{label:'Haute',density:.62,shade:.38,spread:2,size:2},ultra:{label:'Ultra',density:1,shade:.48,spread:2.5,size:1.75}}
const noCuts:ViewerCut[]=[]
const noProjects:ViewerTopoProject[]=[]
const searchable=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
function epsgCode(value:string){
 const code=value.trim().replace(/^EPSG\s*:\s*/i,'')
 return /^[1-9]\d{2,5}$/.test(code)?Number(code):null
}
const positive=(s:string)=>Math.max(0,decimal(s)||0)

export default function ViewerWorkspace({userId,orgId='',topoProjects=noProjects,adminOrgIds=[],storage=localViewerStorage}:{
 userId:string;orgId?:string;topoProjects?:ViewerTopoProject[];adminOrgIds?:string[];storage?:ViewerStorage
}){
 const input=useRef<HTMLInputElement>(null)
 const folder=useRef<HTMLInputElement>(null)
 const [importFiles,setImportFiles]=useState<File[]>([])
 const [drawer,setDrawer]=useState<Drawer|null>(null)
 const [mapCenter,setMapCenter]=useState(0)
 const panoInput=useRef<HTMLInputElement>(null)
 const slot=useRef<HTMLDivElement>(null)
 const [portal]=useState(()=>document.createElement('div'))
 const worker=useRef<Worker|null>(null)
 const loadId=useRef(0),alive=useRef(true)
 const [items,setItems]=useState<ViewerItem[]>([])
 const [active,setActive]=useState<{name:string;id?:string;data:ViewerData;file:File}|null>(null)
 const [project,setProject]=useState<ViewerProject>(EMPTY_PROJECT)
 const [progress,setProgress]=useState('')
 const [error,setError]=useState('')
 const [cacheNote,setCacheNote]=useState('')
 const [mode,setMode]=useState<Mode>('navigate')
 const [marks,setMarks]=useState<ViewerPoint[]>(EMPTY)
 const [unitOverride,setUnitOverride]=useState<ViewerUnit|null>(null)
 const [closed,setClosed]=useState(false)
 const [pointSize,setPointSize]=useState(2)
 const [sectionWidth,setSectionWidth]=useState('1')
 const [widthInUse,setWidthInUse]=useState(1)
 const [alignment,setAlignment]=useState<Alignment>('free')
 const [anchor,setAnchor]=useState<ViewerPoint|null>(null)
 const [angle,setAngle]=useState('0')
 const [length,setLength]=useState('20')
 const [offset,setOffset]=useState('0')
 const [searchRadius,setSearchRadius]=useState('5')
 const [perpendicular,setPerpendicular]=useState(false)
 const [shape,setShape]=useState<ViewerDrawing['kind']>('line')
 const [layer,setLayer]=useState('DESSIN')
 const [comment,setComment]=useState('')
 const [snap,setSnap]=useState(true)
 const [color,setColor]=useState<ViewerColor>('rgb')
 const [hidden,setHidden]=useState<ReadonlySet<number>>(new Set())
 const [hiddenLayers,setHiddenLayers]=useState<ReadonlySet<string>>(new Set())
 const [selectedCut,setSelectedCut]=useState('')
 const [cutProfileOpen,setCutProfileOpen]=useState(false)
 const [projection,setProjection]=useState<ViewerProjection>('orthographic')
 const [density,setDensity]=useState(.62)
 const [shading,setShading]=useState(.38)
 const [shadeSpread,setShadeSpread]=useState(2)
 const [draftMatricule,setDraftMatricule]=useState('')
 const [draftCode,setDraftCode]=useState('')
 const [codeSearch,setCodeSearch]=useState('')
 const [blackTransparent,setBlackTransparent]=useState(false)
 const [keyedRaster,setKeyedRaster]=useState<{original:ImageBitmap;image:ImageBitmap}|null>(null)
 const [opacity,setOpacity]=useState(1)
 const [baseOpacity,setBaseOpacity]=useState(1)
 const [background,setBackground]=useState<ViewerBackground>('plan')
 const [mapMode,setMapMode]=useState(false)
 const [camera,setCamera]=useState<{kind:'plan'|'orbit';revision:number}>({kind:'orbit',revision:0})
 const [full,setFull]=useState(false)
 const [dragging,setDragging]=useState(false)
 const [panorama,setPanorama]=useState<ViewerPano|null>(null)

 const data=active?.data,cloud=data?.kind==='cloud'?data:null,raster=data?.kind==='raster'?data:null
 const measure=useMemo(()=>raster?rasterMeasure(raster,project.raster):null,[raster,project.raster])
 const epsg=cloud?(epsgCode(project.cloudEpsg)||cloud.epsg):raster?(epsgCode(project.raster.epsg)||raster.geo?.epsg||null):null
 const unit=unitOverride??cloud?.unit??'u.'
 const distanceUnit=raster?project.raster.output:unit
 const cuts=project.cuts??noCuts
 const selectedBox=cuts.find(cut=>cut.id===selectedCut)
 const displayCuts=useMemo(()=>mode==='cutCenter'?noCuts:cuts,[mode,cuts])
 const editCutId=drawer==='cuts'?selectedCut:''
 const display=useMemo(()=>({color,hidden,clip:null,opacity,density,shading,shadeSpread,cuts:displayCuts,selectedCut:editCutId}),[color,hidden,opacity,density,shading,shadeSpread,displayCuts,editCutId])
 const linkedTopo=topoProjects.find(p=>p.id===project.topoProjectId)
 const libraryOrg=linkedTopo?.organization_id??orgId
 const topo=useViewerTopoCodes(userId,libraryOrg,linkedTopo?.id??'')
 const symbols=useMemo(()=>{
  const words=searchable(codeSearch.trim()).split(/\s+/)
  return topo.codes.filter(c=>(c.geometry===shape||(c.geometry==='pair'&&shape==='line'))&&words.every(word=>searchable(c.code+' '+c.label+' '+c.family).includes(word))).slice(0,40)
 },[topo.codes,codeSearch,shape])
 const codeLabel=(code?:string)=>topo.codes.find(item=>item.code===code)?.label??code??''
 const usedMatricules=new Set(project.drawings.flatMap(item=>item.vertexMatricules??(item.matricule?[item.matricule]:[])))
 let nextNumber=1
 const draftNumbers=Array.from({length:Math.max(1,mode==='drawing'?marks.length:0)},()=>{
  let next='P'+String(nextNumber++).padStart(3,'0')
  while(usedMatricules.has(next))next='P'+String(nextNumber++).padStart(3,'0')
  return next
 })
 const nextMatricule=draftNumbers[0]
 const sceneData=useMemo(()=>raster&&blackTransparent&&keyedRaster?.original===raster.image?{...raster,image:keyedRaster.image}:data,[data,raster,blackTransparent,keyedRaster])
 const counts=useMemo(()=>{
  const byClass=new Map<number,number>()
  if(cloud)for(const code of cloud.classes)byClass.set(code,(byClass.get(code)??0)+1)
  return [...byClass].sort((a,b)=>a[0]-b[0])
 },[cloud])
 const drawings=useMemo(()=>project.drawings.filter(d=>!hiddenLayers.has(d.layer)),[project.drawings,hiddenLayers])
 const layers=useMemo(()=>[...new Set(project.drawings.map(d=>d.layer))],[project.drawings])
 useEffect(()=>{
  alive.current=true
  void storage.list(userId).then(list=>{if(alive.current)setItems(list)}).catch(()=>{if(alive.current)setCacheNote('Cache indisponible sur cet appareil. La consultation reste possible pendant cette session.')})
  return ()=>{alive.current=false;++loadId.current;worker.current?.terminate();worker.current=null}
 },[storage,userId])
 useEffect(()=>()=>{if(data?.kind==='raster')data.image.close()},[data])
 useEffect(()=>{
  if(!raster||!blackTransparent)return
  let alive=true,bitmap:ImageBitmap|undefined
  const canvas=document.createElement('canvas'),source=raster.image
  canvas.width=source.width;canvas.height=source.height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  if(!ctx)return
  ctx.drawImage(source,0,0)
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height)
  for(let i=0;i<pixels.data.length;i+=4)if(pixels.data[i]<=2&&pixels.data[i+1]<=2&&pixels.data[i+2]<=2)pixels.data[i+3]=0
  void createImageBitmap(pixels).then(image=>{
   if(!alive){image.close();return}
   bitmap=image;setKeyedRaster({image,original:source})
  }).catch(()=>{if(alive)setError('Le masque du fond noir est indisponible sur cet appareil.')})
  return ()=>{alive=false;bitmap?.close()}
 },[raster,blackTransparent])

 useEffect(()=>{
  if(!active?.id||project===EMPTY_PROJECT)return
  void storage.saveProject(userId,active.id,project).catch(()=>{if(alive.current)setCacheNote('Les modifications n’ont pas pu être enregistrées dans le cache local.')})
 },[active?.id,project,storage,userId])
 useLayoutEffect(()=>{
  if(full)document.body.appendChild(portal)
  else slot.current?.appendChild(portal)
  return ()=>portal.remove()
 },[full,portal])
 useEffect(()=>{
  if(!full)return
  const old=document.body.style.overflow
  document.body.style.overflow='hidden'
  const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setFull(false)}
  window.addEventListener('keydown',onKey)
  return ()=>{document.body.style.overflow=old;window.removeEventListener('keydown',onKey)}
 },[full])
 function cancel(){
  ++loadId.current
  worker.current?.terminate()
  worker.current=null
  setProgress('')
 }
 function reset(next:Mode){
  setMode(next);setMarks(EMPTY);setClosed(false);setError('')
 }
 async function refreshList(){
  const list=await storage.list(userId)
  if(alive.current)setItems(list)
 }
 function showFile(file:File,id?:string,saved?:ViewerProject){
  cancel()
  const generation=loadId.current
  setError('');setCacheNote('');setProgress('Ouverture de '+file.name+'…')
  function fail(message:string){
   if(generation!==loadId.current)return
   cancel();setError(message)
  }
  let reader:Worker
  try{reader=new Worker(new URL('../lib/viewerDecode.worker.ts',import.meta.url),{type:'module'})}
  catch{fail('Le navigateur n’a pas pu démarrer le lecteur de fichiers.');return}
  worker.current=reader
  reader.onerror=reader.onmessageerror=()=>fail('Le navigateur n’a pas pu lire ce fichier. Vérifie le format et la taille de l’extrait.')
  reader.onmessage=({data:reply}:{data:ViewerWorkerMessage})=>{
   if(generation!==loadId.current){if('data' in reply&&reply.data.kind==='raster')reply.data.image.close();return}
   if('progress' in reply){setProgress(reply.progress);return}
   if('error' in reply){fail(reply.error);return}
   const result=reply.data
   reader.terminate();worker.current=null;setProgress('')
   setActive({name:file.name,id,data:result,file})
   setCamera(c=>({kind:result.kind==='cloud'?'orbit':'plan',revision:c.revision+1}))
   setProject(saved?{...saved,cuts:readCuts(saved.cuts)}:EMPTY_PROJECT);setHidden(new Set());setHiddenLayers(new Set())
   setSelectedCut('');setColor('rgb');setOpacity(1);setProjection('orthographic');setBlackTransparent(false)
   setDraftMatricule('');setDraftCode('');setCodeSearch('');applyPreset('high')
   setMapMode(false);setDrawer(null);setPanorama(null);setUnitOverride(null);setPointSize(2);reset('navigate')
   if(id)return
   void storage.save(userId,file).then(async item=>{
    if(generation===loadId.current)setActive(current=>current?{...current,id:item.id}:current)
    await refreshList()
   }).catch(()=>{if(generation===loadId.current)setCacheNote('Aperçu disponible pour cette session. Ce fichier n’a pas été conservé dans le cache local.')})
  }
  const compact=window.matchMedia('(pointer: coarse)').matches
  reader.postMessage({file,max:compact?950000:2_400_000,limit:compact?2048:3072})
 }
 async function reopen(item:ViewerItem){
  cancel()
  const generation=loadId.current
  setProgress('Lecture du cache…')
  try{
   const [file,saved]=await Promise.all([storage.open(userId,item.id),storage.readProject(userId,item.id)])
   if(generation!==loadId.current)return
   if(!file)throw Error('Le fichier a été retiré du cache de ce navigateur.')
   showFile(file,item.id,saved)
  }catch(e){if(generation===loadId.current){setProgress('');setError(e instanceof Error?e.message:String(e))}}
 }
 async function remove(item:ViewerItem){
  try{
   await storage.remove(userId,item.id)
   setActive(current=>current?.id===item.id?{...current,id:undefined}:current)
   await refreshList()
  }catch{setError('Ce fichier ne peut pas être retiré du cache.')}
 }

 async function importSource(source:File,files:File[]){
  setImportFiles([])
  const companion=matchingWorldFile(source,files)
  if(!companion){showFile(source);return}
  cancel()
  const generation=loadId.current
  try{
   if(companion.size>5000)throw Error('Fichier de calage trop volumineux.')
   const affine=worldFile(await companion.text())
   if(generation!==loadId.current)return
   showFile(source,undefined,{...EMPTY_PROJECT,raster:{...rasterDefaults,world:affine}})
  }catch(e){
   if(generation===loadId.current)setError(companion.name+' · '+(e instanceof Error?e.message:'Calage illisible.'))
  }
 }
 function receiveFiles(files:File[]){
  const sources=viewerSources(files)
  if(!sources.length){setError('Aucun nuage ou ortho compatible dans cette sélection.');return}
  if(sources.length===1){void importSource(sources[0],files);return}
  setImportFiles(files)
  if(active)setDrawer('files')
 }
 function toggleDrawer(next:Drawer){setDrawer(current=>current===next?null:next)}
 function closeFile(){
  if(!active?.id&&(project.drawings.length||project.panos.length||cuts.length)&&!window.confirm('Fermer la session locale et perdre les annotations non enregistrées ?'))return
  cancel();setFull(false);setActive(null);setPanorama(null);setProject(EMPTY_PROJECT);reset('navigate')
 }
 function changeMode(next:Mode){
  if(raster&&next!=='navigate'&&!measure){setError('Renseigne le calage ou la taille de pixel dans « Référence et unités » pour mesurer en unités réelles.');return}
  reset(next);setAnchor(null);setMapMode(false)
  setDrawer(next==='navigate'||next==='pano'?null:next==='cutCenter'?'cuts':
   next==='distance'||next==='angle'||next==='perpendicular'||next==='surface'?'annotations':'tools')
  if((next==='section'&&alignment==='free')||(next==='surface'&&raster))setCamera(c=>({kind:'plan',revision:c.revision+1}))
 }
 function editRaster<K extends keyof RasterSettings>(key:K,value:RasterSettings[K]){
  setProject(p=>({...p,raster:{...p.raster,[key]:value}}))
 }
 async function addWorldFile(file:File){
  try{editRaster('world',worldFile(await file.text()));setError('')}
  catch(e){setError(e instanceof Error?e.message:'Fichier de calage illisible.')}
 }
 function toggleClass(code:number){
  setHidden(list=>{const next=new Set(list);if(next.has(code))next.delete(code);else next.add(code);return next})
 }
 function applyPreset(preset:keyof typeof presets){
  const next=presets[preset]
  setDensity(next.density);setShading(next.shade);setShadeSpread(next.spread);setPointSize(next.size)
 }
 function updateCut(cut:ViewerCut){
  setProject(current=>({...current,cuts:(current.cuts??noCuts).map(c=>c.id===cut.id?cut:c)}))
 }
 function storeCut(cut:ViewerCut){
  if(cuts.length>=100){setError('Ce jeu de données atteint la limite de 100 coupes.');return}
  setProject(current=>({...current,cuts:[...current.cuts??noCuts,cut]}))
  setSelectedCut(cut.id);setCutProfileOpen(false);reset('navigate');setDrawer('cuts');setAnchor(null)
 }
 function addCut(useSection:boolean){
  if(!cloud)return
  const min=cloud.bounds.min,max=cloud.bounds.max
  const center=min.map((v,i)=>(v+max[i])/2-cloud.origin[i]) as ViewerPoint
  const initial:ViewerCut={id:crypto.randomUUID(),name:'Coupe '+(cuts.length+1),center,
   size:min.map((v,i)=>Math.max(.05,max[i]-v)) as ViewerPoint,yaw:0,enabled:true,color:'#b487f6',opacity:.14}
  if(useSection&&sectionMarks.length===2){
   initial.center=midpoint(sectionMarks[0],sectionMarks[1]);initial.center[2]=center[2]
   const dx=sectionMarks[1][0]-sectionMarks[0][0],dy=sectionMarks[1][1]-sectionMarks[0][1]
   initial.size[0]=Math.max(.005,Math.hypot(dx,dy));initial.size[1]=widthInUse
   initial.yaw=Math.atan2(dy,dx)
  }
  storeCut(initial)
 }
 function pick(point:ViewerPoint){
  setError('')
  if(mode==='cutCenter'&&selectedBox){updateCut({...selectedBox,center:point});reset('navigate');return}
  if(mode==='pano'){setAnchor(point);panoInput.current?.click();return}
  if(mode==='section'&&alignment!=='free'){setAnchor(point);return}
  setMarks(current=>mode==='drawing'&&shape==='point'?[point]:
   mode==='surface'||mode==='drawing'?current.length>=500?current:[...current,point]:
   current.length===(mode==='angle'||mode==='perpendicular'?3:2)?[point]:[...current,point])
 }
 function saveDrawing(){
  if(marks.length<(shape==='point'?1:shape==='line'?2:3))return
  if(shape==='polygon'&&!polygonMetrics(marks)){setError('Le contour se croise ou ne délimite aucune surface. Corrige les sommets.');return}
  const matricule=shape==='point'?draftMatricule.trim()||nextMatricule:undefined
  if(matricule&&usedMatricules.has(matricule)){setError('Ce matricule existe déjà dans le dessin.');return}
  const codedLayer=topo.codes.find(item=>item.code===draftCode)?.layer
  const destination=layer.trim()==='DESSIN'&&codedLayer?codedLayer:layer.trim()||'DESSIN'
  const item:ViewerDrawing={id:crypto.randomUUID(),kind:shape,vertices:marks,layer:destination,label:comment.trim(),
   matricule,vertexMatricules:shape==='point'?undefined:draftNumbers,code:draftCode||undefined}
  setProject(p=>({...p,drawings:[...p.drawings,item]}))
  setHiddenLayers(list=>new Set([...list].filter(name=>name!==item.layer)))
  setMarks(EMPTY);setComment('');setDraftMatricule('');setError('')
 }
 function addPanorama(file:File){
  if(!anchor)return
  if(file.size>12*1024*1024||project.panos.length>=6){setError('Le cache accepte six panoramiques de 12 Mio maximum par jeu de données.');return}
  const item={id:crypto.randomUUID(),file,position:anchor}
  setProject(p=>({...p,panos:[...p.panos,item]}));setPanorama(item);setAnchor(null);reset('navigate')
 }

 const detected=useMemo(()=>cloud&&anchor&&mode==='section'&&alignment==='facade'&&positive(searchRadius)>0?
  facadeDirection(cloud,anchor,positive(searchRadius),hidden,null):null,[cloud,anchor,mode,alignment,searchRadius,hidden])
 const sectionMarks=useMemo(()=>{
  if(mode!=='section'||alignment==='free')return marks
  const direction=alignment==='facade'?detected:angle.trim()?decimal(angle):NaN
  const extent=positive(length),shift=offset.trim()?decimal(offset):0
  if(!anchor||direction===null||!Number.isFinite(direction)||!Number.isFinite(shift)||!Number.isFinite(extent)||extent<=0)return EMPTY
  return alignedSection(anchor,direction+(perpendicular?90:0),extent,shift)
 },[mode,alignment,marks,anchor,detected,angle,length,offset,perpendicular])
 const profile=useMemo(()=>{
  if(!cloud)return null
  if(mode==='section'&&sectionMarks.length===2&&widthInUse>0)return buildProfile(cloud,sectionMarks[0],sectionMarks[1],widthInUse,hidden,null)
  if(selectedBox&&drawer==='cuts'&&cutProfileOpen){
   const [start,end]=alignedSection(selectedBox.center,selectedBox.yaw*180/Math.PI,selectedBox.size[0],0)
   return buildProfile(cloud,start,end,selectedBox.size[1],hidden,null,[selectedBox.center[2]-selectedBox.size[2]/2,selectedBox.center[2]+selectedBox.size[2]/2])
  }
  return null
 },[cloud,mode,sectionMarks,widthInUse,hidden,selectedBox,drawer,cutProfileOpen])
 const metricMarks=raster?measure?marks.map(measure.point):EMPTY:marks
 const distance=mode==='distance'&&metricMarks.length===2?distanceComponents(metricMarks[0],metricMarks[1]):null
 const angleResult=mode==='angle'&&metricMarks.length===3?angleAt(metricMarks[0],metricMarks[1],metricMarks[2]):null
 const perpendicularResult=mode==='perpendicular'&&metricMarks.length===3?perpendicularToLine(metricMarks[0],metricMarks[1],metricMarks[2]):null
 const measureText=distance?format(distance.real)+' '+distanceUnit:angleResult!==null?format(angleResult)+'°':
  perpendicularResult?format(perpendicularResult.distance)+' '+distanceUnit:''
 function saveAnnotation(){
  if(!measureText||!cloud)return
  const vertices=perpendicularResult?[marks[2],perpendicularResult.foot]:marks
  const item:ViewerDrawing={id:crypto.randomUUID(),kind:'line',vertices,layer:'ANNOTATIONS',label:measureText,annotation:true}
  setProject(p=>({...p,drawings:[...p.drawings,item]}));setMarks(EMPTY)
 }
 const area=closed?polygonMetrics(metricMarks):null
 const strokes=mode==='section'?sectionMarks.length?sectionMarks:anchor?[anchor]:EMPTY:
  mode==='pano'?anchor?[anchor]:EMPTY:distance&&cloud?[marks[0],distance.foot,marks[1],marks[0]]:perpendicularResult&&cloud?[marks[0],marks[1],perpendicularResult.foot,marks[2]]:closed?[...marks,marks[0]]:marks
 const panosAsDrawings=useMemo(()=>project.panos.map<ViewerDrawing>(p=>({id:p.id,kind:'point',vertices:[p.position],label:p.file.name,layer:'PANORAMIQUES'})),[project.panos])
 const sceneDrawings=useMemo(()=>[...drawings,...panosAsDrawings],[drawings,panosAsDrawings])
 const sceneLabels:ViewerLabel[]=sceneDrawings.flatMap(item=>{
  const numbering=item.vertexMatricules??(item.matricule?[item.matricule]:[])
  if(numbering.length)return numbering.slice(0,item.vertices.length).map((text,index)=>({
   id:item.id+'-'+index,position:item.vertices[index],text:text+(item.code&&index===0?' · '+codeLabel(item.code):''),
  }))
  if(item.annotation)return [{id:item.id,position:midpoint(item.vertices[0],item.vertices.at(-1)!),text:item.label}]
  return []
 })
 if(mode==='drawing')for(let index=0;index<marks.length;index++)sceneLabels.push({
  id:'matricule-brouillon-'+index,position:marks[index],text:shape==='point'?draftMatricule||nextMatricule:draftNumbers[index],
 })
 if(distance&&cloud){
  sceneLabels.push({id:'distance-reelle',position:midpoint(marks[0],marks[1]),text:'3D '+format(distance.real)+' '+unit},
   {id:'distance-h',position:midpoint(marks[0],distance.foot),text:'H '+format(distance.horizontal)+' '+unit},
   {id:'distance-v',position:midpoint(distance.foot,marks[1]),text:'ΔZ '+format(distance.vertical)+' '+unit})
 }
 if((angleResult!==null||perpendicularResult)&&cloud&&marks.length===3)
  sceneLabels.push({id:'annotation-courante',position:perpendicularResult?midpoint(marks[2],perpendicularResult.foot):marks[1],text:measureText})
 const status=mode==='angle'?'Pointe les deux branches de l’angle, sommet en deuxième.':
  mode==='perpendicular'?'Pointe deux points sur l’axe, puis le point à projeter.':
  mode==='cutCenter'?'Pointe le nouveau centre de la boîte.':mode==='distance'?'Vise le premier point, puis le second.':mode==='surface'?'Place les sommets dans l’ordre du contour.':
  mode==='section'?alignment==='free'?'Indique les deux extrémités de la coupe.':alignment==='facade'?'Vise un point sur la façade à détecter.':'Indique le centre de la coupe.':
  mode==='drawing'?'Clic gauche pour pointer · Clic droit pour tourner · Vert sur une surface ajustée · Orange sur un angle ou un point brut.':
  mode==='pano'?'Pointe la position de la prise de vue sur le nuage.':''
 const fileControls=<>
  <input ref={input} type="file" accept=".las,.laz,.tif,.tiff,.jpg,.jpeg,.png,.webp,.tfw,.jgw,.pgw,.wld,.tifw,.tfwx,.jgwx,.pgwx,.bpw,.webpw,.tiffw,.jpegw,.jpgw,.pngw" multiple hidden
   onChange={event=>{const files=Array.from(event.currentTarget.files??[]);event.currentTarget.value='';if(files.length)receiveFiles(files)}}/>
  <input ref={folder} type="file" aria-label="Choisir le dossier source" {...{webkitdirectory:''}} multiple hidden
   onChange={event=>{const files=Array.from(event.currentTarget.files??[]);event.currentTarget.value='';if(files.length)receiveFiles(files)}}/>
  <div className="viewer-launch-actions">
   <button type="button" onClick={()=>input.current?.click()}><Upload size={17}/> Ouvrir des fichiers</button>
   <button type="button" className="ghost" onClick={()=>folder.current?.click()}><FolderOpen size={17}/> Ouvrir un dossier</button>
  </div>
  {importFiles.length>0&&<div className="viewer-import-list">
   <strong>Choisis le jeu de données</strong>
   {viewerSources(importFiles).map(file=><button type="button" className="ghost" key={file.webkitRelativePath||file.name}
    onClick={()=>void importSource(file,importFiles)}>{file.webkitRelativePath||file.name}</button>)}
   <button type="button" className="ghost" onClick={()=>setImportFiles([])}>Annuler cette sélection</button>
  </div>}
 </>
 const dropHandlers={
  onDragOver:(event:React.DragEvent)=>{event.preventDefault();setDragging(true)},
  onDragLeave:(event:React.DragEvent)=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDragging(false)},
  onDrop:(event:React.DragEvent)=>{event.preventDefault();setDragging(false);receiveFiles(Array.from(event.dataTransfer.files))},
 }
 const workspace=<section className={'viewer-workspace'+(active?' viewer-workspace-active':'')+(full?' viewer-full':'')} aria-label="Viewer">
 {active&&data&&sceneData?<div className={'viewer-console'+(dragging?' viewer-drop-active':'')} {...dropHandlers}>
  <header className="viewer-console-head">
   <div className="viewer-file">
    <strong>{active.name}</strong><span>{cloud?cloud.total.toLocaleString('fr-FR')+' points · '+(cloud.positions.length/3).toLocaleString('fr-FR')+' chargés':
     raster?raster.sourceWidth+' × '+raster.sourceHeight+' · '+(measure?.note??(epsg?'EPSG:'+epsg:'Calage à préciser')):''}</span>
   </div>
   <div className="viewer-window-actions">
    <button type="button" className="ghost" title="Fichiers" aria-label="Fichiers" aria-pressed={drawer==='files'} onClick={()=>toggleDrawer('files')}><FolderOpen size={17}/></button>
    <button type="button" className="ghost" aria-label={full?'Quitter le plein écran':'Afficher en plein écran'} title={full?'Quitter le plein écran':'Plein écran'} onClick={()=>setFull(v=>!v)}><Maximize2 size={17}/></button>
    <button type="button" className="ghost" aria-label="Fermer le fichier" title="Fermer le fichier" onClick={closeFile}><X size={17}/></button>
   </div>
  </header>
   <div className="viewer-toolbar viewer-primary" aria-label="Outils du Viewer">
    <button type="button" aria-pressed={mode==='navigate'&&!mapMode} className="ghost" onClick={()=>changeMode('navigate')}><Move size={17}/> Navigation</button>
    <button type="button" aria-pressed={drawer==='annotations'} className="ghost" onClick={()=>{setMapMode(false);toggleDrawer('annotations')}}><Ruler size={17}/> Annotations</button>
    {cloud&&<>
     <button type="button" aria-pressed={mode==='section'&&!mapMode} className="ghost" onClick={()=>changeMode('section')}><Scissors size={17}/> Coupe</button>
     <button type="button" aria-pressed={mode==='drawing'&&!mapMode} className="ghost" onClick={()=>changeMode('drawing')}><Pencil size={17}/> Digitaliser</button>
    </>}
    <button type="button" aria-pressed={mapMode} className="ghost" onClick={()=>{setError('');setMapMode(v=>!v);setDrawer(mapMode?null:'map')}}><MapIcon size={17}/> Carte</button>
    {cloud&&!mapMode&&<button type="button" className="ghost" onClick={()=>setCamera(c=>({kind:c.kind==='plan'?'orbit':'plan',revision:c.revision+1}))}><Box size={17}/>{camera.kind==='plan'?'Vue 3D':'Vue en plan'}</button>}
    <button type="button" className="ghost" onClick={()=>mapMode?setMapCenter(v=>v+1):setCamera(c=>({...c,revision:c.revision+1}))}><Crosshair size={17}/> Recentrer</button>
   </div>
  <input ref={panoInput} type="file" accept=".jpg,.jpeg,.png,.webp" hidden onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)addPanorama(file)}}/>
  <div className="viewer-scene">
   {mapMode?<ViewerMap data={sceneData} epsg={cloud?.epsg??epsg} affine={project.raster.world??raster?.geo?.affine??null}
    background={background} baseOpacity={baseOpacity} opacity={opacity} color={color} hidden={hidden} clip={null} cuts={cuts} recenter={mapCenter}/>:
    <ViewerCanvas key={active.name} data={sceneData} view={camera} projection={projection} picking={mode!=='navigate'&&!closed} snapAngles={mode==='drawing'&&snap}
     marks={strokes} pointSize={pointSize} display={display} drawings={sceneDrawings} labels={sceneLabels} onResizeCut={updateCut} onPanorama={id=>setPanorama(project.panos.find(p=>p.id===id)??null)} onError={setError} onPick={pick}/>}
   <nav className="viewer-drawer-tabs" aria-label="Tiroirs du Viewer">
    {['drawing','section','pano'].includes(mode)&&!mapMode&&<button type="button" aria-pressed={drawer==='tools'} onClick={()=>toggleDrawer('tools')}><Ruler size={17}/> Outil</button>}
    {cloud&&<button type="button" aria-pressed={drawer==='cuts'} onClick={()=>{setMapMode(false);toggleDrawer('cuts')}}><Scissors size={17}/> Découpe{cuts.length>0&&<b>{cuts.length}</b>}</button>}
    {cloud&&<button type="button" aria-pressed={drawer==='drawings'} onClick={()=>toggleDrawer('drawings')}><Layers3 size={17}/> Dessins{project.drawings.length>0&&<b>{project.drawings.length}</b>}</button>}
    {cloud&&<button type="button" aria-pressed={drawer==='display'} onClick={()=>toggleDrawer('display')}><SlidersHorizontal size={17}/> Affichage</button>}
    {mapMode&&<button type="button" aria-pressed={drawer==='map'} onClick={()=>toggleDrawer('map')}><MapIcon size={17}/> Fonds</button>}
    <button type="button" aria-pressed={drawer==='reference'} onClick={()=>toggleDrawer('reference')}><Settings2 size={17}/> Référence</button>
   </nav>
   {(!mapMode&&status||error||progress)&&<div className="viewer-scene-messages">
    {!mapMode&&status&&<span>{status}{marks.length>0&&' · '+marks.length+' point(s)'}</span>}
    {error&&<p className="viewer-alert" role="alert">{error}</p>}
    {progress&&<div role="status">{progress} <button type="button" className="ghost" onClick={cancel}>Annuler</button></div>}
   </div>}
   {drawer&&<aside className="viewer-drawer" aria-label="Réglages du Viewer">
    <header><strong>{({tools:mode==='drawing'?'Digitalisation':mode==='section'?'Coupe':mode==='surface'?'Surface':'Outil',drawings:'Dessins et panoramiques',display:'Affichage du nuage',cuts:'Calques de coupe',annotations:'Annotations et cotations',reference:'Référence et unités',map:'Fonds de carte',files:'Fichiers et partage'})[drawer]}</strong>
     <button type="button" aria-label="Fermer le tiroir" className="ghost" onClick={()=>setDrawer(null)}><X size={17}/></button></header>
    <div className="viewer-drawer-body">
     {drawer==='tools'&&<>
   {!mapMode&&mode==='drawing'&&<div className="viewer-toolbar viewer-filters">
     <label>Géométrie<select value={shape} onChange={e=>{setShape(e.target.value as ViewerDrawing['kind']);setMarks(EMPTY);setDraftCode('')}}>
      <option value="point">Point</option><option value="line">Ligne 3D</option><option value="polygon">Polygone 3D</option>
     </select></label>
     <label>Calque DXF<input maxLength={40} value={layer} onChange={e=>setLayer(e.target.value)}/></label>
     {shape==='point'&&<label>Matricule<input value={draftMatricule} placeholder={nextMatricule} maxLength={32} onChange={e=>setDraftMatricule(e.target.value)}/></label>}
      <label>Rechercher un code TOPO<input type="search" value={codeSearch} onChange={e=>setCodeSearch(e.target.value)}/></label>
      <label>Bibliothèque TOPO<select aria-label="Bibliothèque TOPO" value={draftCode} onChange={e=>setDraftCode(e.target.value)}>
       <option value="">Sans code</option>
       {draftCode&&!symbols.some(s=>s.code===draftCode)&&<option value={draftCode}>{codeLabel(draftCode)}</option>}
       {symbols.map(c=><option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
      </select></label>
     <label>Commentaire<input maxLength={160} value={comment} onChange={e=>setComment(e.target.value)}/></label>
     <label className="viewer-check"><input type="checkbox" checked={snap} onChange={e=>setSnap(e.target.checked)}/> Accrochage aux angles</label>
     <button type="button" onClick={saveDrawing} disabled={marks.length<(shape==='point'?1:shape==='line'?2:3)}>Enregistrer le dessin</button>
    </div>}

      {mode==='drawing'&&marks.length>0&&<button type="button" className="ghost" onClick={()=>setMarks(m=>m.slice(0,-1))}>Annuler le dernier point</button>}
   {!mapMode&&mode!=='navigate'&&<div className="viewer-controls">
    <div className="viewer-toolbar">

     {mode!=='drawing'&&(marks.length>0||anchor)&&<button className="ghost" type="button" onClick={()=>{reset(mode);setAnchor(null)}}>Recommencer</button>}
     {mode==='pano'&&anchor&&<button type="button" className="ghost" onClick={()=>panoInput.current?.click()}>Choisir le panoramique</button>}
    </div>

    {mode==='section'&&<>
     <form className="viewer-toolbar viewer-filters" onSubmit={event=>{event.preventDefault();setWidthInUse(positive(sectionWidth))}}>
      <label>Alignement<select value={alignment} onChange={e=>{setAlignment(e.target.value as Alignment);setAnchor(null);setMarks(EMPTY);if(e.target.value==='facade')setCamera(current=>({kind:'orbit',revision:current.revision+1}))}}>
       <option value="free">Deux points</option><option value="facade">Façade détectée</option><option value="angle">Angle saisi</option></select></label>
      <label>Largeur totale ({unit})<input inputMode="decimal" value={sectionWidth} onChange={e=>setSectionWidth(e.target.value)}/></label>
      <button className="ghost" type="submit" disabled={!positive(sectionWidth)||!Number.isFinite(positive(sectionWidth))}>Appliquer la largeur</button>
     </form>
     {alignment!=='free'&&<div className="viewer-toolbar viewer-filters">
      {alignment==='angle'?<label>Angle depuis l’est (°)<input value={angle} inputMode="decimal" onChange={e=>setAngle(e.target.value)}/></label>:
       <label>Rayon de détection ({unit})<input value={searchRadius} inputMode="decimal" onChange={e=>setSearchRadius(e.target.value)}/></label>}
      <label>Longueur ({unit})<input value={length} inputMode="decimal" onChange={e=>setLength(e.target.value)}/></label>
      <label>Décalage latéral ({unit})<input value={offset} inputMode="decimal" onChange={e=>setOffset(e.target.value)}/></label>
      <label className="viewer-check"><input type="checkbox" checked={perpendicular} onChange={e=>setPerpendicular(e.target.checked)}/> Perpendiculaire</label>
      {alignment==='facade'&&anchor&&<span>{detected===null?'Façade non détectée ici. Vise le milieu de la façade en 3D, élargis le rayon ou choisis deux points.':'Façade détectée · '+format(detected)+'° depuis l’est'}</span>}
     </div>}
     <button type="button" disabled={sectionMarks.length!==2} onClick={()=>addCut(true)}>Enregistrer comme boîte de coupe</button>
     {profile&&<ViewerProfile profile={profile} unit={unit} sourceEpsg={cloud?.epsg??null} targetEpsg={epsg}/>}
    </>}

   </div>}

     </>}
     {drawer==='annotations'&&<>
      <div className="viewer-toolbar">
       <button className="ghost" aria-pressed={mode==='distance'} onClick={()=>changeMode('distance')}>Distance</button>
       <button className="ghost" aria-pressed={mode==='surface'} onClick={()=>changeMode('surface')}>{cloud?'Surface 2D / 3D':'Surface'}</button>
       <button className="ghost" aria-pressed={mode==='angle'} onClick={()=>changeMode('angle')}>Angle</button>
       <button className="ghost" aria-pressed={mode==='perpendicular'} onClick={()=>changeMode('perpendicular')}>Perpendiculaire</button>
      </div>
      {distance&&<p className="viewer-result">Réelle {format(distance.real)} {distanceUnit} · En plan {format(distance.horizontal)} {distanceUnit}{cloud?' · ΔZ '+format(distance.vertical)+' '+unit:''}</p>}
      {angleResult!==null&&<p className="viewer-result">Angle {format(angleResult)}°</p>}
      {perpendicularResult&&<p className="viewer-result">Perpendiculaire {format(perpendicularResult.distance)} {distanceUnit}</p>}
      {((mode==='angle'||mode==='perpendicular')&&metricMarks.length===3&&angleResult===null&&!perpendicularResult)&&<p>Les points choisis ne définissent pas une direction.</p>}
      {mode==='surface'&&marks.length>=3&&!closed&&<button className="ghost" type="button" onClick={()=>setClosed(true)}>Fermer la surface</button>}
    {mode==='surface'&&closed&&<p className="viewer-result">{area?(cloud?'Surface 2D ':'Surface ')+format(area.plan)+' '+distanceUnit+'²'+
     (cloud?' · Surface 3D triangulée '+format(area.surface)+' '+unit+'²':''):'Contour croisé ou sans surface. Recommence le polygone.'}</p>}
      {cloud&&measureText&&<button type="button" className="ghost" onClick={saveAnnotation}>Enregistrer la cotation</button>}
      {marks.length>0&&<button type="button" className="ghost" onClick={()=>reset(mode)}>Recommencer</button>}
     </>}
     {drawer==='cuts'&&cloud&&<>
      <ViewerCutPanel cuts={cuts} selected={selectedBox} worldOrigin={cloud.origin} unit={unit} positioning={mode==='cutCenter'}
       onSelect={id=>{setSelectedCut(id);setCutProfileOpen(false)}} onEdit={updateCut} onAdd={()=>addCut(false)}
       onDuplicate={cut=>storeCut({...cut,id:crypto.randomUUID(),name:cut.name+' (copie)'})}
       onRemove={id=>{setProject(p=>({...p,cuts:(p.cuts??noCuts).filter(c=>c.id!==id)}));if(selectedCut===id){setSelectedCut('');reset('navigate')}}}
       onPosition={()=>{reset(mode==='cutCenter'?'navigate':'cutCenter');setMapMode(false)}}/>
      {selectedBox&&<details key={selectedBox.id} className="viewer-adjustments" onToggle={event=>setCutProfileOpen(event.currentTarget.open)}>
       <summary>Profil et exports</summary>{profile&&<ViewerProfile profile={profile} unit={unit} sourceEpsg={cloud.epsg} targetEpsg={epsg}/>}
      </details>}
     </>}
     {drawer==='drawings'&&cloud&&<>
    <div className="viewer-toolbar">
     <button type="button" className="ghost" disabled={!project.drawings.length} onClick={()=>exportDrawingDxf(project.drawings,cloud.origin,unit)}>Exporter les dessins en DXF 3D</button>
     <button type="button" className="ghost" onClick={()=>changeMode('pano')}><Camera size={17}/> Placer un panoramique 360°</button>

    </div>
    <div className="viewer-classes">{layers.map(name=><label className="viewer-check" key={name}><input type="checkbox" checked={!hiddenLayers.has(name)}
     onChange={()=>setHiddenLayers(prev=>{const next=new Set(prev);if(next.has(name))next.delete(name);else next.add(name);return next})}/>{name}</label>)}</div>
    {project.drawings.map((item,i)=><div className="viewer-file-row" key={item.id}>
     <span>{shapeName[item.kind]} {i+1} · {item.layer}{item.matricule?' · '+item.matricule:item.label?' · '+item.label:''}</span>
     <button type="button" className="ghost" aria-label={'Supprimer le dessin '+(i+1)} onClick={()=>setProject(p=>({...p,drawings:p.drawings.filter(d=>d.id!==item.id)}))}><Trash2 size={16}/></button>
    </div>)}
    {project.panos.map(p=><div className="viewer-file-row" key={p.id}>
     <button type="button" className="ghost" onClick={()=>setPanorama(p)}><Camera size={17}/><span>{p.file.name}</span></button>
     <button type="button" className="ghost" aria-label={'Retirer '+p.file.name} onClick={()=>{setProject(current=>({...current,panos:current.panos.filter(item=>item.id!==p.id)}));if(panorama?.id===p.id)setPanorama(null)}}><Trash2 size={16}/></button>
    </div>)}
   </>}
     {drawer==='display'&&cloud&&<>
    <div className="viewer-toolbar" aria-label="Qualité d’affichage">
     {(Object.keys(presets) as (keyof typeof presets)[]).map(name=><button type="button" className="ghost" key={name}
      aria-pressed={density===presets[name].density&&shading===presets[name].shade} onClick={()=>applyPreset(name)}>{presets[name].label}</button>)}
    </div>
    <div className="viewer-toolbar viewer-filters">
     <label>Colorisation<select value={color} onChange={e=>setColor(e.target.value as ViewerColor)}><option value="rgb">Couleurs RGB</option>
      <option value="altitude">Altitude</option><option value="class">Classification LAS</option><option value="intensity">Intensité</option></select></label>
     <label>Taille des points<input type="range" min="1" max="7" step=".5" value={pointSize} onChange={e=>setPointSize(e.target.valueAsNumber)}/></label>
     <label>Opacité dans la scène · {Math.round(opacity*100)} %<input type="range" min="0" max="1" step=".05" value={opacity} onChange={e=>setOpacity(e.target.valueAsNumber)}/></label>
     <label>Densité · {Math.ceil(cloud.positions.length/3*density).toLocaleString('fr-FR')} pts<input type="range" min=".05" max="1" step=".01"
      value={density} onChange={e=>setDensity(e.target.valueAsNumber)}/></label>
     <label>Intensité de l’ombrage<input type="range" min="0" max="1" step=".01" value={shading} onChange={e=>setShading(e.target.valueAsNumber)}/></label>
     <label>Rayon de l’ombrage<input type="range" min="1" max="6" step=".25" value={shadeSpread} onChange={e=>setShadeSpread(e.target.valueAsNumber)}/></label>
     <label>Projection<select aria-label="Projection" value={projection} onChange={e=>setProjection(e.target.value as ViewerProjection)}>
      <option value="orthographic">Orthographique</option><option value="perspective">Perspective</option></select></label>
     <button className="ghost" type="button" disabled={!hidden.size} onClick={()=>setHidden(new Set())}>Afficher toutes les classes</button>
    </div>
    {color==='altitude'&&<div className="viewer-altitude-legend"><span>{format(cloud.bounds.min[2])} {unit}</span><i/><span>{format(cloud.bounds.max[2])} {unit}</span></div>}
    <div className="viewer-classes">{counts.map(([code,count])=><label className="viewer-check" key={code}>
     <input type="checkbox" checked={!hidden.has(code)} onChange={()=>toggleClass(code)}/><i style={{background:colorForClass(code)}}/>
     {code} · {classNames[code]??'Autre'} ({count.toLocaleString('fr-FR')})
    </label>)}</div>
   </>}
     {drawer==='reference'&&<>
    <div className="viewer-toolbar viewer-filters">
     <ViewerCrsPicker value={cloud?project.cloudEpsg:project.raster.epsg} label={cloud?.epsg?'SCR des exports':undefined} placeholder={epsg?'EPSG:'+epsg:'Ex. EPSG:2154'}
      onChange={value=>cloud?setProject(p=>({...p,cloudEpsg:value})):editRaster('epsg',value)}/>
     {cloud?.epsg&&<small>Source du nuage · EPSG:{cloud.epsg}</small>}
     {cloud&&<label>Affaire pour les codes TOPO<select aria-label="Affaire pour les codes TOPO" value={project.topoProjectId??''} onChange={e=>{
      setProject(p=>({...p,topoProjectId:e.target.value}));setDraftCode('')
     }}><option value="">Bibliothèque de l’organisation</option>
      {topoProjects.map(item=><option key={item.id} value={item.id}>{item.reference} · {item.title}</option>)}
     </select></label>}
     {topo.failure&&<small>{topo.failure}</small>}
     {cloud&&<label>Unité du nuage<select value={unit} onChange={e=>setUnitOverride(e.target.value as ViewerUnit)}>
      <option value="u.">Unités du fichier</option><option value="m">Mètres</option><option value="ft">Pieds</option></select></label>}
     {raster&&<>
      <label>Opacité de l’ortho · {Math.round(opacity*100)} %<input type="range" min="0" max="1" step=".05" value={opacity} onChange={e=>setOpacity(e.target.valueAsNumber)}/></label>
      <label className="viewer-check"><input type="checkbox" checked={blackTransparent} onChange={e=>setBlackTransparent(e.target.checked)}/> Rendre le noir transparent</label>
      <label>Unité du calage<select value={project.raster.native} onChange={e=>editRaster('native',e.target.value as RasterNativeUnit|'')}>
       <option value="">Automatique</option><option value="m">Mètre</option><option value="ft">Pied international</option><option value="us-ft">Pied US</option><option value="deg">Degré</option></select></label>
      <label>Unité des mesures<select value={project.raster.output} onChange={e=>editRaster('output',e.target.value as RasterOutput)}>
       <option value="m">Mètre</option><option value="cm">Centimètre</option><option value="ft">Pied</option></select></label>
      {!raster.geo&&!project.raster.world&&<label>Taille du pixel d’origine (m)<input inputMode="decimal" value={project.raster.gsd} onChange={e=>editRaster('gsd',e.target.value)}/></label>}
      <label>Fichier de calage<input aria-label="Fichier de calage" type="file" accept=".tfw,.jgw,.pgw,.wld,.tifw,.tfwx,.jgwx,.txt" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void addWorldFile(file)}}/></label>
      {project.raster.world&&<button type="button" className="ghost" onClick={()=>editRaster('world',null)}>Retirer le fichier de calage</button>}
     </>}
    </div>
   </>}
     {drawer==='reference'&&linkedTopo&&adminOrgIds.includes(libraryOrg)&&<details className="viewer-adjustments">
      <summary>Modifier la bibliothèque TOPO de l’affaire</summary>
      <TopoLibraryEditor key={linkedTopo.id} catalog={topo.codes} library={topo.library} enabled={navigator.onLine} save={topo.save}/>
     </details>}
     {drawer==='map'&&<div className="viewer-toolbar viewer-filters">
    <label>Fond<select aria-label="Fond de carte" value={background} onChange={e=>setBackground(e.target.value as ViewerBackground)}><option value="plan">Plan OpenStreetMap</option><option value="ign">Orthophoto IGN</option><option value="none">Sans fond</option></select></label>
    <label>Opacité du fond · {Math.round(baseOpacity*100)} %<input type="range" min="0" max="1" step=".05" value={baseOpacity} onChange={e=>setBaseOpacity(e.target.valueAsNumber)}/></label>
    <label>Opacité du fichier · {Math.round(opacity*100)} %<input type="range" min="0" max="1" step=".05" value={opacity} onChange={e=>setOpacity(e.target.valueAsNumber)}/></label>
</div>}
     {drawer==='files'&&<>{fileControls}  <ViewerShare source={active?.file} project={project} onOpen={(file,saved)=>showFile(file,undefined,saved)}/>
  <details className="viewer-library" open={!active||undefined} aria-label="Cache local du Viewer"><summary>Fichiers sur cet appareil · {items.length}</summary>
   {!items.length&&<p className="hint">Aucun fichier en cache pour ce compte.</p>}
   {items.map(item=><div key={item.id} className="viewer-file-row">
    <button type="button" className="ghost" onClick={()=>void reopen(item)}><ImageIcon size={16}/><span>{item.name}</span><small>{size(item.size)}</small></button>
    <button type="button" className="ghost" aria-label={'Retirer '+item.name+' du cache'} onClick={()=>{if(window.confirm('Retirer ce fichier et ses dessins du cache local ?'))void remove(item)}}><Trash2 size={16}/></button>
   </div>)}
  </details>
</>}
    </div>
   </aside>}
   {panorama&&<div className="viewer-panorama-overlay">   {panorama&&<ViewerPanorama key={panorama.id} file={panorama.file} onClose={()=>setPanorama(null)}/>}
</div>}
  </div>
  {cacheNote&&<p className="hint" role="status">{cacheNote}</p>}
 </div>:<div className={'viewer-launch'+(dragging?' viewer-drop-active':'')} {...dropHandlers}>
  <div className="viewer-launch-grid" aria-hidden="true"/>
  <div className="viewer-launch-content">
   <div className="viewer-launch-icon"><Box size={28}/></div>
   <h2>Viewer</h2>
   <p>Dépose un nuage de points ou une orthophoto.</p>
   <div className="viewer-launch-formats">LAS / LAZ / COPC <span/> GeoTIFF / JPG / PNG / WebP</div>
   {fileControls}
   <p className="viewer-launch-note">Pour associer le calage à l’ortho, ouvre leur dossier ou sélectionne les deux fichiers ensemble.</p>
   {progress&&<div className="viewer-loading" role="status"><i/><span>{progress}</span><button type="button" className="ghost" onClick={cancel}>Annuler</button></div>}
   {error&&<p className="viewer-alert" role="alert">{error}</p>}
   {cacheNote&&<p className="hint" role="status">{cacheNote}</p>}
  <ViewerShare source={active?.file} project={project} onOpen={(file,saved)=>showFile(file,undefined,saved)}/>
  <details className="viewer-library" open={!active||undefined} aria-label="Cache local du Viewer"><summary>Fichiers sur cet appareil · {items.length}</summary>
   {!items.length&&<p className="hint">Aucun fichier en cache pour ce compte.</p>}
   {items.map(item=><div key={item.id} className="viewer-file-row">
    <button type="button" className="ghost" onClick={()=>void reopen(item)}><ImageIcon size={16}/><span>{item.name}</span><small>{size(item.size)}</small></button>
    <button type="button" className="ghost" aria-label={'Retirer '+item.name+' du cache'} onClick={()=>{if(window.confirm('Retirer ce fichier et ses dessins du cache local ?'))void remove(item)}}><Trash2 size={16}/></button>
   </div>)}
  </details>

  </div>
 </div>}
 </section>
 return <><div ref={slot}/>{createPortal(workspace,portal)}</>
}
