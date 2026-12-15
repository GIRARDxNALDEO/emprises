import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react'
import {Archive,ChevronDown,ArrowRight,Calculator,Download,Eye,EyeOff,FileImage,FolderOpen,LayoutDashboard,LogOut,MapPinned,Plus,Settings2,Shield,Trash2,Search,SlidersHorizontal,MapPin,ChevronRight,Plane,RotateCcw,Ruler,Box} from 'lucide-react'
import {supabase,isConfigured} from './lib/supabase'
import {ZoneMap} from './components/ZoneMap'
import {ZoneNavigation} from './components/ZoneNavigation'
import {MissionWeather} from './components/MissionWeather'
import {MissionDashboard,type DashboardAffaire} from './components/MissionDashboard'
import {IlliwapEditor} from './components/IlliwapEditor'
import {QuoteBuilder} from './components/QuoteBuilder'
import {SimpleEstimate} from './components/SimpleEstimate'
import {UserAdministration} from './components/UserAdministration'
import {TopoWorkspace} from './components/TopoWorkspace'
import {SurveyModeSwitch,modeLabel,type SurveyMode} from './components/SurveyMode'
import type {FieldProject} from './components/TopoProjectAdmin'
import {exportGeojson,exportKml,type ZoneJson} from './lib/exports'
import {exportProjectedDxf} from './lib/dxfProjected'
import {printPrefecture} from './lib/prefecture'
import {centerOfMission,solarEvents} from './lib/solarTimes'
import {missionStatusLabel,missionStatusTone} from './lib/missionStatus'
import type {User} from '@supabase/supabase-js'
type Organization={id:string,name:string}
type Affaire={id:string,reference:string,title:string,commune:string,client:string,status:string,organization_id:string,selected_aircraft_id?:string|null,planned_altitude_m?:number|null,feasibility?:string,feasibility_notes?:string;topo_mode?:SurveyMode;topo_access_only?:boolean}
type Aircraft={id:string,organization_id:string,registration:string,model:string}
const ViewerWorkspace=lazy(()=>import('./components/ViewerWorkspace'))
const noZones:ZoneJson[]=[]

