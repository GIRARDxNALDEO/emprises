type Position=[lon:number,lat:number]
const radians=Math.PI/180
export const wrapLongitude=(lon:number)=>((lon+540)%360)-180

export function isPosition(value:unknown):value is Position{
 return Array.isArray(value)&&Number.isFinite(value[0])&&Math.abs(value[0])<=180&&Number.isFinite(value[1])&&Math.abs(value[1])<=90
}

export function flightLineSegments(coordinates:unknown){
 if(!Array.isArray(coordinates))return {segments:[],total:0}
 const segments:{a:Position;b:Position;length:number}[]=[]
 let total=0
 for(let i=1;i<coordinates.length;i++){
  const a:unknown=coordinates[i-1],b:unknown=coordinates[i]
  if(!isPosition(a)||!isPosition(b))continue
  const dl=wrapLongitude(b[0]-a[0])*radians,dp=(b[1]-a[1])*radians
  const h=Math.sin(dp/2)**2+Math.cos(a[1]*radians)*Math.cos(b[1]*radians)*Math.sin(dl/2)**2
  const length=12_742_017.6*Math.asin(Math.min(1,Math.sqrt(Math.max(0,h))))
  if(length>0){segments.push({a,b,length});total+=length}
 }
 return {segments,total}
}
