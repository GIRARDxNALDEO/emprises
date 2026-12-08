import type {TopoPoint} from './topoOffline'

export const DRTK_OFFSET_M = 1.805
export const DRTK_MIN_OBSERVATIONS = 5

export function formatDms(value:number, axis:'x'|'y'){
 const ticks=Math.round(Math.abs(value)*3_600_000)
 const degrees=Math.floor(ticks/3_600_000)
 const minutes=Math.floor(ticks/60_000)%60
 const seconds=((ticks%60_000)/1000).toFixed(3)
 return `${degrees}°${minutes}′${seconds}″${axis==='x'?(value<0?'W':'E'):(value<0?'S':'N')}`
}

export function drtkCoordinates(point:TopoPoint){
 if(point.code!=='DRTK'||point.source!=='nmea_serial'||point.fix_quality!==4||
  (point.observations_retained??0)<DRTK_MIN_OBSERVATIONS||!point.geodetic_reference_verified||
  point.vertical_datum!=='NGF-IGN69_RAF20'||point.z_orthometric_m===null||point.raf20_correction_m==null)return null
 return {
  height:point.z_orthometric_m+point.raf20_correction_m+DRTK_OFFSET_M,
  lon:point.lon,lat:point.lat,longitude:formatDms(point.lon,'x'),latitude:formatDms(point.lat,'y')
 }
}
