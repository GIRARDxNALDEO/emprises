import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Box,Camera,Crosshair,FolderOpen,Image as ImageIcon,Layers3,Map as MapIcon,Maximize2,Move,Pencil,Ruler,Scissors,Settings2,SlidersHorizontal,Trash2,Upload,X} from 'lucide-react'
import {ViewerCanvas} from './ViewerCanvas'
import {ViewerMap,type ViewerBackground} from './ViewerMap'
import {ViewerPanorama} from './ViewerPanorama'
import {ViewerShare} from './ViewerShare'
import {buildProfile,ViewerProfile} from './ViewerProfile'
import {localViewerStorage,type ViewerItem,type ViewerPano,type ViewerProject,type ViewerStorage} from '../lib/viewerStorage'
import {alignedSection,classNames,colorForClass,facadeDirection,localBox,polygonMetrics} from '../lib/viewerGeometry'
import {decimal,rasterDefaults,rasterMeasure,worldFile,type RasterOutput,type RasterSettings} from '../lib/viewerRaster'
import {exportDrawingDxf} from '../lib/viewerDxf'
import {matchingWorldFile,viewerSources} from '../lib/viewerImport'
import {CRS_OPTIONS} from '../lib/topoGeodesy'
import type {RasterNativeUnit,ViewerBounds,ViewerColor,ViewerData,ViewerDrawing,ViewerPoint,ViewerUnit,ViewerWorkerMessage} from '../lib/viewerTypes'

type Drawer='tools'|'drawings'|'display'|'reference'|'map'|'files'
type Mode='navigate'|'distance'|'surface'|'section'|'drawing'|'pano'
type Alignment='free'|'facade'|'angle'
const EMPTY:ViewerPoint[]=[]
const EMPTY_PROJECT:ViewerProject={drawings:[],raster:rasterDefaults,cloudEpsg:'',panos:[]}
const format=(n:number)=>n.toLocaleString('fr-FR',{maximumFractionDigits:2})
const size=(n:number)=>format(n/1024/1024)+' Mo'
const shapeName={point:'Point',line:'Ligne',polygon:'Polygone'}
const formatAxis=['X','Y','Z']
function epsgCode(value:string){
 const code=value.trim().replace(/^EPSG\s*:\s*/i,'')
 return /^[1-9]\d{2,5}$/.test(code)?Number(code):null
}
const positive=(s:string)=>Math.max(0,decimal(s)||0)

