import {TopoLayerStyle} from './TopoLayerStyle'
import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {CRS_OPTIONS,type HorizontalCrs} from '../lib/topoGeodesy'
import {parseAntennaHeight,projectDefaults,type TopoProjectConfig} from '../lib/topoMeasurement'
import type {TopoLayer} from '../lib/topoLayers'
import {SurveyModeSwitch,type SurveyMode} from './SurveyMode'

export type FieldProject={id:string;reference:string;title:string;commune:string;organization_id:string;status:string;owner_id?:string;can_manage?:boolean;configured?:boolean;topo_mode?:SurveyMode}
export type FieldOrg={id:string;name:string}
type Member={user_id:string;first_name:string;last_name:string;email:string;org_role:string;mission_role:string|null}
const roles=[['charge_affaires','Chargé d’affaires'],['etudes','Service études'],['terrain','Terrain'],['autre','Autre']]
const who=(member:Member)=>[member.first_name,member.last_name].filter(Boolean).join(' ')||member.email
const msg=(error:unknown)=>error&&typeof error==='object'&&'message' in error?String(error.message):String(error)
export function TopoProjectAdmin({project,config,organizations,isAdmin,layers,changed,onCreated}:{project:FieldProject|undefined;
 config:TopoProjectConfig|null;organizations:FieldOrg[];isAdmin:boolean;layers:TopoLayer[];
 changed:()=>void;onCreated:(id:string)=>void
}){
 const [draft,setDraft]=useState({...projectDefaults,...config})
 const [antennaInput,setAntennaInput]=useState(String(config?.antenna_height_m??projectDefaults.antenna_height_m))
 const antennaHeight=parseAntennaHeight(antennaInput)
 const [org,setOrg]=useState(organizations[0]?.id??'')
 const [members,setMembers]=useState<Member[]>([])
 const [operator,setOperator]=useState('')
 const [role,setRole]=useState('terrain')
 const [manager,setManager]=useState(project?.owner_id??'')
 const [busy,setBusy]=useState(false)
 const [newMode,setNewMode]=useState<SurveyMode>('topo_drone')
 const [status,setStatus]=useState('')
 const [sourceCrs,setSourceCrs]=useState<HorizontalCrs>(draft.crs)
 const [reload,setReload]=useState(0)
 const canManage=isAdmin||Boolean(project?.can_manage)
 useEffect(()=>{if(!organizations.some(item=>item.id===org))setOrg(organizations[0]?.id??'')},[organizations,org])
 useEffect(()=>{
  setDraft({...projectDefaults,...config})
  setAntennaInput(String(config?.antenna_height_m??projectDefaults.antenna_height_m))
  setSourceCrs(config?.crs??projectDefaults.crs)
 },[config])
 useEffect(()=>{setManager(project?.owner_id??'');setOperator('');setMembers([])},[project?.id,project?.owner_id])
 useEffect(()=>{
  let alive=true
  if(project&&canManage)void supabase?.rpc('topo_project_members',{p_id:project.id}).then(({data,error})=>{
   if(alive){if(error)setStatus(error.message);else setMembers(data??[])}
  })
  return()=>{alive=false}
 },[project?.id,canManage,reload])
 const exercise=async(action:()=>Promise<void>,success:string)=>{
  setBusy(true);setStatus('')
  try{await action();setStatus(success);setReload(t=>t+1)}
  catch(e){setStatus(msg(e))}
  finally{setBusy(false)}
 }
 async function create(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  const form=new FormData(event.currentTarget)
  await exercise(async()=>{
   if(!supabase||!org)return
   const {data,error}=await supabase.rpc('admin_create_survey_affaire',{p_org:org,p_ref:form.get('reference'),p_title:form.get('title'),p_client:'',p_commune:form.get('commune'),p_mode:newMode,p_user:null})
   if(error)throw error
   onCreated(data)
  },'Chantier créé.')
 }
 async function saveMode(mode:SurveyMode){
  if(!project||!isAdmin)return
  await exercise(async()=>{
   const {error}=await supabase!.rpc('admin_set_topo_mode',{p_affaire:project.id,p_mode:mode})
   if(error)throw error
   changed()
  },'Mode de l’affaire mis à jour.')
 }
 async function save(){
  if(!project||!isAdmin||antennaHeight===null)return
  await exercise(async()=>{
   const {crs,reference_verified,observations,min_interval_ms,target_tolerance_m}=draft
   const {error}=await supabase!.from('topo_projects').upsert({crs,reference_verified,observations,min_interval_ms,target_tolerance_m,antenna_height_m:antennaHeight,affaire_id:project.id})
   if(error)throw error
   changed()
  },'Réglages du chantier enregistrés.')
 }
 async function grant(p_user:string,p_role:string|null){
  if(!project||!p_user)return
  await exercise(async()=>{
   const {error}=await supabase!.rpc('topo_set_project_access',{p_id:project.id,p_user,p_role})
   if(error)throw error
  },p_role?'Accès chantier attribué.':'Accès chantier retiré.')
 }
 async function saveManager(){
  if(!project||!manager)return
  await exercise(async()=>{
   const {error}=await supabase!.rpc('admin_topo_set_manager',{p_id:project.id,p_user:manager})
   if(error)throw error
   changed()
  },'Responsable du chantier enregistré.')
 }
 async function addLayers(files:File[]){
  if(!project||!isAdmin||!files.length)return
  await exercise(async()=>{
   const {importTopoLayers}=await import('../lib/topoLayers')
   const parsed=await importTopoLayers(files,sourceCrs)
   if(!project.configured){
    const {error}=await supabase!.from('topo_projects').upsert({affaire_id:project.id},{onConflict:'affaire_id',ignoreDuplicates:true})
    if(error)throw error
   }
   const {error}=await supabase!.from('topo_layers').insert(parsed.map(layer=>({...layer,affaire_id:project.id})))
   if(error)throw error
   changed()
  },'Couches enregistrées en lecture seule.')
 }
 async function removeLayer(layer:TopoLayer){
  if(!project||!isAdmin||!window.confirm('Retirer la couche « '+layer.label+' » du projet ?'))return
  await exercise(async()=>{
   const {error}=await supabase!.from('topo_layers').delete().eq('id',layer.id).eq('affaire_id',project.id)
   if(error)throw error
   changed()
  },'Couche retirée.')
 }
 if(!canManage&&!organizations.length)return null
 return <section className="panel topo-policy topo-management">
  {organizations.length>0&&<details><summary>Nouveau chantier TOPO</summary>
   <form onSubmit={create} className="topo-config-grid">
    <label>Organisation<select value={org} onChange={e=>setOrg(e.target.value)}>{organizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
    <label>Référence<input name="reference" required maxLength={80}/></label>
    <label>Nom du chantier<input name="title" required maxLength={200}/></label>
    <label>Commune<input name="commune" maxLength={100}/></label>
    <div className="topo-config-actions">
     <SurveyModeSwitch mode={newMode} onChange={setNewMode} disabled={busy}/>
     <button type="submit" disabled={busy||!org}>Créer le chantier</button>
    </div>
   </form>
  </details>}
  {project&&isAdmin&&<details open><summary>Paramétrage du chantier</summary>
   <SurveyModeSwitch mode={project.topo_mode??'topo_drone'} onChange={mode=>void saveMode(mode)} disabled={busy}/>
   <div className="topo-config-grid">
    <label className="topo-config-wide">Projection<select value={draft.crs} onChange={e=>setDraft({...draft,crs:e.target.value as HorizontalCrs})}>{CRS_OPTIONS.filter(c=>c.kind==='projected').map(c=><option key={c.code} value={c.code}>{c.label}</option>)}</select></label>
    <label>Hauteur d’antenne par défaut (m)<input type="text" inputMode="decimal" aria-invalid={antennaHeight===null} value={antennaInput} onChange={e=>setAntennaInput(e.target.value)}/></label>
    <label>Positions par mesure (1 ou 5 à 120)<input type="number" min="1" max="120" value={draft.observations} onChange={e=>setDraft({...draft,observations:e.target.valueAsNumber})}/></label>
    <label>Intervalle minimal (ms)<input type="number" min="200" max="5000" step="100" value={draft.min_interval_ms} onChange={e=>setDraft({...draft,min_interval_ms:e.target.valueAsNumber})}/></label>
    <label>Tolérance d’implantation H (m)<input type="number" min=".005" max="10" step=".001" value={draft.target_tolerance_m} onChange={e=>setDraft({...draft,target_tolerance_m:e.target.valueAsNumber})}/></label>
   </div>
   <label className="topo-confirm-datum"><input type="checkbox" checked={draft.reference_verified} onChange={e=>setDraft({...draft,reference_verified:e.target.checked})}/> Récepteur rattaché à RGF93 v2b, confirmé par le responsable topo</label>
   <button onClick={()=>void save()} disabled={busy||antennaHeight===null}>Enregistrer les réglages</button>
  </details>}
  {project?.configured&&canManage&&<details open><summary>Accès terrain</summary>
   {isAdmin&&<><label>Chargé d’affaires responsable<select value={manager} onChange={e=>setManager(e.target.value)}><option value="">Choisir</option>{members.filter(m=>['admin','charge_affaires'].includes(m.org_role)).map(m=><option key={m.user_id} value={m.user_id}>{who(m)}</option>)}</select></label><button disabled={busy||!manager||manager===project.owner_id} onClick={()=>void saveManager()}>Affecter le responsable</button></>}
   <div className="topo-config-grid">
    <label>Opérateur<select value={operator} onChange={e=>setOperator(e.target.value)}><option value="">Choisir</option>{members.filter(m=>m.user_id!==project.owner_id&&m.org_role!=='admin').map(m=><option key={m.user_id} value={m.user_id}>{who(m)}</option>)}</select></label>
    <label>Fonction chantier<select value={role} onChange={e=>setRole(e.target.value)}>{roles.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <button disabled={busy||!operator} onClick={()=>void grant(operator,role)}>Attribuer l’accès terrain</button>
   </div>
   {members.filter(m=>m.mission_role).map(m=><div className="topo-layer-row" key={m.user_id}><span>{who(m)} · {roles.find(r=>r[0]===m.mission_role)?.[1]}</span><button className="ghost" disabled={busy} onClick={()=>void grant(m.user_id,null)}>Retirer l’accès</button></div>)}
  </details>}
  {project&&isAdmin&&<details open id="topo-reference-import"><summary>Importer des couches de référence</summary>
   <label>Projection du DXF source<select value={sourceCrs} onChange={e=>setSourceCrs(e.target.value as HorizontalCrs)}>{CRS_OPTIONS.filter(c=>c.kind==='projected').map(c=><option key={c.code} value={c.code}>{c.label}</option>)}</select></label>
   <label>Importer SHP avec .prj et .dbf, ZIP, KML, GeoJSON, GPKG ou DXF<input type="file" multiple accept=".shp,.shx,.prj,.dbf,.zip,.kml,.json,.geojson,.gpkg,.dxf" disabled={busy} onChange={e=>{void addLayers(Array.from(e.target.files??[]));e.target.value=''}}/></label>
   {layers.map(layer=><div key={layer.id}>
    <div className="topo-layer-row"><span>{layer.label} · {layer.format.toUpperCase()}</span><button className="ghost" disabled={busy} onClick={()=>void removeLayer(layer)}>Retirer</button></div>
    <TopoLayerStyle layer={layer} busy={busy} save={style=>void exercise(async()=>{
     const {error}=await supabase!.from('topo_layers').update({style}).eq('id',layer.id).eq('affaire_id',project.id)
     if(error)throw error
     changed()
    },'Style de référence enregistré.')}/>
   </div>)}
  </details>}
  {status&&<p role="status">{status}</p>}
 </section>
}
