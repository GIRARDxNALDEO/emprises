import proj4 from 'proj4'
import type {ViewerPoint,ViewerUnit} from './viewerTypes'

export function viewerProjection(epsg:number|null){
 if(!epsg)return null
 const common=epsg===4326||epsg===4171||epsg===9782||epsg===4258?'+proj=longlat +ellps=GRS80 +no_defs':
  epsg===2154||epsg===9794?'+proj=lcc +lat_1=44 +lat_2=49 +lat_0=46.5 +lon_0=3 +x_0=700000 +y_0=6600000 +ellps=GRS80 +units=m +no_defs':null
 const cc=epsg>=3942&&epsg<=3950?epsg-3900:epsg>=9842&&epsg<=9850?epsg-9800:null
 const utmNorth=epsg>=32601&&epsg<=32660,utmSouth=epsg>=32701&&epsg<=32760
 try{
  const crs=common??(cc?'+proj=lcc +lat_1='+(cc-.75)+' +lat_2='+(cc+.75)+' +lat_0='+cc+' +lon_0=3 +x_0=1700000 +y_0='+((cc-41)*1000000+200000)+' +ellps=GRS80 +units=m +no_defs':
   utmNorth||utmSouth?'+proj=utm +zone='+(epsg%100)+(utmSouth?' +south':'')+' +datum=WGS84 +units=m +no_defs':'EPSG:'+epsg)
  return proj4(crs,'EPSG:4326')
 }catch{return null}
}

export function sectionCoordinateTransform(source:number|null,target:number|null,unit:ViewerUnit){
 const mapUnit=target===4326||target===4171||target===9782||target===4258?'u.':target===2154||target===9794||target===3857||
  (target!==null&&((target>=3942&&target<=3950)||(target>=9842&&target<=9850)||(target>=32601&&target<=32760)))?'m':unit
 if(!target||target===source||!source)return {unit:mapUnit as ViewerUnit,point:(point:ViewerPoint)=>point}
 const sourceCrs=viewerProjection(source),targetCrs=viewerProjection(target)
 if(!sourceCrs||!targetCrs)throw Error('Transformation non disponible entre EPSG:'+source+' et EPSG:'+target+'.')
 return {unit:mapUnit as ViewerUnit,point:(p:ViewerPoint):ViewerPoint=>{
  const [x,y]=targetCrs.inverse(sourceCrs.forward([p[0],p[1]]))
  if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Coordonnées hors du domaine du SCR choisi.')
  return [x,y,p[2]]
 }}
}