export default function App(){
 const shellRef=useRef<HTMLDivElement|null>(null)

 const [user,setUser]=useState<User|null>(null)
 useEffect(()=>{
  const shell=shellRef.current
  if(!shell)return
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
  let raf=0
  const update=()=>{
   raf=0
   const maxScroll=Math.max(1,document.documentElement.scrollHeight-window.innerHeight)
   const progress=Math.min(1,Math.max(0,window.scrollY/maxScroll))
   const vh=Math.max(1,window.innerHeight)
   const motion=Math.min(1.65,window.scrollY/vh)
   const factor=reduced.matches?0:1
   shell.style.setProperty('--ambient-rise',`${(-86*motion*factor).toFixed(1)}px`)
   shell.style.setProperty('--ambient-drift',`${(46*motion*factor).toFixed(1)}px`)
   shell.style.setProperty('--ambient-drift-reverse',`${(-30*motion*factor).toFixed(1)}px`)
   shell.style.setProperty('--ambient-rise-soft',`${(47*motion*factor).toFixed(1)}px`)
   shell.style.setProperty('--ambient-rise-glow',`${(-56*motion*factor).toFixed(1)}px`)
   shell.style.setProperty('--ambient-spin-reverse',`${(-9*progress*factor).toFixed(2)}deg`)
   shell.style.setProperty('--ambient-glow-opacity',`${(.2+.2*progress*factor).toFixed(3)}`)
   shell.style.setProperty('--ambient-rotation',`${(9*progress*factor).toFixed(2)}deg`)
   shell.style.setProperty('--ambient-scale',`${(1+0.12*progress*factor).toFixed(3)}`)
   shell.style.setProperty('--ambient-progress',`${(progress*factor).toFixed(4)}`)
  }
  const schedule=()=>{if(!raf)raf=window.requestAnimationFrame(update)}
  window.addEventListener('scroll',schedule,{passive:true})
  window.addEventListener('resize',schedule,{passive:true})
  reduced.addEventListener('change',schedule)
  update()
  return()=>{
   window.removeEventListener('scroll',schedule)
   window.removeEventListener('resize',schedule)
   reduced.removeEventListener('change',schedule)
   if(raf)window.cancelAnimationFrame(raf)
  }
 },[user])
 const [email,setEmail]=useState('')
 const [password,setPassword]=useState('')
 const [showLoginPassword,setShowLoginPassword]=useState(false)
 const [newPassword,setNewPassword]=useState('')
 const [confirmPassword,setConfirmPassword]=useState('')
 const [settingPassword,setSettingPassword]=useState(()=>/type=(invite|recovery)/.test(window.location.hash+window.location.search))
 const [message,setMessage]=useState('')
 // Clear only transient success notices. Errors remain available for diagnosis.
 useEffect(()=>{if(!message||/erreur|error|impossible|non autoris|permission|refus|échec/i.test(message))return;const timer=window.setTimeout(()=>setMessage(''),5500);return()=>window.clearTimeout(timer)},[message])
 const [orgs,setOrgs]=useState<Organization[]>([])
 const [org,setOrg]=useState('')
 const [topoEntry,setTopoEntry]=useState<{id:string;manage:boolean}|null>(null)
 const [mobileNav,setMobileNav]=useState(false)
 const [createMode,setCreateMode]=useState<SurveyMode>('topo_drone')
 const [assignee,setAssignee]=useState('')
 const [eligible,setEligible]=useState<{user_id:string;first_name:string;last_name:string;email:string}[]>([])
 const [isAdmin,setIsAdmin]=useState(false)
 const [affaires,setAffaires]=useState<Affaire[]>([])
 const [selected,setSelected]=useState<Affaire|null>(null)
 const [zoneData,setZoneData]=useState<{affaireId:string;zones:ZoneJson[]}>({affaireId:'',zones:[]})
 const zones=selected&&zoneData.affaireId===selected.id?zoneData.zones:noZones
 const [zoneFocus,setZoneFocus]=useState<{affaireId:string;zoneId:string}|null>(null)
 const [reference,setReference]=useState('')
 const [title,setTitle]=useState('')
 const [client,setClient]=useState('')
 const [commune,setCommune]=useState('')
 const [view,setView]=useState<'dashboard'|'active'|'archive'|'trash'|'requests'|'fleet'|'users'|'topo'|'viewer'>('dashboard')
 const [affaireSearch,setAffaireSearch]=useState('')
 const [affaireFilter,setAffaireFilter]=useState('all')
 const [showNewAffaire,setShowNewAffaire]=useState(false)
 useEffect(()=>{setAffaireFilter('all');setAffaireSearch('');setShowNewAffaire(false)},[view])
 const [adminOrgIds,setAdminOrgIds]=useState<string[]>([])
 const [requests,setRequests]=useState<Affaire[]>([])
 const [catalog,setCatalog]=useState<Aircraft[]>([])
 const [fleetOrg,setFleetOrg]=useState('')
 const [aircraftModel,setAircraftModel]=useState('')
 const [aircraftRegistration,setAircraftRegistration]=useState('')
 const [fleetBusy,setFleetBusy]=useState(false)
 const [reviewAircraftIds,setReviewAircraftIds]=useState<string[]>([])
 const [multiAircraftReady,setMultiAircraftReady]=useState(false)
 const [aircraftSelectorOpen,setAircraftSelectorOpen]=useState(false)
 const [reviewAltitude,setReviewAltitude]=useState('')
 const [reviewFeasibility,setReviewFeasibility]=useState('a_verifier')
 const [reviewNotes,setReviewNotes]=useState('')
 const [approvalBusy,setApprovalBusy]=useState(false)
 const [flightPeriods,setFlightPeriods]=useState<Record<string,{start?:string;end?:string}>>({})
 const periodKey=selected?.id??''
 const flightStart=flightPeriods[periodKey]?.start??'',flightEnd=flightPeriods[periodKey]?.end??''
 function setFlightStart(start:string){setFlightPeriods(p=>({...p,[periodKey]:{...p[periodKey],start}}))}
 function setFlightEnd(end:string){setFlightPeriods(p=>({...p,[periodKey]:{...p[periodKey],end}}))}
 const [notes,setNotes]=useState('')
 const [nightFlight,setNightFlight]=useState(false)
 const [template,setTemplate]=useState('RHOTOR SOLUTIONS')
 const selectedAircraft=catalog.find(x=>x.id===selected?.selected_aircraft_id)
 const activeAircraft=reviewAircraftIds.length?catalog.filter(a=>reviewAircraftIds.includes(a.id)):selectedAircraft?[selectedAircraft]:[]
 const selectedIsAdmin=!!selected&&adminOrgIds.includes(selected.organization_id)
 const selectedOrgName=orgs.find(o=>o.id===selected?.organization_id)?.name??'Organisation'
 const missionBrand=selectedOrgName.toUpperCase().includes('NALDEO')?'NALDEO':'RHOTOR SOLUTIONS'
 const prefectureBrand=selectedIsAdmin?template:missionBrand
 const prefecturePhone=prefectureBrand==='NALDEO'?'07.64.50.10.25':'06.15.04.46.21'
 const prefectureEmail=prefectureBrand==='NALDEO'?'baptiste.girard@naldeo.com':'rhotor.survey@gmail.com'
 const [estimate,setEstimate]=useState<{total_ht:number,gcp_count:number,surface_ha:number}|null>(null)
 const [estimateRevision,setEstimateRevision]=useState(0)
 const [currentMission,setCurrentMission]=useState<string>('')
 const [pricing,setPricing]=useState({gcp:'4',minimum:'4',lidar:'0',photo:'0',gcpprice:'0',mob:'0',setup:'0',processing:'0'})
 const [kmRate,setKmRate]=useState('0.55')
 const [pricingFeedback,setPricingFeedback]=useState('')
 const [pricingBusy,setPricingBusy]=useState(false)
 const [tab,setTab]=useState<'map'|'pricing'|'admin'|'illiwap'>('map')
 const visibleAffaires=affaires.filter(a=>(view==='archive'?a.status==='archivee':view==='trash'?a.status==='supprimee':a.status!=='archivee'&&a.status!=='supprimee')&&(affaireFilter==='all'||a.status===affaireFilter)&&(!affaireSearch.trim()||[a.reference,a.title,a.client,a.commune].some(v=>String(v??'').toLocaleLowerCase('fr-FR').includes(affaireSearch.trim().toLocaleLowerCase('fr-FR')))))
 const accountIsNaldeo=(user?.email??'').toLowerCase().endsWith('@naldeo.com')
 const chosenOrgNaldeo=orgs.some(o=>o.id===org&&o.name.toUpperCase().includes('NALDEO'))
 const naldeoTheme=accountIsNaldeo||chosenOrgNaldeo
 const isAnyAdmin=adminOrgIds.length>0
 const canCreateForOthers=adminOrgIds.includes(org)
 useEffect(()=>{setMobileNav(false)},[view,selected?.id])
 useEffect(()=>{
  setAssignee('');setEligible([])
  if(!canCreateForOthers||!showNewAffaire||!supabase)return
  let alive=true
  void supabase.rpc('admin_topo_eligible',{p_org:org}).then(({data,error})=>{if(alive){if(error)setMessage(error.message);else setEligible(data??[])}})
  return()=>{alive=false}
 },[org,canCreateForOthers,showNewAffaire])
 useEffect(()=>{
  if(!supabase)return
  supabase.auth.getUser().then(({data})=>setUser(data.user))
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{setUser(session?.user??null);if(event==='PASSWORD_RECOVERY')setSettingPassword(true)})
  return()=>subscription.unsubscribe()
 },[])
 const loadOrgs=useCallback(async()=>{
  if(!supabase||!user)return
  const {data,error}=await supabase.from('organizations').select('id,name').order('name')
  if(error){setMessage(error.message);return}
  setOrgs(data??[])
  setOrg(current=>current||(data?.[0]?.id??''))
 },[user])
 const loadAffaires=useCallback(async()=>{
  if(!supabase||!org)return
  let {data,error}=await supabase.from('affaires').select('id,reference,title,commune,client,status,organization_id,selected_aircraft_id,planned_altitude_m,feasibility,feasibility_notes,topo_mode').eq('organization_id',org).order('created_at',{ascending:false})
  if(error&&(/planned_altitude_m|feasibility|schema cache/i).test(error.message)){const fallback=await supabase.from('affaires').select('id,reference,title,commune,client,status,organization_id,selected_aircraft_id').eq('organization_id',org).order('created_at',{ascending:false});data=(fallback.data??[]).map(a=>({...a,planned_altitude_m:null,feasibility:'a_verifier',feasibility_notes:'',topo_mode:'topo_drone'}));error=fallback.error}
  if(error){setMessage(error.message);return}
  const rows=(data??[]) as Affaire[]
  const {data:topo}=await supabase.rpc('topo_project_catalog')
  const delegated=(topo??[]).filter((p:FieldProject)=>p.organization_id===org&&!rows.some(a=>a.id===p.id))
  setAffaires([...rows,...delegated.map((p:FieldProject)=>({...p,client:'',topo_access_only:true}))])
 },[org])
 const loadRequests=useCallback(async()=>{if(!supabase||adminOrgIds.length===0){setRequests([]);return}let {data,error}=await supabase.from('affaires').select('id,reference,title,commune,client,status,organization_id,selected_aircraft_id,planned_altitude_m,feasibility,feasibility_notes').in('organization_id',adminOrgIds).eq('status','a_chiffrer').neq('topo_mode','topo_only').order('created_at',{ascending:false});if(error&&(/planned_altitude_m|feasibility|schema cache/i).test(error.message)){const fallback=await supabase.from('affaires').select('id,reference,title,commune,client,status,organization_id,selected_aircraft_id').in('organization_id',adminOrgIds).eq('status','a_chiffrer').order('created_at',{ascending:false});data=(fallback.data??[]).map(a=>({...a,planned_altitude_m:null,feasibility:'a_verifier',feasibility_notes:''}));error=fallback.error}if(error){setMessage(error.message);return}setRequests((data??[]) as Affaire[])},[adminOrgIds])
 useEffect(()=>{if(!supabase||!user)return;supabase.from('memberships').select('organization_id,role').eq('user_id',user.id).eq('active',true).then(({data,error})=>{if(error){setMessage(error.message);return}setAdminOrgIds((data??[]).filter(m=>m.role==='admin').map(m=>m.organization_id))})},[user])
 useEffect(()=>{void loadRequests()},[loadRequests])
 const loadCatalog=useCallback(async()=>{if(!supabase||!org)return;const {data,error}=await supabase.from('aircraft_catalog').select('id,organization_id,registration,model').in('organization_id',adminOrgIds.length?adminOrgIds:[org]).eq('active',true).order('model');if(error){setMessage(error.message);return}setCatalog((data??[]) as Aircraft[])},[org,adminOrgIds])
 useEffect(()=>{void loadCatalog()},[loadCatalog])
 useEffect(()=>{setFleetOrg(prev=>adminOrgIds.includes(prev)?prev:(adminOrgIds[0]??''))},[adminOrgIds])
 async function addAircraft(e:React.FormEvent){e.preventDefault();if(!supabase||!adminOrgIds.includes(fleetOrg))return;setFleetBusy(true);const {error}=await supabase.rpc('admin_save_aircraft',{p_org:fleetOrg,p_registration:aircraftRegistration.trim(),p_model:aircraftModel.trim()});setFleetBusy(false);if(error){setMessage(error.message);return}setAircraftRegistration('');setAircraftModel('');setMessage('Aéronef ajouté au parc');await loadCatalog()}
 async function disableAircraft(aircraft:Aircraft){if(!supabase||!confirm('Désactiver cet aéronef pour les prochaines missions ?'))return;const {error}=await supabase.rpc('admin_set_aircraft_active',{p_aircraft:aircraft.id,p_active:false});if(error){setMessage(error.message);return}setMessage('Aéronef désactivé');await loadCatalog()}
 async function submitRequest(){if(!supabase||!selected||selectedIsAdmin)return;const {error}=await supabase.rpc('submit_affaire_request',{p_affaire:selected.id});if(error){setMessage(error.message);return}setMessage('Demande transmise à l’administrateur');setSelected({...selected,status:'a_chiffrer'});await Promise.all([loadAffaires(),loadRequests()])}
 async function saveTechnicalReview(approve:boolean){if(!supabase||!selected||!selectedIsAdmin)return
  const altitude=reviewAltitude.trim()?Number(reviewAltitude):null
  if(altitude!==null&&(!Number.isFinite(altitude)||altitude<=0||altitude>1000)){setMessage('Altitude invalide : saisis une valeur entre 0 et 1 000 m.');return}
  if(!multiAircraftReady&&reviewAircraftIds.length>1){setMessage('La multi-sélection nécessite la migration Supabase 014. Aucune modification enregistrée.');return}
  if(approve&&(!reviewAircraftIds.length||!altitude||reviewFeasibility!=='faisable')){setMessage('Pour valider : sélectionne un aéronef, précise une altitude et indique « Faisable ».');return}
  setApprovalBusy(true)
  const {error}=await supabase.rpc('admin_review_affaire',{p_affaire:selected.id,p_aircraft:reviewAircraftIds[0]||null,p_altitude_m:altitude,p_feasibility:reviewFeasibility,p_notes:reviewNotes,p_approve:approve})
  if(error){setApprovalBusy(false);setMessage(error.message);return}
  if(multiAircraftReady){
   const {error:multiError}=await supabase.rpc('admin_set_mission_aircraft',{p_affaire:selected.id,p_aircraft_ids:reviewAircraftIds})
   if(multiError){setApprovalBusy(false);setMessage('Affectation multiple non enregistrée : '+multiError.message);return}
  }
  setApprovalBusy(false)
  const updated={...selected,selected_aircraft_id:reviewAircraftIds[0]||null,planned_altitude_m:altitude,feasibility:reviewFeasibility,feasibility_notes:reviewNotes,status:approve?'a_preparer':selected.status}
  setSelected(updated)
  setMessage(approve?'Mission validée — aéronefs et altitude enregistrés.':'Analyse technique et aéronefs enregistrés.')
  await Promise.all([loadRequests(),loadAffaires()])
 }
 function openAdminRequest(request:Affaire){setView('requests');setOrg(request.organization_id);setSelected(request);setMessage('')}
 function openTopo(id:string,manage=false){setTopoEntry({id,manage});setSelected(null);setView('topo')}
 async function setMode(affaire:Affaire,mode:SurveyMode){
  if(!supabase||!adminOrgIds.includes(affaire.organization_id))return
  const {error}=await supabase.rpc('admin_set_topo_mode',{p_affaire:affaire.id,p_mode:mode})
  if(error){setMessage(error.message);return}
  if(mode==='topo_only')openTopo(affaire.id,true)
  else setSelected(current=>current?.id===affaire.id?{...current,topo_mode:mode}:current)
  await Promise.all([loadAffaires(),loadRequests()])
 }
 function openDashboardAffaire(affaire:DashboardAffaire){setView('active');setOrg(affaire.organization_id);setSelected(affaire);setMessage('')}

 const missionGeometryRequest=useRef(0)
 const loadZones=useCallback(async()=>{
  const requestId=++missionGeometryRequest.current
  if(!supabase||!selected)return
  const p_affaire=selected.id
  const [surfaces,tracks]=await Promise.all([
   supabase.rpc('get_affaire_zones_geojson',{p_affaire}),
   supabase.rpc('get_affaire_flight_tracks',{p_affaire}),
  ])
  if(requestId!==missionGeometryRequest.current)return
  if(surfaces.error)setMessage('Lecture des emprises · '+surfaces.error.message)
  if(tracks.error&&!/PGRST202|42883|not found|schema cache/i.test(tracks.error.message))setMessage('Lecture des trajets · '+tracks.error.message)
  setZoneData({affaireId:p_affaire,zones:[...(Array.isArray(surfaces.data)?surfaces.data as ZoneJson[]:[]),...(Array.isArray(tracks.data)?tracks.data as ZoneJson[]:[])]})
 },[selected])
 useEffect(()=>{void loadOrgs()},[loadOrgs])
 useEffect(()=>{void loadAffaires()},[loadAffaires])
 useEffect(()=>{void loadZones();setCurrentMission('');setEstimate(null);setTab('map')},[loadZones])
 useEffect(()=>{setTemplate(missionBrand)},[selected?.id,missionBrand])
 useEffect(()=>{setZoneFocus(null);setMultiAircraftReady(false);setAircraftSelectorOpen(false);setReviewAircraftIds(selected?.selected_aircraft_id?[selected.selected_aircraft_id]:[]);setReviewAltitude(selected?.planned_altitude_m==null?'':String(selected.planned_altitude_m));setReviewFeasibility(selected?.feasibility??'a_verifier');setReviewNotes(selected?.feasibility_notes??'')},[selected?.id])
 useEffect(()=>{if(!supabase||!org)return;supabase.from('pricing_rules').select('*').eq('organization_id',org).eq('active',true).maybeSingle().then(({data})=>{if(data)setPricing({gcp:String(data.gcp_per_ha),minimum:String(data.min_gcp_per_mission),lidar:String(data.lidar_eur_ha),photo:String(data.photogrammetrie_eur_ha),gcpprice:String(data.gcp_eur_unit),mob:String(data.amene_repli_eur),setup:String(data.setup_eur),processing:String(data.processing_eur_ha)})})},[org])
 useEffect(()=>{
  if(!supabase||!selected?.id)return
  let active=true
  // Optional V3 column: legacy missions continue working until migration 014.
  void supabase.from('affaires').select('selected_aircraft_ids').eq('id',selected.id).maybeSingle().then(({data,error})=>{
    if(!active)return
    setMultiAircraftReady(!error)
    if(!error&&Array.isArray(data?.selected_aircraft_ids)&&data.selected_aircraft_ids.length){
      setReviewAircraftIds(data.selected_aircraft_ids as string[])
      
    }
  })
  return()=>{active=false}
 },[selected?.id])
 function toggleReviewAircraft(id:string){
  setReviewAircraftIds(current=>{
   const next=current.includes(id)?current.filter(x=>x!==id):[...current,id]
   return next
  })
 }
 useEffect(()=>{
  if(!supabase||!org||!user)return
  supabase.from('memberships').select('role').eq('organization_id',org).eq('user_id',user.id).eq('active',true)
  .then(({data})=>setIsAdmin(Boolean(data?.some(r=>r.role==='admin'))))
 },[org,user])
 useEffect(()=>{if(!supabase||!org)return;setKmRate('0.55');supabase.from('app_settings').select('setting_value').eq('organization_id',org).eq('setting_key','km_rate_eur').maybeSingle().then(({data})=>{if(data&&Number.isFinite(Number(data.setting_value)))setKmRate(String(data.setting_value))})},[org])
 async function saveKmRate(){if(!supabase||!org||!isAdmin)return;const rate=Number(kmRate);if(!Number.isFinite(rate)||rate<0||rate>10){setMessage('Tarif kilométrique invalide.');return}const {error}=await supabase.rpc('admin_set_km_rate',{p_org:org,p_rate:rate});setMessage(error?.message??'Tarif kilométrique enregistré pour cette organisation. Actualise le devis pour le reprendre.')}
 async function savePrices(){
  if(!supabase||!org||!isAdmin||pricingBusy)return
  setPricingBusy(true);setPricingFeedback('')
  try{
   const p=pricing
   const {error}=await supabase.rpc('admin_publish_pricing',{p_org:org,p_gcp_per_ha:Number(p.gcp),p_min_gcp:Number(p.minimum),p_lidar:Number(p.lidar),p_photo:Number(p.photo),p_gcp_unit:Number(p.gcpprice),p_mobilisation:Number(p.mob),p_setup:Number(p.setup),p_processing:Number(p.processing)})
   if(error)throw error
   setPricingFeedback('✓ Barème publié et enregistré dans Supabase le '+new Date().toLocaleString('fr-FR')+'. Les nouveaux chiffrages utiliseront cette version.')
  }catch(e){setPricingFeedback('Échec de publication : '+(e instanceof Error?e.message:'Erreur inconnue'))}
  finally{setPricingBusy(false)}
 }
 async function calculateEstimate(){
  if(!supabase||!selected)return
  try{
   let missionId=currentMission
   if(!missionId){const {data,error}=await supabase.rpc('create_affaire_mission',{p_affaire:selected.id,p_title:'Estimation — '+selected.reference});if(error)throw error;missionId=data;setCurrentMission(missionId)}
   const {data:id,error}=await supabase.rpc('create_mission_estimate',{p_mission:missionId});if(error)throw error
   const {data:details,error:readError}=await supabase.from('estimates').select('total_ht,gcp_count,surface_ha').eq('id',id).single();if(readError)throw readError
   setEstimate(details);setEstimateRevision(r=>r+1);setMessage('Estimation enregistrée et figée en base')
  }catch(e){setMessage(e instanceof Error?e.message:'Erreur de calcul')}
 }
 async function deleteZone(id:string){if(!supabase||!confirm('Supprimer cette zone ou ce trajet ?'))return;const line=zones.find(z=>z.id===id)?.geometry.type==='LineString';const {error}=line?await supabase.rpc('delete_flight_track',{p_track:id}):await supabase.rpc('delete_affaire_zone',{p_zone:id});setMessage(error?.message??'Zone supprimée');if(!error)await loadZones()}
 async function login(e:React.FormEvent){e.preventDefault();if(!supabase)return;const {error}=await supabase.auth.signInWithPassword({email,password});if(!error){setShowLoginPassword(false);setPassword('')}setMessage(error?.message??'Connexion réussie')}
 async function resetPassword(){if(!supabase)return;if(!email.trim()){setMessage('Renseigne ton adresse e-mail avant de demander un lien.');return}const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:window.location.origin+import.meta.env.BASE_URL});setMessage(error?.message??'Si un compte existe pour cette adresse, un courriel de réinitialisation sera envoyé.')}
 async function setAccountPassword(e:React.FormEvent){e.preventDefault();if(!supabase)return;if(newPassword.length<12){setMessage('Utilise un mot de passe d’au moins 12 caractères.');return}if(newPassword!==confirmPassword){setMessage('Les deux mots de passe sont différents.');return}const {error}=await supabase.auth.updateUser({password:newPassword});if(error){setMessage(error.message);return}setNewPassword('');setConfirmPassword('');setSettingPassword(false);setMessage('Mot de passe défini. Ton compte est prêt.')}
 function fillDaylightHours(){
  const coords=centerOfMission(zones)
  if(!coords){setMessage('Ajoute une emprise ou un tracé pour calculer les heures solaires à cet endroit.');return}
  const startDay=flightStart.slice(0,10)||new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const endDay=flightEnd.slice(0,10)||startDay
  const morning=solarEvents(startDay,coords),evening=solarEvents(endDay,coords)
  if(!morning||!evening){setMessage('Impossible de calculer les heures de lever/coucher pour cette période.');return}
  setFlightStart(morning.sunrise);setFlightEnd(evening.sunset)
  setNightFlight(false)
  setMessage('Plage de jour renseignée automatiquement selon les coordonnées de la mission. Les heures restent modifiables.')
 }
 async function createAffaire(e:React.FormEvent){
  e.preventDefault();if(!supabase||!user||!org)return
  const adminResult=canCreateForOthers?await supabase.rpc('admin_create_survey_affaire',{
   p_org:org,p_ref:reference,p_title:title,p_client:client,p_commune:commune,p_mode:createMode,p_user:assignee||null
  }):null
  const {error}=adminResult??await supabase.from('affaires').insert({organization_id:org,reference,title,client,commune,owner_id:user.id})
  if(error){setMessage(error.message);return}
  setReference('');setTitle('');setClient('');setCommune('');setShowNewAffaire(false);setMessage(canCreateForOthers?'Affaire enregistrée · '+modeLabel(createMode):'Affaire créée en brouillon.');await loadAffaires()
  if(adminResult?.data&&createMode==='topo_only')openTopo(adminResult.data,true)
 }
 async function changeStatus(status:'archivee'|'supprimee'|'brouillon'){
  if(!supabase||!selected)return
  if(status==='supprimee'&&!confirm('Déplacer cette affaire dans la corbeille ?'))return
  const {error}=await supabase.rpc('admin_set_affaire_status',{p_affaire:selected.id,p_status:status})
  if(error){setMessage(error.message);return}
  setSelected(null);await loadAffaires()
 }
 async function restoreTrashedAffaire(a:Affaire){if(!supabase||!adminOrgIds.includes(a.organization_id))return;const {error}=await supabase.rpc('admin_set_affaire_status',{p_affaire:a.id,p_status:'brouillon'});if(error){setMessage(error.message);return}setMessage('Affaire restaurée dans les dossiers actifs.');setSelected(null);await loadAffaires()}
 async function permanentlyDeleteAffaire(a:Affaire){if(!supabase||!adminOrgIds.includes(a.organization_id))return;if(!window.confirm(`Supprimer définitivement « ${a.reference} — ${a.title} » ? Toutes ses emprises et estimations seront perdues.`))return;const typed=window.prompt(`Pour confirmer la suppression irréversible, saisis : ${a.reference}`);if(typed!==a.reference){setMessage('Suppression annulée : référence non confirmée.');return}const {error}=await supabase.rpc('admin_purge_trashed_affaire',{p_affaire:a.id});if(error){setMessage(error.message);return}setMessage('Affaire supprimée définitivement.');setSelected(null);await loadAffaires()}
 async function emptyTrash(){if(!supabase||!org||!adminOrgIds.includes(org))return;const count=affaires.filter(a=>a.status==='supprimee').length;if(!count)return;const orgName=orgs.find(o=>o.id===org)?.name??'cette organisation';if(!window.confirm(`Vider la corbeille de ${orgName} ? ${count} affaire(s) et leurs emprises seront supprimées définitivement.`))return;const typed=window.prompt(`Pour confirmer cette opération irréversible, écris exactement : VIDER`);if(typed!=='VIDER'){setMessage('Vidage annulé.');return}const {data,error}=await supabase.rpc('admin_empty_trash',{p_org:org});if(error){setMessage(error.message);return}setMessage(`Corbeille vidée : ${data??count} affaire(s) supprimée(s) définitivement.`);setSelected(null);await loadAffaires()}
 if(!isConfigured)return <div className="auth-page"><div className="auth-box"><h1>EMPRISES</h1><p>Configuration Supabase absente.</p><code>Copie .env.example dans .env puis renseigne VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY</code></div></div>
 if(settingPassword)return <div className="auth-page"><form onSubmit={setAccountPassword} className="auth-box"><img className="auth-app-icon" src={`${import.meta.env.BASE_URL}emprises-icon.svg`} alt="Icône EMPRISES"/><span className="eyebrow">RHOTOR SOLUTIONS</span><h1>EMPRISES</h1><p>Définir mon mot de passe</p><label>Nouveau mot de passe (12 caractères minimum)<input type="password" autoComplete="new-password" required minLength={12} value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label><label>Confirmer le mot de passe<input type="password" autoComplete="new-password" required minLength={12} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></label><button type="submit">Enregistrer le mot de passe <ArrowRight size={16}/></button>{message&&<p className="hint">{message}</p>}</form></div>
 if(!user)return <div className="auth-page"><form onSubmit={login} className="auth-box"><img className="auth-app-icon" src={`${import.meta.env.BASE_URL}emprises-icon.svg`} alt="Icône EMPRISES"/><span className="eyebrow">RHOTOR SOLUTIONS</span><h1>EMPRISES</h1><p>Connexion à votre espace missions drone</p><label>Email professionnel<input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><div className="auth-password-field"><label htmlFor="login-password">Mot de passe</label><div className="auth-password-control">
  <input id="login-password" type={showLoginPassword?'text':'password'} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/>
  <button type="button" className="ghost auth-password-toggle" aria-controls="login-password" aria-label={showLoginPassword?'Masquer le mot de passe':'Afficher le mot de passe'} title={showLoginPassword?'Masquer le mot de passe':'Afficher le mot de passe'} onClick={()=>setShowLoginPassword(visible=>!visible)}>
   {showLoginPassword?<EyeOff size={19} aria-hidden="true"/>:<Eye size={19} aria-hidden="true"/>}
  </button>
 </div></div><button>Se connecter <ArrowRight size={16}/></button><button type="button" className="ghost" onClick={resetPassword}>Mot de passe oublié ?</button>{message&&<p className="hint">{message}</p>}<p className="hint">Accès réservé aux utilisateurs invités.</p></form></div>
 return <div ref={shellRef} className={`app-shell ${naldeoTheme?'theme-naldeo':'theme-rhotor'}`}>
  <div className="ambient-field" aria-hidden="true"><div className="ambient-field-orbit ambient-field-orbit-a"/><div className="ambient-field-orbit ambient-field-orbit-b"/><div className="ambient-field-glow"/></div>
  <aside className="sidebar"><div className="brand"><img className="brand-app-icon" src={`${import.meta.env.BASE_URL}emprises-icon.svg`} alt="" aria-hidden="true"/><div><strong>EMPRISES</strong><small>{naldeoTheme?'Espace missions · NALDEO':'Espace missions · RHOTOR'}</small></div></div>
   <button type="button" className="mobile-nav-toggle ghost" onClick={()=>setMobileNav(v=>!v)} aria-expanded={mobileNav} aria-controls="app-navigation">Menu <ChevronDown size={16}/></button><nav id="app-navigation" className={mobileNav?'menu-expanded':''} aria-label="Navigation principale"><div className="nav-section-label">ESPACE DE TRAVAIL</div><button className={view==='dashboard'?'nav-active':''} onClick={()=>{setSelected(null);setView('dashboard')}}><LayoutDashboard size={18}/> Tableau de bord</button><button className={view==='active'?'nav-active':''} onClick={()=>{setSelected(null);setView('active')}}><FolderOpen size={18}/> Mes affaires</button><button className={view==='topo'?'nav-active':''} onClick={()=>{setSelected(null);setTopoEntry(null);setView('topo')}}><Ruler size={18}/> TOPO</button><button className={view==='viewer'?'nav-active':''} onClick={()=>{setSelected(null);setMobileNav(false);setView('viewer')}}><Box size={18}/> VIEWER</button>{isAnyAdmin&&<><div className="nav-section-label">ADMINISTRATION</div><button className={view==='requests'?'nav-active':''} onClick={()=>{setSelected(null);setView('requests')}}><Shield size={18}/> Demandes en attente <span className="request-count">{requests.length}</span></button><button className={view==='fleet'?'nav-active':''} onClick={()=>{setSelected(null);setView('fleet')}}><MapPinned size={18}/> Parc aéronefs</button><button className={view==='users'?'nav-active':''} onClick={()=>{setSelected(null);setView('users')}}><Shield size={18}/> Utilisateurs</button></>}<div className="nav-section-label">DOSSIERS</div><button className={view==='archive'?'nav-active':''} onClick={()=>{setSelected(null);setView('archive')}}><Archive size={18}/> Archives</button>{isAnyAdmin&&<button className={view==='trash'?'nav-active':''} onClick={()=>{setSelected(null);setView('trash')}}><Trash2 size={18}/> Corbeille</button>}</nav>
   <div className="sidebar-bottom"><div className="sidebar-user"><span className="sidebar-avatar">{(user.email??'U').slice(0,1).toUpperCase()}</span><div><strong>Mon espace</strong><small>{user.email}</small></div></div><button onClick={()=>supabase?.auth.signOut()}><LogOut size={16}/> Déconnexion</button></div>
  </aside>
  <main className="content"><header className="top"><div className="top-title"><span className="eyebrow">{naldeoTheme?'NALDEO · GESTION DES MISSIONS DRONE':'RHOTOR SOLUTIONS · GESTION DES MISSIONS DRONE'}</span><h1>{selected?selected.reference+' · '+selected.title:view==='dashboard'?'Tableau de bord':view==='viewer'?'Viewer':view==='requests'?'Demandes en attente':view==='fleet'?'Parc aéronefs':view==='users'?'Administration · Utilisateurs':view==='archive'?'Archives':view==='trash'?'Corbeille':'Mes affaires'}</h1></div><div className="top-actions"><span className="top-context"><Plane size={15}/> Centre de mission</span><select value={org} onChange={e=>setOrg(e.target.value)} aria-label="Organisation">{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></div></header>
   {message&&<p className={'notice app-toast '+(/erreur|error|impossible|non autoris|permission|refus|échec/i.test(message)?'app-toast-error':'app-toast-success')} role="status">{message}<button aria-label="Fermer la notification" onClick={()=>setMessage('')}>×</button></p>}
   {!selected&&view==='dashboard'?<MissionDashboard orgs={orgs} adminOrgIds={adminOrgIds} onOpen={openDashboardAffaire} onRequests={()=>{setSelected(null);setView('requests')}} onAffaires={()=>{setSelected(null);setView('active')}}/>
   :!selected&&view==='users'&&isAnyAdmin?<UserAdministration organizations={orgs} adminOrgIds={adminOrgIds} currentUserId={user.id}/>
   :!selected&&view==='viewer'?<Suspense fallback={<p role="status">Chargement du Viewer…</p>}><ViewerWorkspace key={user.id} userId={user.id} orgId={org} topoProjects={affaires} adminOrgIds={adminOrgIds}/></Suspense>
   :!selected&&view==='topo'?<TopoWorkspace key={topoEntry?.id??'all'} affaires={affaires} userId={user.id} adminOrgIds={adminOrgIds} organizations={orgs} initialProjectId={topoEntry?.id} startInControl={topoEntry?.manage} onExit={()=>{setTopoEntry(null);setView('active');void loadAffaires()}}/>
    :!selected&&view==='fleet'&&isAnyAdmin?<section className="panel fleet-workspace"><div className="module-intro module-intro-fleet"><span className="section-overline">ÉQUIPEMENT · FLOTTE UAS</span><h2>La flotte, sous contrôle.</h2><p>Un parc partagé, des immatriculations à jour et les bons aéronefs disponibles pour chaque mission.</p><span className="module-intro-detail"><Plane size={15}/>{catalog.length} aéronef{catalog.length>1?'s':''} disponible{catalog.length>1?'s':''} dans le catalogue</span></div><div className="panel-head"><h3>Appareils et immatriculations</h3><span className="hint">Administration des modèles et numéros UAS</span></div><p className="hint">Chaque drone est rattaché à son organisation. Seul un administrateur peut compléter ce catalogue et attribuer un aéronef à une mission.</p><div className="fleet-grid"><div className="fleet-list">{adminOrgIds.flatMap(orgId=>catalog.filter(x=>x.organization_id===orgId).map(a=><div className="fleet-item" key={a.id}><div><strong>{a.model}</strong><small>{a.registration} · {(orgs.find(o=>o.id===a.organization_id)?.name??'Organisation').replace(/^RHOTOR SOLUTIONS$/i,'RHOTOR')}</small></div><button className="ghost" onClick={()=>void disableAircraft(a)}>Désactiver</button></div>))}</div><form className="new-form fleet-form" onSubmit={addAircraft}><h3>Ajouter un aéronef</h3><label>Organisation<select required value={fleetOrg} onChange={e=>setFleetOrg(e.target.value)}>{adminOrgIds.map(id=><option value={id} key={id}>{orgs.find(o=>o.id===id)?.name??id}</option>)}</select></label><label>Modèle<input required value={aircraftModel} onChange={e=>setAircraftModel(e.target.value)} placeholder="Ex. DJI Matrice 4E"/></label><label>Numéro d’enregistrement UAS<input required value={aircraftRegistration} onChange={e=>setAircraftRegistration(e.target.value)} placeholder="UAS-FR-…"/></label><button disabled={fleetBusy||!fleetOrg}>Ajouter au parc</button></form></div></section>
   :!selected&&view==='requests'&&isAnyAdmin?<section className="panel requests-workspace"><div className="module-intro module-intro-requests"><span className="section-overline">ADMINISTRATION · VALIDATION</span><h2>Décider avec une vue claire.</h2><p>Retrouvez les demandes des équipes, examinez les périmètres et prenez les décisions de validation.</p><span className="module-intro-detail"><Shield size={15}/>{requests.length} demande{requests.length>1?'s':''} en attente</span></div><div className="panel-head"><h3>Dossiers à examiner</h3><span className="hint">{requests.length} dossier(s) à traiter</span></div>{requests.length===0&&<p className="hint">Aucune demande en attente. Les affaires apparaissent ici lorsqu'un chargé d'affaires les transmet.</p>}<div className="request-list">{requests.map(request=><div className="request-card" key={request.id}><div><span className="eyebrow">{orgs.find(o=>o.id===request.organization_id)?.name??'Organisation'}</span><h3>{request.reference} · {request.title}</h3><p className="hint">{request.commune||'Commune non renseignée'} · {request.client||'Client non renseigné'}</p></div><button className="request-open" onClick={()=>openAdminRequest(request)}>Examiner la mission et ses emprises <ArrowRight size={16}/></button></div>)}</div></section>
   :!selected&&view==='trash'&&isAnyAdmin?<section className="panel trash-panel"><div className="module-intro module-intro-trash"><span className="section-overline">ADMINISTRATION · CONSERVATION</span><h2>Une seconde chance pour vos dossiers.</h2><p>Restaurez une affaire supprimée par erreur avant toute suppression définitive.</p></div><div className="panel-head"><div><h3><Trash2 size={19}/> Corbeille</h3><p className="hint">Affaires supprimées de {orgs.find(o=>o.id===org)?.name??'l’organisation'} · récupérables tant qu’elles ne sont pas effacées définitivement.</p></div><button className="danger" disabled={!adminOrgIds.includes(org)||!affaires.some(a=>a.status==='supprimee')} onClick={()=>void emptyTrash()}><Trash2 size={15}/> Vider la corbeille</button></div><div className="trash-list">{affaires.filter(a=>a.status==='supprimee').map(a=><div key={a.id} className="trash-row"><div className="trash-row-info"><strong>{a.reference} · {a.title}</strong><small>{a.commune||'Commune non renseignée'} · Dans la corbeille</small></div><div className="trash-actions"><button className="ghost" onClick={()=>void restoreTrashedAffaire(a)}>Restaurer</button><button className="danger" onClick={()=>void permanentlyDeleteAffaire(a)}>Supprimer définitivement</button></div></div>)}{!affaires.some(a=>a.status==='supprimee')&&<p className="hint">La corbeille est vide.</p>}</div></section>
   :!selected?<div className="affaires-workspace">
    <section className="workspace-heading"><div><span className="workspace-kicker"><FolderOpen size={15}/> ESPACE DOSSIERS</span><h2>{view==='archive'?'Archives des missions':'Toutes vos affaires'}</h2><p>{view==='archive'?'Retrouvez les dossiers terminés ou archivés.':'Recherchez une affaire, suivez son statut et préparez une nouvelle mission depuis un seul endroit.'}</p></div>
      {view==='active'&&<button className="workspace-create" onClick={()=>setShowNewAffaire(v=>!v)}><Plus size={18}/>{showNewAffaire?'Fermer le formulaire':'Nouvelle affaire'}</button>}</section>
    {view==='active'&&showNewAffaire&&<section className="panel affair-create-card"><div className="panel-head"><div><span className="section-overline">CRÉATION DE DOSSIER</span><h3><Plus size={18}/> Nouvelle affaire</h3><p className="hint">Les informations pourront être complétées ensuite dans la mission.</p></div><button type="button" className="icon-action" aria-label="Fermer le formulaire" onClick={()=>setShowNewAffaire(false)}>×</button></div><form onSubmit={createAffaire} className="new-form affair-create-form"><label>Référence de l'affaire<input required value={reference} onChange={e=>setReference(e.target.value)} placeholder="A26045"/></label><label>Nom du projet<input required value={title} onChange={e=>setTitle(e.target.value)} placeholder="Relevé topographique"/></label><label>Client<input value={client} onChange={e=>setClient(e.target.value)} placeholder="Nom du client"/></label><label>Commune<input value={commune} onChange={e=>setCommune(e.target.value)} placeholder="Commune du projet"/></label>{canCreateForOthers&&<><div className="affair-mode-field"><span>Mode de l’affaire</span><SurveyModeSwitch mode={createMode} onChange={setCreateMode}/></div>
      <label>Affecter à<select value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">Moi-même</option>{eligible.filter(p=>p.user_id!==user.id).map(p=><option key={p.user_id} value={p.user_id}>{[p.first_name,p.last_name].filter(Boolean).join(' ')||p.email}</option>)}</select></label></>}
      <button className="create-submit">Créer le dossier <ArrowRight size={17}/></button></form></section>}
    <section className="panel affair-browser">
      <div className="panel-head"><div><span className="section-overline">PORTEFEUILLE DE MISSIONS</span><h3>{view==='archive'?'Affaires archivées':'Affaires actives'}</h3></div><span className="section-count">{visibleAffaires.length} résultat{visibleAffaires.length>1?'s':''}</span></div>
      <div className="affair-filters"><label className="affair-search"><Search size={18}/><input aria-label="Rechercher une affaire" value={affaireSearch} onChange={e=>setAffaireSearch(e.target.value)} placeholder="Rechercher une référence, un projet, un client, une commune…"/></label>
        <label className="affair-filter-select"><SlidersHorizontal size={16}/><select aria-label="Filtrer par statut" value={affaireFilter} onChange={e=>setAffaireFilter(e.target.value)}><option value="all">Tous les statuts</option><option value="brouillon">Brouillon</option><option value="a_chiffrer">En attente de validation</option><option value="a_preparer">À préparer</option><option value="en_cours">En cours</option><option value="realisee">Réalisée</option><option value="archivee">Archivée</option></select></label>
        {(affaireFilter!=='all'||affaireSearch)&&<button className="clear-filters" onClick={()=>{setAffaireFilter('all');setAffaireSearch('')}}><RotateCcw size={14}/> Effacer</button>}</div>
      <div className="affair-list">{visibleAffaires.map(a=><button className="affair-card" key={a.id} onClick={()=>{if((a.topo_mode==='topo_only'||a.topo_access_only)&&!['archivee','supprimee'].includes(a.status))openTopo(a.id);else setSelected(a);setShowNewAffaire(false)}}><span className="affair-card-icon"><MapPinned size={20}/></span><span className="affair-card-main"><small className="affair-card-ref">{a.reference} <span>·</span> {orgs.find(o=>o.id===a.organization_id)?.name??'Organisation'}{a.topo_mode==='topo_only'?' · TOPO seul':''}</small><strong>{a.title}</strong><span className="affair-card-meta"><span><MapPin size={13}/>{a.commune||'Commune non renseignée'}</span><span>{a.client||'Client non renseigné'}</span></span></span><span className={'status status-'+missionStatusTone(a.status)}>{missionStatusLabel(a.status)}</span><ChevronRight size={19} className="affair-card-arrow"/></button>)}</div>
      {visibleAffaires.length===0&&<div className="workspace-empty"><span className="empty-visual"><FolderOpen size={29}/></span><h3>{affaireSearch||affaireFilter!=='all'?'Aucune affaire ne correspond à la recherche':'Aucune affaire dans cette catégorie'}</h3><p>{affaireSearch||affaireFilter!=='all'?'Modifie les critères ou réinitialise les filtres.':'Les dossiers correspondant à cet espace apparaîtront ici.'}</p>{(affaireSearch||affaireFilter!=='all')&&<button className="ghost" onClick={()=>{setAffaireFilter('all');setAffaireSearch('')}}>Réinitialiser les filtres</button>}</div>}
    </section>
   </div>
    : selected.topo_mode==='topo_only'?<section className="panel detail">
     <div className="detail-top"><button className="ghost" onClick={()=>setSelected(null)}>← Retour</button><span className="status">{missionStatusLabel(selected.status)}</span></div>
     <h3>{selected.reference} · {selected.title}</h3>
     <p className="hint">TOPO seul</p>
     {selectedIsAdmin&&<button type="button" onClick={()=>void changeStatus('brouillon')}>Restaurer l’affaire</button>}
    </section>
    : <div className="detail mission-workspace"><div className="detail-top"><button className="ghost" onClick={()=>setSelected(null)}>← {view==='requests'?'Demandes en attente':'Retour'}</button><span className={'status status-'+missionStatusTone(selected.status)}>{missionStatusLabel(selected.status)}</span>{isAdmin&&<div className="admin-actions"><Shield size={16}/>{selected.status==='archivee'||selected.status==='supprimee'?<button onClick={()=>changeStatus('brouillon')}>Restaurer</button>:<button onClick={()=>changeStatus('archivee')}><Archive size={15}/> Archiver</button>}{selected.status!=='supprimee'&&<button className="danger" onClick={()=>changeStatus('supprimee')}><Trash2 size={15}/> Corbeille</button>}</div>}</div>
      <div className="mission-context"><span className="section-overline">DOSSIER DE MISSION</span><div className="mission-context-row"><div><h2>{selected.title}</h2><p><MapPin size={14}/>{selected.commune||'Commune non renseignée'} <span>·</span> {selected.client||'Client non renseigné'} <span>·</span> {selectedOrgName}</p></div><div className="mission-context-code">{selected.reference}</div></div><div className="mission-context-stats"><span><MapPinned size={15}/><strong>{zones.length}</strong> emprise{zones.length>1?'s':''}</span><span><Plane size={15}/><strong>{activeAircraft.length}</strong> aéronef{activeAircraft.length>1?'s':''}</span><span><span className={'context-status-dot status-dot-'+missionStatusTone(selected.status)}/>{missionStatusLabel(selected.status)}</span></div></div>
      <div className="affair-module-bar"><button className="ghost" onClick={()=>openTopo(selected.id,selectedIsAdmin)}><Ruler size={17}/> {selectedIsAdmin?'Gérer le chantier TOPO':'Ouvrir TOPO'}</button>
      {selectedIsAdmin&&<SurveyModeSwitch mode={selected.topo_mode??'topo_drone'} onChange={mode=>void setMode(selected,mode)}/>}</div>
      <div className="buttons mission-tabs" role="tablist" aria-label="Modules de la mission"><button className={tab==='map'?'':'ghost'} onClick={()=>setTab('map')}><MapPinned size={17}/> Carte et emprises</button><button className={tab==='pricing'?'':'ghost'} onClick={()=>setTab('pricing')}><Calculator size={17}/> Chiffrage</button><button className={tab==='illiwap'?'':'ghost'} onClick={()=>setTab('illiwap')}><FileImage size={17}/> Publication Illiwap</button>{selectedIsAdmin&&<button className={tab==='admin'?'':'ghost'} onClick={()=>setTab('admin')}><Settings2 size={17}/> Barèmes administrateur</button>}</div>
      {tab==='map'&&<MissionWeather zones={zones} commune={selected.commune}/>}
      {tab==='illiwap'&&<IlliwapEditor key={selected.id} affaire={selected} zones={zones} company={orgs.find(o=>o.id===selected.organization_id)?.name.toUpperCase().includes('NALDEO')?'NALDEO':'RHOTOR'} flightStart={flightStart} flightEnd={flightEnd} canManageSharedAssets={isAnyAdmin}/>}
      {tab==='map'&&selectedIsAdmin&&selected.status!=='archivee'&&selected.status!=='supprimee'&&<section className="panel admin-flight-review"><div className="panel-head"><div><h3><Shield size={18}/> Préparation et validation administrateur</h3><p className="hint">{selectedOrgName} · Vérifie les zones, les contraintes et la faisabilité avant de valider.</p></div><span className="status">{missionStatusLabel(selected.status)}</span></div><div className="review-grid"><div className="multi-aircraft-select"><label>Aéronefs mobilisés <span className="hint">{reviewAircraftIds.length} sélectionné(s)</span></label>
 <div className="multi-aircraft-tags">{reviewAircraftIds.map(id=>{const a=catalog.find(x=>x.id===id);return <span key={id} className="aircraft-tag">{a?.model??'Aéronef'} <small>{a?.registration??''}</small><button type="button" onClick={()=>toggleReviewAircraft(id)} aria-label={'Retirer '+(a?.model??'aéronef')}>×</button></span>})}{reviewAircraftIds.length===0&&<span className="hint">Aucun aéronef choisi</span>}</div>
 <button type="button" className="ghost aircraft-chooser" onClick={()=>setAircraftSelectorOpen(v=>!v)}>{aircraftSelectorOpen?'Fermer le catalogue':'Choisir les aéronefs'} <span aria-hidden="true">⌄</span></button>
 {aircraftSelectorOpen&&<div className="aircraft-options">{catalog.filter(a=>adminOrgIds.includes(a.organization_id)).map(a=><label key={a.id} className="aircraft-option"><input type="checkbox" checked={reviewAircraftIds.includes(a.id)} onChange={()=>toggleReviewAircraft(a.id)}/><span><strong>{a.model}</strong><small>{(orgs.find(o=>o.id===a.organization_id)?.name??'Organisation').replace(/^RHOTOR SOLUTIONS$/i,'RHOTOR')} · {a.registration}</small></span></label>)}</div>}
 {!multiAircraftReady&&<p className="hint">La sélection de plusieurs aéronefs nécessite la migration Supabase V3 n° 014. Un seul aéronef fonctionne sans cette migration.</p>}
 </div><label>Altitude prévue (m AGL)<input type="number" min="1" max="1000" step="1" value={reviewAltitude} onChange={e=>setReviewAltitude(e.target.value)} placeholder="Ex. 60"/></label><label>Avis de faisabilité<select value={reviewFeasibility} onChange={e=>setReviewFeasibility(e.target.value)}><option value="a_verifier">À vérifier</option><option value="faisable">Faisable sous réserve des autorisations</option><option value="non_faisable">Non faisable en l'état</option></select></label><label>Observations techniques<textarea rows={3} maxLength={3000} value={reviewNotes} onChange={e=>setReviewNotes(e.target.value)} placeholder="Contraintes UAS, obstacles, autorisations, recommandations…"/></label></div><p className="hint">L'altitude AGL indique une hauteur au-dessus du sol, pas une altitude NGF. La faisabilité technique ne vaut pas autorisation réglementaire.</p><div className="buttons"><button disabled={approvalBusy} className="ghost" onClick={()=>void saveTechnicalReview(false)}>Enregistrer l'analyse</button>{selected.status!=='a_preparer'&&<button disabled={approvalBusy||!reviewAircraftIds.length||!reviewAltitude||reviewFeasibility!=='faisable'||zones.length===0} onClick={()=>void saveTechnicalReview(true)}>Valider la mission</button>}</div></section>}
      {tab==='map'&&<ZoneMap key={selected.id} affaireId={selected.id} zones={zones} focusRequest={zoneFocus} onFocusHandled={()=>setZoneFocus(null)} onSaved={loadZones} altitudeAgl={selected.planned_altitude_m??null} canEdit={selected.status!=='archivee'&&selected.status!=='supprimee'&&(selectedIsAdmin||selected.status==='brouillon')}/>}
      {tab==='map'&&selected.status==='brouillon'&&!selectedIsAdmin&&<section className="panel request-submit"><h3>Transmettre la demande de mission</h3><p className="hint">Après avoir enregistré les emprises, transmets ce dossier à l'administrateur. Le drone sera choisi lors de la validation.</p><button disabled={!zones.length} onClick={()=>void submitRequest()}>Envoyer la demande à l'administrateur</button></section>}
      {tab==='map'&&selected.status==='a_chiffrer'&&!selectedIsAdmin&&<p className="notice">Demande transmise — en attente de validation et d'attribution d'un drone.</p>}
      {tab==='map'&&<section className="panel mission-exports"><div className="panel-head"><div><span className="section-overline">EMPRISES & DOCUMENTS</span><h3>Zones enregistrées</h3></div><span className="hint">{zones.length} zone(s)</span></div><div className="zone-list">{zones.map(z=><div key={z.id} className="zone"><div className="zone-summary"><span>{z.name} <small>· {z.geometry.type==='LineString'?'Linéaire':z.type}</small></span><strong>{z.geometry.type==='LineString'?`${((z.length_m??0)/1000).toLocaleString('fr-FR',{maximumFractionDigits:3})} km`:`${(z.surface_m2/10000).toLocaleString('fr-FR',{maximumFractionDigits:3})} ha`}</strong>{selectedIsAdmin&&selected.status!=='archivee'&&selected.status!=='supprimee'&&<button className="ghost" onClick={()=>deleteZone(z.id)}>Supprimer</button>}</div><ZoneNavigation zone={z} onFocus={()=>setZoneFocus({affaireId:selected.id,zoneId:z.id})}/></div>)}</div><div className="buttons"><button onClick={()=>{try{exportKml(zones)}catch(error){setMessage(error instanceof Error?error.message:'Export KML impossible.')}}} disabled={!zones.length}><Download size={16}/> KML DJI Pilot</button><button onClick={()=>exportGeojson(zones)} disabled={!zones.length}><Download size={16}/> GeoJSON</button><button onClick={()=>exportProjectedDxf(zones,'EPSG:2154')} disabled={!zones.length}><Download size={16}/> DXF Lambert-93</button><button onClick={()=>exportProjectedDxf(zones,'EPSG:3945')} disabled={!zones.length}><Download size={16}/> DXF CC45</button></div><details className="export-pref export-pref-details"><summary><span><FileImage size={18}/><strong>Document cartographique Préfecture</strong><small>Dates, organisation, aéronefs et plan de la mission</small></span><ChevronRight size={18}/></summary><div className="pref-details-body"><h3>Préparer le dossier Préfecture</h3><div className="new-form"><label>En-tête / organisation{selectedIsAdmin?<select value={template} onChange={e=>setTemplate(e.target.value)}><option>RHOTOR SOLUTIONS</option><option>NALDEO</option><option>Neutre</option></select>:<input readOnly value={missionBrand==='NALDEO'?'NALDEO':'RHOTOR'} title="Organisation imposée par le dossier"/>}</label><label>Télépilote<input readOnly value="Baptiste GIRARD"/></label><label>Téléphone<input readOnly value={prefecturePhone}/></label><label>E-mail de contact<input readOnly value={prefectureEmail}/></label><label>Début de la période<input type="datetime-local" value={flightStart} onChange={e=>setFlightStart(e.target.value)}/></label><label>Fin de la période<input type="datetime-local" min={flightStart||undefined} value={flightEnd} onChange={e=>setFlightEnd(e.target.value)}/></label><label>Drone attribué<input readOnly value={activeAircraft.length?activeAircraft.map(a=>`${a.model} — ${a.registration}`).join(' · '):"En attente de validation par l’administrateur"}/></label><label>Observations<input value={notes} onChange={e=>setNotes(e.target.value)}/></label></div><div className="pref-flight-options"><button type="button" className="ghost" onClick={fillDaylightHours}>☀ Compléter avec le lever et le coucher du soleil</button><label><input type="checkbox" checked={nightFlight} onChange={e=>setNightFlight(e.target.checked)}/> Vol prévu pendant la nuit aéronautique</label>{nightFlight&&<p className="hint">Attention : un vol en nuit aéronautique peut nécessiter une dérogation distincte. La case ne vaut pas autorisation.</p>}<p className="hint">Horaires en heure locale (Europe/Paris), au format JJ-MM-AAAA HH:MM sur le document. Vous pouvez les modifier directement ci-dessus.</p></div><div className="buttons"><button disabled={!zones.length} onClick={()=>void printPrefecture(selected,zones,{name:prefectureBrand,pilot:'Baptiste GIRARD',phone:prefecturePhone,email:prefectureEmail,start:flightStart,end:flightEnd,drone:activeAircraft.map(a=>a.model).join(' · '),registration:activeAircraft.map(a=>a.registration).join(' · '),altitudeAgl:selected?.planned_altitude_m??null,feasibility:selected?.feasibility??'a_verifier',notes,nightFlight},'osm')}>PDF Préfecture (fond plan)</button><button disabled={!zones.length} onClick={()=>void printPrefecture(selected,zones,{name:prefectureBrand,pilot:'Baptiste GIRARD',phone:prefecturePhone,email:prefectureEmail,start:flightStart,end:flightEnd,drone:activeAircraft.map(a=>a.model).join(' · '),registration:activeAircraft.map(a=>a.registration).join(' · '),altitudeAgl:selected?.planned_altitude_m??null,feasibility:selected?.feasibility??'a_verifier',notes,nightFlight},'ortho')}>PDF Préfecture (orthophoto)</button></div><p className="hint">Document cartographique imprimable : utilise « Enregistrer en PDF » dans la fenêtre d'impression. Vérifier l'affichage des fonds et les contraintes aériennes avant transmission.</p></div></details></section>}
    {tab==='pricing'&&zones.some(z=>z.geometry.type!=='LineString')&&<section className="panel pricing-main-panel"><div className="section-overline">CHIFFRAGE · BASE SERVEUR</div><h3>Estimation automatique</h3><p>Les prix et la densité GCP sont imposés par l'administrateur. L'estimation est calculée et figée côté Supabase.</p><p>Surface géographique des zones : <strong>{(zones.reduce((s,z)=>s+z.surface_m2,0)/10000).toLocaleString('fr-FR',{maximumFractionDigits:3})} ha</strong> (somme indicative ; le moteur évite le double comptage des chevauchements d'un même mode d'acquisition).</p><button disabled={!zones.length||selected.status==='archivee'||selected.status==='supprimee'} onClick={calculateEstimate}>Créer le chiffrage</button>{estimate&&<div className="estimate-result"><strong>{Number(estimate.total_ht).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})} HT</strong><p>{estimate.surface_ha} ha · {estimate.gcp_count} points GCP · calcul enregistré</p></div>}</section>}
    {tab==='pricing'&&!selectedIsAdmin&&<SimpleEstimate affaire={selected} zones={zones} company={missionBrand==='NALDEO'?'NALDEO':'RHOTOR'} estimateRevision={estimateRevision}/>}
    {tab==='pricing'&&selectedIsAdmin&&<QuoteBuilder key={selected.id} affaire={selected} zones={zones} company={orgs.find(o=>o.id===selected.organization_id)?.name.toUpperCase().includes('NALDEO')?'NALDEO':'RHOTOR'} estimateRevision={estimateRevision} companyOrgIds={{RHOTOR:orgs.find(o=>o.name.toUpperCase().includes('RHOTOR'))?.id??'',NALDEO:orgs.find(o=>o.name.toUpperCase().includes('NALDEO'))?.id??''}}/>}
    {tab==='admin'&&selectedIsAdmin&&<section className="panel pricing-admin-panel"><span className="section-overline">ADMINISTRATION · TARIFICATION</span><h3>Barème administrateur</h3><p>Chaque publication crée une nouvelle version. Les anciens chiffrages restent inchangés.</p><div className="new-form">{([{key:'gcp',label:'GCP par hectare'},{key:'minimum',label:'Minimum GCP par mission'},{key:'lidar',label:'LiDAR €/ha'},{key:'photo',label:'Photogrammétrie €/ha'},{key:'gcpprice',label:'Prix / GCP (€)'},{key:'mob',label:'Amené / repli (€)'},{key:'setup',label:'Mise en place (€)'},{key:'processing',label:'Traitement €/ha'}] as const).map(item=><label key={item.key}>{item.label}<input type="number" min="0" step={item.key==='minimum'?'1':'0.01'} value={pricing[item.key]} onChange={e=>{setPricing(p=>({...p,[item.key]:e.target.value}));setPricingFeedback('')}}/></label>)}</div><button disabled={pricingBusy} onClick={()=>void savePrices()}>{pricingBusy?'Publication en cours…':'Publier un nouveau barème'}</button>{pricingFeedback&&<p className={pricingFeedback.startsWith('✓')?'pricing-feedback-success':'quote-alert'} role="status">{pricingFeedback}</p>}<div className="quote-km-admin"><label>Tarif kilométrique commercial (€ / km)<input type="number" min="0" max="10" step="0.01" value={kmRate} onChange={e=>setKmRate(e.target.value)}/></label><button onClick={()=>void saveKmRate()}>Enregistrer le tarif kilométrique</button><p className="hint">Tarif propre à l'organisation sélectionnée, par défaut 0,55 €/km. Le devis calcule distance aller × 2 × nombre d'allers-retours × tarif. Ce tarif est distinct du barème fiscal.</p></div></section>}
    </div>}
  </main>
 </div>
}
