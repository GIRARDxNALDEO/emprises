import {TopoPhotoPanel} from './TopoPhotoPanel'
import {TopoNetworkNote} from './TopoNetworkNote'
import {TopoMeasureDetails} from './TopoMeasureDetails'
import {TopoActivity} from './TopoActivity'
import {TopoLibraryEditor} from './TopoLibraryEditor'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {Cloud,CloudOff,Download,MapPin,Navigation2,Radio,RefreshCw,ShieldCheck,WifiOff,Layers3,Users,Maximize2,Minimize2,X,ChevronLeft,ChevronRight,Ruler,Camera,Crosshair,Target,ArrowUp} from 'lucide-react'
import {supabase} from '../lib/supabase'
import {GEOMETRY_LABEL,parseTopoLibrary,mergeLibrary,projectLibrary,isContinuous,UNCODED,minVertices,type TopoCode,type TopoCoding} from '../lib/topoCodes'
import {codingFor} from '../lib/topoObjects'
import {CAD_LAYERS,COVADIS_PLOT_SCALE,type CadLayer} from '../lib/topoCadOptions'
import {pointLabel,waterDepth,waterSurface} from '../lib/topoBathymetry'
import {TopoWaterDepth} from './TopoWaterDepth'
import {drawTopoSymbol,TopoMap,type TopoBase} from './TopoMap'
import {TopoProjectAdmin,type FieldOrg,type FieldProject} from './TopoProjectAdmin'
import {useTopoProject} from './useTopoProject'
import {useTopoHeading} from './useTopoHeading'
import {useTopoQualityDisplay} from './useTopoQualityDisplay'
import {parseAntennaHeight,pointHeights,projectDefaults,qualityFix,reduceObservations} from '../lib/topoMeasurement'
import type {StakeTarget} from '../lib/topoLayers'
import {csvStake,stakeDelta,type StakeCheck} from '../lib/topoStake'
import {makePhoto,photoArchive,uploadTopoPhoto,type PhotoDraft,type TopoPhoto} from '../lib/topoPhoto'
import {type GnssFix,localGpsFix,qualityLabel} from '../lib/topoNmea'
import {connectReceiver,isReceiverTransport,type Receiver} from '../lib/topoReceiver'
import {TopoReceiverForm} from './TopoReceiverForm'
import {type TopoPoint,type OpenTopoGroup,clearCodingFromPoint,clearLocalTopoCoding,sameTopoCoding,csvTopo,getTopoSetting,pendingTopo,removeTopoDraft,saveTopoDraft,saveTopoSetting,updateTopoGroup,pendingPhotos,removePhotoDraft,savePhotoDraft} from '../lib/topoOffline'
import {projectTopo,loadBuiltInRaf20,type RafGrid} from '../lib/topoGeodesy'
import {downloadText} from '../lib/exports'
import {drtkCoordinates,DRTK_MIN_OBSERVATIONS} from '../lib/topoDrtk'

type Operator={id:string;label:string}
type EditPoint={point:TopoPoint;code:string;dn:string;rotation:string;description:string}
type Policy={require_rtk_fixed:boolean;max_horizontal_m:number;max_vertical_m:number}
const defaultPolicy:Policy={require_rtk_fixed:true,max_horizontal_m:.05,max_vertical_m:.1}
const metric=(n:number|null,digits=3)=>n===null?'—':n.toLocaleString('fr-FR',{maximumFractionDigits:digits})
const normalizeCodeSearch=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr')

