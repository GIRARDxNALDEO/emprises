// NOAA solar position approximation. Local civil sunrise/sunset (upper limb, refracted).
// Suitable for planning display; never substitutes a regulatory aeronautical source.
export type LonLat={lat:number,lon:number}
export function solarEvents(day:string,{lat,lon}:LonLat):{sunrise:string,sunset:string}|null{
 const [year,month,date]=day.split('-').map(Number)
 if(!year||!month||!date||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>89)return null
 const start=Date.UTC(year,month-1,date),n=Math.floor((start-Date.UTC(year,0,0))/86400000)
 const g=2*Math.PI/365*(n-1)
 const eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g))
 const dec=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g)
 const phi=lat*Math.PI/180
 const cosH=(Math.cos(90.833*Math.PI/180)-Math.sin(phi)*Math.sin(dec))/(Math.cos(phi)*Math.cos(dec))
 if(cosH< -1||cosH>1)return null
 const h=Math.acos(cosH)*180/Math.PI
 const format=(minutes:number)=>{
  const instant=new Date(start+minutes*60_000)
  const parts=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(instant)
  const hour=parts.find(p=>p.type==='hour')?.value??'00'
  const minute=parts.find(p=>p.type==='minute')?.value??'00'
  return `${day}T${hour}:${minute}`
 }
 return {sunrise:format(720-4*(lon+h)-eq),sunset:format(720-4*(lon-h)-eq)}
}
export function centerOfMission(zones:{geometry:{type:string,coordinates:unknown}}[]):LonLat|null{
 const pts:number[][]=[]
 for(const z of zones){
  if(z.geometry.type!=='Polygon'&&z.geometry.type!=='MultiPolygon')continue
  const polys=(z.geometry.type==='Polygon'?[z.geometry.coordinates]:z.geometry.coordinates) as number[][][][]
  for(const poly of polys)for(const ring of poly)for(const pt of ring)if(Number.isFinite(pt[0])&&Number.isFinite(pt[1]))pts.push(pt)
 }
 if(!pts.length)return null
 return {lat:(Math.min(...pts.map(x=>x[1]))+Math.max(...pts.map(x=>x[1])))/2,
  lon:(Math.min(...pts.map(x=>x[0]))+Math.max(...pts.map(x=>x[0])))/2}
}
