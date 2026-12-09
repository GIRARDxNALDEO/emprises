import type {RasterData,RasterGeo,RasterNativeUnit,ViewerPoint} from './viewerTypes'

export type RasterOutput='m'|'ft'|'cm'
export type RasterSettings={epsg:string;native:RasterNativeUnit|'';output:RasterOutput;gsd:string;world:RasterGeo['affine']|null}
export const rasterDefaults:RasterSettings={epsg:'',native:'',output:'m',gsd:'',world:null}
export const decimal=(text:string)=>Number(text.trim().replace(',','.'))
export function worldFile(text:string):RasterGeo['affine']{
 const parts=text.trim().split(/\s+/).map(decimal)
 if(parts.length!==6||!parts.every(Number.isFinite)||Math.abs(parts[0]*parts[3]-parts[1]*parts[2])<1e-30)
  throw Error('Le fichier de calage doit contenir six coefficients valides.')
 const [a,d,b,e,c,f]=parts
 return [a,b,c-(a+b)/2,d,e,f-(d+e)/2]
}
export function rasterMeasure(data:RasterData,settings:RasterSettings){
 const epsgText=settings.epsg.trim().replace(/^EPSG\s*:\s*/i,'')
 const epsg=/^[1-9]\d{2,5}$/.test(epsgText)?Number(epsgText):data.geo?.epsg??null
 const factor=settings.output==='ft'?1/.3048:settings.output==='cm'?100:1
 const gsd=decimal(settings.gsd)
 const affine=settings.world??data.geo?.affine
 const knownNative=epsg===4326||epsg===4171||epsg===9782||epsg===4258?'deg':
  epsg===2154||epsg===9794||epsg===3857||(epsg!==null&&((epsg>=3942&&epsg<=3950)||(epsg>=9842&&epsg<=9850)||(epsg>=32601&&epsg<=32760)))?'m':null
 const native=settings.native||(epsgText&&epsg!==data.geo?.epsg?knownNative:(data.geo?.native??knownNative))
 if(!affine&&gsd>0&&Number.isFinite(gsd))return {epsg,note:'Échelle renseignée',point:(p:ViewerPoint)=>[p[0]*gsd*factor,p[1]*gsd*factor,0] as ViewerPoint}
 if(!affine||!native)return null
 const [a,b,,d,e,f]=affine
 const lat=f+d*data.sourceWidth/2+e*data.sourceHeight/2
 if(native==='deg'&&(Math.abs(lat)>=90||Math.abs(d*data.sourceWidth)+Math.abs(e*data.sourceHeight)>5))return null
 const phi=lat*Math.PI/180
 const den=Math.sqrt(1-.00669437999014*Math.sin(phi)**2)
 const linear=native==='ft'?.3048:native==='us-ft'?1200/3937:1
 const xScale=native==='deg'?Math.PI/180*6378137*Math.cos(phi)/den:linear
 const yScale=native==='deg'?Math.PI/180*6378137*(1-.00669437999014)/den**3:linear
 return {epsg,note:native==='deg'?'Échelle métrique locale au centre du raster':epsg?'EPSG:'+epsg:'Calage local',
  point:([x,y]:ViewerPoint)=>[(a*x-b*y)*xScale*factor,(d*x-e*y)*yScale*factor,0] as ViewerPoint}
}
