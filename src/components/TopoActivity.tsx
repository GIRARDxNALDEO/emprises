import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'

type Activity={user_id:string;name:string;last_seen:string|null;last_change:string|null}
const date=(value:string|null)=>value?new Date(value).toLocaleString('fr-FR'):'—'
export function TopoActivity({project}:{project:string}){
 const [rows,setRows]=useState<Activity[]>([])
 const [error,setError]=useState('')
 useEffect(()=>{
  let active=true
  async function refresh(){
   if(!supabase||!navigator.onLine)return
   const {data,error}=await supabase.rpc('topo_project_activity',{p_id:project})
   if(!active)return
   setError(error?.message??'');if(!error)setRows(data??[])
  }
  void refresh()
  const timer=window.setInterval(refresh,20000)
  return ()=>{active=false;clearInterval(timer)}
 },[project])
 return <section className="panel topo-policy">
  <h3>Activité des opérateurs</h3>
  <p className="hint">Actif si le carnet de ce chantier a été visible au cours des 90 dernières secondes.</p>
  {error&&<p role="alert">{error}</p>}
  {rows.map(row=><div key={row.user_id} className="topo-layer-row">
   <strong>{row.name||'Profil sans nom'}</strong>
   <span>{row.last_seen&&Date.now()-Date.parse(row.last_seen)<90000?'Actif':'Inactif'}
    <br/>Dernière présence · {date(row.last_seen)}<br/>Dernière activité terrain · {date(row.last_change)}</span>
  </div>)}
  {!error&&!rows.length&&<p className="hint">Aucune présence ni mesure reçue.</p>}
 </section>
}
