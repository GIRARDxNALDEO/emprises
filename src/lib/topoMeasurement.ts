import type {GnssFix} from './topoNmea'
import {altitudeNgf,projectTopo,type HorizontalCrs,type RafGrid} from './topoGeodesy'

export type TopoProjectConfig={
 affaire_id:string; crs:HorizontalCrs; reference_verified:boolean; antenna_height_m:number;
 symbol_library?:unknown; observations:number; min_interval_ms:number; target_tolerance_m:number
}
export const projectDefaults:Omit<TopoProjectConfig,'affaire_id'>={
 crs:'EPSG:9794',reference_verified:false,antenna_height_m:0,observations:1,min_interval_ms:1000,target_tolerance_m:.05
}
export type SurveyQuality={require_rtk_fixed:boolean;max_horizontal_m:number;max_vertical_m:number}
export function qualityFix(fix:GnssFix, policy:SurveyQuality) {
 return (!policy.require_rtk_fixed||fix.fix_quality===4)&&
  fix.h_accuracy_m!==null&&fix.h_accuracy_m>0&&fix.h_accuracy_m<=policy.max_horizontal_m&&
  fix.v_accuracy_m!==null&&fix.v_accuracy_m>0&&fix.v_accuracy_m<=policy.max_vertical_m
}
export function parseAntennaHeight(input:string):number|null{
 const value=input.trim()
 if(!/^(?:[0-9]+|[0-9]*[.,][0-9]+)$/.test(value))return null
 const height=Number(value.replace(',','.'))
 return height>=0&&height<=20?height:null
}

export function pointHeights(fix:GnssFix, height:number, raf:RafGrid|null, verified:boolean){
 const h=fix.z_ellipsoid_m===null?null:fix.z_ellipsoid_m-height
 const ngf=altitudeNgf(h,raf,fix.lon,fix.lat,verified)
 return {h,ngf,receiverGround:fix.z_orthometric_m===null?null:fix.z_orthometric_m-height}
}
const mean=(a:number[])=>a.reduce((sum,n)=>sum+n,0)/a.length
const median=(items:number[])=>{
 const a=[...items].sort((a,b)=>a-b),mid=Math.floor(a.length/2)
 return a.length%2?a[mid]:(a[mid-1]+a[mid])/2
}
const rms=(a:number[])=>Math.sqrt(mean(a.map(n=>n*n)))
export function reduceObservations(fixes:GnssFix[],crs:HorizontalCrs){
 if(!fixes.length)throw Error('Aucune observation exploitable.')
 if(fixes.length===1)return {fix:fixes[0],retained:1,hSpread:null,vSpread:null}
 const xyz=fixes.map(fix=>{
  if(fix.z_ellipsoid_m===null)throw Error('Hauteur ellipsoïdale requise pour une acquisition prolongée.')
  return {...projectTopo(fix.lon,fix.lat,crs==='EPSG:4326'?'EPSG:9794':crs),z:fix.z_ellipsoid_m,fix}
 })
 const cx=median(xyz.map(p=>p.x)),cy=median(xyz.map(p=>p.y)),cz=median(xyz.map(p=>p.z))
 const h=xyz.map(p=>Math.hypot(p.x-cx,p.y-cy)),v=xyz.map(p=>Math.abs(p.z-cz))
 const limit=(values:number[],floor:number)=>{
  const center=median(values)
  return Math.max(floor,center+3.5*1.4826*median(values.map(d=>Math.abs(d-center))))
 }
 const hLimit=limit(h,.015),vLimit=limit(v,.025)
 const kept=xyz.filter((_,i)=>h[i]<=hLimit&&v[i]<=vLimit)
 if(kept.length<Math.max(3,Math.ceil(fixes.length*.6)))throw Error('Série instable. Reprendre le levé.')
 const x=mean(kept.map(p=>p.x)),y=mean(kept.map(p=>p.y)),z=mean(kept.map(p=>p.z))
 const factor=Math.sqrt(kept.length/(kept.length-1))
 const hSpread=factor*rms(kept.map(p=>Math.hypot(p.x-x,p.y-y))),vSpread=factor*rms(kept.map(p=>p.z-z))
 const fix: GnssFix={
  ...kept[kept.length-1].fix, lon:mean(kept.map(p=>p.fix.lon)),lat:mean(kept.map(p=>p.fix.lat)),z_ellipsoid_m:z,
  z_orthometric_m:kept.every(p=>p.fix.z_orthometric_m!==null)?mean(kept.map(p=>p.fix.z_orthometric_m!)):null,
  h_accuracy_m:Math.max(hSpread,rms(kept.map(p=>p.fix.h_accuracy_m??0))),
  v_accuracy_m:Math.max(vSpread,rms(kept.map(p=>p.fix.v_accuracy_m??0)))
 }
 return {fix,retained:kept.length,hSpread,vSpread}
}