export function TopoWorkspace({affaires,userId,adminOrgIds,organizations=[],initialProjectId,startInControl,onExit}:{affaires:FieldProject[],userId:string,adminOrgIds:string[],organizations?:FieldOrg[],initialProjectId?:string,startInControl?:boolean,onExit?:()=>void}){
 const stopSerial=useRef<null|(()=>Promise<void>)>(null)
 const watchId=useRef<number|null>(null)
 const [projects,setProjects]=useState<FieldProject[]>(affaires)
 const [affaireId,setAffaireId]=useState(initialProjectId??'')
 const [offline,setOffline]=useState(!navigator.onLine)
 const [pending,setPending]=useState<TopoPoint[]>([])
 const [tablePointId,setTablePointId]=useState('')
 const [focusedPoint,setFocusedPoint]=useState<TopoPoint|null>(null)
 const [remote,setRemote]=useState<TopoPoint[]>([])
 const [serverProject,setServerProject]=useState('')
 const [lastFix,setLastFix]=useState<GnssFix|null>(null)
 const [connection,setConnection]=useState('Aucun récepteur connecté')
 const [receivers,setReceivers]=useState<Receiver[]>([])
 const [receiverBusy,setReceiverBusy]=useState(false)
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 const [family,setFamily]=useState<string>('AEP')
 const [code,setCode]=useState('AEP_VAN')
 const [description,setDescription]=useState('')
 const [dn,setDn]=useState('')
 const [rotation,setRotation]=useState('0')
 const [openGroup,setOpenGroup]=useState<OpenTopoGroup|null>(null)
 const [groupLoaded,setGroupLoaded]=useState('')
 const [library,setLibrary]=useState<{org:string;codes:TopoCode[]}|null>(null)
 const [libraryMessage,setLibraryMessage]=useState('')
 const [libraryBusy,setLibraryBusy]=useState(false)
 const [panel,setPanel]=useState<'codes'|'gnss'|'sync'|'layers'|'stake'|'photos'|'point-picker'|null>(null)
 const [revision,setRevision]=useState(0)
 const requestedProject=useRef('')
 const [antennaOverride,setAntennaOverride]=useState<{project:string;height:string}|null>(null)
 const [hidden,setHidden]=useState<Record<string,boolean>>({})
 const [targets,setTargets]=useState<StakeTarget[]>([])
 const [targetId,setTargetId]=useState('')
 const [stakeLog,setStakeLog]=useState<StakeCheck[]>([])
 const [useNgfTargets,setUseNgfTargets]=useState(false)
 const [photoDrafts,setPhotoDrafts]=useState<PhotoDraft[]>([])
 const [photoSync,setPhotoSync]=useState(false)
 const [photoError,setPhotoError]=useState('')
 const [photoFocus,setPhotoFocus]=useState<TopoPhoto|null>(null)
 const [nearbyPhotos,setNearbyPhotos]=useState<string[]>()
 const [exportingPhotos,setExportingPhotos]=useState(false)
 const photoUpload=useRef(false)
 const photoLink=useRef<TopoPoint|null>(null)
 const [progress,setProgress]=useState<{count:number;total:number}|null>(null)
 const acquisition=useRef<{onFix:(fix:GnssFix)=>void;cancel:()=>void}|null>(null)
 const lastFixRef=useRef<GnssFix|null>(null)
 const {heading,requestCompass}=useTopoHeading()
 const [photoSelected,setPhotoSelected]=useState<TopoPhoto|null>(null)
 const photoInput=useRef<HTMLInputElement|null>(null)
 const [fullScreen,setFullScreen]=useState(()=>!startInControl&&window.matchMedia('(max-width: 1180px)').matches)
 const [base,setBase]=useState<TopoBase>('plan')
 const [recenter,setRecenter]=useState(0)
 const [deviceCenter,setDeviceCenter]=useState<GnssFix|null>(null)
 const [baseOpacity,setBaseOpacity]=useState(()=>{
  try{const saved=localStorage.getItem('topo-background-opacity');return saved===null?100:Math.max(0,Math.min(100,Number(saved)||0))}
  catch{return 100}
 })
 const [switchNotice,setSwitchNotice]=useState('')
 const [nearbyPointIds,setNearbyPointIds]=useState<string[]>([])
 const [editPoint,setEditPoint]=useState<EditPoint|null>(null)
 const [saving,setSaving]=useState(false)
 const savingRef=useRef(false)
 const syncRef=useRef(false)
 const codeDrawer=useRef<HTMLElement>(null)
 const remoteRequest=useRef(0)
 const [view,setView]=useState<'field'|'supervision'>(startInControl?'supervision':'field')
 const [policy,setPolicy]=useState<Policy>(defaultPolicy)
 const [operators,setOperators]=useState<Operator[]>([])
 const [operatorStatus,setOperatorStatus]=useState('')
 const [operatorRefresh,setOperatorRefresh]=useState(0)
 const [withNgf,setWithNgf]=useState(false)
 const [cadLayers,setCadLayers]=useState<CadLayer[]>(['raw','mat','alti','symbols','water','notes'])
 const [depthInput,setDepthInput]=useState('')
 const [matricule,setMatricule]=useState('')
 const [codeSearch,setCodeSearch]=useState('')
 const [browseFamily,setBrowseFamily]=useState<string|null>(null)
 const [lastSaved,setLastSaved]=useState<{project:string;time:number}|null>(null)
 const [cane,setCane]=useState(false)
 const [qualityRules,setQualityRules]=useState<Record<string,Policy>>({})
 const [selectedSurveyor,setSelectedSurveyor]=useState('')
 const [ruleEdit,setRuleEdit]=useState<Policy>(defaultPolicy)
 const [syncError,setSyncError]=useState('')
 const [raf,setRaf]=useState<RafGrid|null>(null)
 const [rafMessage,setRafMessage]=useState('Chargement de la grille RAF20 intégrée…')
 const [freshness,setFreshness]=useState(0)
 const active=projects.find(a=>a.id===affaireId)
 const isAdmin=Boolean(active&&adminOrgIds.includes(active.organization_id))
 const orgId=active?.organization_id??''
 const canManage=isAdmin||Boolean(active?.can_manage)
 const adminOrganizations=organizations.filter(org=>adminOrgIds.includes(org.id))
 const projectData=useTopoProject(userId,affaireId,offline,revision)
 const settings=projectData.config??projectDefaults
 const activityAvailable=Boolean(projectData.config&&'symbol_library' in projectData.config)
 const [operatorName,setOperatorName]=useState('')
 useEffect(()=>{
  let alive=true
  void getTopoSetting<string>('photo-author:'+userId).then(name=>{if(alive&&name)setOperatorName(name)}).catch(()=>{})
  if(supabase&&!offline)void supabase.from('profiles').select('first_name,last_name').eq('id',userId).maybeSingle().then(({data})=>{
   const name=[data?.first_name,data?.last_name].filter(Boolean).join(' ')
   if(alive&&name){setOperatorName(name);void saveTopoSetting('photo-author:'+userId,name).catch(()=>{})}
  })
  return ()=>{alive=false}
 },[userId,offline])
 useEffect(()=>{
  if(!activityAvailable||offline||view!=='field'||!affaireId||!supabase)return
  const db=supabase
  const heartbeat=()=>{if(document.visibilityState==='visible')void db.from('topo_presence').upsert({
   affaire_id:affaireId,user_id:userId,last_seen:new Date().toISOString()
  }).then(()=>{})}
  heartbeat()
  const timer=window.setInterval(heartbeat,30000)
  document.addEventListener('visibilitychange',heartbeat)
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',heartbeat)}
 },[activityAvailable,view,affaireId,userId,offline])
 const topoOnly=active?.topo_mode==='topo_only'
 const fieldOnly=topoOnly&&!isAdmin&&!canManage
 const canOpenControl=!fieldOnly&&(canManage||adminOrganizations.length>0)
 const crs=settings.crs
 const datumVerified=settings.reference_verified
 const antennaInput=antennaOverride?.project===affaireId?antennaOverride.height:String(settings.antenna_height_m)
 const antennaHeight=parseAntennaHeight(antennaInput)??NaN
 const validHeight=Number.isFinite(antennaHeight)
 const overlayLayers=useMemo(()=>projectData.layers.filter(l=>!hidden[l.id]),[projectData.layers,hidden])
 const projectPhotoDrafts=useMemo(()=>photoDrafts.filter(d=>d.row.affaire_id===affaireId),[photoDrafts,affaireId])
 const photos=useMemo(()=>{
  const byId=new Map(projectPhotoDrafts.map(d=>[d.row.id,d.row]))
  for(const photo of projectData.photos)byId.set(photo.id,photo)
  return [...byId.values()].sort((a,b)=>b.captured_at.localeCompare(a.captured_at))
 },[projectData.photos,projectPhotoDrafts])
 const selectedPhoto=photos.find(photo=>photo.id===photoSelected?.id)??null
 const photoMap=useMemo(()=>hidden.photos?[]:photos,[photos,hidden.photos])
 const target=targets.find(item=>item.id===targetId)??null
 const groupKey='group:'+userId+':'+affaireId
 const overrides=useMemo(()=>projectLibrary(projectData.config?.symbol_library),[projectData.config?.symbol_library])
 const codes=useMemo(()=>mergeLibrary([...(library?.org===orgId?library.codes:[]),...overrides.codes]).filter(code=>!overrides.hidden.includes(code.code)),[library,orgId,overrides])
 const families=[...new Set(codes.map(c=>c.family))]
 const familyCodes=codes.filter(c=>c.family===family)
 const picked=codes.find(c=>c.code===code&&c.family===family)??familyCodes[0]??codes[0]
 const selectedCode=openGroup?.coding.definition??picked
 const currentCoding:TopoCoding=openGroup?.coding??{
  definition:selectedCode,
  dn:selectedCode.shape?.referenceDn?(dn?Number(dn):selectedCode.shape.defaultDn??null):null,
  rotation:selectedCode.shape?Number(rotation):0
 }
 const geometry=selectedCode.geometry
 const drtk=selectedCode.code==='DRTK'
 const drtkReady=!drtk||Boolean(datumVerified&&raf&&lastFix?.source==='nmea_serial'&&lastFix.fix_quality===4)
 const bathymetry=selectedCode.code==='BATH_FOND'
 const depth=waterDepth(depthInput)
 const groupVertex=openGroup?.next??1
 const pendingForProject=useMemo(()=>pending.filter(p=>p.affaire_id===affaireId&&p.surveyor_id===userId),[pending,affaireId,userId])
 const points=useMemo(()=>{
  const indexed=new Map(remote.filter(p=>p.affaire_id===affaireId).map(p=>[p.id,p]))
  for(const p of pendingForProject)if(!indexed.get(p.id)?.deleted_at)indexed.set(p.id,p)
  return [...indexed.values()].filter(p=>!p.deleted_at)
 },[remote,pendingForProject,affaireId])
 const tablePoint=points.find(p=>p.id===tablePointId)
 const nearbyChoices=useMemo(()=>{
  if(!nearbyPointIds.length)return []
  const byId=new Map(points.map(point=>[point.id,point]))
  return nearbyPointIds.map(id=>byId.get(id)).filter((point):point is TopoPoint=>Boolean(point))
 },[nearbyPointIds,points])
 const pointCount=points.length
 const latestPoint=points.reduce<TopoPoint|null>((latest,p)=>!latest||p.captured_at>latest.captured_at?p:latest,null)
 const savedHere=lastSaved?.project===affaireId?lastSaved:null
 const saveTime=savedHere?.time??(latestPoint?Date.parse(latestPoint.captured_at):null)
 const onDisk=pendingForProject.filter(p=>!remote.some(r=>r.id===p.id)).length
 const liveAge=lastFix?Date.now()-new Date(lastFix.captured_at).getTime():Infinity
 const goodFix=Boolean(lastFix&&liveAge<6000&&qualityFix(lastFix,policy))
 const available=projects.filter(a=>a.status!=='archivee'&&a.status!=='supprimee')
 const xy=lastFix?projectTopo(lastFix.lon,lastFix.lat,crs):null
 const heights=lastFix&&validHeight?pointHeights(lastFix,antennaHeight,raf,datumVerified):null
 const altitude=heights?.ngf
 const stake=target&&lastFix&&liveAge<6000?stakeDelta(useNgfTargets?target:{...target,z:null},lastFix,crs,altitude?.altitude??null):null
 const within=Boolean(stake&&goodFix&&stake.distance<=settings.target_tolerance_m&&
  (lastFix?.h_accuracy_m??Infinity)<=settings.target_tolerance_m)
 const setFix=useCallback((fix:GnssFix)=>{
  lastFixRef.current=fix;setLastFix(fix);acquisition.current?.onFix(fix)
 },[])
 const refreshQueue=useCallback(async()=>{try{setPending(await pendingTopo())}catch(e){setSyncError('Stockage local : '+String(e))}},[])
 useEffect(()=>{
  let alive=true
  void (async()=>{
   try{
    const cached=await getTopoSetting<FieldProject[]>('projects:'+userId)
    if(alive&&cached?.length)setProjects(current=>current.length?current:cached)
    const selection=await getTopoSetting<string>('active:'+userId)
    if(alive&&selection&&!initialProjectId)setAffaireId(selection)
    if(alive)await refreshQueue()
   }catch(e){if(alive)setMessage('Mode hors ligne indisponible : '+String(e))}
  })()
  return()=>{alive=false}
 },[userId,refreshQueue,initialProjectId])
 useEffect(()=>{
  let alive=true
  if(!offline&&supabase)void supabase.rpc('topo_project_catalog').then(({data,error})=>{
   if(!alive)return
   if(error){setMessage('Liste des chantiers : '+error.message);return}
   setProjects(data??[])
   if(requestedProject.current){setAffaireId(requestedProject.current);requestedProject.current=''}
   void saveTopoSetting('projects:'+userId,data??[]).catch(()=>{})
  })
  return()=>{alive=false}
 },[userId,offline,revision])
 useEffect(()=>{
  const controller=new AbortController()
  void loadBuiltInRaf20(controller.signal).then(grid=>{
   setRaf(grid);setRafMessage('RAF20 IGN intégrée · '+grid.nx+' × '+grid.ny)
  }).catch(e=>{if(!controller.signal.aborted)setRafMessage(String(e))})
  return()=>controller.abort()
 },[])
 useEffect(()=>{
  let active=true
  setTargets([]);setTargetId('');setStakeLog([]);setPhotoSelected(null);setHidden({});setUseNgfTargets(false);setMatricule('');setDepthInput('')
  if(affaireId)void getTopoSetting<StakeCheck[]>('stake:'+userId+':'+affaireId).then(data=>{if(active)setStakeLog(data??[])}).catch(()=>{})
  return()=>{active=false;acquisition.current?.cancel()}
 },[affaireId,userId])
 useEffect(()=>{
  if(available.some(project=>project.id===affaireId)||affaireId===initialProjectId&&!projects.length)return
  setAffaireId(available[0]?.id??'')
 },[affaireId,available,initialProjectId,projects.length])
 useEffect(()=>{if(affaireId)void saveTopoSetting('active:'+userId,affaireId).catch(()=>{})},[affaireId,userId])
 useEffect(()=>{
  const online=()=>{setOffline(false);setSyncError('');void refreshQueue()}
  const offlineEvent=()=>setOffline(true)
  window.addEventListener('online',online);window.addEventListener('offline',offlineEvent)
  return()=>{window.removeEventListener('online',online);window.removeEventListener('offline',offlineEvent)}
 },[refreshQueue])
 useEffect(()=>{
  const timer=window.setInterval(()=>setFreshness(t=>t+1),2500)
  return()=>window.clearInterval(timer)
 },[])
 void freshness
 useEffect(()=>{
  let alive=true
  setOpenGroup(null)
  setGroupLoaded('')
  if(!affaireId)return
  void getTopoSetting<OpenTopoGroup>(groupKey).then(value=>{
   if(alive){setOpenGroup(value);setGroupLoaded(groupKey)}
  }).catch(e=>{if(alive)setMessage('Reprise du levé impossible : '+String(e))})
  return ()=>{alive=false}
 },[affaireId,groupKey])
 useEffect(()=>{
  if(!orgId)return
  let alive=true
  const key='library:'+userId+':'+orgId
  void (async()=>{
   try{
    const cached=await getTopoSetting<TopoCode[]>(key)
    if(alive&&cached)setLibrary({org:orgId,codes:cached})
    if(!alive||offline||!supabase)return
    const {data,error}=await supabase.from('topo_libraries').select('library').eq('organization_id',orgId).maybeSingle()
    if(error){if(alive)setLibraryMessage('Bibliothèque partagée indisponible : '+error.message);return}
    const loaded=data?parseTopoLibrary(data.library):[]
    if(alive){setLibrary({org:orgId,codes:loaded});setLibraryMessage('')}
    await saveTopoSetting(key,loaded)
   }catch(e){if(alive)setLibraryMessage(String(e))}
  })()
  return ()=>{alive=false}
 },[orgId,offline,userId])
 useEffect(()=>{
  const media=window.matchMedia('(max-width: 1180px)')
  const resize=(event:MediaQueryListEvent)=>{if(view==='field')setFullScreen(event.matches)}
  media.addEventListener('change',resize)
  return ()=>media.removeEventListener('change',resize)
 },[view])
 useEffect(()=>{
  if(!fullScreen)return
  const previous=document.body.style.overflow
  document.body.style.overflow='hidden'
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return
   if(editPoint)setEditPoint(null)
   else if(panel)setPanel(null)
   else setFullScreen(false)
  }
  window.addEventListener('keydown',escape)
  return ()=>{document.body.style.overflow=previous;window.removeEventListener('keydown',escape)}
 },[fullScreen,editPoint,panel])
 const refreshRemote=useCallback(async()=>{
  if(!supabase||!affaireId||!navigator.onLine)return
  const requestId=++remoteRequest.current
  const result:TopoPoint[]=[]
  const pageSize=500
  let after:string|undefined
  while(true){
   let query=supabase.from('topo_points').select('*').eq('affaire_id',affaireId).order('id').limit(pageSize)
   if(after)query=query.gt('id',after)
   const {data,error}=await query
   if(requestId!==remoteRequest.current)return
   if(error){setSyncError('Serveur TOPO : '+error.message);return}
   const page=(data??[]) as TopoPoint[]
   result.push(...page)
   if(page.length<pageSize)break
   after=page[page.length-1].id
  }
  setRemote(result);setServerProject(affaireId)
  void saveTopoSetting('points:'+userId+':'+affaireId,result).catch(()=>{})
 },[affaireId,userId])
 useEffect(()=>{
  let alive=true
  setRemote([]);setServerProject('');setSyncError('');setEditPoint(null);setTablePointId('')
  if(!affaireId)return
  void (async()=>{
   const cached=await getTopoSetting<TopoPoint[]>('points:'+userId+':'+affaireId).catch(()=>null)
   if(alive&&cached)setRemote(cached)
   if(alive)await refreshRemote()
  })()
  const channel=supabase?.channel('topo-'+affaireId).on('postgres_changes',
   {event:'*',schema:'public',table:'topo_points',filter:'affaire_id=eq.'+affaireId},
   ()=>{void refreshRemote()}).subscribe()
  return ()=>{alive=false;remoteRequest.current++;if(channel)void supabase?.removeChannel(channel)}
 },[affaireId,offline,userId,refreshRemote])
 useEffect(()=>{
  let alive=true
  setPolicy(defaultPolicy)
  if(!orgId)return
  const key='policy:'+userId+':'+orgId
  void (async()=>{
   const cached=await getTopoSetting<Policy>(key).catch(()=>null)
   if(alive&&cached)setPolicy(cached)
   if(!supabase||offline||!alive)return
   const {data,error}=await supabase.from('topo_quality_rules').select('require_rtk_fixed,max_horizontal_m,max_vertical_m')
    .eq('organization_id',orgId).eq('user_id',userId).maybeSingle()
   if(!alive||error)return
   const next=data?{require_rtk_fixed:data.require_rtk_fixed,max_horizontal_m:Number(data.max_horizontal_m),max_vertical_m:Number(data.max_vertical_m)}:defaultPolicy
   setPolicy(next)
   void saveTopoSetting(key,next).catch(()=>{})
  })()
  return ()=>{alive=false}
 },[orgId,userId,offline])
 useEffect(()=>{
  let active=true
  void getTopoSetting<Receiver[]>('receivers:'+userId).then(rows=>{if(active)setReceivers((rows??[]).filter(row=>isReceiverTransport(row.transport)))}).catch(()=>{})
  return ()=>{active=false}
 },[userId])
 async function connect(profile:Receiver){
  if(receiverBusy)return
  if(stopSerial.current){setConnection('Déconnecter l’antenne active avant d’en sélectionner une autre.');return}
  setReceiverBusy(true)
  setConnection('Ouverture du sélecteur ou connexion à la passerelle…')
  if(watchId.current!==null){navigator.geolocation.clearWatch(watchId.current);watchId.current=null}
  lastFixRef.current=null;setLastFix(null)
  try{
   const stop=await connectReceiver(profile,setFix,status=>{
    setConnection(status==='GNSS déconnecté'?status:profile.name+(profile.model?' · '+profile.model:'')+' · '+status)
    if(status==='GNSS déconnecté'){stopSerial.current=null;lastFixRef.current=null;setLastFix(null)}
   })
   stopSerial.current=stop
  }catch(e){
   if(e instanceof DOMException&&e.name==='NotFoundError')setConnection('Aucune antenne sélectionnée. En Bluetooth classique, vérifier que l’antenne est associée dans les réglages du téléphone.')
   else if(e instanceof DOMException&&(e.name==='SecurityError'||e.name==='NotAllowedError'))setConnection('Le navigateur a refusé le sélecteur GNSS. Vérifier les autorisations Bluetooth du navigateur et réessayer depuis un onglet Chrome sur Android.')
   else setConnection(e instanceof Error?e.message:'Connexion antenne impossible')
  }
  finally{setReceiverBusy(false)}
 }
 async function disconnect(){
  const stop=stopSerial.current;stopSerial.current=null
  if(stop)await stop()
  if(watchId.current!==null){navigator.geolocation.clearWatch(watchId.current);watchId.current=null}
  acquisition.current?.cancel();lastFixRef.current=null;setLastFix(null);setConnection('Aucun récepteur connecté')
 }
 useEffect(()=>()=>{void stopSerial.current?.();if(watchId.current!==null)navigator.geolocation.clearWatch(watchId.current)},[])
 async function testGps(){
  if(!navigator.geolocation){setMessage('Géolocalisation indisponible.');return}
  await disconnect()
  watchId.current=navigator.geolocation.watchPosition(pos=>{setFix(localGpsFix(pos));setConnection('GPS intégré : précision non RTK')},err=>setMessage('GPS tablette : '+err.message),{enableHighAccuracy:true,maximumAge:1000,timeout:14000})
 }
 const sync=useCallback(async()=>{
  if(!supabase||!navigator.onLine||syncRef.current||savingRef.current)return
  syncRef.current=true
  setBusy(true);setSyncError('')
  try{
   const all=(await pendingTopo()).filter(p=>p.surveyor_id===userId)
   for(const p of all){
    const {error}=await supabase.from('topo_points').insert(p)
    if(error){
     if(error.code==='23505'){
      const verified=await supabase.from('topo_points').select('id').eq('id',p.id).eq('surveyor_id',userId).maybeSingle()
      if(!verified.data)throw error
     }else throw error
    }
    await removeTopoDraft(p.id)
   }
   await refreshRemote();await refreshQueue()
   setMessage(all.length?all.length+' point(s) synchronisé(s) et sauvegardé(s) sur Supabase.':'Points déjà synchronisés.')
  }catch(e){setSyncError('Synchronisation suspendue : '+(e instanceof Error?e.message:String(e)));await refreshQueue()}
  finally{syncRef.current=false;setBusy(false)}
 },[refreshQueue,refreshRemote,userId])
 useEffect(()=>{
  if(offline||!pending.some(p=>p.surveyor_id===userId)||busy||saving||syncError)return
  const timer=window.setTimeout(()=>{void sync()},1800)
  return()=>clearTimeout(timer)
 },[offline,pending,busy,saving,sync,syncError,userId])
 function centerOnReceiver(){
  if(lastFixRef.current&&Date.now()-Date.parse(lastFixRef.current.captured_at)<6000){
   setRecenter(n=>n+1);return
  }
  if(!navigator.geolocation){setRecenter(n=>n+1);return}
  navigator.geolocation.getCurrentPosition(position=>{
   setDeviceCenter(localGpsFix(position));setRecenter(n=>n+1)
  },()=>{
   setMessage('Position de l’appareil indisponible.');setDeviceCenter(null);setRecenter(n=>n+1)
  },{enableHighAccuracy:true,maximumAge:2000,timeout:8500})
 }
 function validCoding(coding:TopoCoding){
  return (coding.dn===null||Number.isInteger(coding.dn)&&coding.dn>=1&&coding.dn<=10000)&&
   Number.isFinite(coding.rotation)&&Math.abs(coding.rotation)<=360
 }
 function beginSave(whileSyncing=false){
  if(savingRef.current||(!whileSyncing&&syncRef.current))return false
  savingRef.current=true;setSaving(true)
  return true
 }
 function endSave(){savingRef.current=false;setSaving(false)}
 function collect(first:GnssFix,total:number):Promise<GnssFix[]>{
  if(total===1)return Promise.resolve([first])
  return new Promise((resolve,reject)=>{
   const fixes:GnssFix[]=[]
   const seen=new Set<string>()
   let lastTick=-Infinity
   const timeout=window.setTimeout(()=>finish(Error('Réception trop irrégulière. Reprendre la série.')),Math.max(30000,total*settings.min_interval_ms*4))
   function finish(error?:Error){
    clearTimeout(timeout);acquisition.current=null;setProgress(null)
    if(error)reject(error);else resolve(fixes)
   }
   function onFix(fix:GnssFix){
    const interval=Date.parse(fix.captured_at)
    const epoch=fix.epoch_utc||fix.captured_at
    if(!qualityFix(fix,policy)||(drtk&&fix.fix_quality!==4)||fix.source!==first.source||fix.z_ellipsoid_m===null||seen.has(epoch)||interval-lastTick<settings.min_interval_ms)return
    lastTick=interval;seen.add(epoch);fixes.push(fix);setProgress({count:fixes.length,total})
    if(fixes.length===total)finish()
   }
   acquisition.current={onFix,cancel:()=>finish(Error('Acquisition annulée.'))}
   setProgress({count:0,total})
   onFix(first)
  })
 }
 async function capture(){
  if(!captureProject||!drtkReady||!lastFix||!goodFix||!validHeight||(bathymetry&&depth===null)||groupLoaded!==groupKey||!validCoding(currentCoding)||!beginSave(true))return
  const group=geometry==='point'?null:openGroup?.id??crypto.randomUUID()
  const note=openGroup?.description??description.trim()
  const next=group&&(isContinuous(geometry)||groupVertex<minVertices(geometry))
   ?{id:group,next:groupVertex+1,coding:currentCoding,description:note}:null
  try{
   const fixes=await collect(lastFix,drtk?Math.max(settings.observations,DRTK_MIN_OBSERVATIONS):settings.observations)
   const {fix,retained,hSpread,vSpread}=reduceObservations(fixes,crs)
   if(drtk&&retained<DRTK_MIN_OBSERVATIONS)throw Error('Moins de cinq positions RTK FIX conservées. Reprendre le levé DRTK2.')
   if(!qualityFix(fix,policy))throw Error('Dispersion de la série au-delà des seuils du chantier.')
   const {h,ngf,receiverGround}=pointHeights(fix,antennaHeight,raf,datumVerified)
   if(datumVerified&&ngf.altitude===null)throw Error(ngf.reason)
   if(h===null)throw Error('Le récepteur n’a fourni aucune hauteur ellipsoïdale.')
   const xy=projectTopo(fix.lon,fix.lat,crs)
   const point:TopoPoint={
    id:crypto.randomUUID(),affaire_id:affaireId,surveyor_id:userId,matricule:matricule.trim()||null,water_depth_cm:bathymetry?depth:null,
    captured_at:fix.captured_at,lon:fix.lon,lat:fix.lat,x_m:xy.x,y_m:xy.y,
    z_ellipsoid_m:h,z_orthometric_m:ngf.altitude,antenna_height_m:antennaHeight,antenna_ellipsoid_m:fix.z_ellipsoid_m,
    geoid_sep_m:fix.geoid_sep_m,receiver_msl_m:fix.z_orthometric_m,receiver_ground_msl_m:receiverGround,
    horizontal_epsg:Number(crs.split(':')[1]),geodetic_reference_verified:datumVerified,
    vertical_datum:ngf.altitude!==null?'NGF-IGN69_RAF20':'ELLIPSOID_ONLY',raf20_correction_m:ngf.correction,
    raf20_sha256:ngf.altitude!==null?raf?.hash??null:null,
    h_accuracy_m:fix.h_accuracy_m,v_accuracy_m:fix.v_accuracy_m,fix_quality:fix.fix_quality,
    satellites:fix.satellites,hdop:fix.hdop,vdop:fix.vdop??null,pdop:fix.pdop??null,
    correction_age_s:fix.correction_age_s??null,reference_station:fix.reference_station??null,gnss_utc:fix.epoch_utc??null,
    observations:fixes.length,observations_retained:retained,h_spread_m:hSpread,v_spread_m:vSpread,
    code:selectedCode.code,description:note,coding:currentCoding,group_id:group,vertex_no:group?groupVertex:null,
    source:fix.source,raw_sentence:fix.raw_sentence
   }
   await updateTopoGroup({key:groupKey,expected:openGroup,value:next},point)
   setLastSaved({project:affaireId,time:Date.now()});setMatricule('');if(bathymetry)setDepthInput('')
   setOpenGroup(next)
   if(!next)setDescription('')
   if(drtk){inspect(point);setPanel(null)}
   await refreshQueue()
   setMessage((group?'Sommet '+groupVertex:'Point')+' enregistré · '+point.code+(fixes.length>1?' · '+retained+'/'+fixes.length+' positions retenues':''))
  }catch(e){setMessage(e instanceof Error?e.message:String(e))}
  finally{endSave()}
 }
 async function finishGroup(){
  if(!openGroup||!beginSave(true))return
  try{
   await updateTopoGroup({key:groupKey,expected:openGroup,value:null})
   setMessage(openGroup.next>minVertices(geometry)?'Objet terminé.':'Levé interrompu. Les points mesurés sont conservés.')
   setOpenGroup(null);setDescription('')
  }catch(e){setMessage(String(e))}
  finally{endSave()}
 }
 function chooseCode(next:TopoCode){
  setCode(next.code);setFamily(next.family)
  setDn(String(next.shape?.defaultDn??''));setRotation('0')
 }
 function inspect(point:TopoPoint){
  const coding=codingFor(point)
  setPanel(null)
  setEditPoint({point,code:point.code,dn:String(coding.dn??''),rotation:String(coding.rotation),description:point.description})
 }
 function openMeasuredPoint(point:TopoPoint){
  enterField()
  setHidden(current=>({...current,points:false}))
  setFocusedPoint({...point})
  inspect(point)
 }
 async function deleteMeasuredPoint(point:TopoPoint){
  if(!isAdmin||offline||!supabase||point.affaire_id!==affaireId||busy||saving)return
  const groupNote=point.group_id?' Le tracé auquel il appartient peut devenir incomplet.':''
  if(!window.confirm('Supprimer le point '+pointLabel(point)+' ?'+groupNote)||!beginSave())return
  try{
   let synced=remote.some(p=>p.id===point.id)
   if(!synced){
    const {data,error}=await supabase.from('topo_points').select('id').eq('id',point.id).eq('affaire_id',affaireId).maybeSingle()
    if(error)throw error
    synced=Boolean(data)
   }
   if(synced){
    const {error}=await supabase.rpc('admin_delete_topo_point',{p_id:point.id,p_affaire:affaireId})
    if(error)throw error
    setRemote(list=>list.map(p=>p.id===point.id?{...p,deleted_at:new Date().toISOString()}:p))
   }
   await removeTopoDraft(point.id)
   await refreshQueue()
   if(synced)await refreshRemote()
   setTablePointId('')
   if(editPoint?.point.id===point.id)setEditPoint(null)
   setMessage('Point '+pointLabel(point)+' supprimé.')
  }catch(e){setMessage('Suppression impossible · '+(e instanceof Error?e.message:String((e as {message?:string})?.message??e)))}
  finally{endSave()}
 }
 function inspectNearby(point:TopoPoint,nearby:TopoPoint[]){
  if(nearby.length<2){inspect(point);return}
  setEditPoint(null)
  setNearbyPointIds(nearby.map(candidate=>candidate.id))
  setPanel('point-picker')
 }
 async function recode(event:React.FormEvent){
  event.preventDefault()
  if(!editPoint||editPoint.point.group_id||!beginSave())return
  const {point,code,dn,rotation,description}=editPoint
  const prev=codingFor(point)
  const def=code===point.code?prev.definition:codes.find(item=>item.code===code)
  try{
   if(!def||def.geometry!=='point')throw Error('Choisir un code de point isolé.')
   const coding:TopoCoding={definition:def,dn:def.shape?.referenceDn?Number(dn||def.shape.defaultDn):null,rotation:def.shape?Number(rotation):0}
   if(!validCoding(coding))throw Error('DN ou rotation invalide.')
   const note=description.trim()
   const local=pendingForProject.some(p=>p.id===point.id)&&!remote.some(p=>p.id===point.id)
   if(local){
    await saveTopoDraft({...point,code,coding,description:note})
    await refreshQueue()
   }else{
    if(!supabase||offline)throw Error('Connexion requise pour modifier un point synchronisé.')
    const {error}=await supabase.rpc('recode_topo_point',{p_id:point.id,p_code:code,p_coding:coding,p_description:note})
    if(error)throw Error(error.message)
    if(pendingForProject.some(p=>p.id===point.id)){await removeTopoDraft(point.id);await refreshQueue()}
    await refreshRemote()
   }
   setEditPoint(null);setMessage('Codification mise à jour · '+code)
  }catch(e){setMessage(e instanceof Error?e.message:String(e))}
  finally{endSave()}
 }
 async function removeCoding(){
  if(!editPoint||!canRemoveCoding)return
  const point=editPoint.point
  const operation=point.group_id?'Retirer la codification de cet objet ? Tous les points mesurés seront conservés.':
   'Retirer la codification de ce point ? La mesure sera conservée.'
  if(!window.confirm(operation)||!beginSave())return
  try{
   const synced=remote.find(candidate=>sameTopoCoding(candidate,point)&&candidate.code!==UNCODED)
   if(synced){
    if(!supabase||offline)throw Error('Connexion requise pour retirer une codification synchronisée.')
    const {error}=await supabase.rpc('clear_topo_coding',{p_id:synced.id,p_expected_code:point.code})
    if(error)throw Error(error.message)
    setRemote(list=>list.map(candidate=>sameTopoCoding(candidate,synced)?clearCodingFromPoint(candidate):candidate))
   }
   await clearLocalTopoCoding(point,groupKey)
   if(point.group_id&&openGroup?.id===point.group_id)setOpenGroup(null)
   await refreshQueue()
   if(synced)await refreshRemote()
   setEditPoint(null)
   setMessage('Codification retirée. Les points mesurés sont conservés.')
  }catch(e){setMessage(e instanceof Error?e.message:String(e))}
  finally{endSave()}
 }
 function exportCsv(){
  downloadText('emprises_topo_'+(active?.reference??'terrain')+'.csv','\uFEFF'+csvTopo(points),'text/csv;charset=utf-8')
 }
 async function exportDxf(){
  try{
   const {buildTopoDxf}=await import('../lib/topoDxf')
   const text=buildTopoDxf(points,crs,withNgf,new Set(cadLayers),overlayLayers)
   downloadText('emprises_topo_'+(active?.reference??'terrain')+'_'+crs.replace(':','_')+(withNgf?'_NGF':'_2D')+'_1-'+COVADIS_PLOT_SCALE+'.dxf',text,'application/dxf')
  }catch(e){setMessage(e instanceof Error?e.message:String(e))}
 }
 async function importLibrary(file:File){
  if(!supabase||!orgId||!isAdmin||offline||libraryBusy)return
  setLibraryBusy(true)
  try{
   if(file.size>1_000_000)throw Error('Bibliothèque limitée à 1 Mo.')
   const codes=parseTopoLibrary(JSON.parse(await file.text()))
   const {error}=await supabase.from('topo_libraries').upsert({organization_id:orgId,library:{version:1,codes},updated_at:new Date().toISOString()})
   if(error)throw Error(error.message)
   setLibrary({org:orgId,codes})
   setLibraryMessage('Bibliothèque publiée · '+codes.length+' code(s) personnalisé(s).')
   await saveTopoSetting('library:'+userId+':'+orgId,codes)
  }catch(e){setLibraryMessage(e instanceof Error?e.message:String(e))}
  finally{setLibraryBusy(false)}
 }
 useEffect(()=>{
  setOperators([]);setSelectedSurveyor('');setQualityRules({})
  if(!isAdmin||!orgId||!supabase||offline||view!=='supervision')return
  let alive=true
  const sb=supabase
  setOperatorStatus('Chargement des opérateurs…')
  void (async()=>{
   const [list,rules,directory]=await Promise.all([
    sb.from('memberships').select('user_id, profiles(first_name,last_name)').eq('organization_id',orgId).eq('active',true),
    sb.from('topo_quality_rules').select('user_id,require_rtk_fixed,max_horizontal_m,max_vertical_m').eq('organization_id',orgId),
    sb.functions.invoke<{people:{user_id:string;email:string;active:boolean}[]}>('manage-users',{body:{action:'list',organization_id:orgId}})
   ])
   if(!alive)return
   const people=directory.data?.people?.filter(p=>p.active)??[]
   const profiles=new Map((list.data??[]).map(row=>{
    const p=row.profiles as unknown as {first_name:string;last_name:string}|null
    return [row.user_id,[p?.first_name?.trim(),p?.last_name?.trim()].filter(Boolean).join(' ')]
   }))
   const emails=new Map(people.filter(p=>p.email?.includes('@')).map(p=>[p.user_id,p.email]))
   const ids=new Set([...profiles.keys(),...emails.keys()])
   const named=[...ids].flatMap(id=>{
    const name=profiles.get(id),email=emails.get(id)
    return name||email?[{id,label:name?(email?name+' — '+email:name):email!}]:[]
   }).sort((a,b)=>a.label.localeCompare(b.label,'fr'))
   setOperators(named)
   setOperatorStatus(named.length===ids.size&&named.length?'':named.length?'Certains comptes sont sans nom et leur e-mail est indisponible.':'Aucun opérateur identifiable. Vérifier les profils ou actualiser la liste.')
   if(rules.data)setQualityRules(Object.fromEntries(rules.data.map(r=>[r.user_id,{require_rtk_fixed:r.require_rtk_fixed,max_horizontal_m:Number(r.max_horizontal_m),max_vertical_m:Number(r.max_vertical_m)}])))
  })().catch(()=>{if(alive)setOperatorStatus('Chargement des opérateurs impossible.')})
  return ()=>{alive=false}
 },[isAdmin,orgId,offline,operatorRefresh,view])
 useEffect(()=>{setRuleEdit(qualityRules[selectedSurveyor]??defaultPolicy)},[qualityRules,selectedSurveyor])
 async function savePolicy(){
  if(!supabase||!active||!isAdmin||!selectedSurveyor)return
  setBusy(true)
  try{
   const {error}=await supabase.rpc('admin_set_topo_quality',{p_org:active.organization_id,p_user:selectedSurveyor,p_fixed:ruleEdit.require_rtk_fixed,p_h:ruleEdit.max_horizontal_m,p_v:ruleEdit.max_vertical_m})
   if(error)throw error
   setQualityRules(v=>({...v,[selectedSurveyor]:ruleEdit}))
   if(selectedSurveyor===userId){setPolicy(ruleEdit);void saveTopoSetting('policy:'+userId+':'+orgId,ruleEdit).catch(()=>{})}
   setMessage('Exigences de précision sauvegardées côté serveur.')
  }catch(e){setMessage(e instanceof Error?e.message:'Erreur de sauvegarde des seuils')}
  finally{setBusy(false)}
 }
 const refreshPhotos=useCallback(async()=>{
  setPhotoDrafts((await pendingPhotos()).filter(d=>d.row.operator_id===userId))
 },[userId])
 useEffect(()=>{void refreshPhotos().catch(e=>setPhotoError(String(e)))},[refreshPhotos])
 useEffect(()=>{setPhotoError('');setPhotoSelected(null);setPhotoFocus(null);setNearbyPhotos(undefined)},[affaireId])
 async function takePhoto(file:File,point:TopoPoint|null){
  if(!canTakePhoto||!beginSave(true))return
  setPhotoError('')
  try{
   const fix=lastFixRef.current
   const photoHeading=heading
   const location=fix&&Date.now()-Date.parse(fix.captured_at)<12000?fix:
    await new Promise<GnssFix|null>(resolve=>navigator.geolocation?navigator.geolocation.getCurrentPosition(p=>resolve(localGpsFix(p)),()=>resolve(null),{enableHighAccuracy:true,timeout:6500,maximumAge:2000}):resolve(null))
   const draft=await makePhoto(file,affaireId,userId,location,photoHeading)
   if(point?.affaire_id===affaireId)draft.row.point_id=point.id
   if(operatorName){
    draft.author=operatorName.slice(0,160)
    if(activityAvailable)draft.row.operator_name=draft.author
   }
   await savePhotoDraft(draft)
   await refreshPhotos()
   showPhotoOnPlan(draft.row)
   setMessage(draft.row.heading===null?'Photo localisée et enregistrée · azimut indisponible':'Photo localisée et orientée, enregistrée sur la tablette.')
  }catch(e){setEditPoint(null);setPanel('photos');setPhotoError(e instanceof Error?e.message:String(e))}
  finally{endSave()}
 }
 const refreshProjectMedia=projectData.refreshMedia
 const syncPhotos=useCallback(async()=>{
  if(offline||!photoDrafts.length||photoUpload.current)return
  photoUpload.current=true
  setPhotoSync(true);setPhotoError('')
  try{
   for(const draft of photoDrafts){
    await uploadTopoPhoto(draft)
    await removePhotoDraft(draft.row.id)
   }
  }catch(e){setPhotoError(e&&typeof e==='object'&&'message' in e?String(e.message):String(e))}
  finally{refreshProjectMedia();await refreshPhotos().catch(()=>{});photoUpload.current=false;setPhotoSync(false)}
 },[offline,photoDrafts,refreshProjectMedia,refreshPhotos])
 useEffect(()=>{
  if(offline||photoError||photoSync||!photoDrafts.length)return
  const timer=window.setTimeout(()=>void syncPhotos(),1800)
  return ()=>clearTimeout(timer)
 },[offline,photoError,photoSync,photoDrafts,syncPhotos])
 async function exportPhotos(){
  if(exportingPhotos)return
  setExportingPhotos(true);setPhotoError('')
  try{
   const file=await photoArchive(photos,photoDrafts)
   const url=URL.createObjectURL(file)
   const link=document.createElement('a')
   link.href=url;link.download='photos_'+(active?.reference??'topo')+'.zip';link.click()
   setTimeout(()=>URL.revokeObjectURL(url),2000)
  }catch(e){setPhotoError(e instanceof Error?e.message:String(e))}
  finally{setExportingPhotos(false)}
 }
 async function loadTargets(file:File){
  try{
   const {importStakeTargets}=await import('../lib/topoLayers')
   const parsed=await importStakeTargets(file,crs)
   if(!parsed.length)throw Error('Aucun POINT ou bloc d’implantation dans le fichier.')
   setTargets(parsed);setTargetId(parsed[0].id);setMessage(parsed.length+' cible(s) chargée(s).')
  }catch(e){setMessage(String(e))}
 }
 async function recordStake(){
  if(!target||!stake||!lastFix||!goodFix||!validHeight||!beginSave(true))return
  const row:StakeCheck={...stake,target:useNgfTargets?target:{...target,z:null},fix:lastFix,date:lastFix.captured_at,
   epsg:crs,height:antennaHeight,tolerance:settings.target_tolerance_m,within,ngf:altitude?.altitude??null}
  const next=[...stakeLog,row]
  try{
   await saveTopoSetting('stake:'+userId+':'+affaireId,next)
   setStakeLog(next);setMessage('Contrôle d’implantation enregistré · '+target.name)
  }catch(e){setMessage(String(e))}
  finally{endSave()}
 }
 function showPanel(next:typeof panel){
  setEditPoint(null);setPanel(panel===next?null:next)
  if(next==='codes'){setBrowseFamily(null);setCodeSearch('')}
 }
 function showPhotoOnPlan(photo:TopoPhoto){
  if(view==='supervision')enterField()
  setEditPoint(null);setHidden(current=>({...current,photos:false}))
  setPhotoSelected(photo);setPhotoFocus({...photo});setPanel('photos')
 }
 function pickPhoto(point:TopoPoint|null){
  photoLink.current=point
  photoInput.current?.click()
  void requestCompass().catch(()=>{})
 }
 function photoPanel(inField:boolean){
  return <TopoPhotoPanel key={affaireId} photos={photos} drafts={projectPhotoDrafts} points={points} selected={selectedPhoto} offline={offline}
   nearby={inField?nearbyPhotos:undefined} onClearNearby={()=>setNearbyPhotos(undefined)} onLocate={showPhotoOnPlan} onSelect={photo=>{
    setPhotoSelected(photo)
    if(inField&&photo)showPhotoOnPlan(photo)
   }}/>
 }
 function photoActions(){
  return <div className="topo-sync-actions">
   <button type="button" className="ghost" disabled={!photos.length||exportingPhotos||offline&&photos.some(photo=>!projectPhotoDrafts.some(draft=>draft.row.id===photo.id))}
    onClick={()=>void exportPhotos()}><Download size={16}/> {exportingPhotos?'Préparation…':'Exporter le dossier photos'}</button>
   {projectPhotoDrafts.length>0&&<button type="button" className="ghost" disabled={offline||photoSync} onClick={()=>void syncPhotos()}>
    {photoSync?'Envoi en cours…':'Envoyer ('+projectPhotoDrafts.length+')'}
   </button>}
  </div>
 }
 function enterField(){
  setFocusedPoint(null);setPhotoFocus(null)
  setView('field');setFullScreen(window.matchMedia('(max-width: 1180px)').matches)
 }
 function openControl(area?:string){
  setPanel(null);setEditPoint(null);setNearbyPhotos(undefined)
  if(!offline)refreshProjectMedia()
  setFullScreen(false);setView('supervision')
  if(area)requestAnimationFrame(()=>document.getElementById(area)?.scrollIntoView({block:'start'}))
 }
 function projectSelect(){
  return <select aria-label="Chantier actif" value={affaireId} disabled={saving} onChange={event=>{
   if(event.target.value===affaireId)return
   if(active){
    const drafts=onDisk+photoDrafts.filter(d=>d.row.affaire_id===affaireId).length
    setSwitchNotice(drafts?`${active.reference} · ${drafts} élément(s) sauvegardé(s) sur cet appareil, synchronisation en attente.`:
     pointCount||photos.length?`${active.reference} · ${pointCount} point(s) enregistré(s)${serverProject===affaireId&&!offline?' · synchronisé(s)':''}.`:
     `${active.reference} · Aucune mesure enregistrée.`)
   }
   setAffaireId(event.target.value);setOpenGroup(null);setGroupLoaded('');setDescription('')
   setEditPoint(null);setPanel(null);setMessage('');setPhotoSelected(null);setPhotoFocus(null);setNearbyPhotos(undefined)
  }}><option value="">Choisir un chantier</option>
   {available.map(a=><option key={a.id} value={a.id}>{a.reference} · {a.title}</option>)}
  </select>
 }
 function exportControls(){
  return <>
   <p className="hint">Projection du chantier · {crs}</p>
   {points.some(p=>p.vertical_datum==='ELLIPSOID_ONLY'&&p.z_ellipsoid_m!==null)&&
    <p className="hint">Dans le CSV, Z reste vide pour les points sans altitude NGF. Leur hauteur ellipsoïdale est dans une colonne dédiée.</p>}
   <label className="topo-confirm-datum"><input type="checkbox" checked={withNgf} onChange={e=>setWithNgf(e.target.checked)}/> DXF 3D · altitudes NGF vérifiées</label>
   <details className="topo-cad-layers"><summary>Calques DXF</summary>
    {CAD_LAYERS.map(([key,label])=><label key={key} className="topo-confirm-datum"><input type="checkbox" checked={cadLayers.includes(key)}
     onChange={e=>setCadLayers(e.target.checked?[...cadLayers,key]:cadLayers.filter(k=>k!==key))}/>{label}</label>)}
   </details>
   <div className="topo-sync-actions">
    <button className="ghost" disabled={!pointCount} onClick={exportCsv}><Download size={16}/> CSV des mesures</button>
    <button disabled={(!pointCount&&!(cadLayers.includes('references')&&overlayLayers.length))||!cadLayers.length||crs==='EPSG:4326'} onClick={()=>void exportDxf()}><Download size={16}/> Exporter DXF</button>
   </div>
   <p className="hint">Habillage prévu pour le 1/{COVADIS_PLOT_SCALE} · coordonnées et cotes terrain en mètres.</p>
  </>
 }
 const plannedFix=lastFix?liveAge>=6000?'Signal ancien':lastFix.source==='device_gps'?'GPS tablette':qualityLabel(lastFix.fix_quality):'GNSS déconnecté'
 const qualityWait=lastFix&&liveAge<6000?[
  policy.require_rtk_fixed&&lastFix.fix_quality!==4?'RTK FIX requis':'',
  lastFix.h_accuracy_m===null||lastFix.v_accuracy_m===null?'Précisions H/V en attente':'',
  (lastFix.h_accuracy_m??0)>policy.max_horizontal_m?'H > '+metric(policy.max_horizontal_m)+' m':'',
  (lastFix.v_accuracy_m??0)>policy.max_vertical_m?'V > '+metric(policy.max_vertical_m)+' m':''
 ].filter(Boolean).join(' · '):''
 // Hold the displayed outcome through short transitions. Capture still checks the latest fix.
 const shownQuality=useTopoQualityDisplay(plannedFix,qualityWait,goodFix,Boolean(lastFix&&liveAge<6000))
 const captureProject=Boolean(active&&(!active.configured||projectData.loaded&&projectData.config)&&(!datumVerified||raf)&&!['realisee','archivee','supprimee'].includes(active.status))
 const canTakePhoto=Boolean(active?.configured&&projectData.config&&!['realisee','archivee','supprimee'].includes(active.status))
 const rc=editPoint?drtkCoordinates(editPoint.point):null
 useEffect(()=>{if(!switchNotice)return;const timeout=window.setTimeout(()=>setSwitchNotice(''),8500);return()=>clearTimeout(timeout)},[switchNotice])
 const ownsCoding=Boolean(editPoint&&(isAdmin||editPoint.point.surveyor_id===userId))
 const editable=Boolean(editPoint&&!editPoint.point.group_id&&ownsCoding)
 const canRemoveCoding=Boolean(editPoint&&ownsCoding&&editPoint.point.code!==UNCODED&&
  (!offline||!remote.some(candidate=>sameTopoCoding(candidate,editPoint.point))))
 const editDefinition=editPoint?(editPoint.code===editPoint.point.code?codingFor(editPoint.point).definition:codes.find(c=>c.code===editPoint.code)):null
 return <div className="topo-workspace">
  {view==='field'?<section className={'topo-tablet'+(fullScreen?' topo-tablet-full':'')} aria-label="Tablette terrain">
   <input ref={photoInput} hidden aria-label="Image terrain" type="file" accept="image/*" capture="environment" onChange={event=>{
    const file=event.target.files?.[0]
    if(file)void takePhoto(file,photoLink.current)
    photoLink.current=null
    event.target.value=''
   }}/>
   <div className="topo-tablet-top">
    <div className="topo-tablet-brand"><MapPin size={19}/><strong>Carnet de terrain</strong></div>
    {projectSelect()}
    {onExit&&<button className="ghost" type="button" onClick={onExit}>Affaires</button>}
    <button className="ghost" type="button" onClick={()=>showPanel('sync')} aria-label="Exports CSV et DXF"><Download size={16}/> <span>Exports</span></button>
    {canOpenControl&&<button className="ghost" onClick={()=>openControl()} aria-label="Contrôle du chantier"><Users size={17}/> <span>Contrôle</span></button>}
    <button className="ghost" aria-label={fullScreen?'Quitter le plein écran':'Plein écran'} title={fullScreen?'Quitter le plein écran':'Plein écran'} onClick={()=>setFullScreen(value=>!value)}>
     {fullScreen?<Minimize2 size={19}/>:<Maximize2 size={19}/>}
    </button>
   </div>
   <div className={'topo-map-stage'+(panel||editPoint?' with-drawer':'')+(cane&&!panel&&!editPoint?' topo-cane':'')}>
    <div className="topo-map-window">
    <TopoMap points={hidden.points?[]:points} fix={liveAge<6000?lastFix:null} fallback={deviceCenter} valid={shownQuality.good} base={base} opacity={baseOpacity/100} projectId={affaireId} openGroup={openGroup?.id} recenter={recenter} focusedPoint={focusedPoint?.affaire_id===affaireId?focusedPoint:null} onPoint={inspectNearby}
     overlays={overlayLayers} photos={photoMap} target={target} annotationPoints={points} planCrs={crs} showPlanNotes={!hidden.notes&&!hidden.points} showMat={hidden.mat===false} showAlti={hidden.alti===false} focusedPhoto={photoFocus} selectedPhotoId={selectedPhoto?.id} onPhoto={(photo,neighbors)=>{
      setEditPoint(null);setNearbyPhotos(neighbors.length>1?neighbors.map(item=>item.id):undefined)
      setPhotoSelected(neighbors.length===1?photo:null);setPanel('photos')
     }}/>
    <div className="topo-map-status">
     <button className={'topo-quality '+(shownQuality.good?'good':lastFix?'warn':'')} aria-expanded={panel==='gnss'} onClick={()=>showPanel('gnss')}>
      <Radio size={16}/><span><strong>{shownQuality.label}{shownQuality.reason?' · '+shownQuality.reason:''}</strong><small>{lastFix?.satellites??'—'} sat. · H {metric(lastFix?.h_accuracy_m??null)} m · V {metric(lastFix?.v_accuracy_m??null)} m · Canne {validHeight?metric(antennaHeight):'—'} m</small></span>
     </button>
     <button className="topo-sync-indicator" aria-label="Synchronisation et exports" aria-expanded={panel==='sync'} onClick={()=>showPanel('sync')}>
      {offline?<WifiOff size={16}/>:syncError?<CloudOff size={16}/>:<Cloud size={16}/>}
      <span>{offline?'Hors ligne':syncError?'Sync suspendue':'Connecté'}{pendingForProject.length>0?' · '+pendingForProject.length+' en attente':''}</span>
     </button>
    </div>
    <div className="topo-map-tools">
     <button aria-label="Recentrer" title="Recentrer" onClick={centerOnReceiver}><Navigation2 size={19}/></button>
     <button aria-label="Dessin seul" title="Dessin seul" aria-pressed={base==='none'} onClick={()=>setBase(base==='none'?'plan':'none')}>DAO</button>
     <button aria-label="Couches" title="Couches" onClick={()=>showPanel('layers')}><Layers3 size={19}/></button>
     <button aria-label="Implantation" title="Implantation" onClick={()=>showPanel('stake')}><Crosshair size={19}/></button>
     <button aria-label="Photos terrain" title="Photos terrain" onClick={()=>{setNearbyPhotos(undefined);showPanel('photos')}}><Camera size={19}/></button>
    </div>
    {target&&stake&&<button className={'topo-stake-guide'+(within?' on-target':'')} onClick={()=>{setEditPoint(null);setPanel('stake')}}>
     {stake.distance<=Math.max(settings.target_tolerance_m*4,.25)?<span className="topo-stake-reticle"><Target size={34}/><i style={{transform:'translate('+Math.max(-12,Math.min(12,-12*stake.dx/Math.max(.25,settings.target_tolerance_m*4)))+'px,'+Math.max(-12,Math.min(12,12*stake.dy/Math.max(.25,settings.target_tolerance_m*4)))+'px)'}}/></span>:<ArrowUp size={26} style={{transform:'rotate('+(stake.azimuth-(heading&&Date.now()-heading.time<12000?heading.angle:0))+'deg)'}}/>}
     <span><strong>{target.name} · {metric(stake.distance)} m</strong><small>{within?'Dans la tolérance':'Azimut '+metric(stake.azimuth,0)+'° · ΔE '+metric(stake.dx)+' / ΔN '+metric(stake.dy)+' m'}</small></span>
    </button>}
    </div>
    {cane&&!panel&&!editPoint&&<section className="topo-cane-card" aria-label="Mode canne">
     <strong>Mode canne</strong><dl><div><dt>Points</dt><dd>{pointCount}</dd></div><div><dt>Canne</dt><dd>{validHeight?metric(antennaHeight):'—'} m</dd></div>
     <div><dt>Précision H</dt><dd>{metric(lastFix?.h_accuracy_m??null)} m</dd></div><div><dt>Précision V</dt><dd>{metric(lastFix?.v_accuracy_m??null)} m</dd></div>
     <div><dt>Satellites</dt><dd>{lastFix?.satellites??'—'}</dd></div><div><dt>Fix</dt><dd>{shownQuality.label}</dd></div></dl>
     <label>Matricule<input maxLength={32} placeholder="Automatique" value={matricule} disabled={saving} onChange={e=>setMatricule(e.target.value)}/></label>
    </section>}
    {panel&&<section ref={panel==='codes'?codeDrawer:undefined} className="topo-drawer" aria-label={{codes:'Codification',gnss:'Connexion antenne',sync:'Synchronisation et exports',layers:'Couches',stake:'Implantation',photos:'Photos terrain','point-picker':'Points superposés'}[panel]}>
     <div className="topo-drawer-head"><h3>{{codes:'Autoshape et codification',gnss:'Connexion antenne',sync:'Synchronisation et exports',layers:'Couches',stake:'Implantation',photos:'Photos terrain','point-picker':'Points superposés'}[panel]}</h3>
      <button className="ghost" aria-label="Fermer le panneau" onClick={()=>setPanel(null)}><X size={18}/></button></div>
     {panel==='point-picker'&&<>
      <label>Point à ouvrir<select value="" onChange={event=>{
       const point=nearbyChoices.find(candidate=>candidate.id===event.target.value)
       if(point)inspect(point)
      }}>
       <option value="">Choisir parmi les points proches</option>
       {nearbyChoices.map(point=>
        <option key={point.id} value={point.id}>{pointLabel(point)} · {point.code} · {new Date(point.captured_at).toLocaleString('fr-FR')}{point.vertex_no?' · sommet '+point.vertex_no:''}</option>
       )}
      </select></label>
     </>}
     {panel==='codes'&&<>
      {!openGroup&&<>
       {browseFamily?<button type="button" className="ghost topo-code-back" onClick={()=>{setBrowseFamily(null);codeDrawer.current?.scrollTo(0,0)}}><ChevronLeft size={17}/> Catégories · {browseFamily}</button>:
        <label className="topo-code-search">Rechercher un symbole<input type="search" value={codeSearch} onChange={e=>setCodeSearch(e.target.value)} placeholder="Candélabre, regard, fond…"/></label>}
       {browseFamily||codeSearch.trim()?<div className="topo-code-options">
        {codes.filter(item=>browseFamily?item.family===browseFamily:
         normalizeCodeSearch([item.code,item.label,item.family].join(' ')).includes(normalizeCodeSearch(codeSearch.trim())))
         .map(item=><button type="button" className="ghost" key={item.code}
          onClick={()=>{chooseCode(item);setCodeSearch('');setBrowseFamily(null);setPanel(null)}}>
          <canvas width={48} height={48} aria-hidden="true" ref={canvas=>{if(canvas)drawTopoSymbol(canvas,{definition:item,dn:null,rotation:0},true)}}/>
          <span>{item.label}<small>{GEOMETRY_LABEL[item.geometry]} · {item.code}</small></span><ChevronRight size={16}/>
         </button>)}
       </div>:<div className="topo-code-categories">
        {families.map(f=><button type="button" className="ghost" key={f} onClick={()=>{setBrowseFamily(f);codeDrawer.current?.scrollTo(0,0)}}>{f}<ChevronRight size={16}/></button>)}
       </div>}
      </>}
      {!browseFamily&&!codeSearch.trim()&&<details className="topo-code-settings" open={openGroup?true:undefined}>
       <summary>Réglages · {selectedCode.label}</summary>
      {geometry==='pair'&&<div className="topo-shot-progress" aria-label="Ancrages à lever">{[1,2].map(n=><span key={n} className={n<groupVertex?'captured':n===groupVertex?'next':''}>Point {n} · {n<groupVertex?'levé':'à lever'}</span>)}</div>}
      {selectedCode.shape&&geometry==='point'&&<div className="topo-form-pair">
       {selectedCode.shape.referenceDn&&<label>DN (mm)<input type="number" min="1" max="10000" step="1" value={dn} placeholder={String(selectedCode.shape.defaultDn)} onChange={e=>setDn(e.target.value)}/></label>}
       <label>Rotation (° depuis l’est du plan)<input type="number" min="-360" max="360" step="0.1" value={rotation} onChange={e=>setRotation(e.target.value)}/></label>
      </div>}
      <label>Matricule<input maxLength={32} placeholder="Automatique" value={matricule} disabled={saving} onChange={e=>setMatricule(e.target.value)}/></label>
      <label>Cartouche terrain<textarea rows={2} value={openGroup?.description??description} disabled={Boolean(openGroup)} onChange={e=>setDescription(e.target.value)} placeholder="Nom, état, matériau…"/></label>
      {!openGroup&&['EU','EP'].includes(selectedCode.family)&&<TopoNetworkNote key={selectedCode.code} value={description} onChange={setDescription}/>}
      </details>}
     </>}
     {panel==='gnss'&&<>
      <p className="hint" role="status">{connection}</p>
      <TopoReceiverForm profiles={receivers} connect={profile=>void connect(profile)} connecting={receiverBusy} save={rows=>{
       setReceivers(rows);void saveTopoSetting('receivers:'+userId,rows).catch(()=>setMessage('Impossible de sauvegarder les profils de cet appareil.'))
      }}/>
      <div className="topo-device-buttons"><button className="ghost" disabled={receiverBusy} onClick={()=>void testGps()}>Activer le GPS intégré</button>
       <button className="ghost" disabled={receiverBusy} onClick={()=>void disconnect()}>Déconnecter</button></div>
      <div className="topo-fix-grid">
       <div><span>Précision H · seuil {metric(policy.max_horizontal_m)} m</span><strong>{metric(lastFix?.h_accuracy_m??null)} m</strong></div>
       <div><span>Précision V · seuil {metric(policy.max_vertical_m)} m</span><strong>{metric(lastFix?.v_accuracy_m??null)} m</strong></div>
       <div><span>Satellites / HDOP</span><strong>{metric(lastFix?.satellites??null,0)} / {metric(lastFix?.hdop??null,1)}</strong></div>
       <div><span>Coordonnées {crs}</span><strong>{xy?metric(xy.x,crs==='EPSG:4326'?7:3)+' / '+metric(xy.y,crs==='EPSG:4326'?7:3):'—'}</strong></div>
      </div>
      <label>Hauteur verticale de l’antenne (m)<input type="text" inputMode="decimal" aria-invalid={!validHeight} value={antennaInput} disabled={saving}
       onChange={event=>setAntennaOverride({project:affaireId,height:event.target.value})}/></label>
      {canManage&&<>
       <p className="hint">{crs} · {rafMessage} · {settings.observations} position(s) par mesure</p>
       <div className="topo-elevation"><div><span>h corrigée</span><strong>{metric(heights?.h??null)} m</strong></div>
        <div><span>Correction RAF20</span><strong>{metric(altitude?.correction??null)} m</strong></div>
        <div><span>NGF-IGN69 corrigée</span><strong>{metric(altitude?.altitude??null)} m</strong></div></div>
       <p className="hint">{altitude?.reason??'En attente d’un point GNSS'}</p>
      </>}
     </>}
     {panel==='layers'&&<>
      <label>Fond de carte<select value={base} onChange={e=>setBase(e.target.value as TopoBase)}>
       <option value="none">Dessin seul · sans fond</option><option value="plan">Plan OpenStreetMap</option><option value="satellite">Satellite Esri</option><option value="ortho">Orthophoto IGN</option>
      </select></label>
      <label>Opacité du fond · {baseOpacity} %<input type="range" min="0" max="100" step="5" value={baseOpacity} disabled={base==='none'} onChange={e=>{
       const value=e.target.valueAsNumber
       setBaseOpacity(value)
       try{localStorage.setItem('topo-background-opacity',String(value))}catch{/* Session value remains available */}
      }}/></label>
      {[{id:'points',label:'Points et autoshapes levés'},{id:'photos',label:'Photos terrain'},{id:'mat',label:'MAT · matricules'},{id:'alti',label:'ALTI · altitudes'},{id:'notes',label:'Cartouches et surfaces'},...projectData.layers].map(layer=><label key={layer.id} className="topo-confirm-datum">
       <input type="checkbox" checked={layer.id==='mat'||layer.id==='alti'?hidden[layer.id]===false:!hidden[layer.id]} onChange={e=>setHidden({...hidden,[layer.id]:!e.target.checked})}/>{layer.label}{'format' in layer?' · '+layer.format.toUpperCase():''}
      </label>)}
      {isAdmin&&active&&<button onClick={()=>openControl('topo-reference-import')}><Layers3 size={16}/> Importer des couches</button>}
      {projectData.error&&<p role="alert">{projectData.error}</p>}
     </>}
     {panel==='stake'&&<>
      <label>Importer les cibles (.dxf ou .txt)<input type="file" accept=".dxf,.txt,.csv" onChange={e=>{const file=e.target.files?.[0];if(file)void loadTargets(file);e.target.value=''}}/></label>
      <p className="hint">Coordonnées dans {crs}. DXF avec entités POINT ou blocs, TXT en nom;X;Y;Z ou X;Y;Z.</p>
      {targets.length>0&&<><label>Cible<select value={targetId} onChange={e=>setTargetId(e.target.value)}>
       <option value="">Choisir</option>{targets.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select></label>
       <label className="topo-confirm-datum"><input type="checkbox" checked={useNgfTargets} onChange={e=>setUseNgfTargets(e.target.checked)}/> Les Z des cibles sont en NGF-IGN69</label>
      </>}
      <button className="ghost" onClick={()=>void requestCompass().catch(e=>setMessage(String(e)))}>Activer la boussole</button>
      {stake&&<p className="topo-stake-values">Écart H {metric(stake.distance)} m · ΔE {metric(stake.dx)} m · ΔN {metric(stake.dy)} m{stake.dz!==null?' · ΔZ '+metric(stake.dz)+' m':''}</p>}
      <p className="hint">Tolérance horizontale {metric(settings.target_tolerance_m)} m</p>
      <div className="topo-sync-actions">
       <button disabled={!stake||!goodFix||!validHeight||saving} onClick={()=>void recordStake()}>Enregistrer les écarts</button>
       <button className="ghost" disabled={!stakeLog.length} onClick={()=>downloadText('implantation_'+(active?.reference??'topo')+'.csv',csvStake(stakeLog),'text/csv')}>Exporter ({stakeLog.length})</button>
       {target&&<button className="ghost" onClick={()=>setTargetId('')}>Quitter la cible</button>}
      </div>
     </>}
     {panel==='photos'&&<>
      <div className="topo-sync-actions">
       <button type="button" disabled={!canTakePhoto||saving} onClick={()=>pickPhoto(null)}><Camera size={16}/> Prendre une photo</button>
       <button type="button" className="ghost" onClick={()=>void requestCompass().catch(e=>setPhotoError(String(e)))}>Activer la boussole</button>
      </div>
      {photoError&&<p role="alert">{photoError}</p>}
      {photoPanel(true)}
      {photoActions()}
     </>}
     {panel==='sync'&&<>
      <button disabled={busy||saving||offline||!pending.some(p=>p.surveyor_id===userId)} onClick={()=>void sync()}><RefreshCw size={16}/> Synchroniser</button>
      {syncError&&<p role="alert" className="quote-alert">{syncError}</p>}
      {exportControls()}
     </>}
    </section>}
    {editPoint&&<section className="topo-drawer" aria-label="Point mesuré">
     <div className="topo-drawer-head"><h3>{editPoint.point.code}</h3><button className="ghost" aria-label="Fermer le point" onClick={()=>setEditPoint(null)}><X size={18}/></button></div>
     <p>{pointLabel(editPoint.point)}{editPoint.point.water_depth_cm!=null?' · '+editPoint.point.water_depth_cm+' cm d’eau · Surface '+metric(waterSurface(editPoint.point)?.ngf??waterSurface(editPoint.point)?.ellipsoid??null)+' m':''}</p>
     <p className="hint">{editPoint.point.z_orthometric_m!=null&&editPoint.point.geodetic_reference_verified?
      'Altitude NGF-IGN69 · '+metric(editPoint.point.z_orthometric_m)+' m':
      'Hauteur ellipsoïdale · '+metric(editPoint.point.z_ellipsoid_m)+' m · NGF non calculé'}</p>
     <p className="hint">H {metric(editPoint.point.h_accuracy_m)} m · V {metric(editPoint.point.v_accuracy_m)} m · {new Date(editPoint.point.captured_at).toLocaleString('fr-FR')}</p>
     {editPoint.point.code==='DRTK'&&(rc?<section className="topo-drtk">
      <strong>Coordonnées D-RTK 2 pour la radiocommande</strong>
      <dl><div><dt>Longitude</dt><dd>{rc.longitude} · {rc.lon.toFixed(8)}°</dd></div>
       <div><dt>Latitude</dt><dd>{rc.latitude} · {rc.lat.toFixed(8)}°</dd></div>
       <div><dt>Hauteur ellipsoïdale</dt><dd>{rc.height.toFixed(3)} m</dd></div></dl>
      <p className="hint">Altitude NGF du repère + correction RAF20 + 1,805 m · {editPoint.point.observations_retained} positions retenues</p>
      <button className="ghost" onClick={()=>void navigator.clipboard.writeText([rc.longitude,rc.latitude,rc.height.toFixed(3)].join('\n')).then(()=>setMessage('Coordonnées D-RTK 2 copiées.')).catch(()=>setMessage('Copie indisponible sur cet appareil.'))}>Copier les valeurs</button>
     </section>:<p className="hint">Coordonnées radiocommande indisponibles pour ce relevé.</p>)}
     {editable?<form onSubmit={recode}>
      <label>Code du point<select value={editPoint.code} onChange={e=>{
       const next=codes.find(c=>c.code===e.target.value)
       setEditPoint({...editPoint,code:e.target.value,dn:String(next?.shape?.defaultDn??''),rotation:'0'})
      }}>
       {!codes.some(c=>c.code===editPoint.point.code&&c.geometry==='point')&&<option value={editPoint.point.code}>{editPoint.point.code}</option>}
       {codes.filter(c=>c.geometry==='point'&&(c.code!=='DRTK'||editPoint.point.code==='DRTK')).map(c=><option value={c.code} key={c.code}>{c.code} · {c.label}</option>)}
      </select></label>
      {editDefinition?.shape&&<div className="topo-form-pair">
       {editDefinition.shape.referenceDn&&<label>DN (mm)<input type="number" min="1" max="10000" value={editPoint.dn} onChange={e=>setEditPoint({...editPoint,dn:e.target.value})}/></label>}
       <label>Rotation (°)<input type="number" min="-360" max="360" step="0.1" value={editPoint.rotation} onChange={e=>setEditPoint({...editPoint,rotation:e.target.value})}/></label>
      </div>}
      <label>Cartouche terrain<textarea rows={3} value={editPoint.description} onChange={e=>setEditPoint({...editPoint,description:e.target.value})}/></label>
      {['EU','EP'].includes(codingFor(editPoint.point).definition.family)&&<TopoNetworkNote key={editPoint.point.id} value={editPoint.description} onChange={description=>setEditPoint({...editPoint,description})}/>}
      <button disabled={saving||busy||offline&&!pendingForProject.some(p=>p.id===editPoint.point.id)} type="submit">Enregistrer la codification</button>
     </form>:<><p>{codingFor(editPoint.point).definition.label}{editPoint.point.vertex_no?' · sommet '+editPoint.point.vertex_no:''}</p>{editPoint.point.description&&<p>{editPoint.point.description}</p>}</>}
     <div className="topo-sync-actions">{canTakePhoto&&remote.some(point=>point.id===editPoint.point.id&&point.affaire_id===affaireId&&!point.deleted_at)&&
      <button type="button" className="ghost" disabled={saving} onClick={()=>pickPhoto(editPoint.point)}><Camera size={16}/> Photographier ce point</button>}
      {photos.some(photo=>photo.point_id===editPoint.point.id)&&<button type="button" className="ghost" onClick={()=>{
       setNearbyPhotos(photos.filter(photo=>photo.point_id===editPoint.point.id).map(photo=>photo.id));setPhotoSelected(null);setEditPoint(null);setPanel('photos')
      }}>Photos de ce point</button>}
     </div>
     {ownsCoding&&editPoint.point.code!==UNCODED&&<button type="button" className="ghost" disabled={!canRemoveCoding||saving||busy}
      onClick={()=>void removeCoding()}>Retirer la codification</button>}
    </section>}
   </div>
   {drtk&&<div className="topo-bath-strip">D-RTK 2 · {drtkReady?'au moins 5 positions RTK FIX retenues':'RTK FIX et rattachement RAF20 vérifié requis'}</div>}
   {bathymetry&&<div className="topo-bath-strip"><TopoWaterDepth value={depthInput} onChange={setDepthInput} disabled={saving}/>
    {heights?.h!=null&&depth!==null&&<span>{heights.ngf.altitude!==null?'NGF':'h ell.'} · Fond {metric(heights.ngf.altitude??heights.h)} m · Surface {metric((heights.ngf.altitude??heights.h)+depth/100)} m</span>}</div>}
   <div className="topo-actionbar">
    <button type="button" className="ghost topo-cane-toggle" aria-pressed={cane} onClick={()=>{setPanel(null);setEditPoint(null);setCane(v=>!v)}}>Canne</button>
    <button className="topo-code-trigger ghost" aria-expanded={panel==='codes'} onClick={()=>showPanel('codes')}>
     <canvas ref={canvas=>{if(canvas)drawTopoSymbol(canvas,currentCoding,true,groupVertex-1)}} className="topo-quick-symbol" width={90} height={90} aria-hidden="true"/><span><strong>{selectedCode.label}{currentCoding.dn?' · DN '+currentCoding.dn:''}</strong><small>{GEOMETRY_LABEL[geometry]}{openGroup?' · '+(groupVertex-1)+' levé(s)':''}</small></span>
    </button>
    {openGroup&&<button className="ghost" disabled={saving} onClick={()=>void finishGroup()}>{groupVertex>minVertices(geometry)?'Terminer':'Interrompre'}</button>}
    <button className="topo-add-point" disabled={!goodFix||!drtkReady||!captureProject||!validHeight||saving||groupLoaded!==groupKey||!validCoding(currentCoding)||(bathymetry&&depth===null)} onClick={()=>void capture()}>
     <MapPin size={21}/>{progress?`Positions ${progress.count}/${progress.total}`:bathymetry?'Lever fond + surface':geometry==='point'?'Lever le point':geometry==='pair'?`Lever ${groupVertex}/2`:`Lever le sommet ${groupVertex}`}
    </button>
    {progress&&<button className="ghost" onClick={()=>acquisition.current?.cancel()}>Annuler</button>}
   </div>
   {switchNotice&&<div className="topo-switch-notice" role="status">{switchNotice}</div>}
   <div className="topo-tablet-footer">
    <div className="topo-save-state" aria-live="polite">
     <strong>{pointCount} point{pointCount===1?'':'s'} enregistré{pointCount===1?'':'s'}</strong>
     <span>{savedHere?'Autosauvegarde locale '+new Date(savedHere.time).toLocaleTimeString('fr-FR'):saveTime!==null?'Dernière mesure '+new Date(saveTime).toLocaleTimeString('fr-FR'):'Aucun levé sauvegardé'}</span>
     {pointCount>0&&<span>{onDisk?onDisk+' en attente de synchro':offline||serverProject!==affaireId?'Copie locale':'Synchronisé'}</span>}
    </div>
    <span role="status">{message||(!goodFix?(qualityWait||'Position GNSS récente en attente'):'Prêt à lever')}</span>
   </div>
  </section>:<>
   <div className="topo-project-toolbar"><label>Chantier actif{projectSelect()}</label>
    <div className="topo-toolbar-actions"><button onClick={enterField}><MapPin size={17}/> Terrain</button>{onExit&&<button className="ghost" onClick={onExit}>Mes affaires</button>}</div>
   </div>
   <div className="topo-field-layout">
    <div className="topo-admin-stack"><section className="panel topo-supervision">
     <div className="panel-head"><h3>Mesures terrain</h3><button className="ghost" disabled={offline} onClick={()=>void refreshRemote()}><RefreshCw size={15}/> Actualiser</button></div>
     <div className="topo-point-table">
      <div className="topo-point-head"><span>Objet</span><span>Horodatage</span><span>Précision H / V</span><span>État</span></div>
      {points.length===0&&<p className="topo-point-empty">Aucune mesure affichée pour ce chantier.</p>}
      {points.map(p=><button type="button" key={p.id} className="topo-point-row topo-point-select" aria-expanded={tablePointId===p.id} onClick={()=>setTablePointId(id=>id===p.id?'':p.id)}>
       <span><strong>{p.code}</strong><small>{p.description||codingFor(p).definition.label}</small></span>
       <span>{new Date(p.captured_at).toLocaleString('fr-FR')}</span><span>{metric(p.h_accuracy_m)} / {metric(p.v_accuracy_m)} m</span>
       <span>{pendingForProject.some(x=>x.id===p.id)?'Local':'Synchronisé'}</span>
      </button>)}
     </div>
     {tablePoint&&<section className="topo-measure-card" aria-label="Détail du point">
      <TopoMeasureDetails point={tablePoint}/>
      <div className="topo-toolbar-actions"><button type="button" onClick={()=>openMeasuredPoint(tablePoint)}><MapPin size={16}/> Ouvrir sur la carte</button>
       {isAdmin&&<button type="button" className="danger" disabled={offline||busy||saving} onClick={()=>void deleteMeasuredPoint(tablePoint)}>Supprimer le point</button>}
      </div>
     </section>}
     {exportControls()}
    </section>
    {active?.configured&&<section className="panel topo-supervision" aria-label="Photos du chantier">
     <div className="panel-head"><h3><Camera size={18}/> Photos du chantier · {photos.length}</h3>
      <button type="button" className="ghost" disabled={offline} onClick={refreshProjectMedia}><RefreshCw size={15}/> Actualiser</button>
     </div>
     {projectData.error&&<p role="alert">{projectData.error}</p>}
     {photoError&&<p role="alert">{photoError}</p>}
     {photoPanel(false)}
     {photoActions()}
    </section>}</div>
    <div className="topo-admin-stack">
     <TopoProjectAdmin project={active} config={projectData.config} organizations={adminOrganizations} isAdmin={isAdmin}
      layers={projectData.layers} changed={()=>setRevision(n=>n+1)} onCreated={id=>{requestedProject.current=id;setRevision(n=>n+1)}}/>

     {isAdmin&&active&&activityAvailable&&<TopoActivity key={active.id} project={active.id}/>}
     <section className="panel topo-policy">
      <div className="panel-head"><h3><ShieldCheck size={18}/> Précision exigée</h3>
       {isAdmin&&<button className="ghost" aria-label="Actualiser les opérateurs" disabled={offline} onClick={()=>setOperatorRefresh(n=>n+1)}><RefreshCw size={16}/></button>}</div>
      {isAdmin?<>
      <label>Opérateur<select value={selectedSurveyor} disabled={!operators.length} onChange={e=>setSelectedSurveyor(e.target.value)}>
       <option value="">Choisir un opérateur</option>{operators.map(operator=><option value={operator.id} key={operator.id}>{operator.label}</option>)}
      </select></label>
      {operatorStatus&&<p className="hint" role="status">{operatorStatus}</p>}
      {selectedSurveyor&&<>
       <label className="topo-confirm-datum"><input type="checkbox" checked={ruleEdit.require_rtk_fixed} onChange={e=>setRuleEdit(v=>({...v,require_rtk_fixed:e.target.checked}))}/> Imposer RTK FIX</label>
       <label>Précision horizontale maximale (m)<input type="number" min=".005" max="50" step=".001" value={ruleEdit.max_horizontal_m} onChange={e=>setRuleEdit(v=>({...v,max_horizontal_m:Number(e.target.value)}))}/></label>
       <label>Précision verticale maximale (m)<input type="number" min=".005" max="100" step=".001" value={ruleEdit.max_vertical_m} onChange={e=>setRuleEdit(v=>({...v,max_vertical_m:Number(e.target.value)}))}/></label>
       <button disabled={busy||offline||ruleEdit.max_horizontal_m<.005||ruleEdit.max_horizontal_m>50||ruleEdit.max_vertical_m<.005||ruleEdit.max_vertical_m>100} onClick={()=>void savePolicy()}>Enregistrer les exigences</button>
      </>}</>:<p className="hint">RTK FIX {policy.require_rtk_fixed?'exigé':'facultatif'} · H ≤ {metric(policy.max_horizontal_m)} m · V ≤ {metric(policy.max_vertical_m)} m</p>}
     </section>
     {isAdmin&&active&&<section className="panel topo-policy"><TopoLibraryEditor key={active.id} catalog={codes} library={overrides}
      enabled={Boolean(!offline&&projectData.config&&'symbol_library' in projectData.config)} save={async value=>{
       const {error}=await supabase!.from('topo_projects').update({symbol_library:value}).eq('affaire_id',active.id).select('affaire_id').single()
       if(error)throw Error(error.message)
       setRevision(n=>n+1)
      }}/></section>}
     {isAdmin&&<section className="panel topo-policy">
      <h3><Ruler size={18}/> Bibliothèque de codes et autoshapes</h3>
      <p className="hint">L’import remplace les personnalisations actives de l’organisation. Les codes intégrés complètent la bibliothèque et les objets déjà mesurés conservent leur définition.</p>
      <label>Importer une bibliothèque JSON<input type="file" accept=".json,application/json" disabled={offline||libraryBusy} onChange={e=>{const file=e.target.files?.[0];if(file)void importLibrary(file);e.target.value=''}}/></label>
      <button className="ghost" onClick={()=>downloadText('bibliotheque_topo_v1.json',JSON.stringify({version:1,codes},null,2),'application/json')}><Download size={16}/> Télécharger la bibliothèque active</button>
      {libraryMessage&&<p className="hint" role="status">{libraryMessage}</p>}
     </section>}
    </div>
   </div>
   {message&&<p role="status" className="topo-message">{message}</p>}
  </>}
 </div>
}
