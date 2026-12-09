import {useEffect,useMemo,useState} from 'react'
import {supabase} from '../lib/supabase'
import {emptyProjectLibrary,mergeLibrary,parseTopoLibrary,projectLibrary,type ProjectLibrary,type TopoCode} from '../lib/topoCodes'
import {getTopoSetting,saveTopoSetting} from '../lib/topoOffline'

export type ViewerTopoProject={id:string;organization_id:string;reference:string;title:string}
const empty:TopoCode[]=[]
export function useViewerTopoCodes(userId:string,orgId:string,projectId:string){
 const [organization,setOrganization]=useState<{org:string;codes:TopoCode[]} | null>(null)
 const [project,setProject]=useState<{id:string;library:ProjectLibrary}|null>(null)
 const [failure,setFailure]=useState('')
 useEffect(()=>{
  if(!orgId)return
  let alive=true
  const key='library:'+userId+':'+orgId
  async function load(){
   try{
    const cached=await getTopoSetting<TopoCode[]>(key)
    if(alive&&cached)setOrganization({org:orgId,codes:cached})
    if(!alive||!supabase||!navigator.onLine)return
    const {data,error}=await supabase.from('topo_libraries').select('library').eq('organization_id',orgId).maybeSingle()
    if(error)throw error
    const codes=data?parseTopoLibrary(data.library):[]
    if(alive){setOrganization({org:orgId,codes});setFailure('')}
    await saveTopoSetting(key,codes)
   }catch{if(alive)setFailure('La bibliothèque partagée est indisponible.')}
  }
  void load()
  window.addEventListener('focus',load)
  const channel=supabase?.channel('viewer-library-'+orgId).on('postgres_changes',{event:'*',schema:'public',table:'topo_libraries',filter:'organization_id=eq.'+orgId},()=>void load()).subscribe()
  return ()=>{alive=false;window.removeEventListener('focus',load);if(channel)void supabase?.removeChannel(channel)}
 },[userId,orgId])
 useEffect(()=>{
  if(!projectId||!supabase)return
  let alive=true
  const key='viewer-topo-library:'+userId+':'+projectId
  async function load(){
   try{
    const cached=await getTopoSetting<ProjectLibrary>(key)
    if(alive&&cached)setProject({id:projectId,library:cached})
    if(!alive||!navigator.onLine)return
    const {data,error}=await supabase!.from('topo_projects').select('symbol_library').eq('affaire_id',projectId).maybeSingle()
    if(error)throw error
    const library=projectLibrary(data?.symbol_library)
    if(alive){setProject({id:projectId,library});setFailure('')}
    await saveTopoSetting(key,library)
   }catch{if(alive)setFailure('La bibliothèque de l’affaire est indisponible.')}
  }
  void load()
  window.addEventListener('focus',load)
  const channel=supabase.channel('viewer-project-'+projectId).on('postgres_changes',{event:'*',schema:'public',table:'topo_projects',filter:'affaire_id=eq.'+projectId},()=>void load()).subscribe()
  return ()=>{alive=false;window.removeEventListener('focus',load);void supabase?.removeChannel(channel)}
 },[userId,projectId])
 const shared=organization?.org===orgId?organization.codes:empty
 const library=project?.id===projectId?project.library:emptyProjectLibrary
 const codes=useMemo(()=>mergeLibrary([...shared,...library.codes]).filter(code=>!library.hidden.includes(code.code)),[shared,library])
 async function save(value:ProjectLibrary){
  if(!supabase||!projectId)throw Error('Sélectionne l’affaire TOPO à mettre à jour.')
  const {error}=await supabase.from('topo_projects').update({symbol_library:value}).eq('affaire_id',projectId).select('affaire_id').single()
  if(error)throw Error(error.message)
  setProject({id:projectId,library:value})
  await saveTopoSetting('viewer-topo-library:'+userId+':'+projectId,value)
 }
 return {codes,library,failure,save}
}
