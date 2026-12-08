import {useEffect,useState} from 'react'
import {headingAngle,type Heading} from '../lib/topoPhoto'

export function useTopoHeading() {
 const [heading,setHeading]=useState<Heading|null>(null)
 useEffect(()=>{
  const update=(event:DeviceOrientationEvent)=>{
   const compass=(event as DeviceOrientationEvent&{webkitCompassHeading?:number}).webkitCompassHeading
   if(typeof compass==='number'&&Number.isFinite(compass)&&compass>=0){
    setHeading({angle:headingAngle(compass),source:'device_compass',time:Date.now()});return
   }
   if(event.absolute&&event.alpha!==null&&Number.isFinite(event.alpha))setHeading({angle:headingAngle(360-event.alpha),source:'device_absolute',time:Date.now()})
  }
  window.addEventListener('deviceorientationabsolute',update,true)
  window.addEventListener('deviceorientation',update,true)
  return ()=>{window.removeEventListener('deviceorientationabsolute',update,true);window.removeEventListener('deviceorientation',update,true)}
 },[])
 async function requestCompass(){
  const platform=window.DeviceOrientationEvent as (typeof DeviceOrientationEvent&{requestPermission?:()=>Promise<string>})|undefined
  if(platform?.requestPermission&&await platform.requestPermission()!=='granted')throw Error('Autorisation boussole refusée.')
 }
 return {heading,requestCompass}
}