export default function ViewerWorkspace({userId,storage=localViewerStorage}:{userId:string;storage?:ViewerStorage}){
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
 const [clipWorld,setClipWorld]=useState<ViewerBounds|null>(null)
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
 const clip=useMemo(()=>clipWorld&&cloud?localBox(clipWorld,cloud.origin):null,[clipWorld,cloud])
 const display=useMemo(()=>({color,hidden,clip,opacity}),[color,hidden,clip,opacity])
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
   setProject(saved??EMPTY_PROJECT);setHidden(new Set());setHiddenLayers(new Set());setClipWorld(null);setColor('rgb');setOpacity(1)
   setMapMode(false);setDrawer(null);setPanorama(null);setUnitOverride(null);setPointSize(2);reset('navigate')
   if(id)return
   void storage.save(userId,file).then(async item=>{
    if(generation===loadId.current)setActive(current=>current?{...current,id:item.id}:current)
    await refreshList()
   }).catch(()=>{if(generation===loadId.current)setCacheNote('Aperçu disponible pour cette session. Ce fichier n’a pas été conservé dans le cache local.')})
  }
  const compact=window.matchMedia('(pointer: coarse)').matches
  reader.postMessage({file,max:compact?320000:780000,limit:compact?2048:3072})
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
  if(!active?.id&&(project.drawings.length||project.panos.length)&&!window.confirm('Fermer la session locale et perdre les annotations non enregistrées ?'))return
  cancel();setFull(false);setActive(null);setPanorama(null);setProject(EMPTY_PROJECT);reset('navigate')
 }
 function changeMode(next:Mode){
  if(raster&&next!=='navigate'&&!measure){setError('Renseigne le calage ou la taille de pixel dans « Référence et unités » pour mesurer en unités réelles.');return}
  reset(next);setAnchor(null);setMapMode(false)
  setDrawer(next==='navigate'||next==='pano'?null:'tools')
  if(next==='section'||(next==='surface'&&raster))setCamera(c=>({kind:'plan',revision:c.revision+1}))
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
 function pick(point:ViewerPoint){
  setError('')
  if(mode==='pano'){setAnchor(point);panoInput.current?.click();return}
  if(mode==='section'&&alignment!=='free'){setAnchor(point);return}
  setMarks(current=>mode==='drawing'&&shape==='point'?[point]:
   mode==='surface'||mode==='drawing'?current.length>=500?current:[...current,point]:
   current.length===2?[point]:[...current,point])
 }
 function saveDrawing(){
  if(marks.length<(shape==='point'?1:shape==='line'?2:3))return
  if(shape==='polygon'&&!polygonMetrics(marks)){setError('Le contour se croise ou ne délimite aucune surface. Corrige les sommets.');return}
  const item:ViewerDrawing={id:crypto.randomUUID(),kind:shape,vertices:marks,layer:layer.trim()||'DESSIN',label:comment.trim()}
  setProject(p=>({...p,drawings:[...p.drawings,item]}))
  setHiddenLayers(list=>new Set([...list].filter(name=>name!==item.layer)))
  setMarks(EMPTY);setComment('');setError('')
 }
 function addPanorama(file:File){
  if(!anchor)return
  if(file.size>12*1024*1024||project.panos.length>=6){setError('Le cache accepte six panoramiques de 12 Mio maximum par jeu de données.');return}
  const item={id:crypto.randomUUID(),file,position:anchor}
  setProject(p=>({...p,panos:[...p.panos,item]}));setPanorama(item);setAnchor(null);reset('navigate')
 }

 const detected=useMemo(()=>cloud&&anchor&&mode==='section'&&alignment==='facade'&&positive(searchRadius)>0?
  facadeDirection(cloud,anchor,positive(searchRadius),hidden,clip):null,[cloud,anchor,mode,alignment,searchRadius,hidden,clip])
 const sectionMarks=useMemo(()=>{
  if(mode!=='section'||alignment==='free')return marks
  const direction=alignment==='facade'?detected:angle.trim()?decimal(angle):NaN
  const extent=positive(length),shift=offset.trim()?decimal(offset):0
  if(!anchor||direction===null||!Number.isFinite(direction)||!Number.isFinite(shift)||!Number.isFinite(extent)||extent<=0)return EMPTY
  return alignedSection(anchor,direction+(perpendicular?90:0),extent,shift)
 },[mode,alignment,marks,anchor,detected,angle,length,offset,perpendicular])
 const profile=useMemo(()=>cloud&&mode==='section'&&sectionMarks.length===2&&widthInUse>0?
  buildProfile(cloud,sectionMarks[0],sectionMarks[1],widthInUse,hidden,clip):null,[cloud,mode,sectionMarks,widthInUse,hidden,clip])
 const metricMarks=raster?measure?marks.map(measure.point):EMPTY:marks
 const distance=mode==='distance'&&metricMarks.length===2?Math.hypot(...metricMarks[1].map((n,i)=>n-metricMarks[0][i])):null
 const area=closed?polygonMetrics(metricMarks):null
 const strokes=mode==='section'?sectionMarks.length?sectionMarks:anchor?[anchor]:EMPTY:
  mode==='pano'?anchor?[anchor]:EMPTY:closed?[...marks,marks[0]]:marks
 const panosAsDrawings=useMemo(()=>project.panos.map<ViewerDrawing>(p=>({id:p.id,kind:'point',vertices:[p.position],label:p.file.name,layer:'PANORAMIQUES'})),[project.panos])
 const sceneDrawings=useMemo(()=>[...drawings,...panosAsDrawings],[drawings,panosAsDrawings])
 const status=mode==='distance'?'Vise le premier point, puis le second.':mode==='surface'?'Place les sommets dans l’ordre du contour.':
  mode==='section'?alignment==='free'?'Indique les deux extrémités de la coupe.':alignment==='facade'?'Vise un point sur la façade à détecter.':'Indique le centre de la coupe.':
  mode==='drawing'?'Clic gauche pour pointer · Clic droit pour tourner · Orange quand un angle est détecté.':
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
 {active&&data?<div className={'viewer-console'+(dragging?' viewer-drop-active':'')} {...dropHandlers}>
  <header className="viewer-console-head">
   <div className="viewer-file">
    <strong>{active.name}</strong><span>{cloud?cloud.total.toLocaleString('fr-FR')+' points · '+(cloud.positions.length/3).toLocaleString('fr-FR')+' visibles':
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
    <button type="button" aria-pressed={mode==='distance'&&!mapMode} className="ghost" onClick={()=>changeMode('distance')}><Ruler size={17}/> Distance</button>
    <button type="button" aria-pressed={mode==='surface'&&!mapMode} className="ghost" onClick={()=>changeMode('surface')}><Layers3 size={17}/> {cloud?'Surface 2D / 3D':'Surface'}</button>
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
   {mapMode?<ViewerMap data={data} epsg={epsg} affine={project.raster.world??raster?.geo?.affine??null}
    background={background} baseOpacity={baseOpacity} opacity={opacity} color={color} hidden={hidden} clip={clip} recenter={mapCenter}/>:
    <ViewerCanvas key={active.name} data={data} view={camera} picking={mode!=='navigate'&&!closed} snapAngles={mode==='drawing'&&snap}
     marks={strokes} pointSize={pointSize} display={display} drawings={sceneDrawings} onPanorama={id=>setPanorama(project.panos.find(p=>p.id===id)??null)} onError={setError} onPick={pick}/>}
   <nav className="viewer-drawer-tabs" aria-label="Tiroirs du Viewer">
    {mode!=='navigate'&&!mapMode&&<button type="button" aria-pressed={drawer==='tools'} onClick={()=>toggleDrawer('tools')}><Ruler size={17}/> Outil</button>}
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
    <header><strong>{({tools:mode==='drawing'?'Digitalisation':mode==='section'?'Coupe':mode==='surface'?'Surface':'Outil',drawings:'Dessins et panoramiques',display:'Affichage du nuage',reference:'Référence et unités',map:'Fonds de carte',files:'Fichiers et partage'})[drawer]}</strong>
     <button type="button" aria-label="Fermer le tiroir" className="ghost" onClick={()=>setDrawer(null)}><X size={17}/></button></header>
    <div className="viewer-drawer-body">
     {drawer==='tools'&&<>
   {!mapMode&&mode==='drawing'&&<div className="viewer-toolbar viewer-filters">
     <label>Géométrie<select value={shape} onChange={e=>{setShape(e.target.value as ViewerDrawing['kind']);setMarks(EMPTY)}}>
      <option value="point">Point</option><option value="line">Ligne 3D</option><option value="polygon">Polygone 3D</option>
     </select></label>
     <label>Calque DXF<input maxLength={40} value={layer} onChange={e=>setLayer(e.target.value)}/></label>
     <label>Commentaire<input maxLength={160} value={comment} onChange={e=>setComment(e.target.value)}/></label>
     <label className="viewer-check"><input type="checkbox" checked={snap} onChange={e=>setSnap(e.target.checked)}/> Accrochage aux angles</label>
     <button type="button" onClick={saveDrawing} disabled={marks.length<(shape==='point'?1:shape==='line'?2:3)}>Enregistrer le dessin</button>
    </div>}

      {mode==='drawing'&&marks.length>0&&<button type="button" className="ghost" onClick={()=>setMarks(m=>m.slice(0,-1))}>Annuler le dernier point</button>}
   {!mapMode&&mode!=='navigate'&&<div className="viewer-controls">
    <div className="viewer-toolbar">
     {mode==='surface'&&marks.length>=3&&!closed&&<button className="ghost" type="button" onClick={()=>setClosed(true)}>Fermer la surface</button>}
     {mode!=='drawing'&&(marks.length>0||anchor)&&<button className="ghost" type="button" onClick={()=>{reset(mode);setAnchor(null)}}>Recommencer</button>}
     {mode==='pano'&&anchor&&<button type="button" className="ghost" onClick={()=>panoInput.current?.click()}>Choisir le panoramique</button>}
    </div>
    {distance!==null&&<p className="viewer-result">Distance {format(distance)} {distanceUnit}{cloud&&' · ΔZ '+format(marks[1][2]-marks[0][2])+' '+unit}</p>}
    {mode==='surface'&&closed&&<p className="viewer-result">{area?(cloud?'Surface 2D ':'Surface ')+format(area.plan)+' '+distanceUnit+'²'+
     (cloud?' · Surface 3D triangulée '+format(area.surface)+' '+unit+'²':''):'Contour croisé ou sans surface. Recommence le polygone.'}</p>}
    {mode==='section'&&<>
     <form className="viewer-toolbar viewer-filters" onSubmit={event=>{event.preventDefault();setWidthInUse(positive(sectionWidth))}}>
      <label>Alignement<select value={alignment} onChange={e=>{setAlignment(e.target.value as Alignment);setAnchor(null);setMarks(EMPTY)}}>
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
      {alignment==='facade'&&anchor&&<span>{detected===null?'Aucune façade nette détectée ici. Essaie un autre point ou saisis l’angle.':'Façade détectée · '+format(detected)+'° depuis l’est'}</span>}
     </div>}
     {profile&&<ViewerProfile profile={profile} unit={unit}/>}
    </>}

   </div>}

     </>}
     {drawer==='drawings'&&cloud&&<>
    <div className="viewer-toolbar">
     <button type="button" className="ghost" disabled={!project.drawings.length} onClick={()=>exportDrawingDxf(project.drawings,cloud.origin,unit)}>Exporter les dessins en DXF 3D</button>
     <button type="button" className="ghost" onClick={()=>changeMode('pano')}><Camera size={17}/> Placer un panoramique 360°</button>

    </div>
    <div className="viewer-classes">{layers.map(name=><label className="viewer-check" key={name}><input type="checkbox" checked={!hiddenLayers.has(name)}
     onChange={()=>setHiddenLayers(prev=>{const next=new Set(prev);if(next.has(name))next.delete(name);else next.add(name);return next})}/>{name}</label>)}</div>
    {project.drawings.map((item,i)=><div className="viewer-file-row" key={item.id}>
     <span>{shapeName[item.kind]} {i+1} · {item.layer}{item.label?' · '+item.label:''}</span>
     <button type="button" className="ghost" aria-label={'Supprimer le dessin '+(i+1)} onClick={()=>setProject(p=>({...p,drawings:p.drawings.filter(d=>d.id!==item.id)}))}><Trash2 size={16}/></button>
    </div>)}
    {project.panos.map(p=><div className="viewer-file-row" key={p.id}>
     <button type="button" className="ghost" onClick={()=>setPanorama(p)}><Camera size={17}/><span>{p.file.name}</span></button>
     <button type="button" className="ghost" aria-label={'Retirer '+p.file.name} onClick={()=>{setProject(current=>({...current,panos:current.panos.filter(item=>item.id!==p.id)}));if(panorama?.id===p.id)setPanorama(null)}}><Trash2 size={16}/></button>
    </div>)}
   </>}
     {drawer==='display'&&cloud&&<>
    <div className="viewer-toolbar viewer-filters">
     <label>Colorisation<select value={color} onChange={e=>setColor(e.target.value as ViewerColor)}><option value="rgb">Couleurs RGB</option>
      <option value="altitude">Altitude</option><option value="class">Classification LAS</option><option value="intensity">Intensité</option></select></label>
     <label>Taille des points<input type="range" min="1" max="7" step=".5" value={pointSize} onChange={e=>setPointSize(e.target.valueAsNumber)}/></label>
     <label>Opacité dans la scène · {Math.round(opacity*100)} %<input type="range" min="0" max="1" step=".05" value={opacity} onChange={e=>setOpacity(e.target.valueAsNumber)}/></label>
     <button className="ghost" type="button" onClick={()=>setClipWorld(v=>v?null:cloud.bounds)}>{clipWorld?'Désactiver la boîte':'Activer la boîte'}</button>
     <button className="ghost" type="button" disabled={!hidden.size} onClick={()=>setHidden(new Set())}>Afficher toutes les classes</button>
    </div>
    {clipWorld&&<div className="viewer-toolbar viewer-filters">
     {(['min','max'] as const).flatMap(edge=>formatAxis.map((axis,i)=><label key={edge+axis}>{axis} {edge}
      <input key={edge+axis+clipWorld[edge][i]} inputMode="decimal" defaultValue={String(Number(clipWorld[edge][i].toFixed(4)))}
       onBlur={e=>{
        const text=e.currentTarget.value,value=decimal(text)
        if(!text.trim()||!Number.isFinite(value)||(edge==='min'?value>clipWorld.max[i]:value<clipWorld.min[i])){
         e.currentTarget.value=String(Number(clipWorld[edge][i].toFixed(4)));setError('La valeur minimale doit rester inférieure à la maximale.');return
        }
        setClipWorld({...clipWorld,[edge]:clipWorld[edge].map((n,axisIndex)=>axisIndex===i?value:n) as ViewerPoint});setError('')
       }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>))}
     <button className="ghost" type="button" onClick={()=>setClipWorld(cloud.bounds)}>Réinitialiser la boîte</button>
    </div>}
    {color==='altitude'&&<div className="viewer-altitude-legend"><span>{format(cloud.bounds.min[2])} {unit}</span><i/><span>{format(cloud.bounds.max[2])} {unit}</span></div>}
    <div className="viewer-classes">{counts.map(([code,count])=><label className="viewer-check" key={code}>
     <input type="checkbox" checked={!hidden.has(code)} onChange={()=>toggleClass(code)}/><i style={{background:colorForClass(code)}}/>
     {code} · {classNames[code]??'Autre'} ({count.toLocaleString('fr-FR')})
    </label>)}</div>
   </>}
     {drawer==='reference'&&<>
    <div className="viewer-toolbar viewer-filters">
     <label>SCR des données<input value={cloud?project.cloudEpsg:project.raster.epsg} placeholder={epsg?'EPSG:'+epsg:'Ex. EPSG:2154'} list="viewer-epsg"
      onChange={e=>cloud?setProject(p=>({...p,cloudEpsg:e.target.value})):editRaster('epsg',e.target.value)}/></label>
     <datalist id="viewer-epsg">{CRS_OPTIONS.map(c=><option key={c.code} value={c.code}>{c.label}</option>)}</datalist>
     {cloud&&<label>Unité du nuage<select value={unit} onChange={e=>setUnitOverride(e.target.value as ViewerUnit)}>
      <option value="u.">Unités du fichier</option><option value="m">Mètres</option><option value="ft">Pieds</option></select></label>}
     {raster&&<>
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
