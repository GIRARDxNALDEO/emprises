/** EMPRISES TOPO — NMEA 0183 decoder shared with future native GNSS bridges.
 * No assumed accuracy: GGA HDOP is NOT horizontal precision; GST sigma is one-sigma only.
 * Coordinates are geographic WGS84. GGA altitude is orthometric (MSL); geoid separation
 * is used to derive ellipsoidal height when present. NGF-IGN69 requires official grids.
 */
export type GnssFix={
 source:'nmea_serial'|'device_gps'
 lon:number;lat:number
 z_ellipsoid_m:number|null;z_orthometric_m:number|null;geoid_sep_m:number|null
 h_accuracy_m:number|null;v_accuracy_m:number|null
 fix_quality:number;satellites:number|null;hdop:number|null
 vdop?:number|null;pdop?:number|null;correction_age_s?:number|null;reference_station?:string|null;epoch_utc?:string;
 captured_at:string;raw_sentence:string
}
function validChecksum(line:string){
 if(!line.startsWith('$'))return false
 const star=line.indexOf('*')
 if(star<0)return true // Some receivers omit checksum; flagged by raw data retention.
 let check=0
 for(const c of line.slice(1,star))check^=c.charCodeAt(0)
 return check.toString(16).toUpperCase().padStart(2,'0')===line.slice(star+1,star+3).toUpperCase()
}
function numeric(s:string|undefined):number|null{
 if(s===undefined||s.trim()==='')return null
 const n=Number(s);return Number.isFinite(n)?n:null
}
function coordinate(raw:string,hemisphere:string,lat:boolean):number|null{
 const value=numeric(raw)
 if(value===null)return null
 const deg=Math.floor(value/100),minutes=value-deg*100
 if(minutes>=60||minutes<0||deg>(lat?90:180))return null
 if(!['N','S','E','W'].includes(hemisphere))return null
 return (deg+minutes/60)*(hemisphere==='S'||hemisphere==='W'?-1:1)
}
export class NmeaDecoder{
 private gst:{h:number|null,v:number|null,time:number,epoch:string}|null=null
 private gsa:{v:number|null,p:number|null,time:number}|null=null
 private previous:GnssFix|null=null
 private complete:GnssFix|null=null
 parse(sentence:string):GnssFix|null{
  const raw=sentence.trim()
  if(raw.length<10||raw.length>512||!validChecksum(raw))return null
  const p=raw.slice(1).split('*')[0].split(',')
  const type=p[0].slice(-3).toUpperCase()
  if(type==='GSA'){
   if(p.length>=18&&p[2]==='3')this.gsa={p:numeric(p[15]),v:numeric(p[17]),time:Date.now()}
   return null
  }
  if(type==='GST'){
   // $GNGST,time,rms,semi-major,semi-minor,orientation,sigma_lat,sigma_lon,sigma_alt
   const lat=numeric(p[6]),lon=numeric(p[7]),alt=numeric(p[8])
   this.gst={h:lat!==null&&lon!==null?Math.hypot(lat,lon):null,v:alt,time:Date.now(),epoch:p[1]}
   const previous=this.previous
   if(!previous||Number(previous.epoch_utc)!==Number(p[1])||Date.now()-Date.parse(previous.captured_at)>4000)return null
   const dop=this.gsa&&Date.now()-this.gsa.time<4000?this.gsa:null
   this.previous={...previous,h_accuracy_m:this.gst.h,v_accuracy_m:this.gst.v,vdop:dop?.v??previous.vdop,pdop:dop?.p??previous.pdop}
   this.complete=this.gst.h!==null&&this.gst.v!==null?this.previous:null
   return this.previous
  }
  if(type!=='GGA')return null
  const lat=coordinate(p[2],p[3],true),lon=coordinate(p[4],p[5],false)
  const quality=numeric(p[6])??0
  if(quality===0){
   const previous=this.previous
   this.previous=this.complete=null
   return previous?{...previous,fix_quality:0,h_accuracy_m:null,v_accuracy_m:null,raw_sentence:raw}:null
  }
  if(lat===null||lon===null)return null
  const ortho=numeric(p[9]),geoid=numeric(p[11])
  const recent=this.gst&&Date.now()-this.gst.time<4000&&Number(this.gst.epoch)===Number(p[1])?this.gst:null
  const dop=this.gsa&&Date.now()-this.gsa.time<4000?this.gsa:null
  const result:GnssFix={
   source:'nmea_serial',lat,lon,
   z_orthometric_m:ortho,geoid_sep_m:geoid,
   z_ellipsoid_m:ortho===null||geoid===null?null:ortho+geoid,
   h_accuracy_m:recent?.h??null,v_accuracy_m:recent?.v??null,
   fix_quality:quality,satellites:numeric(p[7]),hdop:numeric(p[8]),
   vdop:dop?.v??null,pdop:dop?.p??null,correction_age_s:numeric(p[13]),reference_station:p[14]||null,epoch_utc:p[1],
   captured_at:new Date().toISOString(),raw_sentence:raw
  }
  this.previous=result
  if(result.h_accuracy_m!==null&&result.v_accuracy_m!==null){
   this.complete=result
   return result
  }
  const last=this.complete
  // Keep the preceding full epoch until GST arrives. Never attach earlier precision to new coordinates.
  if(!recent&&last&&last.fix_quality===quality&&Date.now()-Date.parse(last.captured_at)<3000)return null
  this.complete=null
  return result
 }
 last(){return this.previous}
}
export const qualityLabel=(fix:number)=>{
 if(fix===4)return 'RTK FIX'
 if(fix===5)return 'RTK FLOAT'
 if(fix===2)return 'DGPS'
 if(fix===1)return 'Autonome'
 if(fix===6)return 'Estimé'
 return 'Non fixé'
}
export function localGpsFix(position:GeolocationPosition):GnssFix{
 return {
  source:'device_gps',
  lat:position.coords.latitude,lon:position.coords.longitude,
  z_ellipsoid_m:position.coords.altitude,z_orthometric_m:null,geoid_sep_m:null,
  // Browser GPS reports radius at 95% confidence; vertical accuracy not comparable to RTK GST.
  h_accuracy_m:position.coords.accuracy??null,v_accuracy_m:position.coords.altitudeAccuracy,
  fix_quality:1,satellites:null,hdop:null,
  captured_at:new Date(position.timestamp).toISOString(),raw_sentence:'GEOLOCATION_API'
 }
}
