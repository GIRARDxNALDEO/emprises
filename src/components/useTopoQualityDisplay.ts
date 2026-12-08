import {useEffect,useState} from 'react'

export function useTopoQualityDisplay(label:string,reason:string,good:boolean,live:boolean){
 const [shown,setShown]=useState({label,reason,good,live})
 useEffect(()=>{
  if(!live||!shown.live){
   if(shown.label!==label||shown.reason!==reason||shown.good!==good||shown.live!==live)setShown({label,reason,good,live})
   return
  }
  if(shown.label===label&&shown.reason===reason&&shown.good===good)return
  const timer=window.setTimeout(()=>setShown({label,reason,good,live}),1200)
  return ()=>window.clearTimeout(timer)
 },[label,reason,good,live,shown])
 return live?shown:{label,reason,good,live}
}
