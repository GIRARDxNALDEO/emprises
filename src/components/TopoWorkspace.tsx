import {useCallback,useEffect,useRef,useState} from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {Cloud,CloudOff,Download,MapPin,Navigation2,Radio,RefreshCw,ShieldCheck,WifiOff,Layers3,Satellite,Users} from 'lucide-react'
import {supabase} from '../lib/supabase'
import {TOPO_CODES,TOPO_FAMILIES} from '../lib/topoCodes'
import {type GnssFix,localGpsFix,qualityLabel} from '../lib/topoNmea'
import {connectTopoSerial,serialAvailable} from '../lib/topoSerial'
import {type TopoPoint,csvTopo,getTopoSetting,pendingTopo,removeTopoDraft,saveTopoDraft,saveTopoSetting} from '../lib/topoOffline'
import {CRS_OPTIONS,type HorizontalCrs,projectTopo,parseRaf20Tac,raf20At,altitudeNgf,fileSha256,type RafGrid} from '../lib/topoGeodesy'
import {downloadText} from '../lib/exports'

type Affaire={id:string;reference:string;title:string;commune:string;organization_id:string;status:string}
type Member={user_id:string;role:string;active:boolean}
type Profile={id:string;first_name:string;last_name:string}
type Policy={require_rtk_fixed:boolean;max_horizontal_m:number;max_vertical_m:number}
const defaultPolicy:Policy={require_rtk_fixed:true,max_horizontal_m:.05,max_vertical_m:.1}
const escaped=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c))
const metric=(n:number|null,digits=3)=>n===null?'—':n.toLocaleString('fr-FR',{maximumFractionDigits:digits})
export function TopoWorkspace({affaires,userId,adminOrgIds}:{affaires:Affaire[],userId:string,adminOrgIds:string[]}){
 const host=useRef<HTMLDivElement|null>(null)
 const map=useRef<L.Map|null>(null)
 const pointsLayer=useRef<L.LayerGroup|null>(null)
 const positionLayer=useRef<L.CircleMarker|null>(null)
 const stopSerial=useRef<null|(()=>Promise<void>)>(null)
 const watchId=useRef<number|null>(null)
 const [projects,setProjects]=useState<Affaire[]>(affaires)
 const [affaireId,setAffaireId]=useState('')
 const [offline,setOffline]=useState(!navigator.onLine)
 const [pending,setPending]=useState<TopoPoint[]>([])
 const [remote,setRemote]=useState<TopoPoint[]>([])
 const [lastFix,setLastFix]=useState<GnssFix|null>(null)
 const [connection,setConnection]=useState('Aucun récepteur connecté')
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 const [family,setFamily]=useState<string>('AEP')
 const [code,setCode]=useState('AEP_VAN')
 const [description,setDescription]=useState('')
 const [groupId,setGroupId]=useState<string|null>(null)
 const [groupVertex,setGroupVertex]=useState(1)
 const [view,setView]=useState<'field'|'supervision'>('field')
 const [policy,setPolicy]=useState<Policy>(defaultPolicy)
 const [members,setMembers]=useState<Member[]>([])
 const [profiles,setProfiles]=useState<Profile[]>([])
 const [qualityRules,setQualityRules]=useState<Record<string,Policy>>({})
 const [selectedSurveyor,setSelectedSurveyor]=useState('')
 const [ruleEdit,setRuleEdit]=useState<Policy>(defaultPolicy)
 const [syncError,setSyncError]=useState('')
 const [crs,setCrs]=useState<HorizontalCrs>('EPSG:9794')
 const [raf,setRaf]=useState<RafGrid|null>(null)
 const [datumVerified,setDatumVerified]=useState(false)
 const [rafMessage,setRafMessage]=useState('Grille RAF20 non chargée sur cet appareil')
 const [freshness,setFreshness]=useState(0)
 const active=projects.find(a=>a.id===affaireId)
 const isAdmin=Boolean(active&&adminOrgIds.includes(active.organization_id))
 const selectedCode=TOPO_CODES.find(c=>c.code===code)??TOPO_CODES[0]
 const pendingForProject=pending.filter(p=>p.affaire_id===affaireId)
 const pointCount=remote.length+pendingForProject.filter(x=>!remote.some(r=>r.id===x.id)).length
 const liveAge=lastFix?Date.now()-new Date(lastFix.captured_at).getTime():Infinity
 const goodFix=Boolean(lastFix&&liveAge<6000&&(!policy.require_rtk_fixed||lastFix.fix_quality===4)&&
  lastFix.h_accuracy_m!==null&&lastFix.h_accuracy_m>0&&lastFix.h_accuracy_m<=policy.max_horizontal_m&&
  lastFix.v_accuracy_m!==null&&lastFix.v_accuracy_m>0&&lastFix.v_accuracy_m<=policy.max_vertical_m)
 const available=projects.filter(a=>a.status!=='archivee'&&a.status!=='supprimee')
 const xy=lastFix?projectTopo(lastFix.lon,lastFix.lat,crs):null
 const altitude=lastFix?altitudeNgf(lastFix.z_ellipsoid_m,raf,lastFix.lon,lastFix.lat,datumVerified):null
 const refreshQueue=useCallback(async()=>{try{setPending(await pendingTopo())}catch(e){setSyncError('Stockage local : '+String(e))}},[])
 useEffect(()=>{
  let alive=true
  void (async()=>{
   try{
    const cached=await getTopoSetting<Affaire[]>('projects:'+userId)
    if(alive&&cached?.length)setProjects(current=>current.length?current:cached)
    const selection=await getTopoSetting<string>('active:'+userId)
    if(alive&&selection)setAffaireId(selection)
    const lastCrs=await getTopoSetting<HorizontalCrs>('crs:'+userId)
    if(alive&&lastCrs)setCrs(lastCrs)
    const grid=await getTopoSetting<RafGrid>('raf20:'+userId)
    if(alive&&grid){setRaf({...grid,values:new Float32Array(grid.values)});setRafMessage('RAF20 chargée depuis le stockage hors ligne')}
    if(alive)await refreshQueue()
   }catch(e){if(alive)setMessage('Mode hors ligne indisponible : '+String(e))}
  })()
  return()=>{alive=false}
 },[userId,refreshQueue])
 useEffect(()=>{
  if(!affaires.length)return
  setProjects(affaires);void saveTopoSetting('projects:'+userId,affaires).catch(()=>{})
 },[affaires,userId])
 useEffect(()=>{
  if(affaireId||!available.length)return
  setAffaireId(available[0].id)
 },[affaireId,available])
 useEffect(()=>{if(affaireId)void saveTopoSetting('active:'+userId,affaireId).catch(()=>{})},[affaireId,userId])
 useEffect(()=>{void saveTopoSetting('crs:'+userId,crs).catch(()=>{})},[crs,userId])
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
  if(view!=='field'||!host.current||map.current)return
  const m=L.map(host.current,{zoomControl:true}).setView([44.41,4.2],14)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap · tuiles précédemment consultées disponibles hors ligne selon cache'}).addTo(m)
  map.current=m;pointsLayer.current=L.layerGroup().addTo(m)
  window.setTimeout(()=>m.invalidateSize(),150)
  return()=>{m.remove();map.current=null;pointsLayer.current=null;positionLayer.current=null}
 },[view])
 const refreshRemote=useCallback(async()=>{
  if(!supabase||!affaireId||!navigator.onLine)return
  const {data,error}=await supabase.from('topo_points').select('*').eq('affaire_id',affaireId).order('captured_at',{ascending:false}).limit(1500)
  if(error){setSyncError('Serveur TOPO : '+error.message);return}
  setRemote((data??[]) as TopoPoint[])
 },[affaireId])
 useEffect(()=>{
  setRemote([]);setSyncError('')
  if(!affaireId)return
  void refreshRemote()
  const activeOrg=projects.find(p=>p.id===affaireId)?.organization_id
  if(supabase&&activeOrg){
   void supabase.from('topo_quality_rules').select('require_rtk_fixed,max_horizontal_m,max_vertical_m')
    .eq('organization_id',activeOrg).eq('user_id',userId).maybeSingle().then(({data})=>{
     setPolicy(data?{require_rtk_fixed:data.require_rtk_fixed,max_horizontal_m:Number(data.max_horizontal_m),max_vertical_m:Number(data.max_vertical_m)}:defaultPolicy)
    })
  }
  if(!supabase)return
  const channel=supabase.channel('topo-'+affaireId).on('postgres_changes',{event:'INSERT',schema:'public',table:'topo_points',filter:'affaire_id=eq.'+affaireId},()=>{void refreshRemote()}).subscribe()
  return()=>{void supabase?.removeChannel(channel)}
 },[affaireId,projects,userId,refreshRemote])
 useEffect(()=>{
  const layer=pointsLayer.current;if(!layer)return
  layer.clearLayers()
  const seen=new Set<string>()
  for(const p of [...pendingForProject,...remote]){
   if(seen.has(p.id))continue;seen.add(p.id)
   const symbol=TOPO_CODES.find(c=>c.code===p.code)
   const local=pendingForProject.some(x=>x.id===p.id)&&!remote.some(x=>x.id===p.id)
   L.circleMarker([p.lat,p.lon],{radius:local?8:6,color:local?'#f5c067':symbol?.color??'#6ee0d4',weight:2,fillColor:symbol?.color??'#56d4c4',fillOpacity:local?.55:.87})
    .bindPopup('<strong>'+escaped(p.code)+'</strong><p>'+escaped(p.description)+'</p><small>'+escaped(new Date(p.captured_at).toLocaleString('fr-FR'))+(local?' · En attente de sync':' · Synchronisé')+'</small>').addTo(layer)
  }
 },[remote,pendingForProject])
 useEffect(()=>{
  if(!lastFix||!map.current)return
  const pos=L.latLng(lastFix.lat,lastFix.lon)
  if(!positionLayer.current)positionLayer.current=L.circleMarker(pos,{radius:10,color:'#fff',weight:3,fillColor:lastFix.fix_quality===4?'#24dbb0':'#e0b469',fillOpacity:1}).addTo(map.current)
  else{positionLayer.current.setLatLng(pos);positionLayer.current.setStyle({fillColor:lastFix.fix_quality===4?'#24dbb0':'#e0b469'})}
 },[lastFix])
 async function connect(){
  if(stopSerial.current)return
  if(!serialAvailable()){setMessage('Web Serial indisponible. iOS Safari nécessite une passerelle GNSS native ou un récepteur exposant une API compatible.');return}
  try{
   const stop=await connectTopoSerial(fix=>setLastFix(fix),setConnection)
   stopSerial.current=stop
  }catch(e){setMessage(e instanceof Error?e.message:'Connexion série impossible')}
 }
 async function disconnect(){
  const stop=stopSerial.current;stopSerial.current=null
  if(stop)await stop()
  if(watchId.current!==null){navigator.geolocation.clearWatch(watchId.current);watchId.current=null}
  setLastFix(null);setConnection('Aucun récepteur connecté')
 }
 useEffect(()=>()=>{void stopSerial.current?.();if(watchId.current!==null)navigator.geolocation.clearWatch(watchId.current)},[])
 function testGps(){
  if(!navigator.geolocation){setMessage('Géolocalisation indisponible.');return}
  if(watchId.current!==null)navigator.geolocation.clearWatch(watchId.current)
  watchId.current=navigator.geolocation.watchPosition(pos=>{setLastFix(localGpsFix(pos));setConnection('GPS intégré : précision non RTK')},err=>setMessage('GPS tablette : '+err.message),{enableHighAccuracy:true,maximumAge:1000,timeout:14000})
 }
 const sync=useCallback(async()=>{
  if(!supabase||!navigator.onLine)return
  setBusy(true);setSyncError('')
  try{
   const all=await pendingTopo()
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
   await refreshQueue();await refreshRemote()
   setMessage(all.length?all.length+' point(s) synchronisé(s) et sauvegardé(s) sur Supabase.':'Points déjà synchronisés.')
  }catch(e){setSyncError('Synchronisation suspendue : '+(e instanceof Error?e.message:String(e)))}
  finally{setBusy(false)}
 },[refreshQueue,refreshRemote,userId])
 useEffect(()=>{
  if(offline||!pending.length||busy||syncError)return
  const timer=window.setTimeout(()=>{void sync()},1800)
  return()=>clearTimeout(timer)
 },[offline,pending.length,busy,sync,syncError])
 async function capture(){
  if(!active||!lastFix){setMessage('Sélectionne un projet et connecte une antenne GNSS.');return}
  if(!goodFix){setMessage('Mesure bloquée : FIX ou précisions insuffisants/inconnus selon les seuils imposés.');return}
  const vertices=selectedCode.vertices
  const group=vertices>1?(groupId??crypto.randomUUID()):null
  const point:TopoPoint={
   id:crypto.randomUUID(),affaire_id:affaireId,surveyor_id:userId,
   captured_at:lastFix.captured_at,lon:lastFix.lon,lat:lastFix.lat,
   z_ellipsoid_m:lastFix.z_ellipsoid_m,z_orthometric_m:altitude?.altitude??null,
   geoid_sep_m:lastFix.geoid_sep_m,receiver_msl_m:lastFix.z_orthometric_m,
   horizontal_epsg:Number(crs.split(':')[1]),
   geodetic_reference_verified:datumVerified,
   vertical_datum:altitude?.altitude!=null?'NGF-IGN69_RAF20':'ELLIPSOID_ONLY',
   raf20_correction_m:altitude?.correction??null,
   raf20_sha256:altitude?.altitude!=null?raf?.hash??null:null,
   h_accuracy_m:lastFix.h_accuracy_m,v_accuracy_m:lastFix.v_accuracy_m,fix_quality:lastFix.fix_quality,
   satellites:lastFix.satellites,hdop:lastFix.hdop,code,description:description.trim(),
   group_id:group,vertex_no:vertices>1?groupVertex:null,
   source:lastFix.source,raw_sentence:lastFix.raw_sentence
  }
  try{
   await saveTopoDraft(point)
   await refreshQueue()
   setMessage('Point '+code+' sécurisé localement ('+metric(point.h_accuracy_m)+' m).'+(vertices>1?' Angle '+groupVertex+'/'+vertices:''))
   if(vertices>1&&groupVertex<vertices){setGroupId(group);setGroupVertex(groupVertex+1)}
   else{setGroupId(null);setGroupVertex(1);setDescription('')}
  }catch(e){setMessage('Sauvegarde locale impossible : '+String(e))}
 }
 function chooseCode(next:string){
  const found=TOPO_CODES.find(x=>x.code===next);if(!found)return
  setCode(next);setFamily(found.family);setGroupId(null);setGroupVertex(1)
 }
 function centerMap(){
  const fix=lastFix
  if(fix&&map.current)map.current.setView([fix.lat,fix.lon],Math.max(map.current.getZoom(),18))
  else if(pointCount&&map.current&&pointsLayer.current){
   const bounds=L.featureGroup(pointsLayer.current.getLayers()).getBounds()
   if(bounds.isValid())map.current.fitBounds(bounds.pad(.18))
  }
 }
 function exportCsv(){
  const all=[...remote,...pendingForProject.filter(p=>!remote.some(r=>r.id===p.id))]
  downloadText('emprises_topo_'+(active?.reference??'terrain')+'.csv','\uFEFF'+csvTopo(all),'text/csv;charset=utf-8')
 }
 useEffect(()=>{
  if(!isAdmin||!active||!supabase)return
  const sb=supabase
  void (async()=>{
   const [list,rules]=await Promise.all([
    sb.from('memberships').select('user_id,role,active').eq('organization_id',active.organization_id).eq('active',true),
    sb.from('topo_quality_rules').select('user_id,require_rtk_fixed,max_horizontal_m,max_vertical_m').eq('organization_id',active.organization_id)
   ])
   if(list.data){
    const individuals=[...new Set(list.data.map(m=>m.user_id))]
    setMembers(list.data as Member[])
    if(individuals.length){
     const result=await sb.from('profiles').select('id,first_name,last_name').in('id',individuals)
     setProfiles((result.data??[]) as Profile[])
    }
   }
   if(rules.data)setQualityRules(Object.fromEntries(rules.data.map(r=>[r.user_id,{require_rtk_fixed:r.require_rtk_fixed,max_horizontal_m:Number(r.max_horizontal_m),max_vertical_m:Number(r.max_vertical_m)}])))
  })()
 },[active?.id,active?.organization_id,isAdmin])
 useEffect(()=>{setRuleEdit(qualityRules[selectedSurveyor]??defaultPolicy)},[qualityRules,selectedSurveyor])
 async function savePolicy(){
  if(!supabase||!active||!isAdmin||!selectedSurveyor)return
  setBusy(true)
  try{
   const {error}=await supabase.rpc('admin_set_topo_quality',{p_org:active.organization_id,p_user:selectedSurveyor,p_fixed:ruleEdit.require_rtk_fixed,p_h:ruleEdit.max_horizontal_m,p_v:ruleEdit.max_vertical_m})
   if(error)throw error
   setQualityRules(v=>({...v,[selectedSurveyor]:ruleEdit}))
   if(selectedSurveyor===userId)setPolicy(ruleEdit)
   setMessage('Exigences de précision sauvegardées côté serveur.')
  }catch(e){setMessage(e instanceof Error?e.message:'Erreur de sauvegarde des seuils')}
  finally{setBusy(false)}
 }
 async function loadRaf(file:File){
  try{
   if(file.size>8_000_000)throw Error('Fichier RAF20 trop volumineux')
   const data=await file.arrayBuffer()
   const hash=await fileSha256(data)
   const grid=parseRaf20Tac(new TextDecoder().decode(data),file.name,hash)
   setRaf(grid);setRafMessage('RAF20 · '+grid.nx+' × '+grid.ny+' · SHA256 '+hash.slice(0,12)+'…')
   await saveTopoSetting('raf20:'+userId,grid)
  }catch(e){setRafMessage('Grille rejetée : '+(e instanceof Error?e.message:String(e)))}
 }
 return <div className="topo-workspace">
  <header className="topo-hero"><div><span className="section-overline"><Satellite size={15}/> EMPRISES · TOPO FIELD</span><h2>Le terrain connecté au bureau.</h2><p>Levé codifié, réception GNSS, contrôle qualité et synchronisation des points sans perte lors des coupures réseau.</p></div><div className={'topo-network '+(offline?'offline':'online')}>{offline?<><WifiOff size={17}/> Hors ligne</>:<><Cloud size={17}/> Connecté</>}</div></header>
  <div className="topo-project-toolbar"><label>Chantier actif<select value={affaireId} onChange={e=>{setAffaireId(e.target.value);setGroupId(null);setGroupVertex(1)}}><option value="">Choisir un chantier</option>{available.map(a=><option key={a.id} value={a.id}>{a.reference} · {a.title} — {a.commune||'Sans commune'}</option>)}</select></label>
   <div className="topo-toolbar-actions"><button type="button" className={view==='field'?'':'ghost'} onClick={()=>setView('field')}><MapPin size={16}/> Terrain</button><button type="button" className={view==='supervision'?'':'ghost'} onClick={()=>setView('supervision')}><Users size={16}/> Points et contrôle</button></div></div>
  {view==='field'?<div className="topo-field-layout"><section className="panel topo-field-panel">
    <div className="panel-head"><div><span className="section-overline">RÉCEPTEUR · NMEA 0183</span><h3><Radio size={18}/> Réception GNSS</h3></div><div className={'topo-fix-badge '+(lastFix?.fix_quality===4?'fixed':'unfixed')}>{lastFix?qualityLabel(lastFix.fix_quality):'Déconnecté'}</div></div>
    <p className="hint">{connection}</p><div className="topo-device-buttons"><button onClick={()=>void connect()} disabled={!serialAvailable()}><Radio size={16}/> Connecter une antenne</button><button type="button" className="ghost" onClick={testGps}><Navigation2 size={16}/> GPS tablette (test)</button><button type="button" className="ghost" onClick={()=>void disconnect()}>Déconnecter</button></div>
    <div className="topo-fix-grid"><div><span>Précision horizontale</span><strong>{metric(lastFix?.h_accuracy_m??null)} m</strong></div><div><span>Précision verticale</span><strong>{metric(lastFix?.v_accuracy_m??null)} m</strong></div><div><span>Satellites / HDOP</span><strong>{metric(lastFix?.satellites??null,0)} / {metric(lastFix?.hdop??null,1)}</strong></div><div><span>Coordonnées {crs}</span><strong>{xy?metric(xy.x,3)+' / '+metric(xy.y,3):'—'}</strong></div></div>
    <div className="topo-geodesy"><div className="panel-head"><h3><Layers3 size={16}/> Géodésie du chantier</h3></div><label>Projection d'affichage<select value={crs} onChange={e=>setCrs(e.target.value as HorizontalCrs)}>{CRS_OPTIONS.map(c=><option key={c.code} value={c.code}>{c.label} ({c.code})</option>)}</select></label><div className="topo-geodesy-row"><label>Charger la grille RAF20 officielle (.tac)<input type="file" accept=".tac,.txt,text/plain" onChange={e=>{const file=e.target.files?.[0];if(file)void loadRaf(file);e.target.value=''}}/></label><p className="hint">{rafMessage}</p></div>
      <label className="topo-confirm-datum"><input type="checkbox" checked={datumVerified} onChange={e=>setDatumVerified(e.target.checked)}/> Réalisation RGF93v2b du récepteur et rattachement confirmés par le responsable topo</label>
      <div className="topo-elevation"><div><span>h ellipsoïdale</span><strong>{metric(lastFix?.z_ellipsoid_m??null)} m</strong></div><div><span>Correction RAF20</span><strong>{metric(lastFix&&raf?raf20At(raf,lastFix.lon,lastFix.lat):null)} m</strong></div><div><span>NGF-IGN69</span><strong>{metric(altitude?.altitude??null)} m</strong></div></div><p className="hint">{altitude?.reason??'En attente d’un point GNSS'}. WGS84 et RGF93v2b ne sont pas assimilés automatiquement pour la précision centimétrique.</p></div>
    <div className="topo-capture"><h3>Codification du levé</h3><div className="topo-families">{TOPO_FAMILIES.map(f=><button type="button" className={family===f?'active':'ghost'} key={f} onClick={()=>{setFamily(f);chooseCode(TOPO_CODES.find(c=>c.family===f)?.code??'DIV')}}>{f}</button>)}</div><label>Objet relevé<select value={code} onChange={e=>chooseCode(e.target.value)}>{TOPO_CODES.filter(c=>c.family===family).map(c=><option key={c.code} value={c.code}>{c.symbol} {c.label}</option>)}</select></label><label>Commentaire terrain<input value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ex. profondeur, n° regard, état…"/></label>
      {selectedCode.vertices>1&&<div className="topo-multi-hint">Chambre télécom : angle <strong>{groupVertex}/{selectedCode.vertices}</strong> · le groupe est lié automatiquement.</div>}
      <button className="topo-capture-button" disabled={!goodFix||!active} onClick={()=>void capture()}><MapPin size={20}/> Enregistrer le point {selectedCode.symbol}</button>
      {!goodFix&&<p className="hint">Acquisition verrouillée : GNSS récent et valeurs de précision compatibles avec les seuils du responsable (RTK FIX obligatoire par défaut).</p>}</div>
   </section><div className="topo-map-column"><section className="panel topo-map-panel"><div className="panel-head"><h3>Levés cartographiés</h3><button className="ghost" onClick={centerMap}><Navigation2 size={15}/> Recentrer</button></div><div ref={host} className="topo-map"/><div className="topo-map-footer"><span>{pointCount} point(s) affiché(s)</span><span>{pendingForProject.length} en attente de synchronisation</span></div></section><section className="panel topo-sync-panel"><div className="panel-head"><h3>{offline?<CloudOff size={18}/>:<Cloud size={18}/>} Synchronisation</h3></div><p>Les points sont écrits sur l'appareil avant tout envoi au serveur. Les mesures restent disponibles après une coupure réseau, dans ce navigateur.</p><div className="topo-sync-actions"><button disabled={busy||offline||!pending.length} onClick={()=>void sync()}><RefreshCw size={16}/> Synchroniser maintenant</button><button type="button" className="ghost" onClick={exportCsv}><Download size={16}/> Export CSV de sauvegarde</button></div>{syncError&&<p role="alert" className="quote-alert">{syncError}</p>}</section></div></div>:
   <div className="topo-field-layout"><section className="panel topo-supervision"><div className="panel-head"><div><span className="section-overline">SUPERVISION · TEMPS RÉEL</span><h3>Mesures terrain</h3></div><button className="ghost" onClick={()=>void refreshRemote()}><RefreshCw size={15}/> Actualiser</button></div><p className="hint">Points validés côté serveur et mesures encore présentes dans ce navigateur. Les nouvelles insertions apparaissent en direct lorsque la connexion Realtime est active.</p>
    <div className="topo-point-table"><div className="topo-point-head"><span>Objet</span><span>Horodatage</span><span>Précision</span><span>État</span></div>{[...pendingForProject,...remote.filter(p=>!pendingForProject.some(x=>x.id===p.id))].map(p=><div key={p.id} className="topo-point-row"><span><strong>{p.code}</strong><small>{p.description||'Sans commentaire'}</small></span><span>{new Date(p.captured_at).toLocaleString('fr-FR')}</span><span>{metric(p.h_accuracy_m)} m</span><span>{pendingForProject.some(x=>x.id===p.id)?'Local':'Synchronisé'}</span></div>)}</div>
    <button className="ghost" onClick={exportCsv}><Download size={16}/> Exporter les points du chantier (CSV)</button>
   </section><section className="panel topo-policy"><div className="panel-head"><h3><ShieldCheck size={18}/> Précision exigée</h3></div>{isAdmin?<><label>Opérateur<select value={selectedSurveyor} onChange={e=>setSelectedSurveyor(e.target.value)}><option value="">Choisir un utilisateur</option>{[...new Set(members.map(m=>m.user_id))].map(id=>{const p=profiles.find(x=>x.id===id);return <option value={id} key={id}>{p?[p.first_name,p.last_name].filter(Boolean).join(' ')||id:id}</option>})}</select></label>{selectedSurveyor&&<><label className="topo-confirm-datum"><input type="checkbox" checked={ruleEdit.require_rtk_fixed} onChange={e=>setRuleEdit(v=>({...v,require_rtk_fixed:e.target.checked}))}/> Imposer RTK FIX</label><label>Précision horizontale maximale (m)<input type="number" min=".005" max="50" step=".005" value={ruleEdit.max_horizontal_m} onChange={e=>setRuleEdit(v=>({...v,max_horizontal_m:Number(e.target.value)}))}/></label><label>Précision verticale maximale (m)<input type="number" min=".005" max="100" step=".005" value={ruleEdit.max_vertical_m} onChange={e=>setRuleEdit(v=>({...v,max_vertical_m:Number(e.target.value)}))}/></label><button disabled={busy} onClick={()=>void savePolicy()}>Enregistrer les exigences</button></>}</>:<p className="hint">Seul l'administrateur peut modifier les seuils. FIX obligatoire : {policy.require_rtk_fixed?'oui':'non'} · horizontal ≤ {policy.max_horizontal_m} m · vertical ≤ {policy.max_vertical_m} m.</p>}</section></div>}
  {message&&<p className="topo-message" role="status">{message}</p>}
  <p className="topo-technical"><ShieldCheck size={16}/> Préversion de terrain : valider réception GGA/GST, modèle de récepteur, corrections NTRIP, epoch/CRS et compatibilité RAF20 sur des points connus avant tout usage de levé contractuel. iOS Safari ne fournit pas Web Serial. Le cache cartographique ne garantit pas une zone entièrement préchargée.</p>
 </div>
}
