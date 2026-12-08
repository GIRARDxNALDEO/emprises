import {useCallback,useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {getTopoSetting,saveTopoSetting} from '../lib/topoOffline'
import type {TopoLayer} from '../lib/topoLayers'
import type {TopoProjectConfig} from '../lib/topoMeasurement'
import type {TopoPhoto} from '../lib/topoPhoto'

type ProjectData={config:TopoProjectConfig|null;layers:TopoLayer[];photos:TopoPhoto[]}
const empty:ProjectData={config:null,layers:[],photos:[]}
export function useTopoProject(userId:string,affaireId:string,offline:boolean,revision:number) {
 const [loaded,setLoaded]=useState<{key:string;data:ProjectData}|null>(null)
 const [error,setError]=useState('')
 const [mediaRevision,setMediaRevision]=useState(0)
 const refreshMedia=useCallback(()=>setMediaRevision(n=>n+1),[])
 const key='carnet:'+userId+':'+affaireId
 useEffect(()=>{
  let alive=true
  setError('')
  if(!affaireId)return
  void (async()=>{
   const cached=await getTopoSetting<ProjectData>(key).catch(()=>null)
   if(!alive)return
   if(cached)setLoaded({key,data:cached})
   if(offline||!supabase)return
   const [config,layers,photos]=await Promise.all([
    supabase.from('topo_projects').select('*').eq('affaire_id',affaireId).maybeSingle(),
    supabase.from('topo_layers').select('*').eq('affaire_id',affaireId).order('label'),
    supabase.from('topo_photos').select('*').eq('affaire_id',affaireId).order('captured_at',{ascending:false})
   ])
   if(!alive)return
   const error=config.error??layers.error??photos.error
   if(error){setError(error.message);return}
   const data={config:config.data as TopoProjectConfig|null,layers:(layers.data??[]) as TopoLayer[],photos:(photos.data??[]) as TopoPhoto[]}
   setLoaded({key,data})
   void saveTopoSetting(key,data).catch(()=>{})
  })().catch(e=>{if(alive)setError(String(e))})
  return ()=>{alive=false}
 },[affaireId,offline,key,revision,mediaRevision])
 return {...(loaded?.key===key?loaded.data:empty),loaded:loaded?.key===key,error,refreshMedia}
}
