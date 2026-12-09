import {useEffect,useMemo,useRef,useState} from 'react'
import {Box,Crosshair,Image as ImageIcon,Layers3,Maximize2,Move,RotateCcw,Ruler,Scissors,Trash2,Upload} from 'lucide-react'
import {ViewerCanvas,type ViewerPoint} from './ViewerCanvas'
import {buildProfile,ViewerProfile} from './ViewerProfile'
import {localViewerStorage,type ViewerItem,type ViewerStorage} from '../lib/viewerStorage'
import type {ViewerData,ViewerUnit,ViewerWorkerMessage} from '../lib/viewerTypes'

type Mode='navigate'|'distance'|'surface'|'section'
const format=(n:number)=>n.toLocaleString('fr-FR',{maximumFractionDigits:2})
const size=(n:number)=>format(n/1024/1024)+' Mo'
const INITIAL:ViewerPoint[]=[]
function sectionValue(input:string){
 const width=Number(input.replace(',','.'))
 return Number.isFinite(width)&&width>0?width:0
}

export default function ViewerWorkspace({userId,storage=localViewerStorage}:{userId:string;storage?:ViewerStorage}){
 const input=useRef<HTMLInputElement>(null)
 const worker=useRef<Worker|null>(null)
 const loadId=useRef(0)
 const alive=useRef(true)
 const [items,setItems]=useState<ViewerItem[]>([])
 const [active,setActive]=useState<{name:string;id?:string;data:ViewerData}|null>(null)
 const [progress,setProgress]=useState('')
 const [error,setError]=useState('')
 const [cacheNote,setCacheNote]=useState('')
 const [mode,setMode]=useState<Mode>('navigate')
 const [marks,setMarks]=useState<ViewerPoint[]>(INITIAL)
 const [unitOverride,setUnitOverride]=useState<ViewerUnit|null>(null)
 const [closed,setClosed]=useState(false)
 const [pointSize,setPointSize]=useState(2)
 const [sectionWidth,setSectionWidth]=useState('1')
 const [widthInUse,setWidthInUse]=useState(1)
 const [camera,setCamera]=useState<{kind:'plan'|'orbit';revision:number}>({kind:'orbit',revision:0})
 const [full,setFull]=useState(false)
 const [dragging,setDragging]=useState(false)
 const [calibration,setCalibration]=useState('')

 const data=active?.data,scale=data?.unit==='px'?sectionValue(calibration):0
 const unit=scale?'m':unitOverride??data?.unit??'u.'
 const factor=scale||1
 useEffect(()=>{
  alive.current=true
  void storage.list(userId).then(list=>{if(alive.current)setItems(list)}).catch(()=>{if(alive.current)setCacheNote('Cache indisponible sur cet appareil. La consultation reste possible pendant cette session.')})
  return ()=>{alive.current=false;++loadId.current;worker.current?.terminate();worker.current=null}
 },[storage,userId])
 useEffect(()=>()=>{if(data?.kind==='raster')data.image.close()},[data])
 useEffect(()=>{
  if(!full)return
  const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setFull(false)}
  window.addEventListener('keydown',onKey)
  return ()=>window.removeEventListener('keydown',onKey)
 },[full])

 function cancel(){
  ++loadId.current
  worker.current?.terminate()
  worker.current=null
  setProgress('')
 }
 function reset(next:Mode){
  setMode(next);setMarks(INITIAL);setClosed(false);setError('')
 }
 async function refreshList(){
  const list=await storage.list(userId)
  if(alive.current)setItems(list)
 }
 function showFile(file:File,id?:string){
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
   setActive({name:file.name,id,data:result})
   setCamera(c=>({kind:result.kind==='cloud'?'orbit':'plan',revision:c.revision+1}))
   setCalibration('');setUnitOverride(null);setPointSize(2);reset('navigate')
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
   const file=await storage.open(userId,item.id)
   if(generation!==loadId.current)return
   if(!file)throw Error('Le fichier a été retiré du cache de ce navigateur.')
   showFile(file,item.id)
  }catch(e){if(generation===loadId.current){setProgress('');setError(e instanceof Error?e.message:String(e))}}
 }
 async function remove(item:ViewerItem){
  try{
   await storage.remove(userId,item.id)
   setActive(current=>current?.id===item.id?{...current,id:undefined}:current)
   await refreshList()
  }catch{setError('Ce fichier ne peut pas être retiré du cache.')}
 }

 const profile=useMemo(()=>data?.kind==='cloud'&&mode==='section'&&marks.length===2&&widthInUse>0?
  buildProfile(data,marks[0],marks[1],widthInUse):null,[data,mode,marks,widthInUse])
 const distance=marks.length===2?Math.hypot(marks[1][0]-marks[0][0],marks[1][1]-marks[0][1],marks[1][2]-marks[0][2])*factor:null
 const deltaZ=marks.length===2?(marks[1][2]-marks[0][2])*factor:null
 const area=closed?Math.abs(marks.reduce((sum,p,i)=>{
  const next=marks[(i+1)%marks.length]
  return sum+p[0]*next[1]-p[1]*next[0]
 },0))*.5*factor*factor:null

 return <section className={'panel viewer-workspace'+(full?' viewer-full':'')} aria-label="Viewer">
  <header className="viewer-heading"><div><h2>Viewer</h2><p className="hint">Nuages de points et orthophotos sur cet appareil</p></div>
   {active&&<button type="button" className="ghost" aria-label={full?'Quitter le plein écran':'Afficher en plein écran'} onClick={()=>setFull(v=>!v)}><Maximize2 size={17}/>{full?'Quitter le plein écran':'Plein écran'}</button>}</header>
  <div className={'viewer-drop'+(dragging?' viewer-drop-active':'')} onDragOver={event=>{event.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)}
   onDrop={event=>{event.preventDefault();setDragging(false);const file=event.dataTransfer.files[0];if(file)showFile(file)}}>
   <input ref={input} type="file" accept=".las,.laz,.tif,.tiff,.jpg,.jpeg,.png,.webp" hidden
    onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)showFile(file)}}/>
   <button type="button" className="ghost" onClick={()=>input.current?.click()}><Upload size={19}/> {active?'Ouvrir un autre fichier':'Choisir ou déposer un fichier'}</button>
   {!active&&<small>LAS · LAZ · GeoTIFF · JPEG · PNG · WebP</small>}
  </div>
  {progress&&<div className="viewer-toolbar" role="status"><span>{progress}</span><button type="button" className="ghost" onClick={cancel}>Annuler</button></div>}
  {error&&<p className="viewer-alert" role="alert">{error}</p>}
  {cacheNote&&<p className="hint" role="status">{cacheNote}</p>}
  {active&&data&&<>
   <div className="viewer-file"><strong>{active.name}</strong><span>{data.kind==='cloud'?
    data.total.toLocaleString('fr-FR')+' points · '+(data.positions.length/3).toLocaleString('fr-FR')+' affichés':
    data.sourceWidth+' × '+data.sourceHeight+' px'+(data.note?' · '+data.note:'')}</span></div>
   <div className="viewer-toolbar" aria-label="Outils du Viewer">
    <button type="button" aria-pressed={mode==='navigate'} className="ghost" onClick={()=>reset('navigate')}><Move size={17}/> Navigation</button>
    <button type="button" aria-pressed={mode==='distance'} className="ghost" onClick={()=>reset('distance')}><Ruler size={17}/> Distance</button>
    <button type="button" aria-pressed={mode==='surface'} className="ghost" onClick={()=>{reset('surface');setCamera(c=>({kind:'plan',revision:c.revision+1}))}}><Layers3 size={17}/> Surface en plan</button>
    {data.kind==='cloud'&&<button type="button" aria-pressed={mode==='section'} className="ghost" onClick={()=>{reset('section');setCamera(c=>({kind:'plan',revision:c.revision+1}))}}><Scissors size={17}/> Coupe</button>}
    {data.kind==='cloud'&&<button type="button" className="ghost" onClick={()=>setCamera(c=>({kind:c.kind==='plan'?'orbit':'plan',revision:c.revision+1}))}><Box size={17}/>{camera.kind==='plan'?'Vue 3D':'Vue en plan'}</button>}
    <button type="button" className="ghost" onClick={()=>setCamera(c=>({...c,revision:c.revision+1}))}><Crosshair size={17}/> Recentrer</button>
   </div>
   <ViewerCanvas key={active.name} data={data} view={camera} picking={mode!=='navigate'&&!closed} marks={closed?[...marks,marks[0]]:marks}
    pointSize={pointSize} onError={setError} onPick={point=>{
     setError('')
     setMarks(current=>mode==='surface'?[...current,point]:current.length===2?[point]:[...current,point])
    }}/>
   {mode!=='navigate'&&<div className="viewer-controls">
    <div className="viewer-toolbar">
     <span>{mode==='surface'?'Place les sommets de la surface.':mode==='section'?'Choisis les deux extrémités de la coupe.':'Choisis deux points à l’écran.'}</span>
     {mode==='surface'&&marks.length>=3&&!closed&&<button className="ghost" type="button" onClick={()=>setClosed(true)}>Fermer la surface</button>}
     {marks.length>0&&<button className="ghost" type="button" onClick={()=>reset(mode)}><RotateCcw size={16}/> Recommencer</button>}
    </div>
    {mode==='distance'&&distance!==null&&<p className="viewer-result">Distance {format(distance)} {unit}{data.kind==='cloud'&&deltaZ!==null?' · ΔZ '+format(deltaZ)+' '+unit:''}</p>}
    {mode==='surface'&&area!==null&&<p className="viewer-result">Surface {format(area)} {unit}²</p>}
    {mode==='section'&&<form className="viewer-toolbar" onSubmit={event=>{event.preventDefault();setWidthInUse(sectionValue(sectionWidth))}}>
     <label>Largeur totale de bande ({unit})<input inputMode="decimal" value={sectionWidth} onChange={e=>setSectionWidth(e.target.value)}/></label>
     <button className="ghost" type="submit" disabled={!sectionValue(sectionWidth)}>Appliquer</button>
    </form>}
    {mode==='section'&&marks.length===2&&(profile?<ViewerProfile profile={profile} unit={unit}/>:<p role="status">Choisis deux positions distinctes en plan.</p>)}
   </div>}
   <details className="viewer-adjustments"><summary>Unités et affichage</summary>
    {data.kind==='cloud'&&<>
     <label>Taille des points<input type="range" min="1" max="6" step=".5" value={pointSize} onChange={event=>setPointSize(event.target.valueAsNumber)}/></label>
     {data.unit==='u.'&&<label>Unité du fichier<select value={unit} onChange={event=>setUnitOverride(event.target.value as ViewerUnit)}>
      <option value="u.">Unités du fichier</option><option value="m">Mètres</option><option value="ft">Pieds</option></select></label>}
    </>}
    {data.unit==='px'&&<label>Échelle facultative (m par pixel d’origine)<input inputMode="decimal" value={calibration} onChange={event=>setCalibration(event.target.value)}/></label>}
   </details>
  </>}
  <section className="viewer-library" aria-label="Cache local du Viewer">
   <h3>Fichiers sur cet appareil</h3>
   {!items.length&&<p className="hint">Aucun fichier en cache pour ce compte.</p>}
   {items.map(item=><div key={item.id} className="viewer-file-row">
    <button type="button" className="ghost" onClick={()=>void reopen(item)}><ImageIcon size={16}/><span>{item.name}</span><small>{size(item.size)}</small></button>
    <button type="button" className="ghost" aria-label={'Retirer '+item.name+' du cache'} onClick={()=>void remove(item)}><Trash2 size={16}/></button>
   </div>)}
  </section>
 </section>
}
