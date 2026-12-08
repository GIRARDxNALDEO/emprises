export type BathymetricPoint={water_depth_cm?:number|null;z_ellipsoid_m:number|null;z_orthometric_m:number|null}
export const MAX_WATER_DEPTH_CM=3000
export function waterDepth(value:string):number|null{
 if(!/^\d+$/.test(value.trim()))return null
 const cm=Number(value)
 return cm<=MAX_WATER_DEPTH_CM?cm:null
}
export function waterSurface(point:BathymetricPoint){
 if(point.water_depth_cm==null)return null
 const offset=point.water_depth_cm/100
 return {
  ellipsoid:point.z_ellipsoid_m===null?null:point.z_ellipsoid_m+offset,
  ngf:point.z_orthometric_m===null?null:point.z_orthometric_m+offset
 }
}
export const pointLabel=(point:{id:string;matricule?:string|null})=>point.matricule||'P-'+point.id.replaceAll('-','').slice(0,8).toUpperCase()
