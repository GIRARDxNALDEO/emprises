import {pointLabel} from '../lib/topoBathymetry'
import {codingFor} from '../lib/topoObjects'
import type {TopoPoint} from '../lib/topoOffline'

const value=(n:number|null|undefined,digits=3)=>n==null?'—':n.toLocaleString('fr-FR',{maximumFractionDigits:digits})
export function TopoMeasureDetails({point}:{point:TopoPoint}){
 const ngf=point.geodetic_reference_verified&&point.vertical_datum==='NGF-IGN69_RAF20'
 const fields=[
  ['Code',point.code+' · '+codingFor(point).definition.label],
  ['Horodatage',new Date(point.captured_at).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})],
  ['X / Y',value(point.x_m)+' / '+value(point.y_m)+' · EPSG:'+point.horizontal_epsg],
  ['Latitude / Longitude',value(point.lat,7)+'° / '+value(point.lon,7)+'°'],
  ['Altitude NGF',ngf&&point.z_orthometric_m!=null?value(point.z_orthometric_m)+' m':'—'],
  ['Hauteur ellipsoïdale',value(point.z_ellipsoid_m)+' m'],
  ['Précision H / V',value(point.h_accuracy_m)+' / '+value(point.v_accuracy_m)+' m'],
  ['Source',point.source==='nmea_serial'?'Antenne GNSS':'GPS intégré'],
  ['Fix / Satellites',(point.fix_quality===4?'RTK FIX':point.fix_quality===5?'RTK FLOAT':value(point.fix_quality))+' / '+value(point.satellites)],
  ['Observations',value(point.observations_retained)+' / '+value(point.observations)],
  ['Hauteur de canne',value(point.antenna_height_m)+' m'],
 ]
 return <><h4>{pointLabel(point)}</h4><dl className="topo-measure-details">{fields.map(([label,entry])=><div key={label}><dt>{label}</dt><dd>{entry}</dd></div>)}</dl>{point.description&&<p>{point.description}</p>}</>
}
