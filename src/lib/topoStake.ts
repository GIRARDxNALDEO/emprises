import {projectTopo,type HorizontalCrs} from './topoGeodesy'
import type {GnssFix} from './topoNmea'
import type {StakeTarget} from './topoLayers'
import {csvCell} from './topoOffline'

export function stakeDelta(target:StakeTarget,current:GnssFix,crs:HorizontalCrs,ngf:number|null){
 const to=projectTopo(target.lon,target.lat,crs),from=projectTopo(current.lon,current.lat,crs)
 const dx=to.x-from.x,dy=to.y-from.y
 const phi1=current.lat*Math.PI/180,phi2=target.lat*Math.PI/180,lambda=(target.lon-current.lon)*Math.PI/180
 const azimuth=(Math.atan2(Math.sin(lambda)*Math.cos(phi2),Math.cos(phi1)*Math.sin(phi2)-Math.sin(phi1)*Math.cos(phi2)*Math.cos(lambda))*180/Math.PI+360)%360
 return {dx,dy,dz:target.z===null||ngf===null?null:target.z-ngf,distance:Math.hypot(dx,dy),azimuth,from,to}
}
export type StakeCheck=ReturnType<typeof stakeDelta>&{
 target:StakeTarget;fix:GnssFix;date:string;epsg:HorizontalCrs;height:number;tolerance:number;within:boolean;ngf:number|null
}
export function csvStake(rows:StakeCheck[]){
 const header='cible;horodatage_utc;EPSG;X_cible;Y_cible;Z_cible_NGF;X_point;Y_point;Z_point_NGF;hauteur_antenne_m;dx_m;dy_m;dz_m;écart_H_m;azimut_deg;précision_H_m;précision_V_m;tolérance_m;dans_tolérance'
 return '\uFEFF'+[header,...rows.map(r=>[r.target.name,r.date,r.epsg,r.to.x,r.to.y,r.target.z,r.from.x,r.from.y,r.ngf,r.height,r.dx,r.dy,r.dz,r.distance,r.azimuth,r.fix.h_accuracy_m,r.fix.v_accuracy_m,r.tolerance,r.within].map(csvCell).join(';'))].join('\r\n')
}
