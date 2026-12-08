/** EMPRISES TOPO geodetic processing.
 * Source NMEA data is WGS84/receiver realisation and must be vetted before relabelling
 * as RGF93v2b. RGF93v2b, EPSG:9782 is not numerically interchangeable
 * with WGS84 at survey-grade precision without a transformation/epoch.
 * CC42..CC50 projection parameters are defined by the EPSG Lambert CC family.
 * Official vertical conversion grid RAF20 is sampled bilinearly from its .tac text;
 * the integrated grid is verified by SHA-256.
 */
export type HorizontalCrs='EPSG:4326'|'EPSG:2154'|'EPSG:9794'|'EPSG:3942'|'EPSG:3943'|'EPSG:3944'|'EPSG:3945'|'EPSG:3946'|'EPSG:3947'|'EPSG:3948'|'EPSG:3949'|'EPSG:3950'|'EPSG:9842'|'EPSG:9843'|'EPSG:9844'|'EPSG:9845'|'EPSG:9846'|'EPSG:9847'|'EPSG:9848'|'EPSG:9849'|'EPSG:9850'
export type CrsOption={code:HorizontalCrs,label:string,datum:'WGS84'|'RGF93v1'|'RGF93v2b',kind:'geographic'|'projected'}
export const CRS_OPTIONS:CrsOption[]=[
 {code:'EPSG:4326',label:'WGS84 · latitude / longitude',datum:'WGS84',kind:'geographic'},
 {code:'EPSG:2154',label:'RGF93 v1 · Lambert-93',datum:'RGF93v1',kind:'projected'},
 {code:'EPSG:9794',label:'RGF93 v2b · Lambert-93',datum:'RGF93v2b',kind:'projected'},
 ...Array.from({length:9},(_,i)=>({code:('EPSG:'+(3942+i)) as HorizontalCrs,label:'RGF93 v1 · CC'+(42+i),datum:'RGF93v1' as const,kind:'projected' as const})),
 ...Array.from({length:9},(_,i)=>({code:('EPSG:'+(9842+i)) as HorizontalCrs,label:'RGF93 v2b · CC'+(42+i),datum:'RGF93v2b' as const,kind:'projected' as const}))
]
const rad=Math.PI/180
const a=6378137,invF=298.257222101,f=1/invF,e=Math.sqrt(2*f-f*f)
const ellM=(phi:number)=>Math.cos(phi)/Math.sqrt(1-e*e*Math.sin(phi)**2)
const ellT=(phi:number)=>Math.tan(Math.PI/4-phi/2)/Math.pow((1-e*Math.sin(phi))/(1+e*Math.sin(phi)),e/2)
export function projectTopo(lon:number,lat:number,code:HorizontalCrs):{x:number,y:number}{
 if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('Coordonnées hors domaine')
 if(code==='EPSG:4326')return {x:lon,y:lat}
 const no=Number(code.split(':')[1]),cc=(no>=3942&&no<=3950)?no-3900:(no>=9842&&no<=9850)?no-9800:null
 const lat0=cc===null?46.5:cc,lat1=cc===null?44:cc-.75,lat2=cc===null?49:cc+.75,lon0=3
 const x0=cc===null?700000:1700000,y0=cc===null?6600000:(cc-41)*1000000+200000
 const p1=lat1*rad,p2=lat2*rad
 const n=Math.log(ellM(p1)/ellM(p2))/Math.log(ellT(p1)/ellT(p2))
 const c=ellM(p1)/(n*Math.pow(ellT(p1),n))
 const rho=a*c*Math.pow(ellT(lat*rad),n),rho0=a*c*Math.pow(ellT(lat0*rad),n)
 return {x:x0+rho*Math.sin(n*(lon-lon0)*rad),y:y0+rho0-rho*Math.cos(n*(lon-lon0)*rad)}
}
export type RafGrid={
 name:'RAF20',hash:string,west:number,east:number,south:number,north:number,dx:number,dy:number,nx:number,ny:number,
 values:Float32Array,valid:Uint8Array,sourceFilename:string
}
export function parseRaf20Tac(text:string,filename:string,hash:string):RafGrid{
 if(text.length>20_000_000)throw Error('La grille dépasse la limite de taille autorisée')
 const lines=text.replace(/\r/g,'').trim().split('\n')
 const header=lines.shift()?.trim().split(/\s+/).map(Number)??[]
 if(header.length<6||header.slice(0,6).some(n=>!Number.isFinite(n)))throw Error('En-tête RAF20 .tac invalide')
 const [west,east,south,north,dx,dy]=header
 if(dx<=0||dy<=0||west>=east||south>=north)throw Error('Emprise et pas de la grille RAF20 invalides')
 const nx=Math.round((east-west)/dx)+1,ny=Math.round((north-south)/dy)+1
 if(nx<2||ny<2||nx*ny>2_000_000)throw Error('Dimensions RAF20 incohérentes')
 const values=new Float32Array(nx*ny)
 const valid=new Uint8Array(nx*ny)
 // Official .tac is north-to-south sequential pairs (correction in metres,
 // quality / precision code) with arbitrary line wraps, NOT one raster row
 // per text line. Quality code 99 is an out-of-domain mask: never interpolate.
 const tokens=lines.join(' ').trim().split(/\s+/)
 if(tokens.length!==nx*ny*2)throw Error('Grille RAF20 tronquée ou format inattendu : '+tokens.length+' valeurs, '+(nx*ny*2)+' attendues')
 for(let row=0;row<ny;row++)for(let col=0;col<nx;col++){
  const index=(row*nx+col)*2
  const correction=Number(tokens[index]),quality=Number(tokens[index+1])
  if(!Number.isFinite(correction)||!Number.isFinite(quality))throw Error('Valeur RAF20 invalide')
  const target=(ny-1-row)*nx+col
  values[target]=correction
  valid[target]=quality===99?0:1
 }
 return {name:'RAF20',hash,west,east,south,north,dx,dy,nx,ny,values,valid,sourceFilename:filename}
}
export function raf20At(grid:RafGrid,lon:number,lat:number):number|null{
 if(!Number.isFinite(lon)||!Number.isFinite(lat)||lon<grid.west||lon>grid.east||lat<grid.south||lat>grid.north)return null
 const fx=(lon-grid.west)/grid.dx,fy=(lat-grid.south)/grid.dy
 const i=Math.min(grid.nx-2,Math.max(0,Math.floor(fx)))
 const j=Math.min(grid.ny-2,Math.max(0,Math.floor(fy)))
 const u=Math.min(1,Math.max(0,fx-i)),v=Math.min(1,Math.max(0,fy-j))
 const at=(x:number,y:number)=>grid.values[y*grid.nx+x]
 if(!grid.valid[j*grid.nx+i]||!grid.valid[j*grid.nx+i+1]||!grid.valid[(j+1)*grid.nx+i]||!grid.valid[(j+1)*grid.nx+i+1])return null
 const correction=(1-u)*(1-v)*at(i,j)+u*(1-v)*at(i+1,j)+(1-u)*v*at(i,j+1)+u*v*at(i+1,j+1)
 return Number.isFinite(correction)?correction:null
}
export function altitudeNgf(hEllipsoid:number|null,raf20:RafGrid|null,lon:number,lat:number,referenceVerified:boolean):{altitude:number|null,correction:number|null,reason:string}{
 if(hEllipsoid===null)return {altitude:null,correction:null,reason:'Hauteur ellipsoïdale absente'}
 if(!referenceVerified)return {altitude:null,correction:null,reason:'Réalisation RGF93v2b et époque non confirmées'}
 if(!raf20)return {altitude:null,correction:null,reason:'Grille RAF20 non chargée'}
 const correction=raf20At(raf20,lon,lat)
 if(correction===null)return {altitude:null,correction:null,reason:'Point hors de la grille RAF20'}
 return {altitude:hEllipsoid-correction,correction,reason:'RAF20 — NGF-IGN69'}
}
export async function fileSha256(data:ArrayBuffer):Promise<string>{
 const digest=await crypto.subtle.digest('SHA-256',data)
 return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('')
}

export const RAF20_SHA256='4196c68d1a5789c04f2ee104417462bcd5c3c70d83c9a64ca68467424e8c38ea'
export async function loadBuiltInRaf20(signal:AbortSignal){
 const response=await fetch(import.meta.env.BASE_URL+'RAF20.tac',{signal})
 if(!response.ok)throw Error('Grille RAF20 intégrée indisponible')
 const bytes=await response.arrayBuffer()
 const hash=await fileSha256(bytes)
 if(hash!==RAF20_SHA256)throw Error('Empreinte de la grille RAF20 invalide')
 return parseRaf20Tac(new TextDecoder().decode(bytes),'RAF20.tac',hash)
}
